// Creating accounts and projects (decision 0011 §1–§3, §5): every outcome of app_account_create
// and app_project_create, replay by client-made ids, the caps under a row lock, concurrency, and
// argument validation (QK010 names the argument, never its value).
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  ACCOUNTS_PER_USER,
  PROJECTS_PER_ACCOUNT,
  READ_COMMITTED_REQUIRED,
  accountCreate,
  accountRow,
  addAccountMember,
  extraSession,
  myAccounts,
  myProjects,
  newAccount,
  newProject,
  newUserWithSession,
  projectAccess,
  projectCreate,
  projectRow,
  setAccountStatus,
} from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import { INVALID_ARGUMENT, codeOf, key32 } from './helpers/auth.ts'
import { addSecondOwner, endAccountMember } from './helpers/membership.ts'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
})

afterAll(() => teardown([app, owner], db))

/** lock_timeout expired (PostgreSQL lock_not_available). */
const LOCK_NOT_AVAILABLE = '55P03'

const NULL_ACCOUNT = { account_id: null, name: null, status: null, created_at: null }
const NULL_PROJECT = {
  project_id: null,
  name: null,
  code: null,
  timezone: null,
  status: null,
  created_at: null,
  retry_after_seconds: null,
}

async function count(sql: string, values: readonly unknown[]): Promise<number> {
  const r = await owner.query<{ n: number }>(`select count(*)::int as n from ${sql}`, [...values])
  return r.rows[0]?.n ?? -1
}

/** Owner-made accounts or projects to bring a count near its cap without the function. */
async function fillAccounts(user: User, n: number): Promise<void> {
  await owner.query(
    `insert into account (name, created_by) select 'Dolgu ' || i, $1 from generate_series(1, $2) i`,
    [user.id, n],
  )
}
async function fillProjects(user: User, accountId: string, n: number): Promise<void> {
  await owner.query(
    `insert into project (account_id, name, created_by)
     select $1, 'Dolgu ' || i, $2 from generate_series(1, $3) i`,
    [accountId, user.id, n],
  )
}

/**
 * One call inside its own transaction at the given isolation level, committed when it succeeds.
 * Returns the outcome, or the SQLSTATE the call raised.
 */
async function atLevel(
  client: pg.Client,
  level: string,
  call: () => Promise<{ outcome: string }>,
): Promise<string> {
  await client.query(`begin isolation level ${level}`)
  try {
    const { outcome } = await call()
    await client.query('commit')
    return outcome
  } catch (error) {
    await client.query('rollback')
    return (error as { code?: string }).code ?? 'unknown'
  }
}

/** n parallel calls, each on its own connection, released together. */
async function parallel<T>(
  n: number,
  body: (client: pg.Client, i: number) => Promise<T>,
): Promise<T[]> {
  const clients = await Promise.all(Array.from({ length: n }, () => db.app()))
  try {
    return await Promise.all(clients.map((client, i) => body(client, i)))
  } finally {
    await Promise.all(clients.map((client) => client.end()))
  }
}

