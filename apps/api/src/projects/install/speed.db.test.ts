// The two measurements of decision 0012 §10, on a real scratch database as the application role:
// installing the repository's packages, and reading an installed project whose undo check runs next
// to another project with 200,000 operations and changes. Also that the queries of that check on the
// tables 0009 gave an index read only the project's own rows.
import { sql, type ScopedDb } from '@qualitek/db/query'
import { withClient } from '@qualitek/db/testing'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { PackagesDeps } from '../../app.ts'
import { tokenHashFromCookie } from '../../auth/session-token.ts'
import { loadCatalog } from '../../packages/catalog.ts'
import { packagesDeps } from '../../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../../test-support/db-harness.ts'
import {
  installed,
  ownedProject,
  postInstall,
  reverted,
  viewProject,
  type OwnedProject,
} from '../../test-support/installs.ts'
import { newProject } from '../../test-support/projects.ts'
import { stopQueries } from './table-classes.ts'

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

const median = (values: readonly number[]): number => {
  const sorted = values.toSorted((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)] ?? Number.NaN
}

const report = (what: string, times: readonly number[]): void => {
  const all = times.map((t) => t.toFixed(1)).join(', ')
  process.stdout.write(`${what}: median ${median(times).toFixed(1)} ms [${all}]\n`)
}

async function timed(fn: () => Promise<void>): Promise<number> {
  const start = performance.now()
  await fn()
  return performance.now() - start
}

describe('installing (decision 0012 §10)', () => {
  it('three packages from the cache: the median of five stays well under a second', async () => {
    const fill = await timed(() => {
      expect(real.installs.resolve(ALL).kind).toBe('ready')
      return Promise.resolve()
    })
    process.stdout.write(`filling the cache with three packages: ${fill.toFixed(1)} ms\n`)
    const { app } = harness().app({ packages: real })
    const own = await ownedProject(app)
    const times: number[] = []
    for (let i = 0; i < 5; i += 1) {
      const projectId = await newProject(app, own.user, own.accountId, `Hız ${String(i)}`)
      times.push(
        await timed(async () => {
          const res = await postInstall(app, own.user, projectId, ALL)
          expect(res.status).toBe(201)
          await res.arrayBuffer()
        }),
      )
    }
    report('POST .../install (core, welding, piping)', times)
    expect(median(times)).toBeLessThan(500)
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
      `insert into operation (account_id, project_id, kind, actor_id, created_by)
       select $1, $2, 'edit', $3, $3 from generate_series(1, 200000)`,
    )
    // One change per operation, spread over the records.
    await run(
      `insert into record_change (account_id, project_id, operation_id, record_id, path, new_value,
                                  created_by)
       select $1, $2, o.id, r.id, 'sample_field', '1', $3
         from (select id, row_number() over () % 2000 as n from operation where project_id = $2) o
         join (select id, row_number() over () % 2000 as n from record where project_id = $2) r
           on r.n = o.n`,
    )
    await run(
      `insert into definition_patch (account_id, project_id, base_version_id, patch, created_by)
       select $1, $2, p.current_definition_id, '{"ops": []}', $3
         from project p cross join generate_series(1, 5000) where p.id = $2`,
    )
    await run(
      `insert into invitation (account_id, project_id, email, expires_at, created_by)
       select $1, $2, 'davet' || g || '@example.test', now(), $3 from generate_series(1, 5000) g`,
    )
    await owner.query('analyze')
  })
}

/** The plan of every query of the undo check, run in the project's scope as the application role. */
async function plans(own: OwnedProject): Promise<Readonly<Record<string, string>>> {
  const tokenHash = tokenHashFromCookie(own.user.token)
  if (tokenHash === null) throw new Error('no session')
  const read = async (tx: ScopedDb): Promise<Readonly<Record<string, string>>> => {
    const found: Record<string, string> = {}
    for (const { table, query } of stopQueries(own.projectId)) {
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
  it('stays under 100 ms and reads only its own rows', async () => {
    const { app } = harness().app({ packages: real })
    const large = await ownedProject(app, 'Büyük Proje')
    await installed(app, large, ['core'])
    await fillAnotherProject(large)
    const own = await ownedProject(app, 'Ölçülen Proje')
    await reverted(app, own, await installed(app, own, ALL))
    await installed(app, own, ALL)

    const times: number[] = []
    for (let i = 0; i < 6; i += 1) {
      times.push(
        await timed(async () => {
          const view = await viewProject(app, own.user, own.projectId)
          expect(view.install?.canRevert).toBe(true)
        }),
      )
    }
    // The first one warms the connections and caches up.
    report('GET /api/projects/:id with canRevert', times.slice(1))
    expect(median(times.slice(1))).toBeLessThan(100)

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
