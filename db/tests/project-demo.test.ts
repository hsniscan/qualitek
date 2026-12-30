// The demo project (decision 0026 §5, part S-4a): who may open, finish and delete it, that its mark
// never changes, that no ordinary project is ever deleted without its name or taken for a demo
// project, and that it counts in no cap. Two of them at the same moment are in
// project-demo-races.test.ts. Every value is made up (rule 9).
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  DEMOS_WAITING,
  DEMO_CODE,
  DEMO_MARK_FIXED,
  DEMO_SAMPLE,
  PROJECTS_PER_ACCOUNT,
  READ_COMMITTED_REQUIRED,
  accountRow,
  addAccountMember,
  addProjectMember,
  deletedAgo,
  demoDelete,
  demoOpen,
  demoReady,
  demoRow,
  myDeletedProjects,
  myProjectIds,
  myProjects,
  newDemo,
  newProject,
  newUserWithSession,
  projectAccess,
  projectCreate,
  projectDelete,
  projectRestore,
  projectRow,
  setAccountStatus,
} from './helpers/accounts.ts'
import type { DemoArgs, DemoResult, User } from './helpers/accounts.ts'
import { INVALID_ARGUMENT, codeOf } from './helpers/auth.ts'
import { listTables } from './helpers/catalog.ts'
import { install } from './helpers/install.ts'
import { invitationCreate } from './helpers/invitations.ts'
import { addSecondOwner, newFirm } from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import { ROLES, memberOf, newParty } from './helpers/people.ts'
import { accountPeople } from './helpers/people-members.ts'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let tables: readonly string[]

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  tables = await listTables(owner)
})

afterAll(() => teardown([app, owner], db))

const CHECK_VIOLATION = '23514'
const UNIQUE_VIOLATION = '23505'
const DENIED = '42501'
const NAME = 'Örnek Proje'

const open = (at: Firm, a: DemoArgs = {}, by: User = at.boss): Promise<DemoResult> =>
  demoOpen(app, by.token, at.accountId, a)
/** Only the outcome; every other column must be empty. */
const refusal = (outcome: string): DemoResult => ({
  outcome,
  project_id: null,
  name: null,
  code: null,
  timezone: null,
  status: null,
  created_at: null,
  demo_ready: null,
  replaced: null,
})

type ProjectRow = Readonly<Record<string, unknown>> & { readonly deleted_at: Date | null }
async function stored(projectId: string): Promise<ProjectRow> {
  const r = await owner.query<ProjectRow>('select * from project where id = $1', [projectId])
  const row = r.rows[0]
  if (row === undefined) throw new Error('no such project')
  return row
}

/** How many rows every table has, and every project as it is: a refusal must change neither. */
async function everything(): Promise<unknown> {
  const counts: Record<string, number> = {}
  for (const table of tables) {
    const r = await owner.query<{ n: number }>(`select count(*)::int as n from ${table}`)
    counts[table] = r.rows[0]?.n ?? -1
  }
  return [counts, (await owner.query<ProjectRow>('select * from project order by id')).rows]
}

/** A firm with a second owner and its demo project. */
interface Scene {
  readonly at: Firm
  readonly second: User
  readonly demo: string
}
async function withDemo(): Promise<Scene> {
  const at = await newFirm(app)
  const second = await addSecondOwner(app, owner, at.accountId)
  return { at, second, demo: await newDemo(app, at.boss, at.accountId) }
}

