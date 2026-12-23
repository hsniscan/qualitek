// The project scope of a route that writes records (decision 0011 §4): it locks the project row FOR
// SHARE and only then reads who is asking and what the current definition is. On real connections:
// the change commits while the scope waits for its turn or its lock, or waits for the write. The
// scope runs as the application role; the owner only prepares, reads and makes the changes no
// function makes. Those lock the row alone, without the turn of the project (decision 0018): what
// the scope reads is right with the row lock by itself. The turn has its own tests in
// project-turn.test.ts.
import { sql } from 'kysely'
import type pg from 'pg'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { addAccountMember, newUserWithSession } from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import {
  beginScope,
  install,
  installLock,
  uninstallRoles,
  writeRecord,
  writeRevert,
} from './helpers/install.ts'
import type { InstallRows } from './helpers/install.ts'
import { setRoles } from './helpers/invitations.ts'
import { gate, lockScene, openLane } from './helpers/lock-paths.ts'
import type { Gate, Lane, LockScene } from './helpers/lock-paths.ts'
import { backendPid, newFirm, untilWaiting } from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import {
  memberDeactivate,
  memberId,
  memberRow,
  memberSet,
  personRemove,
} from './helpers/people-members.ts'
import { ROLES, newParty } from './helpers/people.ts'
import { createKysely } from '../src/kysely.ts'
import { runInProjectScope } from '../src/scope.ts'
import type { ProjectScope, ScopeRequest } from '../src/scope.ts'
import { createScratchDatabase, teardown, withClient } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let writer: Lane | undefined
let other: Lane | undefined

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  writer = await openLane(db)
  other = await openLane(db)
})

afterAll(async () => {
  await writer?.end()
  await other?.end()
  await teardown([app, owner], db)
})

const lane = (l: Lane | undefined): Lane => {
  if (l === undefined) throw new Error('lane not ready')
  return l
}

const request = (at: Firm, by: User): ScopeRequest => ({
  tokenHash: by.token,
  userId: by.id,
  projectId: at.projectId,
  mode: 'write',
  projectLock: 'share',
})

interface WriteOptions {
  /** Awaited after the work, with the transaction open. */
  readonly beforeEnd?: () => Promise<void>
  /** Called when the write was refused its turn and waits in memory. */
  readonly onBusy?: () => void
}

/** A route that writes one record: the scope it saw, or null when it was not let in. */
const write = async (
  at: Firm,
  by: User,
  l: Lane = lane(writer),
  { beforeEnd, onBusy }: WriteOptions = {},
): Promise<ProjectScope | null> => {
  const result = await runInProjectScope(
    l.kysely,
    request(at, by),
    async (_tx, scope) => {
      const definition = scope.locked?.definitionVersionId
      if (typeof definition === 'string') await writeRecord(l.client, by, at, definition)
      await beforeEnd?.()
      return scope
    },
    // Far longer than any test: what ends a wait here is the other transaction, never the clock.
    { limitMs: 60_000, ...(onBusy === undefined ? {} : { onBusy }) },
  )
  return result?.value ?? null
}

const records = async (at: Firm): Promise<number> => {
  const r = await owner.query('select 1 from record where project_id = $1', [at.projectId])
  return r.rowCount ?? 0
}

type Change = (client: pg.Client, s: LockScene) => Promise<unknown>

/**
 * The change is made and not committed; the write begins and waits for it; then it commits. Behind a
 * function of the application the write is refused its turn and waits in memory; behind the owner's
 * row lock it has the turn and waits for the row.
 */
async function writeBehind(
  s: LockScene,
  by: User,
  first: () => Promise<pg.Client>,
  change: Change,
  l: Lane = lane(writer),
): Promise<ProjectScope | null> {
  return withClient(first, async (changer) => {
    await changer.query('begin')
    await change(changer, s)
    let refused = false
    const waiting = write(s.at, by, l, {
      onBusy: () => {
        refused = true
      },
    })
    await untilWaiting(owner, l.pid, () => refused)
    await changer.query('commit')
    return waiting
  })
}

