// Deleting a project and opening it again at the same moment as something else (decision 0026 §2), on
// two real connections and in both orders: what came first is waited for, what came second asks again
// under its lock. Nothing is written into a deleted project and no cap is passed. That no two of the
// paths lock each other out, and what each one locks, is in scope-deadlocks.test.ts.
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  PROJECTS_PER_ACCOUNT,
  deletedAgo,
  newProject,
  projectCreate,
  projectDelete,
  projectRestore,
  projectRow,
} from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import {
  installLock,
  installRoles,
  setDefinition,
  writeInstallRows,
  writeRecord,
} from './helpers/install.ts'
import { invitationAccept, membership, registered, sent } from './helpers/invitations.ts'
import type { Sent } from './helpers/invitations.ts'
import { gate, openLane } from './helpers/lock-paths.ts'
import type { Gate, Lane } from './helpers/lock-paths.ts'
import { addSecondOwner, newFirm, untilWaiting } from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import { ROLES, installedFirm, memberOf, newParty, partyAdd } from './helpers/people.ts'
import { memberRow, personRemove } from './helpers/people-members.ts'
import { runInProjectScope } from '../src/scope.ts'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
/** One for the deletion, one for whatever runs beside it. */
let lanes: readonly [Lane, Lane]

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  lanes = [await openLane(db), await openLane(db)]
})

afterAll(async () => {
  for (const lane of lanes) await lane.end()
  await teardown([app, owner], db)
})

/** Runs in one transaction of the lane and stays open at the gate, once its work is done. */
type Act = (lane: Lane, hold: () => Promise<void>) => Promise<unknown>

const call =
  (work: (client: pg.ClientBase) => Promise<unknown>): Act =>
  (lane, hold) =>
    lane.kysely.transaction().execute(async () => {
      const answer = await work(lane.client)
      await hold()
      return answer
    })

/** Inside the scope of the project, as a route of it; 'no access' when none opens. */
const inScope =
  (
    at: Firm,
    lock: { readonly projectLock?: 'share' },
    work: (client: pg.ClientBase, definition: string | null) => Promise<unknown>,
  ): Act =>
  async (lane, hold) => {
    const { token, id } = at.boss
    const request = {
      tokenHash: token,
      userId: id,
      projectId: at.projectId,
      mode: 'write',
    } as const
    const done = await runInProjectScope(
      lane.kysely,
      { ...request, ...lock },
      async (_tx, scope) => {
        const answer = await work(lane.client, scope.locked?.definitionVersionId ?? null)
        await hold()
        return answer
      },
      { limitMs: 60_000, queueAfterMs: 0 },
    )
    return done === null ? 'no access' : done.value
  }

const nothing = (): Promise<void> => Promise.resolve()

/** `first` has done its work and is open; `second` waits for a lock it holds; then `first` ends. */
async function race(first: Act, second: Act): Promise<readonly [unknown, unknown]> {
  const [one, two] = lanes
  const [ready, end]: readonly [Gate, Gate] = [gate(), gate()]
  const before = first(one, async () => {
    ready.open()
    await end.opened
  })
  try {
    // Also ends when `first` fails before it is ready.
    await Promise.race([ready.opened, before])
    const after = second(two, nothing)
    try {
      await untilWaiting(owner, two.pid)
    } finally {
      end.open()
    }
    return [await before, await after]
  } finally {
    end.open()
  }
}

const deleting = (at: Firm, by: User = at.boss): Act =>
  call((c) => projectDelete(c, by.token, at.accountId, at.projectId).then((r) => r.outcome))
const reopening = (at: Firm): Act =>
  call((c) => projectRestore(c, at.boss.token, at.accountId, at.projectId).then((r) => r.outcome))
const creating = (at: Firm, code: string | null = null): Act =>
  call((c) => projectCreate(c, at.boss.token, at.accountId, { code }).then((r) => r.outcome))