describe('app_account_create', () => {
  it('creates the account and the owner membership; created_by is the session user', async () => {
    const user = await newUserWithSession(app)
    const id = randomUUID()
    const r = await accountCreate(app, user.token, '  Örnek Firma  ', id)
    expect(r).toEqual({
      outcome: 'created',
      account_id: id,
      name: 'Örnek Firma',
      status: 'active',
      created_at: expect.any(Date) as Date,
    })
    const stored = await owner.query('select name, status, created_by from account where id = $1', [
      id,
    ])
    expect(stored.rows).toEqual([{ name: 'Örnek Firma', status: 'active', created_by: user.id }])
    const members = await owner.query(
      'select user_id, account_role, created_by from account_member where account_id = $1',
      [id],
    )
    expect(members.rows).toEqual([{ user_id: user.id, account_role: 'owner', created_by: user.id }])
  })

  it('the test helper accountRow writes the same rows', async () => {
    const user = await newUserWithSession(app)
    const stored = async (id: string): Promise<unknown> => {
      const r = await owner.query(
        `select to_jsonb(a) - 'id' - 'created_at' as account,
                to_jsonb(m) - 'id' - 'account_id' - 'created_at' as member
           from account a join account_member m on m.account_id = a.id where a.id = $1`,
        [id],
      )
      expect(r.rows).toHaveLength(1)
      return r.rows[0]
    }
    const made = await stored(await newAccount(app, user))
    expect(await stored(await accountRow(owner, user.id))).toEqual(made)
  })

  it('replays the stored row for the same id and user, even with another name', async () => {
    const user = await newUserWithSession(app)
    const id = randomUUID()
    const first = await accountCreate(app, user.token, 'İlk Ad', id)
    // Another session of the same user replays too.
    const again = await accountCreate(app, await extraSession(owner, user.id), 'Başka Ad', id)
    expect(again).toEqual({ ...first, outcome: 'replayed' })
    expect(await count('account where id = $1', [id])).toBe(1)
    expect(await count('account_member where account_id = $1', [id])).toBe(1)
  })

  it("conflict for another user's id, revealing nothing", async () => {
    const [mine, theirs] = [await newUserWithSession(app), await newUserWithSession(app)]
    const id = await newAccount(app, theirs, 'Gizli Ad')
    expect(await accountCreate(app, mine.token, 'Benim Adım', id)).toEqual({
      outcome: 'conflict',
      ...NULL_ACCOUNT,
    })
    expect(await count('account_member where account_id = $1', [id])).toBe(1)
  })

  it('not_authenticated for an invalid session, and nothing is written', async () => {
    const user = await newUserWithSession(app)
    const before = await count('account', [])
    for (const token of [
      key32(),
      await extraSession(owner, user.id, { revoked: true }),
      await extraSession(owner, user.id, { expiresIn: '-1 second' }),
      await extraSession(owner, user.id, { lastSeenAgo: '8 days' }),
    ]) {
      expect(await accountCreate(app, token)).toEqual({
        outcome: 'not_authenticated',
        ...NULL_ACCOUNT,
      })
    }
    expect(await count('account', [])).toBe(before)
  })

  it(`limit_reached at ${String(ACCOUNTS_PER_USER)} account(s) created by the user`, async () => {
    const user = await newUserWithSession(app)
    await fillAccounts(user, ACCOUNTS_PER_USER - 1)
    expect((await accountCreate(app, user.token)).outcome).toBe('created')
    const over = await accountCreate(app, user.token)
    expect(over).toEqual({ outcome: 'limit_reached', ...NULL_ACCOUNT })
    expect(await count('account where created_by = $1', [user.id])).toBe(ACCOUNTS_PER_USER)
    // Membership elsewhere does not count, ownership included; only accounts the user created.
    const other = await newUserWithSession(app)
    await addAccountMember(owner, await newAccount(app, other), user.id, 'member')
    expect((await accountCreate(app, user.token)).outcome).toBe('limit_reached')
    const partner = await newUserWithSession(app)
    for (const role of ['member', 'owner'] as const) {
      const boss = await newUserWithSession(app)
      await addAccountMember(owner, await newAccount(app, boss), partner.id, role)
    }
    expect((await accountCreate(app, partner.token)).outcome).toBe('created')
  })

  it('N+5 concurrent calls with different ids create exactly up to the cap', async () => {
    const user = await newUserWithSession(app)
    const room = 1
    await fillAccounts(user, ACCOUNTS_PER_USER - room)
    const outcomes = await parallel(room + 5, (client) =>
      accountCreate(client, user.token).then((r) => r.outcome),
    )
    expect(outcomes.filter((o) => o === 'created')).toHaveLength(room)
    expect(outcomes.filter((o) => o === 'limit_reached')).toHaveLength(5)
    expect(await count('account where created_by = $1', [user.id])).toBe(ACCOUNTS_PER_USER)
  })

  it('a user already above the cap keeps and uses every account and opens no new one', async () => {
    const user = await newUserWithSession(app)
    const ids = [await newAccount(app, user, 'Eski Hesap')]
    // The three accounts the cap allowed before 0025.
    for (let i = 0; i <= ACCOUNTS_PER_USER; i += 1) ids.push(await accountRow(owner, user.id))
    for (const id of ids) {
      expect(await accountCreate(app, user.token, 'Eski Hesap', id)).toMatchObject({
        outcome: 'replayed',
        account_id: id,
      })
      await newProject(app, user, id)
    }
    const listed = await myAccounts(app, user.token)
    expect(listed.map((a) => a.account_id).toSorted()).toEqual(ids.toSorted())
    expect(listed.map((a) => a.account_role)).toEqual(ids.map(() => 'owner'))
    expect(await myProjects(app, user.token)).toHaveLength(ids.length)
    expect((await accountCreate(app, user.token)).outcome).toBe('limit_reached')
    expect(await count('account where created_by = $1', [user.id])).toBe(ACCOUNTS_PER_USER + 2)
  })

  it('every account the user created counts, suspended or closed by us; one its owner closed does not', async () => {
    const user = await newUserWithSession(app)
    await fillAccounts(user, ACCOUNTS_PER_USER)
    await owner.query(`update account set status = 'suspended' where created_by = $1`, [user.id])
    expect((await accountCreate(app, user.token)).outcome).toBe('limit_reached')
    await owner.query(`update account set status = 'closed' where created_by = $1`, [user.id])
    expect((await accountCreate(app, user.token)).outcome).toBe('limit_reached')
    await owner.query(
      'update account set closed_at = now(), closed_by = created_by where created_by = $1',
      [user.id],
    )
    expect((await accountCreate(app, user.token)).outcome).toBe('created')
  })

  it('a replay needs the creator to be a member still; otherwise conflict, revealing nothing', async () => {
    const user = await newUserWithSession(app)
    const id = await newAccount(app, user, 'Ayrılınan Hesap')
    // Another owner stays: the last one cannot leave (QK014, 0011).
    await addSecondOwner(app, owner, id)
    const again = (): ReturnType<typeof accountCreate> =>
      accountCreate(app, user.token, 'Ayrılınan Hesap', id)
    expect((await again()).outcome).toBe('replayed')
    // Ended, as the functions do it, and then without any row.
    await endAccountMember(owner, id, user.id)
    expect(await again()).toEqual({ outcome: 'conflict', ...NULL_ACCOUNT })
    await owner.query('delete from account_member where account_id = $1 and user_id = $2', [
      id,
      user.id,
    ])
    expect(await again()).toEqual({ outcome: 'conflict', ...NULL_ACCOUNT })
    expect(
      await count('account_member where account_id = $1 and user_id = $2', [id, user.id]),
    ).toBe(0)
  })

  it('two concurrent calls with the same id: one created, one replayed', async () => {
    const user = await newUserWithSession(app)
    const id = randomUUID()
    const outcomes = await parallel(2, (client) =>
      accountCreate(client, user.token, 'Aynı', id).then((r) => r.outcome),
    )
    expect(outcomes.toSorted()).toEqual(['created', 'replayed'])
    expect(await count('account where id = $1', [id])).toBe(1)
  })

  it('two users racing for the same id: one created, one conflict, no error', async () => {
    const users = [await newUserWithSession(app), await newUserWithSession(app)]
    const id = randomUUID()
    const outcomes = await parallel(2, (client, i) =>
      accountCreate(client, users[i]?.token ?? null, 'Yarış', id).then((r) => r.outcome),
    )
    expect(outcomes.toSorted()).toEqual(['conflict', 'created'])
  })

  it('QK010 for a bad token, a null id or a name failing the label rule; nothing written', async () => {
    const user = await newUserWithSession(app)
    const sql = 'select * from app_account_create($1, $2, $3)'
    const before = await count('account', [])
    const cases: readonly [string, unknown[]][] = [
      ['token 31 bytes', [key32().subarray(0, 31), randomUUID(), 'Ad']],
      ['null token', [null, randomUUID(), 'Ad']],
      ['null id', [user.token, null, 'Ad']],
      ['null name', [user.token, randomUUID(), null]],
      ['empty name', [user.token, randomUUID(), '']],
      ['only spaces', [user.token, randomUUID(), '    ']],
      ['only punctuation', [user.token, randomUUID(), '-.-']],
      ['control character', [user.token, randomUUID(), 'Ad\u0007Soyad']],
      ['tab inside', [user.token, randomUUID(), 'Ad\tSoyad']],
      ['direction override', [user.token, randomUUID(), 'Ad\u202ESoyad']],
      ['121 letters', [user.token, randomUUID(), 'ş'.repeat(121)]],
    ]
    for (const [label, args] of cases) {
      expect(await codeOf(app, sql, args), label).toBe(INVALID_ARGUMENT)
    }
    expect(await count('account', [])).toBe(before)
    expect((await accountCreate(app, user.token, ` ${'ş'.repeat(120)} `)).outcome).toBe('created')
  })

  it('the QK010 message names the argument, never its value', async () => {
    const user = await newUserWithSession(app)
    try {
      await app.query('select * from app_account_create($1, $2, $3)', [
        user.token,
        randomUUID(),
        'GizliDeğer\u0007',
      ])
      expect.unreachable()
    } catch (error) {
      const { code, message } = error as { code?: string; message?: string }
      expect(code).toBe(INVALID_ARGUMENT)
      expect(message).toMatch(/p_name/)
      expect(message).not.toMatch(/GizliDeğer/)
    }
  })
})

