// The step that removes a deleted demo project for good (0038, decision 0026 §4.1, part S-4c): it takes
// all of that one and nothing of any other, whatever happens in between. That the database itself
// refuses the rest is in project-purge-guard.test.ts.
import type pg from 'pg'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { DEMOS_WAITING, demoDelete, demoOpen, newDemo } from './helpers/accounts.ts'
import { codeOf } from './helpers/auth.ts'
import { listProjectTables, listTables } from './helpers/catalog.ts'
import { addSecondOwner, newFirm } from './helpers/membership.ts'
import { personRemove } from './helpers/people-members.ts'
import {
  PURGE_RULE,
  changedStep,
  countsOf,
  deletedLongAgo,
  deletedTables,
  fullProject,
  purgeAll,
  purgeStep,
  rowsOf,
  smallSteps,
} from './helpers/purge.ts'
import type { Step } from './helpers/purge.ts'
import type { Tenant } from './helpers/seed.ts'
import { PG, attempt, createScratchDatabase, teardown, withClient } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let tables: readonly string[]

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  tables = await listProjectTables(owner)
})

afterAll(() => teardown([app, owner], db))
// The step finds its project itself: nothing of one test may wait in the next.
afterEach(() => purgeAll(app))

const deletedDemo = (beside?: Tenant): Promise<Tenant> =>
  fullProject(owner, { demo: true, deleted: true, ...(beside === undefined ? {} : { beside }) })

const allGone = (): Record<string, number> =>
  Object.fromEntries([...tables, 'project'].map((table) => [table, 0]))

interface Scene {
  /** The one deleted demo project. */
  readonly gone: Tenant
  /** What must stay: a neighbour in its account, a deleted ordinary project, a live demo project. */
  readonly stay: readonly Tenant[]
  readonly before: readonly unknown[]
}
const staying = async (stay: readonly Tenant[]): Promise<readonly unknown[]> => {
  const rows: unknown[] = []
  for (const t of stay) rows.push(await rowsOf(owner, t.projectId))
  return rows
}
async function scene(): Promise<Scene> {
  const gone = await deletedDemo()
  const stay = [
    await fullProject(owner, { beside: gone }),
    await fullProject(owner, { beside: gone, deleted: true }),
    await fullProject(owner, { demo: true }),
  ]
  return { gone, stay, before: await staying(stay) }
}

/** Every table that is not a project's: accounts, people, sessions. */
async function others(): Promise<unknown> {
  const rows: Record<string, unknown> = {}
  for (const table of await listTables(owner)) {
    if (tables.includes(table) || table === 'project') continue
    const r = await owner.query(`select to_jsonb(t) as row from ${table} as t order by 1`)
    rows[table] = r.rows
  }
  return rows
}

describe('three projects with rows in every table', () => {
  it.each([1, 2, 2500])(
    'the deleted demo project is gone and the others are as they were (%i rows a step)',
    async (rows) => {
      const s = await scene()
      const beside = await others()
      const start = await countsOf(owner, s.gone.projectId)
      expect(Object.values(start).every((n) => n > 0)).toBe(true)
      const name =
        rows === 2500 ? undefined : await smallSteps(owner, `step_of_${String(rows)}`, rows)
      const steps: Step[] = []
      let left = start
      while (steps.at(-1)?.outcome !== 'purged') {
        const step = await purgeStep(rows === 2500 ? app : owner, name)
        expect(step).toMatchObject({ project_id: s.gone.projectId, late: 0 })
        const now = await countsOf(owner, s.gone.projectId)
        // One table a step, no more rows than allowed, and never a step without progress.
        const fewer = Object.keys(now).filter((table) => now[table] !== left[table])
        expect(fewer).toHaveLength(1)
        const table = fewer[0] ?? ''
        expect((left[table] ?? 0) - (now[table] ?? 0)).toBeLessThanOrEqual(rows)
        expect(now[table] ?? 0).toBeLessThan(left[table] ?? 0)
        left = now
        steps.push(step)
      }
      expect(left).toEqual(allGone())
      expect(await staying(s.stay)).toEqual(s.before)
      expect(await others()).toEqual(beside)
      expect(await purgeStep(app)).toEqual({ outcome: 'idle', project_id: null, late: 0 })
    },
  )

  it('a table the step does not know stops the end: an error, and no row is lost silently', async () => {
    const s = await scene()
    await owner.query(`create table made_up (
      id uuid primary key default uuidv7(), account_id uuid not null, project_id uuid not null,
      created_at timestamptz, created_by uuid, note text,
      foreign key (project_id, account_id) references project (id, account_id))`)
    try {
      await owner.query(`select qualitek_project_isolation('made_up')`)
      await owner.query('insert into made_up (account_id, project_id) values ($1, $2)', [
        s.gone.accountId,
        s.gone.projectId,
      ])
      let code = 'ok'
      while (code === 'ok') code = await codeOf(app, 'select * from app_project_purge_step()', [])
      expect(code).toBe(PG.foreignKeyViolation)
      expect((await owner.query('select 1 from made_up')).rowCount).toBe(1)
      expect((await countsOf(owner, s.gone.projectId))['project']).toBe(1)
    } finally {
      await owner.query('drop table made_up')
    }
    expect(await staying(s.stay)).toEqual(s.before)
  })
})

