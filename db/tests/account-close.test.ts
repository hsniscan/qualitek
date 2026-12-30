// Closing a company account and opening it again (0039_account_close.sql, decision 0026 §6, S-2a).
// The same things at the same moment as others: account-close-races.test.ts.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  READ_COMMITTED_REQUIRED,
  accountClose,
  accountCreate,
  accountReopen,
  accountRow,
  addAccountMember,
  addProjectMember,
  canCreateAccount,
  closedAgo,
  demoOpen,
  deletedAgo,
  myAccounts,
  myClosedAccounts,
  myDeletedProjects,
  newAccount,
  newDemo,
  newProject,
  newUserWithSession,
  projectCreate,
  projectDelete,
  projectRestore,
  setAccountStatus,
  setProjectStatus,
} from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import { key32 } from './helpers/auth.ts'
import { addSecondOwner, ownerAdd, ownerRemove } from './helpers/membership.ts'
import { personRemove } from './helpers/people-members.ts'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

const HOURS_720 = 720 * 3600 * 1000
/** How many accounts of one person may have been closed within the last 720 hours. */
const CLOSED_WAITING = 5
const NAME = 'Deneme İnşaat'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
})
afterAll(() => teardown([app, owner], db))

interface Place {
  readonly boss: User
  readonly id: string
}
/** Somebody with an account they created and no project in it. */
async function empty(): Promise<Place> {
  const boss = await newUserWithSession(app)
  return { boss, id: await newAccount(app, boss, NAME) }
}
const close = (by: User, id: string, name = NAME): Promise<string> =>
  accountClose(app, by.token, id, name).then((r) => r.outcome)
const reopen = (by: User, id: string): Promise<string> =>
  accountReopen(app, by.token, id).then((r) => r.outcome)

/** Everything about the account itself: its row, its members and what was written about them. */
async function rows(id: string): Promise<unknown> {
  const r = await owner.query<{ all: unknown }>(
    `select jsonb_build_object(
       'account', (select to_jsonb(a) from account as a where a.id = $1),
       'members', (select jsonb_agg(to_jsonb(m) order by m.id) from account_member as m
                    where m.account_id = $1),
       'events', (select jsonb_agg(to_jsonb(e) order by e.seq) from account_member_event as e
                   where e.account_id = $1),
       'projects', (select jsonb_agg(to_jsonb(p) order by p.id) from project as p
                     where p.account_id = $1)) as all`,
    [id],
  )
  return r.rows[0]?.all
}
const statusOf = async (id: string): Promise<unknown> =>
  (
    await owner.query(
      `select status, closed_at is not null as at, closed_by as by from account where id = $1`,
      [id],
    )
  ).rows[0]

