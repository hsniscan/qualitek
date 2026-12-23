// Who may install or undo packages and which rows that locks (decision 0012 §6). The three
// functions of 0009 and app_install_set_definition of 0018 share one two-pass check: decided first
// without a lock, then again under the account row (FOR SHARE) and, after it, the project row (FOR
// NO KEY UPDATE). Every race runs on two or more real connections.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  READ_COMMITTED_REQUIRED,
  addAccountMember,
  accountRow,
  addProjectMember,
  extraSession,
  newAccount,
  newProject,
  newUserWithSession,
  projectRow,
  setAccountStatus,
  setProjectStatus,
} from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import { INVALID_ARGUMENT, codeOf, key32 } from './helpers/auth.ts'
import {
  CALLS,
  beginScope,
  enterWriter,
  install,
  installLock,
  installRoles,
  members,
  revert,
  setDefinition,
  uninstallRoles,
  writeInstall,
  writeInstallRows,
  writeRecord,
  writeRevert,
} from './helpers/install.ts'
import type { InstallCall, LockResult, Place } from './helpers/install.ts'
import { addSecondOwner } from './helpers/membership.ts'
import { createScratchDatabase, teardown, withClient } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let u1: User
let u2: User
let a1: string

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  u1 = await newUserWithSession(app)
  u2 = await newUserWithSession(app)
  a1 = await newAccount(app, u1)
  await newAccount(app, u2)
})

afterAll(() => teardown([app, owner], db))

/** NOWAIT or lock_timeout found the row locked. */
const LOCK_NOT_AVAILABLE = '55P03'
const FUNCTIONS: [string, InstallCall][] = Object.entries(CALLS)

const place = async (user: User = u1, accountId: string = a1): Promise<Place> => ({
  accountId,
  projectId: await projectRow(owner, user.id, accountId),
})

/** 'ok', or the SQLSTATE and message the promise was rejected with. */
const failure = (promise: Promise<unknown>): Promise<{ code: string; message: string }> =>
  promise.then(
    () => ({ code: 'ok', message: '' }),
    (error: unknown) => error as { code: string; message: string },
  )

/** 'free' when another connection can take this lock on the row at once, else 'locked'. */
async function probe(table: 'account' | 'project', id: string, strength: string): Promise<string> {
  return withClient(db.owner, async (client) => {
    const sql = `select 1 from ${table} where id = $1 for ${strength} nowait`
    const code = await codeOf(client, sql, [id])
    if (code !== 'ok' && code !== LOCK_NOT_AVAILABLE) throw new Error(`probe: ${code}`)
    return code === 'ok' ? 'free' : 'locked'
  })
}

/** Both rows, asked with the strongest lock: any lock held on them shows. */
const locks = async (at: Place): Promise<readonly string[]> => [
  await probe('account', at.accountId, 'update'),
  await probe('project', at.projectId, 'update'),
]

