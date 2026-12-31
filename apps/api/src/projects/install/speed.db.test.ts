// The two measurements of decision 0012 §10, on a real scratch database as the application role:
// installing the repository's packages, and reading an installed project whose undo check runs next
// to another project with 200,000 operations and changes. Also that the queries of that check on the
// tables 0009 gave an index read only the project's own rows.
import { randomUUID } from 'node:crypto'
import { cpus } from 'node:os'
import { sql, type ScopedDb } from '@qualitek/db/query'
import { withClient } from '@qualitek/db/testing'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { PackagesDeps } from '../../app.ts'
import { tokenHashFromCookie } from '../../auth/session-token.ts'
import { loadCatalog } from '../../packages/catalog.ts'
import { createRateLimiter } from '../../packages/rate-limit.ts'
import { packagesDeps } from '../../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../../test-support/db-harness.ts'
import {
  installed,
  ownedProject,
  postInstall,
  retire,
  reverted,
  viewProject,
  type OwnedProject,
} from '../../test-support/installs.ts'
import { call } from '../../test-support/fakes.ts'
import { newProject } from '../../test-support/projects.ts'
import { stopQueries } from './table-classes.ts'

// On a busy machine fastestFive can need many runs.
vi.setConfig({ testTimeout: 240_000 })

const ALL = ['core', 'welding', 'piping']

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
let real: PackagesDeps

beforeAll(async () => {
  h = await createDbHarness()
  real = packagesDeps(loadCatalog())
})

afterAll(async () => {
  await h?.close()
})

async function timed(work: () => Promise<void>): Promise<number> {
  const start = performance.now()
  await work()
  return performance.now() - start
}

const WANTED = 5
const MAX_RUNS = 60
/** Above this share of idle processor time the machine is quiet. */
const QUIET = 0.5

/** The processor time of the whole machine so far. */
function processorTime(): { readonly idle: number; readonly all: number } {
  const times = cpus().map((cpu) => cpu.times)
  return {
    idle: times.reduce((sum, t) => sum + t.idle, 0),
    all: times.reduce((sum, t) => sum + t.idle + t.user + t.sys + t.nice + t.irq, 0),
  }
}

interface Measured {
  /** The slowest of the five fastest runs. */
  readonly ms: number
  /** The share of the runs over the limit. */
  readonly slowShare: number
  /** The machine had room, so slow runs are the code's own. */
  readonly quiet: boolean
  /** The times and how busy the machine was; shown when the limit is not met. */
  readonly note: string
}

/**
 * Runs until five runs are under the limit. On a quiet machine these are simply the first five;
 * on a busy one single runs wait for their turn, so more are tried. Code that is too slow is slow
 * in every run and fails. A machine without any idle time can fail it too; it is never skipped, since
 * a skipped measurement would hide slow code. The note tells the two apart: run it again when quiet.
 */
async function fastestFive(
  what: string,
  limitMs: number,
  /** One run; gives the milliseconds of the part that is measured. */
  run: () => Promise<number>,
): Promise<Measured> {
  // Warms connections and caches up.
  await run()
  const before = processorTime()
  const times: number[] = []
  while (times.length < MAX_RUNS && times.filter((t) => t < limitMs).length < WANTED) {
    times.push(await run())
  }
  const after = processorTime()
  const idle = (after.idle - before.idle) / Math.max(1, after.all - before.all)
  const fastest = times.toSorted((a, b) => a - b).slice(0, WANTED)
  const ms = fastest.at(-1) ?? Number.NaN
  const shown = fastest.map((t) => t.toFixed(1)).join(', ')
  const note =
    `${what}: five fastest of ${String(times.length)} runs, ms: ${shown}; ` +
    `idle processor time ${(idle * 100).toFixed(0)} %`
  process.stdout.write(`${note}\n`)
  const slowShare = times.filter((t) => t >= limitMs).length / times.length
  return { ms, slowShare, quiet: idle > QUIET, note }
}

/** Five runs under the limit; on a quiet machine most of all runs too, or the code is slow at times. */
function expectWithin(measured: Measured, limitMs: number): void {
  expect(measured.ms, measured.note).toBeLessThan(limitMs)
  if (measured.quiet) expect(measured.slowShare, measured.note).toBeLessThan(0.5)
}