describe('a step whose conditions were broken on purpose', () => {
  const OWN = 'where p.id = v_try and p.demo_sample is not null and p.deleted_at is not null'
  const LISTED = 'where p.demo_sample is not null and p.deleted_at is not null\n'
  const START = `update public.project as p set purge_started_at = pg_catalog.now()
   where p.id = v_id and p.purge_started_at is null;`
  const anyProject = [
    [LISTED, '\n'],
    [OWN, 'where p.id = v_try'],
  ] as const

  /** Runs the broken copy until it fails, one savepoint a step; what it did is rolled back. */
  async function broken(
    s: Scene,
    changes: Parameters<typeof changedStep>[2],
    mode: 'origin' | 'replica' = 'origin',
  ): Promise<string> {
    await owner.query('begin')
    try {
      await owner.query(`set local session_replication_role = ${mode}`)
      const name = await changedStep(owner, 'broken_step', changes)
      for (let n = 0; n < 200; n += 1) {
        const outcome = await attempt(owner, `select * from ${name}()`)
        // After every step, before anything is rolled back.
        expect(await staying(s.stay)).toEqual(s.before)
        if (!outcome.ok) return outcome.code ?? 'no code'
        const waiting = await owner.query(
          'select 1 from project where demo_sample is not null and deleted_at is not null',
        )
        if (waiting.rowCount === 0 && changes.every(([from]) => from !== LISTED)) return 'finished'
      }
      return 'never failed'
    } finally {
      await owner.query('rollback')
    }
  }

  it('without the project in a delete: refused in every table, no row of another is lost', async () => {
    const s = await scene()
    const order = await deletedTables(owner)
    expect(order.toSorted()).toEqual([...tables, 'project'].toSorted())
    // Two tables are found through another one; the project stands in the condition on that.
    const through: Readonly<Record<string, string>> = { record_change: 'o', record_assignment: 'r' }
    for (const table of order) {
      const one = `from public.${table} as t where t.project_id = v_id limit c_rows`
      const self = `from public.${table} as t\n     where t.project_id = v_id\n       and (`
      const source = await owner.query<{ def: string }>(
        `select pg_get_functiondef('app_project_purge_step()'::regprocedure) as def`,
      )
      const has = (text: string): boolean => (source.rows[0]?.def ?? '').includes(text)
      const change =
        table === 'project'
          ? ([
              'delete from public.project as p where p.id = v_id',
              'delete from public.project',
            ] as const)
          : through[table] !== undefined
            ? ([
                `     where ${through[table]}.project_id = v_id limit c_rows);`,
                '     limit c_rows);',
              ] as const)
            : has(self)
              ? ([self, `from public.${table} as t\n     where (`] as const)
              : ([one, `from public.${table} as t limit c_rows`] as const)
      // A row something still points at is refused by its foreign key before the guard is asked;
      // without foreign keys the guard is alone.
      expect([PG.appendOnly, PG.foreignKeyViolation], table).toContain(await broken(s, [change]))
      expect(await broken(s, [change], 'replica'), table).toBe(PG.appendOnly)
    }
  })

  it('that takes any project: its purge does not begin', async () => {
    const s = await scene()
    expect([PURGE_RULE, PG.checkViolation]).toContain(await broken(s, anyProject))
  })

  it('that takes any project and does not say that a purge began: the guard refuses', async () => {
    const s = await scene()
    expect(await broken(s, [...anyProject, [START, '']])).toBe(PG.appendOnly)
  })

  it('that forgets to say that a purge began removes nothing at all', async () => {
    const s = await scene()
    const rows = await rowsOf(owner, s.gone.projectId)
    expect(await broken(s, [[START, '']])).toBe(PG.appendOnly)
    expect(await rowsOf(owner, s.gone.projectId)).toEqual(rows)
  })
})