/** Every row of the project, by table: a deletion must leave them all as they are. */
const TABLES = [
  'operation',
  'record',
  'party',
  'project_member',
  'invitation',
  'definition_version',
]
async function rowsOf(projectId: string): Promise<Readonly<Record<string, number>>> {
  const found: Record<string, number> = {}
  for (const table of TABLES) {
    const r = await owner.query<{ n: number }>(
      `select count(*)::int as n from ${table} where project_id = $1`,
      [projectId],
    )
    found[table] = r.rows[0]?.n ?? -1
  }
  return found
}
const isDeleted = async (projectId: string): Promise<boolean> => {
  const r = await owner.query<{ gone: boolean }>(
    'select deleted_at is not null as gone from project where id = $1',
    [projectId],
  )
  return r.rows[0]?.gone === true
}
async function openProjects(accountId: string): Promise<number> {
  const r = await owner.query<{ n: number }>(
    'select count(*)::int as n from project where account_id = $1 and deleted_at is null',
    [accountId],
  )
  return r.rows[0]?.n ?? -1
}

/** What writes into a project: how, what it answers when it is first, and when the deletion is. */
interface Writer {
  readonly at: Firm
  readonly act: Act
  readonly done: unknown
  readonly refused: unknown
}

const WRITERS: Readonly<Record<string, () => Promise<Writer>>> = {
  'a record is written': async () => {
    const at = await installedFirm(app)
    const act = inScope(at, { projectLock: 'share' }, async (c, definition) => {
      if (definition === null) return 'no definition'
      await writeRecord(c, at.boss, at, definition)
      return 'written'
    })
    return { at, act, done: 'written', refused: 'no access' }
  },
  'a party is added': async () => {
    const at = await installedFirm(app)
    const act = inScope(at, {}, (c) =>
      partyAdd(c, at.boss.token, at.projectId, { name: 'Yeni Taraf' }),
    )
    return { at, act, done: 'created', refused: 'not_found' }
  },
  'packages are installed': async () => {
    const at = await newFirm(app)
    const act = inScope(at, {}, async (c) => {
      const lock = await installLock(c, at.boss.token, at.projectId)
      if (lock.outcome !== 'locked') return lock.outcome
      const { patchId } = await writeInstallRows(c, at.boss, at, {
        schema_version: 1,
        roles: ROLES,
      })
      const set = await setDefinition(c, at.boss.token, at.projectId, patchId)
      await installRoles(c, at.boss.token, at.projectId, patchId)
      return set
    })
    return { at, act, done: 'activated', refused: 'not_found' }
  },
}

describe.each(Object.entries(WRITERS))('%s', (_what, make) => {
  it('first: the deletion waits for it and keeps what it wrote', async () => {
    const { at, act, done } = await make()
    const before = await rowsOf(at.projectId)
    expect(await race(act, deleting(at))).toEqual([done, 'deleted'])
    expect(await rowsOf(at.projectId)).not.toEqual(before)
    expect(await isDeleted(at.projectId)).toBe(true)
  })

  it('second: it waits for the deletion and writes nothing', async () => {
    const { at, act, refused } = await make()
    const before = await rowsOf(at.projectId)
    expect(await race(deleting(at), act)).toEqual(['deleted', refused])
    expect(await rowsOf(at.projectId)).toEqual(before)
  })
})

describe('an invitation is accepted', () => {
  async function scene(): Promise<{ at: Firm; toAccept: Sent; guest: User; accepting: Act }> {
    const at = await installedFirm(app)
    const toAccept = await sent(owner, at, { partyId: await newParty(app, at, 'client') })
    const guest = await registered(app, toAccept.email)
    const accepting = call((c) =>
      invitationAccept(c, guest.token, toAccept.h1).then((r) => [r.outcome, r.project_id]),
    )
    return { at, toAccept, guest, accepting }
  }

  it('first: the person is a member of a deleted project', async () => {
    const { at, guest, accepting } = await scene()
    expect(await race(accepting, deleting(at))).toEqual([['accepted', at.projectId], 'deleted'])
    expect(await membership(owner, at, guest)).toMatchObject({ active: true })
  })

  it('second: unavailable, nobody becomes a member, and it works once the project is back', async () => {
    const { at, toAccept, guest, accepting } = await scene()
    const before = await rowsOf(at.projectId)
    expect(await race(deleting(at), accepting)).toEqual(['deleted', ['unavailable', null]])
    expect(await rowsOf(at.projectId)).toEqual(before)
    await projectRestore(app, at.boss.token, at.accountId, at.projectId)
    expect((await invitationAccept(app, guest.token, toAccept.h1)).outcome).toBe('accepted')
  })
})