describe('who may', () => {
  it('an owner opens it, and the row says what it is', async () => {
    const at = await newFirm(app)
    const id = randomUUID()
    const opened = await open(at, { id, name: ' Deneme Projesi ', timezone: 'Asia/Tokyo' })
    const { created_at: when, ...rest } = opened
    expect(rest).toEqual({
      outcome: 'created',
      project_id: id,
      name: 'Deneme Projesi',
      code: DEMO_CODE,
      timezone: 'Asia/Tokyo',
      status: 'active',
      demo_ready: false,
      replaced: false,
    })
    expect(await stored(id)).toMatchObject({
      account_id: at.accountId,
      created_by: at.boss.id,
      created_at: when,
      demo_sample: DEMO_SAMPLE,
      demo_ready_at: null,
      deleted_at: null,
    })
    // The rows app_project_create writes, but for the mark.
    expect(await projectAccess(app, at.boss.token, id)).toEqual(
      await projectAccess(app, at.boss.token, at.projectId),
    )
  })

  it('a second owner does all of it', async () => {
    const { at, second, demo } = await withDemo()
    await install(app, at.boss, { ...at, projectId: demo })
    expect(await demoReady(app, second.token, at.accountId, demo)).toBe('ready')
    const again = await open(at, { old: demo }, second)
    expect(again).toMatchObject({ outcome: 'created', replaced: true, code: DEMO_CODE })
    expect((await stored(demo)).deleted_by).toBe(second.id)
    expect(await demoDelete(app, second.token, at.accountId, again.project_id)).toEqual({
      outcome: 'deleted',
      changed: true,
    })
    expect(await open(at, {}, second)).toMatchObject({ outcome: 'created', replaced: false })
  })

  it('nobody else, by no way in, and nothing is written', async () => {
    const { at, demo } = await withDemo()
    const fresh = await newFirm(app)
    const [member, manager, elsewhere, former] = [
      await newUserWithSession(app),
      await newUserWithSession(app),
      (await newFirm(app)).boss,
      await addSecondOwner(app, owner, at.accountId),
    ]
    for (const firm of [at, fresh]) {
      await addAccountMember(owner, firm.accountId, manager.id, 'project_manager')
      await addProjectMember(owner, firm.projectId, member.id)
    }
    await addProjectMember(owner, demo, member.id)
    await owner.query(
      `update account_member set active = false, ended_at = now(), ended_by = $2 where user_id = $1`,
      [former.id, at.boss.id],
    )
    const before = await everything()
    const nobody = { id: randomUUID(), token: Buffer.alloc(32, 7) }
    for (const [user, answer] of [
      [member, 'not_found'],
      [elsewhere, 'not_found'],
      [former, 'not_found'],
      [manager, 'forbidden'],
      [nobody, 'not_authenticated'],
    ] as const) {
      expect(await open(fresh, {}, user)).toEqual(refusal(answer))
      expect(await open(at, { old: demo }, user)).toEqual(refusal(answer))
      expect(await open(at, { id: demo }, user)).toEqual(refusal(answer))
      expect(await demoReady(app, user.token, at.accountId, demo)).toBe(answer)
      const deletion = await demoDelete(app, user.token, at.accountId, demo)
      expect(deletion).toEqual({ outcome: answer, changed: null })
    }
    expect(await everything()).toEqual(before)
  })

  it.each(['suspended', 'closed'] as const)('not in a %s account', async (status) => {
    const { at, demo } = await withDemo()
    await setAccountStatus(owner, at.accountId, status)
    const before = await everything()
    expect(await open(at, { old: demo })).toEqual(refusal('account_inactive'))
    expect(await demoReady(app, at.boss.token, at.accountId, demo)).toBe('account_inactive')
    expect((await demoDelete(app, at.boss.token, at.accountId, demo)).outcome).toBe(
      'account_inactive',
    )
    expect(await everything()).toEqual(before)
  })
})