describe('what happens in between', () => {
  it('cut off in or after every step, each on a new connection: it goes on to the end', async () => {
    const s = await scene()
    const name = await smallSteps(owner, 'step_of_3', 3)
    let ended = false
    let cuts = 0
    while (!ended) {
      const before = await rowsOf(owner, s.gone.projectId)
      // The server dies before the step is committed.
      await withClient(db.owner, async (server) => {
        await server.query('begin')
        await purgeStep(server, name)
      })
      expect(await rowsOf(owner, s.gone.projectId)).toEqual(before)
      cuts += 1
      ended = await withClient(
        db.owner,
        async (server) => (await purgeStep(server, name)).outcome === 'purged',
      )
    }
    expect(cuts).toBeGreaterThan(tables.length)
    expect(await countsOf(owner, s.gone.projectId)).toEqual(allGone())
    expect(await staying(s.stay)).toEqual(s.before)
  })

  it('two servers never work on one project, and neither waits', async () => {
    const [one, two] = [await deletedDemo(), await deletedDemo()]
    await withClient(db.app, async (other) => {
      await app.query('begin')
      const first = await purgeStep(app)
      const second = await purgeStep(other)
      expect([first.project_id, second.project_id].toSorted()).toEqual(
        [one.projectId, two.projectId].toSorted(),
      )
      await app.query('rollback')
      // Both to the end at once: each project ends once.
      const more = [one, two, await deletedDemo(), await deletedDemo(), await deletedDemo()]
      const live = await fullProject(owner, { demo: true })
      const before = await rowsOf(owner, live.projectId)
      const steps = (await Promise.all([purgeAll(app), purgeAll(other)])).flat()
      // A server may see 'idle' while the other holds the last one; what is left is its work.
      const ended = steps.filter((step) => step.outcome === 'purged').map((step) => step.project_id)
      expect(ended.toSorted()).toEqual(more.map((t) => t.projectId).toSorted())
      expect(await rowsOf(owner, live.projectId)).toEqual(before)
    })
  })

  it.each([
    ['its turn', 'select pg_advisory_xact_lock_shared(app_project_lock_key($1))'],
    ['its row', 'select 1 from project where id = $1 for share'],
  ])('while somebody holds %s it is passed over, and nothing waits', async (_what, hold) => {
    const held = await deletedDemo()
    const free = await deletedDemo()
    const before = await rowsOf(owner, held.projectId)
    await owner.query('begin')
    await owner.query(hold, [held.projectId])
    await app.query(`set statement_timeout = '3s'`)
    try {
      const steps = await purgeAll(app)
      expect(new Set(steps.map((step) => step.project_id))).toEqual(new Set([free.projectId, null]))
      expect(await rowsOf(owner, held.projectId)).toEqual(before)
    } finally {
      await owner.query('commit')
      await app.query('reset statement_timeout')
    }
    expect((await purgeAll(app)).some((step) => step.outcome === 'purged')).toBe(true)
  })

  it('taking a person out of the account writes into it in between: found and removed', async () => {
    const at = await newFirm(app)
    const second = await addSecondOwner(app, owner, at.accountId)
    const demo = await newDemo(app, second, at.accountId)
    expect((await demoDelete(app, second.token, at.accountId, demo)).outcome).toBe('deleted')
    const name = await smallSteps(owner, 'step_of_4', 4)
    const ordinary = await rowsOf(owner, at.projectId)
    const count = async (): Promise<number> => (await countsOf(owner, demo))['operation'] ?? -1
    // As far as the operations: their table is empty when the person goes.
    await owner.query(
      `insert into operation (account_id, project_id, kind, actor_id, created_by)
       values ($1, $2, 'membership', $3, $3)`,
      [at.accountId, demo, second.id],
    )
    while ((await count()) > 0) await purgeStep(owner, name)
    expect((await personRemove(app, at.boss.token, at.accountId, second.id)).outcome).toBe(
      'removed',
    )
    expect(await count()).toBeGreaterThan(0)
    expect((await purgeAll(app)).map((step) => step.outcome)).toContain('purged')
    expect(await countsOf(owner, demo)).toEqual(allGone())
    // The person was taken out of no other project here.
    expect(await rowsOf(owner, at.projectId)).toEqual(ordinary)
  })

  it('a project that always fails keeps no other waiting; it is counted when it is late', async () => {
    const bad = await deletedDemo()
    const good = [await deletedDemo(), await deletedDemo()]
    await deletedLongAgo(owner, bad.projectId, '31 minutes')
    await deletedLongAgo(owner, good[0]?.projectId ?? '', '29 minutes')
    await owner.query(`
      create function made_up_failure() returns trigger language plpgsql as $$
      begin
        if old.project_id = '${bad.projectId}' then raise exception 'made up'; end if;
        return old;
      end $$;
      create trigger made_up_failure before delete on party
        for each row execute function made_up_failure()`)
    try {
      const steps: Step[] = []
      let failures = 0
      while (steps.filter((step) => step.outcome === 'purged').length < good.length) {
        try {
          steps.push(await purgeStep(app))
        } catch (error) {
          expect(error).toMatchObject({ code: 'P0001' })
          failures += 1
        }
        expect(failures).toBeLessThan(500)
      }
      expect(new Set(steps.map((step) => step.late))).toEqual(new Set([1]))
      const left = await countsOf(owner, bad.projectId)
      expect([left['party'], left['definition_version'], left['project']]).toEqual([1, 4, 1])
    } finally {
      await owner.query('drop trigger made_up_failure on party; drop function made_up_failure')
    }
    expect((await purgeAll(app)).at(-1)).toMatchObject({ outcome: 'idle', late: 0 })
    expect(await countsOf(owner, bad.projectId)).toEqual(allGone())
  })

  it('once they are gone, the account that could open no more demo projects opens one', async () => {
    const at = await newFirm(app)
    for (let i = 0; i < DEMOS_WAITING; i += 1) {
      const demo = await newDemo(app, at.boss, at.accountId)
      await demoDelete(app, at.boss.token, at.accountId, demo)
    }
    const open = async (): Promise<string> =>
      (await demoOpen(app, at.boss.token, at.accountId)).outcome
    expect(await open()).toBe('demo_cleaning')
    await purgeAll(app)
    expect(await open()).toBe('created')
  })
})