describe('app_account_close', () => {
  it('takes the account out of every list; only its owners see it, among the closed ones', async () => {
    const { boss, id } = await empty()
    const second = await addSecondOwner(app, owner, id)
    const member = await newUserWithSession(app)
    await addAccountMember(owner, id, member.id, 'member')
    const before = Date.now()
    const done = await accountClose(app, second.token, id, NAME)
    expect(done).toMatchObject({ outcome: 'closed', changed: true })
    expect(Math.abs((done.reopen_until?.getTime() ?? 0) - before - HOURS_720)).toBeLessThan(60_000)
    expect(await statusOf(id)).toEqual({ status: 'closed', at: true, by: second.id })
    for (const person of [boss, second, member]) {
      expect(await myAccounts(app, person.token)).toEqual([])
    }
    for (const person of [boss, second]) {
      expect(await myClosedAccounts(app, person.token)).toEqual([
        { account_id: id, name: NAME, reopen_until: done.reopen_until },
      ])
    }
    expect(await myClosedAccounts(app, member.token)).toEqual([])
  })

  it('asked again it answers the same and writes nothing', async () => {
    const { boss, id } = await empty()
    const second = await addSecondOwner(app, owner, id)
    const first = await accountClose(app, boss.token, id, NAME)
    const before = await rows(id)
    expect(await accountClose(app, second.token, id, NAME)).toEqual({ ...first, changed: false })
    expect(await rows(id)).toEqual(before)
  })

  it('the name as it is read on the page, and no other', async () => {
    const boss = await newUserWithSession(app)
    const id = await newAccount(app, boss, 'Çelik  Yapı\u00a0A.Ş.')
    for (const name of ['', 'çelik yapı a.ş.', 'Çelik Yapı', 'Çelik Yapı A.Ş. 2']) {
      expect(await accountClose(app, boss.token, id, name), name).toEqual({
        outcome: 'name_mismatch',
        reopen_until: null,
        changed: null,
      })
    }
    expect(await close(boss, id, ' Çelik Yapı A.Ş. '.normalize('NFD'))).toBe('closed')
  })

  it.each<[string, (at: Place) => Promise<string>]>([
    ['an open project', ({ boss, id }) => newProject(app, boss, id)],
    [
      'an archived project',
      async ({ boss, id }) => {
        const project = await newProject(app, boss, id)
        await setProjectStatus(owner, project, 'archived')
        return project
      },
    ],
    ['the demo project', ({ boss, id }) => newDemo(app, boss, id)],
  ])('projects_left with %s; a deleted one is no hindrance', async (_what, make) => {
    const at = await empty()
    const project = await make(at)
    const before = await rows(at.id)
    expect(await close(at.boss, at.id)).toBe('projects_left')
    expect(await rows(at.id)).toEqual(before)
    await deletedAgo(owner, project, '1 minute')
    expect(await close(at.boss, at.id)).toBe('closed')
  })

  it('only for an owner: forbidden, not_found and not_authenticated, whatever the name', async () => {
    const { id, boss } = await empty()
    const [member, stranger, former] = [
      await newUserWithSession(app),
      await newUserWithSession(app),
      await addSecondOwner(app, owner, id),
    ]
    await addAccountMember(owner, id, member.id, 'project_manager')
    await ownerRemove(app, boss.token, id, former.id)
    for (const call of [close, (by: User, at: string) => reopen(by, at)]) {
      expect(await call(member, id)).toBe('forbidden')
      expect(await call(stranger, id)).toBe('not_found')
      expect(await call(former, id)).toBe('not_found')
      expect(await call(boss, randomUUID())).toBe('not_found')
      expect(await call({ ...boss, token: key32() }, id)).toBe('not_authenticated')
    }
    expect(await statusOf(id)).toEqual({ status: 'active', at: false, by: null })
    expect(await myClosedAccounts(app, key32())).toEqual([])
  })

  it.each(['suspended', 'closed'] as const)(
    'an account we made %s ourselves is neither closed, opened nor shown by its owner',
    async (status) => {
      const { id, boss } = await empty()
      await setAccountStatus(owner, id, status)
      const before = await rows(id)
      expect(await close(boss, id)).toBe('account_inactive')
      expect(await reopen(boss, id)).toBe('account_inactive')
      expect(await myClosedAccounts(app, boss.token)).toEqual([])
      expect(await rows(id)).toEqual(before)
    },
  )

  it('nothing is written in a closed account by any of its functions', async () => {
    const { id, boss } = await empty()
    const [second, worker] = [await addSecondOwner(app, owner, id), await newUserWithSession(app)]
    const project = await newProject(app, boss, id)
    await addProjectMember(owner, project, worker.id)
    await projectDelete(app, boss.token, id, project)
    expect(await close(boss, id)).toBe('closed')
    const before = await rows(id)
    const { token } = boss
    expect((await ownerAdd(app, token, id, worker.id)).outcome).toBe('account_inactive')
    expect((await ownerRemove(app, token, id, second.id)).outcome).toBe('account_inactive')
    expect((await personRemove(app, token, id, worker.id)).outcome).toBe('account_inactive')
    expect((await projectCreate(app, token, id)).outcome).toBe('not_found')
    expect((await projectDelete(app, token, id, project)).outcome).toBe('account_inactive')
    expect((await projectRestore(app, token, id, project)).outcome).toBe('account_inactive')
    expect((await demoOpen(app, token, id)).outcome).toBe('account_inactive')
    expect(await rows(id)).toEqual(before)
    // Told about still, and not opened from there.
    expect(await myDeletedProjects(app, token)).toMatchObject([
      { project_id: project, can_restore: false },
    ])
  })
})

describe('app_account_reopen', () => {
  it('brings the account back as it was; deleted projects stay deleted, and may be opened', async () => {
    const { id, boss } = await empty()
    const second = await addSecondOwner(app, owner, id)
    const project = await newProject(app, boss, id)
    await projectDelete(app, boss.token, id, project)
    const before = await rows(id)
    expect(await close(boss, id)).toBe('closed')
    expect(await accountReopen(app, second.token, id)).toEqual({
      outcome: 'reopened',
      changed: true,
    })
    expect(await rows(id)).toEqual(before)
    expect(await accountReopen(app, boss.token, id)).toEqual({
      outcome: 'reopened',
      changed: false,
    })
    expect(await myClosedAccounts(app, boss.token)).toEqual([])
    expect(await myAccounts(app, boss.token)).toMatchObject([{ account_id: id, status: 'active' }])
    expect((await projectRestore(app, boss.token, id, project)).outcome).toBe('restored')
  })

  it('until 720 hours are over', async () => {
    const [late, inTime] = [await empty(), await empty()]
    await closedAgo(owner, late.id, '720 hours')
    await closedAgo(owner, inTime.id, '719 hours 59 minutes')
    expect(await myClosedAccounts(app, late.boss.token)).toEqual([])
    expect(await reopen(late.boss, late.id)).toBe('expired')
    expect(await statusOf(late.id)).toMatchObject({ status: 'closed', at: true })
    expect(await myClosedAccounts(app, inTime.boss.token)).toHaveLength(1)
    expect(await reopen(inTime.boss, inTime.id)).toBe('reopened')
  })

  it('not while who created it is full: told apart, themselves or somebody else', async () => {
    const { id, boss } = await empty()
    const second = await addSecondOwner(app, owner, id)
    await close(boss, id)
    // The second owner's own accounts are in nobody else's cap.
    await newAccount(app, second)
    const next = await newAccount(app, boss, 'Yeni Firma')
    expect(await reopen(boss, id)).toBe('limit_reached')
    expect(await reopen(second, id)).toBe('creator_limit_reached')
    expect(await statusOf(id)).toMatchObject({ status: 'closed' })
    expect(await close(boss, next, 'Yeni Firma')).toBe('closed')
    expect(await reopen(second, id)).toBe('reopened')
    expect(await reopen(boss, next)).toBe('limit_reached')
  })

  it('an account nobody created is in no cap', async () => {
    const { id, boss } = await empty()
    await close(boss, id)
    await newAccount(app, boss, 'Yeni Firma')
    await owner.query('update account set created_by = null where id = $1', [id])
    expect(await reopen(boss, id)).toBe('reopened')
  })
})