describe('the mark', () => {
  const change = (client: pg.ClientBase, projectId: string, set: string): Promise<string> =>
    codeOf(client, `update project set ${set} where id = $1`, [projectId])

  it.each(['origin', 'replica'])(
    'the owner of the tables cannot change it either (%s)',
    async (role) => {
      const { at, demo } = await withDemo()
      const deleted = await projectRow(owner, at.boss.id, at.accountId)
      await deletedAgo(owner, deleted, '1 hour')
      const before = await everything()
      await owner.query(`set session_replication_role = ${role}`)
      try {
        for (const id of [at.projectId, deleted]) {
          expect(await change(owner, id, `demo_sample = '${DEMO_SAMPLE}'`)).toBe(DEMO_MARK_FIXED)
        }
        expect(await change(owner, demo, `demo_sample = 'sample_log.2'`)).toBe(DEMO_MARK_FIXED)
        expect(await change(owner, demo, 'demo_sample = null')).toBe(DEMO_MARK_FIXED)
        expect(await change(owner, demo, `demo_sample = '${DEMO_SAMPLE}', name = 'X'`)).toBe('ok')
        await owner.query('update project set name = $2 where id = $1', [demo, 'Deneme Projesi'])
      } finally {
        await owner.query('reset session_replication_role')
      }
      expect(await everything()).toEqual(before)
    },
  )

  it('the application reads it and writes neither column', async () => {
    const { at, demo } = await withDemo()
    await app.query('begin')
    await app.query(
      `select set_config('app.account_id', $1, true), set_config('app.project_id', $2, true)`,
      [at.accountId, demo],
    )
    try {
      const r = await app.query('select demo_sample, demo_ready_at from project')
      expect(r.rows).toEqual([{ demo_sample: DEMO_SAMPLE, demo_ready_at: null }])
      for (const set of [`demo_sample = '${DEMO_SAMPLE}'`, 'demo_ready_at = now()']) {
        await app.query('savepoint one')
        expect(await change(app, demo, set)).toBe(DENIED)
        await app.query('rollback to savepoint one')
      }
    } finally {
      await app.query('rollback')
    }
  })

  it('a sample has a name and a version; an ordinary project is never "ready"', async () => {
    const at = await newFirm(app)
    const insert = (sample: string | null, ready: string | null): Promise<string> =>
      codeOf(
        owner,
        `insert into project (account_id, name, timezone, created_by, demo_sample, demo_ready_at)
         values ($1, 'Örnek', 'Europe/Istanbul', $2, $3, $4)`,
        [at.accountId, at.boss.id, sample, ready],
      )
    for (const sample of ['', 'sample_log', 'sample_log.0', 'Sample.1', 'a.1\n', 'a b.1']) {
      expect(await insert(sample, null), sample).toBe(CHECK_VIOLATION)
      expect(
        await codeOf(app, 'select * from app_demo_project_open($1, $2, $3, null, $4, $5, $6)', [
          at.boss.token,
          at.accountId,
          randomUUID(),
          NAME,
          'UTC',
          sample,
        ]),
        sample,
      ).toBe(INVALID_ARGUMENT)
    }
    expect(await insert(null, '2026-01-01')).toBe(CHECK_VIOLATION)
    expect(await insert(DEMO_SAMPLE, null)).toBe('ok')
    // One that is not deleted, whoever writes it.
    expect(await insert(DEMO_SAMPLE, null)).toBe(UNIQUE_VIOLATION)
  })
})

describe('the new id', () => {
  it('its own demo project again: the same project, and nothing is written', async () => {
    const at = await newFirm(app)
    const [first, next] = [randomUUID(), randomUUID()]
    await open(at, { id: first })
    const started = await open(at, { id: next, old: first })
    expect(started).toMatchObject({ outcome: 'created', replaced: true })
    const before = await everything()
    for (const old of [first, null, randomUUID(), at.projectId]) {
      expect(await open(at, { id: next, old })).toEqual({
        ...started,
        outcome: 'replayed',
        replaced: false,
      })
    }
    expect(await everything()).toEqual(before)
    // Also when it is filled and three deleted ones wait.
    await install(app, at.boss, { ...at, projectId: next })
    await demoReady(app, at.boss.token, at.accountId, next)
    for (let i = 0; i < DEMOS_WAITING; i += 1) {
      await demoRow(owner, at.boss.id, at.accountId, '1 minute')
    }
    expect(await open(at, { id: next })).toMatchObject({ outcome: 'replayed', demo_ready: true })
  })

  /** Whose id is given, by what it belongs to. */
  const TAKEN: Readonly<Record<string, (s: Scene) => Promise<string> | string>> = {
    'the old one itself': ({ demo }) => demo,
    'an ordinary project of the same person': ({ at }) => at.projectId,
    'an installed ordinary project': async ({ at }) => {
      await install(app, at.boss, at)
      return at.projectId
    },
    'a deleted ordinary project': async ({ at }) => {
      const id = await newProject(app, at.boss, at.accountId)
      await deletedAgo(owner, id, '1 hour')
      return id
    },
    'a deleted demo project': ({ at }) => demoRow(owner, at.boss.id, at.accountId, '1 minute'),
    'an ordinary project of another account': async () => (await newFirm(app)).projectId,
    'a demo project of another account': async () => (await withDemo()).demo,
    'a demo project of another account of the same person': async ({ at }) =>
      demoRow(owner, at.boss.id, await accountRow(owner, at.boss.id)),
  }

  it.each(Object.entries(TAKEN))('%s: conflict, and the old one stays', async (_whose, taken) => {
    const s = await withDemo()
    const id = await taken(s)
    const before = await everything()
    expect(await open(s.at, { id, old: s.demo })).toEqual(refusal('conflict'))
    expect(await everything()).toEqual(before)
  })

  it.each(Object.entries(TAKEN).slice(1))(
    '%s: conflict without an old one too',
    async (_w, taken) => {
      const s = await withDemo()
      await demoDelete(app, s.at.boss.token, s.at.accountId, s.demo)
      const id = await taken(s)
      const before = await everything()
      expect(await open(s.at, { id })).toEqual(refusal('conflict'))
      expect(await everything()).toEqual(before)
    },
  )

  it('the demo project another owner opened: conflict, as the old one or not', async () => {
    const { at, second, demo } = await withDemo()
    const before = await everything()
    expect(await open(at, { id: demo }, second)).toEqual(refusal('conflict'))
    expect(await open(at, { id: demo, old: demo }, second)).toEqual(refusal('conflict'))
    expect(await open(at, { id: at.projectId, old: demo }, second)).toEqual(refusal('conflict'))
    expect(await everything()).toEqual(before)
  })

  it('both ids the same and unknown: conflict', async () => {
    const at = await newFirm(app)
    const id = randomUUID()
    expect(await open(at, { id, old: id })).toEqual(refusal('conflict'))
  })
})