describe('installing (decision 0012 §10)', () => {
  it('three packages from the cache: five runs stay under 500 ms', async () => {
    const start = performance.now()
    expect(real.installs.resolve(ALL).kind).toBe('ready')
    const fill = performance.now() - start
    process.stdout.write(`filling the cache with three packages: ${fill.toFixed(1)} ms\n`)
    // More installations than the limit allows one person in an hour.
    const limiter = createRateLimiter({ now: () => performance.now(), limit: 1000 })
    const { app } = harness().app({ packages: { ...real, limiter } })
    const own = await ownedProject(app)
    let count = 0
    const measured = await fastestFive(
      'POST .../install (core, welding, piping)',
      500,
      async () => {
        count += 1
        const projectId = await newProject(app, own.user, own.accountId, `Hız ${String(count)}`)
        return timed(async () => {
          const res = await postInstall(app, own.user, projectId, ALL)
          expect(res.status).toBe(201)
          await res.arrayBuffer()
        })
      },
    )
    expectWithin(measured, 500)
  })
})

describe('starting a project with a company template of the same size (decision 0033, F19)', () => {
  it('within 500 ms, the first time it is worked out and from what is remembered', async () => {
    const plenty = (): PackagesDeps['limiter'] =>
      createRateLimiter({ now: () => performance.now(), limit: 1000 })
    const packages = { ...real, limiter: plenty() }
    const { app } = harness().app({ packages, projects: { templateLimiter: plenty() } })
    const own = await ownedProject(app)
    await installed(app, own, ALL)
    const { cookie } = own.user
    let count = 0
    const template = async (): Promise<string> => {
      count += 1
      const [id, name] = [randomUUID(), `Şablon ${String(count)}`]
      const body = { id, name }
      const res = await call(app, `/api/projects/${own.projectId}/templates`, { cookie, body })
      expect(res.status).toBe(201)
      return id
    }
    /** Of the account there are at most twenty at a time. */
    const removed = async (id: string): Promise<void> => {
      const path = `/api/accounts/${own.accountId}/templates/${id}/remove`
      expect((await call(app, path, { cookie, body: {} })).status).toBe(200)
    }
    const start = async (templateId: string): Promise<number> => {
      const name = `Şablonla ${String((count += 1))}`
      await retire(harness().db, own)
      const projectId = await newProject(app, own.user, own.accountId, name)
      return timed(async () => {
        const body = { id: randomUUID(), templateId }
        const res = await call(app, `/api/projects/${projectId}/install/template`, { cookie, body })
        expect(res.status).toBe(201)
        await res.arrayBuffer()
      })
    }
    const first = await fastestFive('POST .../install/template (worked out)', 500, async () => {
      const id = await template()
      const ms = await start(id)
      await removed(id)
      return ms
    })
    const known = await template()
    const again = await fastestFive('POST .../install/template (remembered)', 500, () =>
      start(known),
    )
    expectWithin(first, 500)
    expectWithin(again, 500)
  })
})

/** Many rows in another project of another account: what a scan of a whole table would read. */
async function fillAnotherProject(own: OwnedProject): Promise<void> {
  await withClient(harness().db.owner, async (owner) => {
    const at = [own.accountId, own.projectId, own.user.id]
    const run = (text: string): Promise<unknown> => owner.query(text, at)
    await run(
      `insert into record (id, account_id, project_id, type, key, definition_version_id, created_by,
                           updated_by)
       select gen_random_uuid(), $1, $2, 'sample_type', 'k' || g, p.current_definition_id, $3, $3
         from project p cross join generate_series(1, 2000) g where p.id = $2`,
    )
    await run(
      `insert into operation (account_id, project_id, kind, actor_id, created_by,
                              definition_version_id)
       select $1, $2, 'edit', $3, $3, p.current_definition_id
         from project p cross join generate_series(1, 200000) where p.id = $2`,
    )
    // One change per operation, spread over the records.
    await run(
      `insert into record_change (account_id, project_id, operation_id, record_id, record_type,
                                  path, new_value, created_by)
       select $1, $2, o.id, r.id, 'sample_type', 'sample_field', '1', $3
         from (select id, row_number() over () % 2000 as n from operation
                where project_id = $2 and kind = 'edit') o
         join (select id, row_number() over () % 2000 as n from record where project_id = $2) r
           on r.n = o.n`,
    )
    await run(
      `insert into definition_patch (account_id, project_id, base_version_id, patch, created_by)
       select $1, $2, p.current_definition_id, '{"ops": []}', $3
         from project p cross join generate_series(1, 5000) where p.id = $2`,
    )
    await run(
      `with p as (
         insert into party (account_id, project_id, key, name, kind, created_by)
         values ($1, $2, 'p1', 'Örnek Taraf', 'client', $3) returning id)
       insert into invitation (account_id, project_id, email, role_keys, party_id, token_hash,
                               expires_at, created_by)
       select $1, $2, 'davet' || g || '@example.test', array['sample_role'], p.id,
              sha256(convert_to('davet' || g, 'UTF8')), now(), $3
         from p cross join generate_series(1, 5000) g`,
    )
    await owner.query('analyze')
  })
}