describe('a person is taken out of the account', () => {
  const removing = (at: Firm, person: User): Act =>
    call((c) =>
      personRemove(c, at.boss.token, at.accountId, person.id).then((r) => [r.outcome, r.projects]),
    )

  it.each(['first', 'second'])('%s: out of the deleted project too', async (order) => {
    const at = await installedFirm(app)
    const person = await memberOf(app, owner, at, { roles: ['viewer'] })
    const [remove, take] = [deleting(at), removing(at, person)]
    const answers = await (order === 'first' ? race(take, remove) : race(remove, take))
    expect(answers.toSorted()).toEqual([['removed', 1], 'deleted'].toSorted())
    expect(await isDeleted(at.projectId)).toBe(true)
    expect((await memberRow(owner, at.projectId, person)).active).toBe(false)
  })
})

describe('the deletion itself, twice, and opening again', () => {
  it('two owners delete: the same answer to both, and the first one is on the row', async () => {
    const at = await newFirm(app)
    const second = await addSecondOwner(app, owner, at.accountId)
    expect(await race(deleting(at), deleting(at, second))).toEqual(['deleted', 'deleted'])
    const r = await owner.query<{ by: string }>(
      'select deleted_by as by from project where id = $1',
      [at.projectId],
    )
    expect(r.rows[0]?.by).toBe(at.boss.id)
  })

  it('deleted, then opened: open', async () => {
    const at = await newFirm(app)
    expect(await race(deleting(at), reopening(at))).toEqual(['deleted', 'restored'])
    expect(await isDeleted(at.projectId)).toBe(false)
  })

  it('opened, then deleted: deleted', async () => {
    const at = await newFirm(app)
    await deletedAgo(owner, at.projectId, '1 hour')
    expect(await race(reopening(at), deleting(at))).toEqual(['restored', 'deleted'])
    expect(await isDeleted(at.projectId)).toBe(true)
  })
})

describe('a new project of the account, at its cap', () => {
  /** An account with its cap of open projects, less `room`, `at` among them. */
  async function full(room = 0): Promise<Firm> {
    const at = await newFirm(app)
    for (let i = 1; i < PROJECTS_PER_ACCOUNT - room; i += 1) {
      await projectRow(owner, at.boss.id, at.accountId)
    }
    return at
  }

  it('after the deletion: there is room', async () => {
    const at = await full()
    expect(await race(deleting(at), creating(at))).toEqual(['deleted', 'created'])
    expect(await openProjects(at.accountId)).toBe(PROJECTS_PER_ACCOUNT)
  })

  it('before the deletion: there was none', async () => {
    const at = await full()
    expect(await race(creating(at), deleting(at))).toEqual(['limit_reached', 'deleted'])
    expect(await openProjects(at.accountId)).toBe(PROJECTS_PER_ACCOUNT - 1)
  })

  it.each(['opened first', 'created first'])(
    'one place for the deleted project and a new one, %s: one gets it',
    async (order) => {
      const at = await full()
      await deletedAgo(owner, at.projectId, '1 hour')
      const [open, create] = [reopening(at), creating(at)]
      const answers = await (order === 'opened first' ? race(open, create) : race(create, open))
      expect(answers).toEqual([order === 'opened first' ? 'restored' : 'created', 'limit_reached'])
      expect(await openProjects(at.accountId)).toBe(PROJECTS_PER_ACCOUNT)
    },
  )

  it.each(['opened first', 'created first'])('one code for both, %s: one has it', async (order) => {
    const at = await newFirm(app)
    const projectId = await newProject(app, at.boss, at.accountId, { code: 'YR-1' })
    await deletedAgo(owner, projectId, '1 hour')
    const [open, create] = [reopening({ ...at, projectId }), creating(at, 'YR-1')]
    const answers = await (order === 'opened first' ? race(open, create) : race(create, open))
    expect(answers).toEqual(
      order === 'opened first' ? ['restored', 'code_taken'] : ['created', 'restored'],
    )
    const r = await owner.query<{ n: number }>(
      `select count(*)::int as n from project where account_id = $1 and code = 'YR-1'`,
      [at.accountId],
    )
    expect(r.rows[0]?.n).toBe(1)
  })
})