describe('app_project_create', () => {
  let owner1: User
  let account: string

  beforeAll(async () => {
    owner1 = await newUserWithSession(app)
    account = await newAccount(app, owner1, 'Proje Hesabı')
  })

  it('creates the project and exactly one creator membership with no roles', async () => {
    const id = randomUUID()
    const r = await projectCreate(app, owner1.token, account, {
      id,
      name: '  Örnek Proje  ',
      code: 'FG-01',
      timezone: 'Europe/Istanbul',
    })
    expect(r).toEqual({
      outcome: 'created',
      project_id: id,
      name: 'Örnek Proje',
      code: 'FG-01',
      timezone: 'Europe/Istanbul',
      status: 'active',
      created_at: expect.any(Date) as Date,
      retry_after_seconds: null,
    })
    const stored = await owner.query(
      `select account_id, name, code, timezone, status, current_definition_id, created_by
         from project where id = $1`,
      [id],
    )
    expect(stored.rows).toEqual([
      {
        account_id: account,
        name: 'Örnek Proje',
        code: 'FG-01',
        timezone: 'Europe/Istanbul',
        status: 'active',
        current_definition_id: null,
        created_by: owner1.id,
      },
    ])
    const members = await owner.query(
      `select account_id, user_id, role_keys, party_id, active, created_by
         from project_member where project_id = $1`,
      [id],
    )
    expect(members.rows).toEqual([
      {
        account_id: account,
        user_id: owner1.id,
        role_keys: [],
        party_id: null,
        active: true,
        created_by: owner1.id,
      },
    ])
  })

  it('the test helper projectRow writes the same rows', async () => {
    const user = await newUserWithSession(app)
    const account = await newAccount(app, user)
    const stored = async (id: string): Promise<unknown> => {
      const r = await owner.query<{ project: object; member: object }>(
        `select to_jsonb(p) - 'id' - 'created_at' as project,
                (to_jsonb(m) - 'id' - 'project_id' - 'created_at')
                  || jsonb_build_object('activated_at', m.activated_at = m.created_at) as member
           from project p join project_member m on m.project_id = p.id where p.id = $1`,
        [id],
      )
      expect(r.rows).toHaveLength(1)
      return r.rows[0]
    }
    expect(await stored(await projectRow(owner, user.id, account))).toEqual(
      await stored(await newProject(app, user, account)),
    )
  })

  it('a project without a code is created; codes are optional', async () => {
    const r = await projectCreate(app, owner1.token, account, { code: null })
    expect(r).toMatchObject({ outcome: 'created', code: null })
  })

  it('replays the stored row for the same id, even with another name and code', async () => {
    const id = await newProject(app, owner1, account, { name: 'Kalıcı Ad', code: 'KEEP' })
    const again = await projectCreate(app, owner1.token, account, {
      id,
      name: 'Başka Ad',
      code: 'OTHER',
      timezone: 'UTC',
    })
    expect(again).toMatchObject({
      outcome: 'replayed',
      project_id: id,
      name: 'Kalıcı Ad',
      code: 'KEEP',
      timezone: 'Europe/Istanbul',
    })
    expect(await count('project where id = $1', [id])).toBe(1)
    expect(await count('project_member where project_id = $1', [id])).toBe(1)
  })

  it('conflict for an id used in another account or by another user, revealing nothing', async () => {
    const other = await newUserWithSession(app)
    const otherAccount = await newAccount(app, other)
    const id = await newProject(app, other, otherAccount, { name: 'Gizli Proje' })
    expect(await projectCreate(app, owner1.token, account, { id })).toEqual({
      outcome: 'conflict',
      ...NULL_PROJECT,
    })
    // Same account, another creator (a second owner of the account).
    const coOwner = await newUserWithSession(app)
    await addAccountMember(owner, account, coOwner.id, 'owner')
    const mine = await newProject(app, owner1, account)
    expect((await projectCreate(app, coOwner.token, account, { id: mine })).outcome).toBe(
      'conflict',
    )
  })

  it('not_found alike for a missing account, an inactive account and a non-member', async () => {
    const stranger = await newUserWithSession(app)
    expect(await projectCreate(app, owner1.token, randomUUID())).toEqual({
      outcome: 'not_found',
      ...NULL_PROJECT,
    })
    expect(await projectCreate(app, stranger.token, account)).toEqual({
      outcome: 'not_found',
      ...NULL_PROJECT,
    })
    const paused = await accountRow(owner, owner1.id)
    for (const status of ['suspended', 'closed'] as const) {
      await setAccountStatus(owner, paused, status)
      expect(await projectCreate(app, owner1.token, paused)).toEqual({
        outcome: 'not_found',
        ...NULL_PROJECT,
      })
    }
    expect(await count('project where account_id = $1', [paused])).toBe(0)
  })

  it("a non-member's call takes no lock on the account: the owner is not blocked", async () => {
    const stranger = await newUserWithSession(app)
    const holder = await db.app()
    const waiter = await db.app()
    const locker = await db.owner()
    try {
      // The stranger keeps a transaction open after a not_found answer (and after asking about an
      // account that does not exist: both must look the same and lock nothing).
      await holder.query('begin')
      expect((await projectCreate(holder, stranger.token, account)).outcome).toBe('not_found')
      expect((await projectCreate(holder, stranger.token, randomUUID())).outcome).toBe('not_found')
      await waiter.query(`set lock_timeout = '500ms'`)
      await waiter.query(`set statement_timeout = '5s'`)
      // A wait for the stranger's lock would end in lock_timeout (55P03), not in an answer.
      expect((await projectCreate(waiter, owner1.token, account)).outcome).toBe('created')
      await holder.query('rollback')
      // Control: a lock on the account row does block the owner (so the timeout above is real).
      await locker.query('begin')
      await locker.query('select 1 from account where id = $1 for no key update', [account])
      const blocked = await projectCreate(waiter, owner1.token, account).then(
        () => 'ok',
        (error: unknown) => (error as { code?: string }).code,
      )
      expect(blocked).toBe(LOCK_NOT_AVAILABLE)
    } finally {
      await Promise.all([holder.query('rollback'), locker.query('rollback')])
      await Promise.all([holder.end(), waiter.end(), locker.end()])
    }
  })

  it('forbidden for a member who is not an owner', async () => {
    for (const role of ['project_manager', 'member'] as const) {
      const user = await newUserWithSession(app)
      await addAccountMember(owner, account, user.id, role)
      expect(await projectCreate(app, user.token, account), role).toEqual({
        outcome: 'forbidden',
        ...NULL_PROJECT,
      })
    }
  })

  it('not_authenticated for an invalid session, and nothing is written', async () => {
    const before = await count('project', [])
    for (const token of [key32(), await extraSession(owner, owner1.id, { revoked: true })]) {
      expect(await projectCreate(app, token, account)).toEqual({
        outcome: 'not_authenticated',
        ...NULL_PROJECT,
      })
    }
    expect(await count('project', [])).toBe(before)
  })

  it('code_taken for a code used in the account; the same code in another account is fine', async () => {
    await newProject(app, owner1, account, { code: 'TAKEN' })
    expect(await projectCreate(app, owner1.token, account, { code: 'TAKEN' })).toEqual({
      outcome: 'code_taken',
      ...NULL_PROJECT,
    })
    const elsewhere = await accountRow(owner, owner1.id)
    expect((await projectCreate(app, owner1.token, elsewhere, { code: 'TAKEN' })).outcome).toBe(
      'created',
    )
  })

  it('two concurrent calls with the same code: one created, one code_taken, no error', async () => {
    const outcomes = await parallel(2, (client) =>
      projectCreate(client, owner1.token, account, { code: 'RACE' }).then((r) => r.outcome),
    )
    expect(outcomes.toSorted()).toEqual(['code_taken', 'created'])
    expect(await count(`project where account_id = $1 and code = 'RACE'`, [account])).toBe(1)
  })

  it('two concurrent calls with the same id: one created, one replayed', async () => {
    const id = randomUUID()
    const outcomes = await parallel(2, (client) =>
      projectCreate(client, owner1.token, account, { id }).then((r) => r.outcome),
    )
    expect(outcomes.toSorted()).toEqual(['created', 'replayed'])
  })

  it(`limit_reached at ${String(PROJECTS_PER_ACCOUNT)} projects, also under N+5 concurrent calls`, async () => {
    const user = await newUserWithSession(app)
    const full = await newAccount(app, user)
    await newProject(app, user, full)
    await fillProjects(user, full, PROJECTS_PER_ACCOUNT - 2)
    expect((await projectCreate(app, user.token, full)).outcome).toBe('created')
    expect(await projectCreate(app, user.token, full)).toEqual({
      outcome: 'limit_reached',
      ...NULL_PROJECT,
    })

    const busy = await accountRow(owner, user.id)
    const room = 3
    await fillProjects(user, busy, PROJECTS_PER_ACCOUNT - room)
    const outcomes = await parallel(room + 5, (client) =>
      projectCreate(client, user.token, busy).then((r) => r.outcome),
    )
    expect(outcomes.filter((o) => o === 'created')).toHaveLength(room)
    expect(outcomes.filter((o) => o === 'limit_reached')).toHaveLength(5)
    expect(await count('project where account_id = $1', [busy])).toBe(PROJECTS_PER_ACCOUNT)
  })

  it('every project of the account counts, archived ones and other owners too', async () => {
    const first = await newUserWithSession(app)
    const second = await newUserWithSession(app)
    const account = await newAccount(app, first)
    await addAccountMember(owner, account, second.id, 'owner')
    await fillProjects(first, account, PROJECTS_PER_ACCOUNT)
    expect((await projectCreate(app, second.token, account)).outcome).toBe('limit_reached')
    await owner.query(`update project set status = 'archived' where account_id = $1`, [account])
    expect((await projectCreate(app, first.token, account)).outcome).toBe('limit_reached')
  })

  it('an account already above the cap keeps every project and opens no new one', async () => {
    const user = await newUserWithSession(app)
    const account = await newAccount(app, user)
    const id = await newProject(app, user, account, { name: 'Eski Proje' })
    await fillProjects(user, account, PROJECTS_PER_ACCOUNT + 1)
    expect(await projectCreate(app, user.token, account, { id })).toMatchObject({
      outcome: 'replayed',
      project_id: id,
      name: 'Eski Proje',
    })
    expect(await myProjects(app, user.token)).toHaveLength(PROJECTS_PER_ACCOUNT + 2)
    expect(await projectAccess(app, user.token, id)).toHaveLength(1)
    expect((await projectCreate(app, user.token, account)).outcome).toBe('limit_reached')
    expect(await count('project where account_id = $1', [account])).toBe(PROJECTS_PER_ACCOUNT + 2)
  })

  it('QK010 for bad ids, names, codes and time zones; nothing written', async () => {
    const zone = await owner.query<{ est: boolean }>(
      `select exists (select 1 from pg_timezone_names where name = 'EST') as est`,
    )
    const estExists = zone.rows[0]?.est ?? false
    const sql = 'select * from app_project_create($1, $2, $3, $4, $5, $6)'
    const ok = (): unknown[] => [owner1.token, randomUUID(), account, 'Ad', null, 'Europe/Istanbul']
    const cases: readonly [string, number, unknown][] = [
      ['token 31 bytes', 0, key32().subarray(0, 31)],
      ['null token', 0, null],
      ['null project id', 1, null],
      ['null account id', 2, null],
      ['null name', 3, null],
      ['blank name', 3, '   '],
      ['121 letters', 3, 'ş'.repeat(121)],
      ['soft hyphen', 3, 'Ad\u00ADSoyad'],
      ['lower-case code', 4, 'fg-01'],
      ['21-character code', 4, 'A'.repeat(21)],
      ['leading hyphen', 4, '-FG01'],
      ['leading underscore', 4, '_FG01'],
      ['empty code', 4, ''],
      ['code with a space', 4, 'FG 01'],
      ['dotted capital I', 4, 'İ1'],
      ['null time zone', 5, null],
      ['UTC+3', 5, 'UTC+3'],
      ['lower-case zone', 5, 'europe/istanbul'],
      ['empty zone', 5, ''],
    ]
    const before = await count('project', [])
    for (const [label, index, value] of cases) {
      const args = ok()
      args[index] = value
      expect(await codeOf(app, sql, args), label).toBe(INVALID_ARGUMENT)
    }
    expect(await count('project', [])).toBe(before)
    // EST is accepted exactly when this server lists it in pg_timezone_names (PostgreSQL 18 here
    // does not: it is an abbreviation, not a zone name).
    const est = ok()
    est[5] = 'EST'
    expect(await codeOf(app, sql, est), 'EST').toBe(estExists ? 'ok' : INVALID_ARGUMENT)
    // Server-dependent names are refused even when pg_timezone_names lists them (decision 0011
    // §2): the posix/ and right/ trees and three names that are not real zones.
    for (const zone of [
      'posix/Europe/Istanbul',
      'posix/UTC',
      'right/Europe/Istanbul',
      'right/UTC',
      'localtime',
      'posixrules',
      'Factory',
    ]) {
      const args = ok()
      args[5] = zone
      expect(await codeOf(app, sql, args), zone).toBe(INVALID_ARGUMENT)
    }
    expect(await count('project', [])).toBe(before)
    for (const zone of ['UTC', 'GMT', 'Etc/UTC', 'Asia/Tokyo', 'America/Argentina/Buenos_Aires']) {
      const args = ok()
      args[5] = zone
      expect(await codeOf(app, sql, args), zone).toBe('ok')
    }
    for (const [label, code, timezone] of [
      ['20-character code', 'A'.repeat(20), 'UTC'],
      ['digits, _ and -', '0_A-9', 'Europe/Istanbul'],
      ['120 letters', null, 'America/New_York'],
    ] as const) {
      const args = ok()
      args[3] = label === '120 letters' ? 'ğ'.repeat(120) : label
      args[4] = code
      args[5] = timezone
      expect(await codeOf(app, sql, args), label).toBe('ok')
    }
  })
})