/** The text and the plan of every query of the undo check, in the project's scope. */
async function plans(own: OwnedProject): Promise<Readonly<Record<string, string>>> {
  const tokenHash = tokenHashFromCookie(own.user.token)
  if (tokenHash === null) throw new Error('no session')
  const read = async (tx: ScopedDb): Promise<Readonly<Record<string, string>>> => {
    const found: Record<string, string> = {}
    for (const { table, query } of stopQueries(own.projectId)) {
      // The project's id is a parameter in subqueries too. A plan that reads the whole table is
      // chosen only now and then, so the plans below would not show it every time.
      expect(query.compile(tx).sql, table).not.toMatch(/=\s*\w+\."?project_id/)
      const plan = await sql<{ readonly 'QUERY PLAN': string }>`explain ${query}`.execute(tx)
      found[table] = plan.rows.map((r) => r['QUERY PLAN']).join('\n')
    }
    return found
  }
  const request = { tokenHash, userId: own.user.id, projectId: own.projectId }
  const result = await harness().runScope({ ...request, mode: 'read' }, read)
  if (result === null) throw new Error('no access')
  return result.value
}

/** The tables that got their index on project_id in 0009. */
const INDEXED = ['invitation', 'definition_patch', 'operation']

/**
 * How a table's query reads more than its own project's rows: a sequential scan, or an index that
 * does not start with project_id. Empty when every scan is narrow.
 */
async function wideScans(own: OwnedProject, table: string): Promise<readonly string[]> {
  const plan = (await plans(own))[table]
  if (plan === undefined) throw new Error(`${table} is not asked`)
  const narrow = await withClient(harness().db.owner, async (owner) => {
    const r = await owner.query<{ name: string }>(
      `select c.relname as name from pg_index i
         join pg_class c on c.oid = i.indexrelid
         join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
        where a.attname = 'project_id'`,
    )
    return new Set(r.rows.map((row) => row.name))
  })
  const used = [...plan.matchAll(/(?:using|Bitmap Index Scan on) (\w+)/g)].map((m) => m[1] ?? '')
  const sequential = [...plan.matchAll(/Seq Scan on \w+/g)].map((m) => m[0])
  if (used.length + sequential.length === 0) throw new Error(`no scan found in: ${plan}`)
  return [...sequential, ...used.filter((name) => !narrow.has(name))]
}

describe('reading an installed project next to a large one (decision 0012 §10)', () => {
  let app: Hono
  let large: OwnedProject
  let own: OwnedProject

  beforeAll(async () => {
    app = harness().app({ packages: real }).app
    large = await ownedProject(app, 'Büyük Proje')
    await installed(app, large, ['core'])
    await fillAnotherProject(large)
    own = await ownedProject(app, 'Ölçülen Proje')
    await reverted(app, own, await installed(app, own, ALL))
    await installed(app, own, ALL)
  })

  it('stays under 100 ms', async () => {
    const measured = await fastestFive('GET /api/projects/:id with canRevert', 100, () =>
      timed(async () => {
        const view = await viewProject(app, own.user, own.projectId)
        expect(view.install?.canRevert).toBe(true)
      }),
    )
    expectWithin(measured, 100)
  })

  it('reads only its own rows', async () => {
    const rows = await withClient(harness().db.owner, async (owner) => {
      const r = await owner.query<{ operations: number; changes: number }>(
        `select (select count(*)::int from operation where project_id = $1) as operations,
                (select count(*)::int from record_change where project_id = $1) as changes`,
        [large.projectId],
      )
      return r.rows[0]
    })
    expect(rows?.operations).toBeGreaterThanOrEqual(200_000)
    expect(rows?.changes).toBeGreaterThanOrEqual(200_000)

    for (const name of INDEXED) expect(await wideScans(own, name), name).toEqual([])

    // The check sees a missing index. PostgreSQL 18 then reads another index from end to end, so
    // looking for `Seq Scan` alone would miss it.
    await withClient(harness().db.owner, (owner) =>
      owner.query(
        'drop index invitation_project_idx, definition_patch_project_idx, operation_project_idx',
      ),
    )
    for (const name of INDEXED) expect(await wideScans(own, name), name).not.toEqual([])
  })
})