describe('the old id', () => {
  const NOT_ITS: Readonly<Record<string, (s: Scene) => Promise<string> | string>> = {
    'an ordinary project': ({ at }) => at.projectId,
    'a deleted ordinary project': async ({ at }) => {
      const id = await projectRow(owner, at.boss.id, at.accountId)
      await deletedAgo(owner, id, '1 hour')
      return id
    },
    'an ordinary project of another account': async () => (await newFirm(app)).projectId,
    'the demo project of another account': async () => (await withDemo()).demo,
    'a deleted demo project of another account': async () => {
      const { at } = await withDemo()
      return demoRow(owner, at.boss.id, at.accountId, '1 minute')
    },
  }

  it.each(Object.entries(NOT_ITS))('%s: not_found, and nothing is deleted', async (_w, whose) => {
    const s = await withDemo()
    const old = await whose(s)
    const before = await everything()
    expect(await open(s.at, { old })).toEqual(refusal('not_found'))
    expect(await everything()).toEqual(before)
    await demoDelete(app, s.at.boss.token, s.at.accountId, s.demo)
    expect(await open(s.at, { old })).toEqual(refusal('not_found'))
  })

  it.each(['deleted', 'gone for good'])('%s: the new one is opened', async (how) => {
    const { at, demo } = await withDemo()
    await demoDelete(app, at.boss.token, at.accountId, demo)
    const deleted = await stored(demo)
    // As part S-4c leaves it: no row at all.
    const old = how === 'deleted' ? demo : randomUUID()
    const id = randomUUID()
    expect(await open(at, { id, old })).toMatchObject({ outcome: 'created', replaced: false })
    expect(await stored(demo)).toEqual(deleted)
    // Another tab starts the same one over: it is shown the one there is.
    const before = await everything()
    expect(await open(at, { old })).toMatchObject({ outcome: 'demo_exists', project_id: id })
    expect(await everything()).toEqual(before)
  })

  it('there is one already: its row comes along, for the other owner too', async () => {
    const { at, second, demo } = await withDemo()
    const before = await everything()
    for (const by of [at.boss, second]) {
      expect(await open(at, {}, by)).toMatchObject({
        outcome: 'demo_exists',
        project_id: demo,
        demo_ready: false,
        replaced: false,
      })
    }
    expect(await everything()).toEqual(before)
  })

  it('three wait to be removed: demo_cleaning, and the old one stays', async () => {
    const { at, demo } = await withDemo()
    for (let i = 1; i < DEMOS_WAITING; i += 1) {
      await demoRow(owner, at.boss.id, at.accountId, '1 minute')
    }
    // Those of other accounts and ordinary projects are not counted.
    const elsewhere = await newFirm(app)
    await demoRow(owner, elsewhere.boss.id, elsewhere.accountId, '1 minute')
    await deletedAgo(owner, at.projectId, '1 hour')
    const next = await open(at, { old: demo })
    expect(next.outcome).toBe('created')
    const before = await everything()
    expect(await open(at, { old: next.project_id })).toEqual(refusal('demo_cleaning'))
    // Whoever has one is shown it, not told to wait.
    expect((await open(at)).outcome).toBe('demo_exists')
    expect(await everything()).toEqual(before)
  })
})