/** Returns once the backend waits for a lock (never a fixed sleep); fails if it never does. */
async function untilWaiting(pid: number): Promise<void> {
  for (let i = 0; i < 200; i += 1) {
    const r = await owner.query<{ waiting: boolean }>(
      `select wait_event_type = 'Lock' as waiting from pg_stat_activity where pid = $1`,
      [pid],
    )
    if (r.rows[0]?.waiting === true) return
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  throw new Error('the statement never waited for a lock')
}

async function pidOf(client: pg.Client): Promise<number> {
  const r = await client.query<{ pid: number }>('select pg_backend_pid() as pid')
  return r.rows[0]?.pid ?? -1
}

type Pair = (one: pg.Client, two: pg.Client) => Promise<void>

/** Two connections, closed together: one may still wait for a lock the other holds. */
async function withPair(first: () => Promise<pg.Client>, body: Pair): Promise<void> {
  const [one, two] = await Promise.all([first(), db.app()])
  try {
    await body(one, two)
  } finally {
    await Promise.all([one.end(), two.end()])
  }
}

/** Two connections of the application role. */
const withTwo = (body: Pair): Promise<void> => withPair(db.app, body)

/** The first connection is the owner's: it changes what no application function changes yet. */
const withHolder = (body: Pair): Promise<void> => withPair(db.owner, body)

describe('who may call (the four functions alike)', () => {
  it.each(FUNCTIONS)('%s: every refusal, with nothing locked or changed', async (_name, call) => {
    const at = await place()
    const manager = await newUserWithSession(app)
    const member = await newUserWithSession(app)
    const projectMember = await newUserWithSession(app)
    await addAccountMember(owner, a1, manager.id, 'project_manager')
    await addAccountMember(owner, a1, member.id, 'member')
    await addProjectMember(owner, at.projectId, projectMember.id, ['sample_admin'])
    const before = await members(owner, at.projectId)
    const project = at.projectId
    const expired = await extraSession(owner, u1.id, { expiresIn: '-1 second' })
    const revoked = await extraSession(owner, u1.id, { revoked: true })
    const idle = await extraSession(owner, u1.id, { lastSeenAgo: '8 days' })
    await withClient(db.app, async (client) => {
      for (const [label, token, projectId, outcome] of [
        ['no session', key32(), project, 'not_authenticated'],
        ['expired session', expired, project, 'not_authenticated'],
        ['revoked session', revoked, project, 'not_authenticated'],
        ['idle session', idle, project, 'not_authenticated'],
        ['no such project', u1.token, randomUUID(), 'not_found'],
        ["another account's owner", u2.token, project, 'not_found'],
        ['a project member outside the account', projectMember.token, project, 'not_found'],
        ['account role project_manager', manager.token, project, 'forbidden'],
        ['account role member', member.token, project, 'forbidden'],
      ] as const) {
        await client.query('begin')
        const { outcome: answer, ...rest } = await call(client, token, projectId)
        expect(answer, label).toBe(outcome)
        // Nothing but the outcome is told.
        expect(
          Object.entries(rest).filter(([, value]) => value !== null),
          label,
        ).toEqual([])
        // Asked while the caller's transaction is still open.
        expect(await locks(at), label).toEqual(['free', 'free'])
        await client.query('rollback')
      }
    })
    expect(await members(owner, at.projectId)).toEqual(before)
  })

  it.each(FUNCTIONS)('%s: a refused caller waits for no lock', async (_name, call) => {
    const at = await place()
    const member = await newUserWithSession(app)
    await addAccountMember(owner, a1, member.id, 'member')
    await withHolder(async (holder, client) => {
      await holder.query('begin')
      await holder.query('select 1 from account where id = $1 for update', [a1])
      await holder.query('select 1 from project where id = $1 for update', [at.projectId])
      await client.query(`set lock_timeout = '500ms'`)
      expect((await call(client, member.token, at.projectId)).outcome).toBe('forbidden')
      expect((await call(client, u2.token, at.projectId)).outcome).toBe('not_found')
      // Control: the owner of the account does wait for them.
      const waited = await failure(call(client, u1.token, at.projectId))
      expect(waited.code).toBe(LOCK_NOT_AVAILABLE)
    })
  })

  it.each(FUNCTIONS)('%s: not_found in an account that is not active', async (_name, call) => {
    const user = await newUserWithSession(app)
    const account = await newAccount(app, user)
    const at = await place(user, account)
    for (const status of ['suspended', 'closed'] as const) {
      await setAccountStatus(owner, account, status)
      expect((await call(app, user.token, at.projectId)).outcome, status).toBe('not_found')
    }
  })
})

describe('app_project_install_lock', () => {
  it('returns the name, the status and the current definition; writes nothing', async () => {
    const projectId = await projectRow(owner, u1.id, a1, 'Kilitli Proje')
    const at = { accountId: a1, projectId }
    const facts = { outcome: 'locked', name: 'Kilitli Proje' }
    const before = await members(owner, projectId)
    expect(await installLock(app, u1.token, projectId)).toEqual({
      ...facts,
      status: 'active',
      current_definition_id: null,
    })
    expect(await members(owner, projectId)).toEqual(before)
    const { versionId } = await install(app, u1, at)
    // An archived project is locked too: the handler answers project_archived from the status.
    await setProjectStatus(owner, projectId, 'archived')
    expect(await installLock(app, u1.token, projectId)).toEqual({
      ...facts,
      status: 'archived',
      current_definition_id: versionId,
    })
  })

  it('holds the account FOR SHARE and the project FOR NO KEY UPDATE until the transaction ends', async () => {
    const at = await place()
    await withClient(db.app, async (client) => {
      await client.query('begin')
      expect((await installLock(client, u1.token, at.projectId)).outcome).toBe('locked')
      expect(await locks(at)).toEqual(['locked', 'locked'])
      expect([
        await probe('account', at.accountId, 'share'),
        await probe('account', at.accountId, 'no key update'),
        await probe('project', at.projectId, 'key share'),
        await probe('project', at.projectId, 'share'),
      ]).toEqual(['free', 'locked', 'free', 'locked'])
      await client.query('commit')
      expect(await locks(at)).toEqual(['free', 'free'])
    })
  })

  it('two projects of one account do not wait for each other', async () => {
    const [first, second] = [await place(), await place()]
    await withTwo(async (one, two) => {
      await two.query(`set lock_timeout = '500ms'`)
      await one.query('begin')
      expect((await installLock(one, u1.token, first.projectId)).outcome).toBe('locked')
      expect((await installLock(two, u1.token, second.projectId)).outcome).toBe('locked')
    })
  })
})

describe('the lock order: the account row first, then the project row', () => {
  it.each(FUNCTIONS)(
    '%s: while it waits for the account row it does not hold the project row',
    async (_name, call) => {
      const at = await place()
      await withHolder(async (holder, client) => {
        await holder.query('begin')
        await holder.query('select 1 from account where id = $1 for no key update', [a1])
        const pid = await pidOf(client)
        await client.query('begin')
        const waiting = call(client, u1.token, at.projectId)
        await untilWaiting(pid)
        expect(await probe('project', at.projectId, 'update')).toBe('free')
        // So a path that holds the account and then takes the project cannot deadlock with it.
        const projectRow = 'select 1 from project where id = $1 for no key update nowait'
        await holder.query(projectRow, [at.projectId])
        await holder.query('commit')
        await waiting
        expect(await locks(at)).toEqual(['locked', 'locked'])
      })
    },
  )

  const ROLE_TAKEN = `update account_member set account_role = 'member'
                       where account_id = $1 and user_id = $2`
  const ENDED = `update account_member set active = false, ended_at = now(), ended_by = $2
                  where account_id = $1 and user_id = $2`
  const SUSPENDED = `update account set status = 'suspended'
                      where id = $1 and created_by = $2`

  describe.each([
    ['the ownership is taken away', ROLE_TAKEN, 'forbidden'],
    ['the ownership is ended', ENDED, 'not_found'],
    ['the account is suspended', SUSPENDED, 'not_found'],
  ])('%s while the call waits', (_label, change, outcome) => {
    it.each(FUNCTIONS)(`%s answers ${outcome}`, async (_name, call) => {
      const user = await newUserWithSession(app)
      const account = await newAccount(app, user)
      // Another owner stays: nobody can take the last one's ownership (QK014, 0011).
      await addSecondOwner(app, owner, account)
      const at = await place(user, account)
      await withHolder(async (holder, client) => {
        await holder.query('begin')
        await holder.query('select 1 from account where id = $1 for no key update', [account])
        const pid = await pidOf(client)
        const waiting = call(client, user.token, at.projectId)
        // Without the account lock the call would answer at once, from the state before the change.
        await untilWaiting(pid)
        expect((await holder.query(change, [account, user.id])).rowCount).toBe(1)
        await holder.query('commit')
        expect((await waiting).outcome).toBe(outcome)
      })
    })
  })

  it.each([
    ['got a definition', 'current_definition_id = $2'],
    ['was archived', `status = 'archived', current_definition_id = nullif($2::uuid, $2::uuid)`],
  ])(
    'app_install_set_definition reads the project under its lock: one that %s meanwhile is refused',
    async (_label, change) => {
      const at = await place()
      const other = await owner.query<{ id: string }>(
        `insert into definition_version (account_id, project_id, version_no, schema_version,
                                         document, source, created_by)
         values ($1, $2, 1, '1', '{}', 'package_install', $3) returning id`,
        [at.accountId, at.projectId, u1.id],
      )
      await withHolder(async (holder, client) => {
        await holder.query('begin')
        await holder.query('select 1 from project where id = $1 for no key update', [at.projectId])
        const pid = await pidOf(client)
        // Without app_project_install_lock first, so the function's own lock is what it waits for.
        await beginScope(client, at)
        const { patchId } = await writeInstallRows(client, u1, at)
        const waiting = setDefinition(client, u1.token, at.projectId, patchId)
        await untilWaiting(pid)
        await holder.query(`update project set ${change} where id = $1`, [
          at.projectId,
          other.rows[0]?.id,
        ])
        await holder.query('commit')
        expect(await waiting).toBe('invalid_install')
      })
    },
  )

  it('after the call a path that changes a role or the status waits for the installation', async () => {
    const at = await place()
    await withHolder(async (changer, client) => {
      await client.query('begin')
      expect((await installLock(client, u1.token, at.projectId)).outcome).toBe('locked')
      await changer.query(`set lock_timeout = '300ms'`)
      for (const sql of [
        'select 1 from account where id = $1 for no key update',
        `update account set status = 'suspended' where id = $1`,
      ]) {
        expect(await codeOf(changer, sql, [a1]), sql).toBe(LOCK_NOT_AVAILABLE)
      }
    })
  })
})

describe('installation and revert race on the project row', () => {
  /** What a handler does up to its decision: scope and lock, transaction left open. */
  async function enter(client: pg.Client, at: Place): Promise<LockResult> {
    await beginScope(client, at)
    return installLock(client, u1.token, at.projectId)
  }

  /** `two` enters while `one` holds the lock; returns its answer once `one` has finished. */
  async function enterBehind(
    two: pg.Client,
    at: Place,
    finishOne: () => Promise<void>,
  ): Promise<LockResult> {
    const pid = await pidOf(two)
    const second = enter(two, at)
    await untilWaiting(pid)
    await finishOne()
    return second
  }

  it('two installations: the second waits and then sees the first one', async () => {
    const at = await place()
    await withTwo(async (one, two) => {
      expect((await enter(one, at)).current_definition_id).toBeNull()
      let versionId = ''
      const second = await enterBehind(two, at, async () => {
        const rows = await writeInstall(one, u1, at)
        versionId = rows.versionId
        const granted = await installRoles(one, u1.token, at.projectId, rows.patchId)
        expect(granted.outcome).toBe('granted')
        await one.query('commit')
      })
      expect(second).toMatchObject({ outcome: 'locked', current_definition_id: versionId })
    })
  })

  it('an installation rolled back leaves the second one free to install', async () => {
    const at = await place()
    await withTwo(async (one, two) => {
      await enter(one, at)
      const second = await enterBehind(two, at, async () => {
        await writeInstall(one, u1, at)
        await one.query('rollback')
      })
      expect(second).toMatchObject({ outcome: 'locked', current_definition_id: null })
    })
    expect((await install(app, u1, at)).roleKeys).toEqual(['sample_admin'])
  })

  it('an installation waits for a running revert, then finds the project empty and installs', async () => {
    const at = await place()
    const rows = await install(app, u1, at)
    await withTwo(async (one, two) => {
      await enter(one, at)
      const second = await enterBehind(two, at, async () => {
        const revertId = await writeRevert(one, u1, at, rows)
        expect(await uninstallRoles(one, u1.token, at.projectId, revertId)).toEqual({
          outcome: 'cleared',
          roles_cleared: 1,
        })
        await one.query('commit')
      })
      expect(second).toMatchObject({ outcome: 'locked', current_definition_id: null })
      const again = await writeInstall(two, u1, at)
      expect(await installRoles(two, u1.token, at.projectId, again.patchId)).toEqual({
        outcome: 'granted',
        role_keys: ['sample_admin'],
      })
      await two.query('commit')
    })
    const versions = await owner.query<{ version_no: number }>(
      'select version_no from definition_version where project_id = $1 order by version_no',
      [at.projectId],
    )
    expect(versions.rows.map((r) => r.version_no)).toEqual([1, 2])
  })

  it('two reverts: the second waits and then finds no current definition', async () => {
    const at = await place()
    const rows = await install(app, u1, at)
    await withTwo(async (one, two) => {
      expect((await enter(one, at)).current_definition_id).toBe(rows.versionId)
      const second = await enterBehind(two, at, async () => {
        const revertId = await writeRevert(one, u1, at, rows)
        await uninstallRoles(one, u1.token, at.projectId, revertId)
        await one.query('commit')
      })
      expect(second).toMatchObject({ outcome: 'locked', current_definition_id: null })
    })
    // A handler that ignored that answer would still end in the unique index: undone once.
    expect((await failure(revert(app, u1, at, rows))).code).toBe('23505')
  })
})

describe('a revert against a path that writes to a project table (decision 0011 §4)', () => {
  const enterRevert = async (client: pg.Client, at: Place): Promise<LockResult> => {
    await beginScope(client, at)
    return installLock(client, u1.token, at.projectId)
  }
  /** The first question of the revert guard: does the project hold a record? */
  const hasRecord = async (client: pg.ClientBase, at: Place): Promise<boolean> =>
    (await client.query('select 1 from record where project_id = $1', [at.projectId])).rowCount !==
    0

  it('the revert waits for an open write and then sees the record', async () => {
    const at = await place()
    const { versionId } = await install(app, u1, at)
    await withTwo(async (writer, reverter) => {
      const definition = await enterWriter(writer, at)
      expect(definition).toBe(versionId)
      await writeRecord(writer, u1, at, versionId)
      const pid = await pidOf(reverter)
      const lock = enterRevert(reverter, at)
      await untilWaiting(pid)
      await writer.query('commit')
      expect(await lock).toMatchObject({ outcome: 'locked', current_definition_id: versionId })
      // So the handler answers install_in_use instead of leaving a record without a definition.
      expect(await hasRecord(reverter, at)).toBe(true)
    })
  })

  it('a write waits for a running revert, then reads no definition and writes nothing', async () => {
    const at = await place()
    const rows = await install(app, u1, at)
    await withTwo(async (reverter, writer) => {
      expect((await enterRevert(reverter, at)).outcome).toBe('locked')
      expect(await hasRecord(reverter, at)).toBe(false)
      const pid = await pidOf(writer)
      const definition = enterWriter(writer, at)
      await untilWaiting(pid)
      const revertId = await writeRevert(reverter, u1, at, rows)
      const cleared = await uninstallRoles(reverter, u1.token, at.projectId, revertId)
      expect(cleared.outcome).toBe('cleared')
      await reverter.query('commit')
      expect(await definition).toBeNull()
    })
    expect(await hasRecord(owner, at)).toBe(false)
  })

  it('writers do not wait for each other', async () => {
    const at = await place()
    const { versionId } = await install(app, u1, at)
    await withTwo(async (one, two) => {
      await two.query(`set lock_timeout = '500ms'`)
      for (const client of [one, two]) {
        expect(await enterWriter(client, at)).toBe(versionId)
        await writeRecord(client, u1, at, versionId)
      }
      await one.query('commit')
      await two.query('commit')
    })
  })

  it('a writer, a revert and a new project of the same account queue up without a deadlock', async () => {
    // Made by the owner: u1 already has the one account a person can create.
    const account = await accountRow(owner, u1.id)
    const at = await place(u1, account)
    const { versionId } = await install(app, u1, at)
    await withTwo(async (writer, reverter) => {
      await withClient(db.app, async (opener) => {
        await enterWriter(writer, at)
        const reverterPid = await pidOf(reverter)
        const openerPid = await pidOf(opener)
        // The revert holds the account row and waits for the writer's project row; the new project
        // waits for the account row. The writer takes no account row, so nothing waits in a circle.
        const lock = enterRevert(reverter, at)
        await untilWaiting(reverterPid)
        const opened = newProject(opener, u1, account)
        await untilWaiting(openerPid)
        await writeRecord(writer, u1, at, versionId)
        await writer.query('commit')
        expect((await lock).outcome).toBe('locked')
        await reverter.query('rollback')
        expect(await opened).toMatch(/^[0-9a-f-]{36}$/)
      })
    })
  })
})

describe('arguments and isolation level', () => {
  it('QK010 names the argument, never its value, for the four functions', async () => {
    const { projectId } = await place()
    const bad = Buffer.from('kisa')
    const patchId = randomUUID()
    for (const [call, argument] of [
      [() => installLock(app, null, projectId), 'p_token_hash'],
      [() => installLock(app, bad, projectId), 'p_token_hash'],
      [() => installLock(app, u1.token, null), 'p_project_id'],
      [() => installRoles(app, null, projectId, patchId), 'p_token_hash'],
      [() => installRoles(app, bad, projectId, patchId), 'p_token_hash'],
      [() => installRoles(app, u1.token, null, patchId), 'p_project_id'],
      [() => installRoles(app, u1.token, projectId, null), 'p_install_patch_id'],
      [() => setDefinition(app, null, projectId, patchId), 'p_token_hash'],
      [() => setDefinition(app, bad, projectId, patchId), 'p_token_hash'],
      [() => setDefinition(app, u1.token, null, patchId), 'p_project_id'],
      [() => setDefinition(app, u1.token, projectId, null), 'p_patch_id'],
      [() => uninstallRoles(app, null, projectId, patchId), 'p_token_hash'],
      [() => uninstallRoles(app, bad, projectId, patchId), 'p_token_hash'],
      [() => uninstallRoles(app, u1.token, null, patchId), 'p_project_id'],
      [() => uninstallRoles(app, u1.token, projectId, null), 'p_revert_patch_id'],
    ] as const) {
      const error = await failure(call())
      expect(error.code, argument).toBe(INVALID_ARGUMENT)
      expect(error.message).toMatch(new RegExp(`^(app|auth): invalid argument ${argument}$`))
    }
  })

  it.each(FUNCTIONS)('%s: QK012 outside READ COMMITTED', async (_name, call) => {
    const { projectId } = await place()
    await withClient(db.app, async (client) => {
      for (const level of ['repeatable read', 'serializable']) {
        await client.query(`begin isolation level ${level}`)
        const error = await failure(call(client, u1.token, projectId))
        expect(error.code, level).toBe(READ_COMMITTED_REQUIRED)
        expect(error.message, level).toMatch(/read committed/)
        await client.query('rollback')
      }
      // Control: the same call runs in READ COMMITTED.
      await client.query('begin isolation level read committed')
      expect(await failure(call(client, u1.token, projectId))).toMatchObject({ code: 'ok' })
      await client.query('rollback')
    })
  })
})