describe('creating an account', () => {
  it('a closed one leaves room; its id is a conflict, that of an open one still replays', async () => {
    const { id, boss } = await empty()
    expect(await canCreateAccount(app, boss.token)).toBe(false)
    expect((await accountCreate(app, boss.token, NAME, id)).outcome).toBe('replayed')
    await close(boss, id)
    expect(await canCreateAccount(app, boss.token)).toBe(true)
    expect(await accountCreate(app, boss.token, NAME, id)).toMatchObject({
      outcome: 'conflict',
      name: null,
      status: null,
    })
    expect((await accountCreate(app, boss.token)).outcome).toBe('created')
  })

  it('closed_full after five within 720 hours; those of before do not count', async () => {
    const boss = await newUserWithSession(app)
    const ids: string[] = []
    for (let i = 0; i < CLOSED_WAITING; i += 1) ids.push(await accountRow(owner, boss.id))
    for (const id of ids) await closedAgo(owner, id, '719 hours')
    // The page hears why from the refusal: a false would be read as the cap.
    expect(await canCreateAccount(app, boss.token)).toBe(true)
    expect((await accountCreate(app, boss.token)).outcome).toBe('closed_full')
    await closedAgo(owner, ids[0] ?? '', '720 hours')
    expect(await canCreateAccount(app, boss.token)).toBe(true)
    expect((await accountCreate(app, boss.token)).outcome).toBe('created')
  })

  it('closed_full is about who created them, not about who closed them', async () => {
    const boss = await newUserWithSession(app)
    const closer = await newUserWithSession(app)
    for (let i = 0; i < CLOSED_WAITING; i += 1) {
      const id = await accountRow(owner, boss.id)
      await closedAgo(owner, id, '1 hour')
      await owner.query('update account set closed_by = $2 where id = $1', [id, closer.id])
    }
    expect((await accountCreate(app, closer.token)).outcome).toBe('created')
    expect((await accountCreate(app, boss.token)).outcome).toBe('closed_full')
  })
})

describe('the rules at the top of 0008', () => {
  it('QK010 for what is missing, QK012 outside READ COMMITTED', async () => {
    const { id, boss } = await empty()
    const { token } = boss
    for (const call of [
      () => accountClose(app, token, id, null),
      () => accountClose(app, token, null),
      () => accountClose(app, null, id),
      () => accountReopen(app, token, null),
      () => accountReopen(app, null, id),
      () => myClosedAccounts(app, null),
    ]) {
      await expect(call()).rejects.toMatchObject({ code: 'QK010' })
    }
    for (const call of [() => accountClose(app, token, id), () => accountReopen(app, token, id)]) {
      await app.query('begin isolation level repeatable read')
      await expect(call()).rejects.toMatchObject({ code: READ_COMMITTED_REQUIRED })
      await app.query('rollback')
    }
  })

  it('the application cannot write the columns, and the owner cannot write half of them', async () => {
    const { id, boss } = await empty()
    for (const column of ['closed_at = now()', 'closed_by = null', `status = 'closed'`]) {
      await expect(
        app.query(`update account set ${column} where id = $1`, [id]),
      ).rejects.toMatchObject({ code: '42501' })
    }
    for (const half of [
      `status = 'closed', closed_at = now()`,
      `status = 'closed', closed_by = '${boss.id}'`,
      `closed_at = now(), closed_by = '${boss.id}'`,
    ]) {
      await expect(
        owner.query(`update account set ${half} where id = $1`, [id]),
      ).rejects.toMatchObject({ code: '23514', constraint: 'account_closed_check' })
    }
  })
})