describe('the caps and the code', () => {
  it('the owner of as many projects as allowed opens it, and starts it over', async () => {
    const at = await newFirm(app)
    for (let i = 1; i < PROJECTS_PER_ACCOUNT; i += 1) await newProject(app, at.boss, at.accountId)
    expect((await projectCreate(app, at.boss.token, at.accountId)).outcome).toBe('limit_reached')
    const first = await newDemo(app, at.boss, at.accountId)
    expect((await open(at, { old: first })).outcome).toBe('created')
    expect((await projectCreate(app, at.boss.token, at.accountId)).outcome).toBe('limit_reached')
  })

  it('whoever has it opens as many projects as allowed, and opens a deleted one again', async () => {
    const { at } = await withDemo()
    for (let i = 1; i < PROJECTS_PER_ACCOUNT; i += 1) await newProject(app, at.boss, at.accountId)
    expect((await projectCreate(app, at.boss.token, at.accountId)).outcome).toBe('limit_reached')
    await projectDelete(app, at.boss.token, at.accountId, at.projectId)
    const back = await projectRestore(app, at.boss.token, at.accountId, at.projectId)
    expect(back.outcome).toBe('restored')
  })

  it('twenty deleted demo projects do not fill the trash; twenty projects do, and not for a demo', async () => {
    const at = await newFirm(app)
    for (let i = 0; i < 20; i += 1) await demoRow(owner, at.boss.id, at.accountId, '1 hour')
    expect((await projectCreate(app, at.boss.token, at.accountId)).outcome).toBe('created')

    const full = await newFirm(app)
    for (let i = 0; i < 20; i += 1) {
      await deletedAgo(owner, await projectRow(owner, full.boss.id, full.accountId), '1 hour')
    }
    expect((await projectCreate(app, full.boss.token, full.accountId)).outcome).toBe('trash_full')
    expect((await open(full)).outcome).toBe('created')
  })

  it('no code when another project has it; a deleted one gives it back', async () => {
    const at = await newFirm(app)
    const other = await newProject(app, at.boss, at.accountId, { code: DEMO_CODE })
    const demo = await open(at)
    expect(demo).toMatchObject({ outcome: 'created', code: null })
    await projectDelete(app, at.boss.token, at.accountId, other)
    const next = await open(at, { old: demo.project_id })
    expect(next).toMatchObject({ outcome: 'created', code: DEMO_CODE })
    // The deleted project comes back without the code, as with any other project.
    expect(await projectRestore(app, at.boss.token, at.accountId, other)).toMatchObject({
      outcome: 'restored',
      code_dropped: true,
    })
  })

  it('creating a project with the id of a demo project: conflict, open or deleted', async () => {
    const { at, demo } = await withDemo()
    for (const step of ['open', 'deleted']) {
      const before = await everything()
      const made = await projectCreate(app, at.boss.token, at.accountId, { id: demo })
      expect(made, step).toMatchObject({ outcome: 'conflict', project_id: null })
      expect(await everything()).toEqual(before)
      await demoDelete(app, at.boss.token, at.accountId, demo)
    }
  })
})