const lockRow = (client: pg.Client, s: LockScene): Promise<unknown> =>
  client.query('select 1 from project where id = $1 for no key update', [s.at.projectId])

describe('the change was there first: the scope waits and then reads it', () => {
  const GONE: readonly (readonly [string, 'app' | 'owner', Change])[] = [
    [
      'taken out of the project',
      'app',
      async (c, s) => {
        expect(await memberDeactivate(c, s.manager.token, s.at.projectId, s.member)).toBe(
          'deactivated',
        )
      },
    ],
    [
      'taken out of the company account',
      'app',
      async (c, s) => {
        expect(await personRemove(c, s.at.boss.token, s.at.accountId, s.person.id)).toMatchObject({
          outcome: 'removed',
        })
      },
    ],
    [
      'the session is ended',
      'owner',
      async (c, s) => {
        await lockRow(c, s)
        await c.query('update app_session set revoked_at = now() where user_id = $1', [s.person.id])
      },
    ],
    [
      'the company account is suspended',
      'owner',
      async (c, s) => {
        await lockRow(c, s)
        await c.query(`update account set status = 'suspended' where id = $1`, [s.at.accountId])
      },
    ],
  ]

  it.each(GONE)('%s: nothing runs, nothing is written', async (_name, who, change) => {
    const s = await lockScene(app, owner)
    // Control: the same person writes before.
    expect(await write(s.at, s.person)).not.toBeNull()
    expect(await writeBehind(s, s.person, db[who], change)).toBeNull()
    expect(await records(s.at)).toBe(1)
  })

  it('other roles and another party: the write goes on with what the person has now', async () => {
    const s = await lockScene(app, owner)
    const moved = await newParty(app, s.at, 'client')
    const before = await write(s.at, s.person)
    expect(before).toMatchObject({ roleKeys: ['viewer'], partyId: s.party })
    const after = await writeBehind(s, s.person, db.app, async (c) => {
      const { token } = s.manager
      expect(await memberSet(c, token, s.at.projectId, s.member, ['client_qc'], moved)).toBe(
        'updated',
      )
    })
    expect(after).toMatchObject({ roleKeys: ['client_qc'], partyId: moved, isMember: true })
  })

  it('an owner who was a member too: an owner still, a member no more', async () => {
    const s = await lockScene(app, owner)
    const { boss, projectId } = s.at
    const member = await memberId(owner, projectId, boss)
    expect(await write(s.at, boss)).toMatchObject({ accountRole: 'owner', isMember: true })
    const after = await writeBehind(s, boss, db.app, async (c) => {
      expect(await memberDeactivate(c, s.secondOwner.token, projectId, member)).toBe('deactivated')
    })
    expect(after).toMatchObject({ accountRole: 'owner', isMember: false, roleKeys: [] })
  })

  it('a member who becomes an owner: both', async () => {
    const s = await lockScene(app, owner)
    expect(await write(s.at, s.person)).toMatchObject({ accountRole: null, isMember: true })
    const after = await writeBehind(s, s.person, db.owner, async (c) => {
      // No path that makes an owner locks the project; the scope would not wait for one.
      await lockRow(c, s)
      await addAccountMember(c, s.at.accountId, s.person.id, 'owner')
    })
    expect(after).toMatchObject({ accountRole: 'owner', isMember: true, roleKeys: ['viewer'] })
  })

  it('in a database whose own isolation level is a higher one: just the same', async () => {
    const s = await lockScene(app, owner)
    const name = owner.escapeIdentifier(db.name)
    await owner.query(
      `alter database ${name} set default_transaction_isolation = 'repeatable read'`,
    )
    const strict = await openLane(db)
    await owner.query(`alter database ${name} reset default_transaction_isolation`)
    try {
      // Control: a transaction that does not say its level gets the higher one here.
      const plain = await strict.client.query<{ level: string }>(
        `select current_setting('transaction_isolation') as level`,
      )
      expect(plain.rows[0]?.level).toBe('repeatable read')
      const out = GONE[0]?.[2]
      if (out === undefined) throw new Error('no change')
      expect(await writeBehind(s, s.person, db.app, out, strict)).toBeNull()
      expect(await records(s.at)).toBe(0)
      const { tokenHash, userId, projectId } = request(s.at, s.at.boss)
      // one that reads takes everything from one moment (decision 0019 §7); one that writes must not
      for (const [mode, level] of [
        ['read', 'repeatable read'],
        ['write', 'read committed'],
      ] as const) {
        const result = await runInProjectScope(
          strict.kysely,
          { tokenHash, userId, projectId, mode },
          (tx) =>
            sql<{
              level: string
            }>`select current_setting('transaction_isolation') as level`.execute(tx),
        )
        expect(result?.value.rows[0]?.level, mode).toBe(level)
      }
    } finally {
      await strict.end()
    }
  })

  it('another version is current: the write gets that one', async () => {
    const s = await lockScene(app, owner)
    const scope = await writeBehind(s, s.person, db.owner, async (c) => {
      await lockRow(c, s)
      await setRoles(c, s.at, ROLES)
    })
    const now = await owner.query<{ id: string }>(
      'select current_definition_id as id from project where id = $1',
      [s.at.projectId],
    )
    expect(now.rows[0]?.id).not.toBe(s.rows.versionId)
    expect(scope).toMatchObject({
      hasDefinition: true,
      locked: { definitionVersionId: now.rows[0]?.id },
    })
  })

  it('the project is archived: the scope says so', async () => {
    const s = await lockScene(app, owner)
    const scope = await writeBehind(s, s.person, db.owner, (c) =>
      c.query(`update project set status = 'archived' where id = $1`, [s.at.projectId]),
    )
    expect(scope).toMatchObject({ projectStatus: 'archived' })
  })

  it('the installation is undone: no definition, and no record is left in the project', async () => {
    const at = await newFirm(app)
    const rows: InstallRows = await install(app, at.boss, at, { roles: ROLES })
    await withClient(db.app, async (reverter) => {
      await beginScope(reverter, at)
      expect(await installLock(reverter, at.boss.token, at.projectId)).toMatchObject({
        outcome: 'locked',
      })
      const refused = gate()
      const waiting = write(at, at.boss, lane(writer), { onBusy: refused.open })
      await refused.opened
      const revertId = await writeRevert(reverter, at.boss, at, rows)
      expect(await uninstallRoles(reverter, at.boss.token, at.projectId, revertId)).toMatchObject({
        outcome: 'cleared',
      })
      await reverter.query('commit')
      expect(await waiting).toMatchObject({
        hasDefinition: false,
        roleKeys: [],
        locked: { definitionVersionId: null },
      })
    })
    expect(await records(at)).toBe(0)
  })
})