describe('the creation functions run only in READ COMMITTED (cap count under the lock)', () => {
  // The reviewer's reproduction: with room left under the cap, 40 parallel calls, each in its own
  // REPEATABLE READ (or SERIALIZABLE) transaction. The row lock is taken after the snapshot, so
  // every count read the old number and all 40 were created. Now every call raises and nothing
  // is written.
  const CALLS = 40

  for (const level of ['repeatable read', 'serializable']) {
    it(`app_account_create raises ${READ_COMMITTED_REQUIRED} in ${level}; nothing is created`, async () => {
      const user = await newUserWithSession(app)
      await fillAccounts(user, ACCOUNTS_PER_USER - 1)
      const outcomes = await parallel(CALLS, (client) =>
        atLevel(client, level, () => accountCreate(client, user.token)),
      )
      expect(outcomes).toEqual(Array.from({ length: CALLS }, () => READ_COMMITTED_REQUIRED))
      expect(await count('account where created_by = $1', [user.id])).toBe(ACCOUNTS_PER_USER - 1)
    })

    it(`app_project_create raises ${READ_COMMITTED_REQUIRED} in ${level}; nothing is created`, async () => {
      const user = await newUserWithSession(app)
      const full = await newAccount(app, user)
      await fillProjects(user, full, PROJECTS_PER_ACCOUNT - 2)
      const outcomes = await parallel(CALLS, (client) =>
        atLevel(client, level, () => projectCreate(client, user.token, full)),
      )
      expect(outcomes).toEqual(Array.from({ length: CALLS }, () => READ_COMMITTED_REQUIRED))
      expect(await count('project where account_id = $1', [full])).toBe(PROJECTS_PER_ACCOUNT - 2)
      expect(await count('project_member where account_id = $1', [full])).toBe(0)
    })
  }

  it('a session whose default level is REPEATABLE READ is refused too', async () => {
    const user = await newUserWithSession(app)
    const account = await newAccount(app, user)
    const client = await db.app()
    try {
      await client.query(
        'set session characteristics as transaction isolation level repeatable read',
      )
      for (const call of [
        () => accountCreate(client, user.token),
        () => projectCreate(client, user.token, account),
      ]) {
        const code = await call().then(
          () => 'ok',
          (error: unknown) => (error as { code?: string }).code,
        )
        expect(code).toBe(READ_COMMITTED_REQUIRED)
      }
    } finally {
      await client.end()
    }
  })

  it('the message names the requirement; READ COMMITTED, explicit or default, still works', async () => {
    const user = await newUserWithSession(app)
    const client = await db.app()
    try {
      await client.query('begin isolation level repeatable read')
      const message = await accountCreate(client, user.token).then(
        () => '',
        (error: unknown) => (error as { message?: string }).message ?? '',
      )
      await client.query('rollback')
      expect(message).toMatch(/read committed/i)
      const account = randomUUID()
      expect(
        await atLevel(client, 'read committed', () =>
          accountCreate(client, user.token, 'Hesap', account),
        ),
      ).toBe('created')
      expect(
        await atLevel(client, 'read committed', () => projectCreate(client, user.token, account)),
      ).toBe('created')
    } finally {
      await client.end()
    }
  })
})