describe('ready', () => {
  it('only once it is installed; asked again the time stays', async () => {
    const { at, demo } = await withDemo()
    const ready = (): Promise<string> => demoReady(app, at.boss.token, at.accountId, demo)
    expect(await ready()).toBe('setup_pending')
    expect((await stored(demo))['demo_ready_at']).toBeNull()
    await install(app, at.boss, { ...at, projectId: demo })
    expect(await ready()).toBe('ready')
    const at1 = (await stored(demo))['demo_ready_at']
    expect(at1).toBeInstanceOf(Date)
    expect(await ready()).toBe('ready')
    expect((await stored(demo))['demo_ready_at']).toEqual(at1)
    const list = await myProjects(app, at.boss.token)
    expect(list.map((p) => [p.project_id, p.is_demo, p.demo_ready]).toSorted()).toEqual(
      [
        [at.projectId, false, false],
        [demo, true, true],
      ].toSorted(),
    )
  })

  it('not an ordinary project, nor a deleted or foreign demo project', async () => {
    const { at, demo } = await withDemo()
    await install(app, at.boss, at)
    await install(app, at.boss, { ...at, projectId: demo })
    const other = await withDemo()
    await demoDelete(app, at.boss.token, at.accountId, demo)
    const before = await everything()
    for (const id of [at.projectId, demo, other.demo, randomUUID()]) {
      expect(await demoReady(app, at.boss.token, at.accountId, id)).toBe('not_found')
    }
    expect(await everything()).toEqual(before)
  })
})

describe('deleting', () => {
  it('without a name, and the answer to a second time says that it did nothing', async () => {
    const { at, second, demo } = await withDemo()
    const by = (user: User): Promise<unknown> => demoDelete(app, user.token, at.accountId, demo)
    expect(await by(at.boss)).toEqual({ outcome: 'deleted', changed: true })
    const row = await stored(demo)
    expect(row).toMatchObject({ deleted_by: at.boss.id })
    expect(await by(second)).toEqual({ outcome: 'deleted', changed: false })
    expect(await stored(demo)).toEqual(row)
    expect(await myProjectIds(app, at.boss.token)).toEqual([at.projectId])
  })

  it('never an ordinary project: open, deleted, of another account, or none at all', async () => {
    const { at } = await withDemo()
    const deleted = await newProject(app, at.boss, at.accountId)
    await projectDelete(app, at.boss.token, at.accountId, deleted)
    const elsewhere = await withDemo()
    const before = await everything()
    for (const id of [
      at.projectId,
      deleted,
      elsewhere.at.projectId,
      elsewhere.demo,
      randomUUID(),
    ]) {
      const answer = await demoDelete(app, at.boss.token, at.accountId, id)
      expect(answer).toEqual({ outcome: 'not_found', changed: null })
    }
    expect(await everything()).toEqual(before)
  })

  it('the way that promises 30 days takes no demo project, whatever is written', async () => {
    const { at, demo } = await withDemo()
    const remove = (name: string): Promise<unknown> =>
      projectDelete(app, at.boss.token, at.accountId, demo, name)
    const refused = { outcome: 'demo_project', restore_until: null, changed: null }
    const before = await everything()
    expect(await remove('Deneme Projesi')).toEqual(refused)
    expect(await remove('Başka Ad')).toEqual(refused)
    expect(await everything()).toEqual(before)
    await demoDelete(app, at.boss.token, at.accountId, demo)
    expect(await remove('Deneme Projesi')).toEqual(refused)
  })

  it('it is not opened again; asked for an open one nothing is written', async () => {
    const { at, demo } = await withDemo()
    const reopen = (): Promise<unknown> => projectRestore(app, at.boss.token, at.accountId, demo)
    const before = await everything()
    expect(await reopen()).toEqual({ outcome: 'restored', code_dropped: false, changed: false })
    expect(await everything()).toEqual(before)
    await demoDelete(app, at.boss.token, at.accountId, demo)
    expect(await reopen()).toEqual({ outcome: 'expired', code_dropped: null, changed: null })
    expect((await stored(demo)).deleted_at).not.toBeNull()
  })
})