/** A write that has done its work and keeps its transaction open. */
interface OpenWrite {
  readonly finish: () => Promise<ProjectScope | null>
}

/** What the open writes wait for; let go after every test, so a failed one keeps no connection. */
let holding: readonly Gate[] = []
afterEach(() => {
  for (const held of holding) held.open()
  holding = []
})

async function openWrite(at: Firm, by: User, l: Lane): Promise<OpenWrite> {
  const [worked, held] = [gate(), gate()]
  holding = [...holding, held]
  const result = write(at, by, l, {
    beforeEnd: () => {
      worked.open()
      return held.opened
    },
  })
  await Promise.race([worked.opened, result])
  return {
    finish: () => {
      held.open()
      return result
    },
  }
}

describe('the write was there first', () => {
  it('taking the person out waits for it and then ends the membership', async () => {
    const s = await lockScene(app, owner)
    const { at, person } = s
    await withClient(db.app, async (manager) => {
      const pid = await backendPid(manager)
      const open = await openWrite(at, person, lane(writer))
      const removal = memberDeactivate(manager, s.manager.token, at.projectId, s.member)
      await untilWaiting(owner, pid)
      expect(await open.finish()).toMatchObject({ isMember: true })
      expect(await removal).toBe('deactivated')
    })
    expect(await records(at)).toBe(1)
    expect(await write(at, person)).toBeNull()
  })

  it('a person whose writes overlap is taken out after those under way; the next write is refused', async () => {
    const s = await lockScene(app, owner)
    const { at, person } = s
    await withClient(db.app, async (manager) => {
      const pid = await backendPid(manager)
      const first = await openWrite(at, person, lane(writer))
      // A write does not wait for another write.
      const second = await openWrite(at, person, lane(other))
      const removal = memberDeactivate(manager, s.manager.token, at.projectId, s.member)
      await untilWaiting(owner, pid)
      expect(await first.finish()).not.toBeNull()
      // So the removal waits for the second one now: nobody is taken out under a write.
      await untilWaiting(owner, pid)
      expect((await memberRow(owner, at.projectId, person)).active).toBe(true)
      expect(await second.finish()).not.toBeNull()
      expect(await removal).toBe('deactivated')
    })
    expect(await records(at)).toBe(2)
    expect(await write(at, person)).toBeNull()
    expect(await records(at)).toBe(2)
  })

  // Before decision 0018 this write went past the removal, which then had to wait for it too: with
  // writes that never stop, nobody was ever taken out.
  it('a write that comes while a removal waits does not go past it: refused, and then the person is out', async () => {
    const s = await lockScene(app, owner)
    const { at, person } = s
    await withClient(db.app, async (manager) => {
      const pid = await backendPid(manager)
      const first = await openWrite(at, person, lane(writer))
      const removal = memberDeactivate(manager, s.manager.token, at.projectId, s.member)
      await untilWaiting(owner, pid)
      const refused = gate()
      const second = write(at, person, lane(other), { onBusy: refused.open })
      await refused.opened
      expect((await memberRow(owner, at.projectId, person)).active).toBe(true)
      expect(await first.finish()).not.toBeNull()
      expect(await removal).toBe('deactivated')
      expect(await second).toBeNull()
    })
    expect(await records(at)).toBe(1)
  })

  it('undoing the installation waits for it and then finds the record', async () => {
    const s = await lockScene(app, owner)
    const { at } = s
    await withClient(db.app, async (reverter) => {
      const pid = await backendPid(reverter)
      const open = await openWrite(at, at.boss, lane(writer))
      await beginScope(reverter, at)
      const lock = installLock(reverter, at.boss.token, at.projectId)
      await untilWaiting(owner, pid)
      await open.finish()
      expect(await lock).toMatchObject({ outcome: 'locked' })
      const seen = await reverter.query('select 1 from record where project_id = $1', [
        at.projectId,
      ])
      expect(seen.rowCount).toBe(1)
      await reverter.query('rollback')
    })
  })
})

describe('who does not lock and does not wait', () => {
  it('somebody who may not enter is refused before the lock', async () => {
    const s = await lockScene(app, owner)
    const stranger = await newUserWithSession(app)
    await withClient(db.owner, async (holder) => {
      await holder.query('begin')
      await holder.query('select pg_advisory_xact_lock(app_project_lock_key($1))', [s.at.projectId])
      await holder.query('select 1 from project where id = $1 for update', [s.at.projectId])
      // Answered while both are locked: a scope that waited would never come back.
      expect(await write(s.at, stranger)).toBeNull()
      await holder.query('rollback')
    })
  })

  it('a scope that does not ask for the lock says that it holds none', async () => {
    const s = await lockScene(app, owner)
    const { tokenHash, userId, projectId } = request(s.at, s.person)
    for (const mode of ['read', 'write'] as const) {
      const result = await runInProjectScope(
        lane(writer).kysely,
        { tokenHash, userId, projectId, mode },
        (_tx, scope) => Promise.resolve(scope),
      )
      expect(result?.value).toMatchObject({ hasDefinition: true })
      expect(result?.value).not.toHaveProperty('locked')
    }
  })

  it('a read scope cannot ask for it: refused before the database is touched', async () => {
    const s = await lockScene(app, owner)
    const connect = (): Promise<never> => Promise.reject(new Error('the database was touched'))
    const untouched = createKysely({ connect } as unknown as pg.Pool)
    await expect(
      runInProjectScope(untouched, { ...request(s.at, s.person), mode: 'read' }, () =>
        Promise.resolve(1),
      ),
    ).rejects.toThrow('a read scope cannot lock the project')
  })
})