describe('who hears of it', () => {
  it('a deleted one is in no list of deleted projects nor beside the people of the account', async () => {
    const { at, second, demo } = await withDemo()
    await install(app, at.boss, { ...at, projectId: demo }, { schema_version: 1, roles: ROLES })
    const here = { ...at, projectId: demo }
    const person = await memberOf(app, owner, here, { roles: ['viewer'] })
    const projects = async (user: User): Promise<unknown> =>
      (await accountPeople(app, at.boss.token, at.accountId))
        .find((p) => p.user_id === user.id)
        ?.projects.map((p) => p.id)
    expect(await projects(person)).toEqual([demo])
    expect(await projects(at.boss)).toHaveLength(2)

    await demoDelete(app, at.boss.token, at.accountId, demo)
    for (const user of [at.boss, second, person]) {
      expect(await myDeletedProjects(app, user.token)).toEqual([])
      expect(await myProjectIds(app, user.token)).not.toContain(demo)
    }
    expect(await projects(person)).toBeUndefined()
    expect(await projects(at.boss)).toEqual([at.projectId])
    // An ordinary project that is deleted still is in both.
    await projectDelete(app, at.boss.token, at.accountId, at.projectId)
    expect(await myDeletedProjects(app, second.token)).toMatchObject([{ project_id: at.projectId }])
    expect(await projects(at.boss)).toEqual([at.projectId])
  })

  it('nobody is invited into it: by an owner, by a manager, before or after it is installed', async () => {
    const { at, demo } = await withDemo()
    const here = { ...at, projectId: demo }
    const invited = async (by: User, partyId: string): Promise<string> =>
      (await invitationCreate(app, by.token, demo, { roles: ['viewer'], partyId })).outcome
    expect(await invited(at.boss, randomUUID())).toBe('demo_project')
    await install(app, at.boss, here, { schema_version: 1, roles: ROLES })
    const party = await newParty(app, here, 'client')
    const manager = await memberOf(app, owner, here, { roles: ['lead'] })
    const viewer = await memberOf(app, owner, here, { roles: ['viewer'] })
    const before = await everything()
    expect(await invited(at.boss, party)).toBe('demo_project')
    expect(await invited(manager, party)).toBe('demo_project')
    // Who may not invite is told so, as in any project.
    expect(await invited(viewer, party)).toBe('forbidden')
    expect(await everything()).toEqual(before)
  })
})

describe('what the functions are given', () => {
  it('a broken argument is refused, never guessed', async () => {
    const at = await newFirm(app)
    const good: DemoArgs = { id: randomUUID() }
    const sql = 'select * from app_demo_project_open($1, $2, $3, $4, $5, $6, $7)'
    const values = (a: DemoArgs, token: Buffer | null = at.boss.token): unknown[] => [
      token,
      at.accountId,
      a.id === undefined ? good.id : a.id,
      null,
      a.name === undefined ? NAME : a.name,
      a.timezone === undefined ? 'UTC' : a.timezone,
      a.sample === undefined ? DEMO_SAMPLE : a.sample,
    ]
    const before = await everything()
    for (const broken of [
      { id: null },
      { name: null },
      { name: '' },
      { name: 'a\tb' },
      { name: 'x'.repeat(121) },
      { timezone: null },
      { timezone: 'Mars/Olympus' },
      { timezone: 'posix/UTC' },
      { timezone: 'localtime' },
      { sample: null },
    ]) {
      expect(await codeOf(app, sql, values(broken)), JSON.stringify(broken)).toBe(INVALID_ARGUMENT)
    }
    expect(await codeOf(app, sql, values({}, null))).toBe(INVALID_ARGUMENT)
    expect(await codeOf(app, sql, values({}, Buffer.alloc(31)))).toBe(INVALID_ARGUMENT)
    for (const name of ['app_demo_project_ready', 'app_demo_project_delete']) {
      const ask = `select * from ${name}($1, $2, $3)`
      for (const args of [
        [null, at.accountId, at.projectId],
        [at.boss.token, null, at.projectId],
        [at.boss.token, at.accountId, null],
      ]) {
        expect(await codeOf(app, ask, args), name).toBe(INVALID_ARGUMENT)
      }
    }
    expect(await everything()).toEqual(before)
  })

  it('only under read committed, where a count is read after the lock', async () => {
    const at = await newFirm(app)
    for (const work of [
      () => open(at),
      () => demoReady(app, at.boss.token, at.accountId, at.projectId),
      () => demoDelete(app, at.boss.token, at.accountId, at.projectId),
    ]) {
      await app.query('begin isolation level repeatable read')
      try {
        await expect(work()).rejects.toMatchObject({ code: READ_COMMITTED_REQUIRED })
      } finally {
        await app.query('rollback')
      }
    }
  })
})
