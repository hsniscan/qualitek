// Demo projects in the database tests (decision 0026 §5): the request, a sample small enough to be filled again and
// again, and everything a project has in the database.
import { randomUUID } from 'node:crypto'
import type { ProjectScope, ScopedDb } from '@qualitek/db/query'
import { withClient, type ScratchDatabase } from '@qualitek/db/testing'
import type { Hono } from 'hono'
import { listProjectTables } from '../../../../db/tests/helpers/catalog.ts'
import { readSample, type Sample } from '../demo/sample.ts'
import { loadCatalog } from '../packages/catalog.ts'
import type { ProjectStore } from '../projects/project-store.ts'
import type { ScopeRunner } from '../projects/route-spec.ts'
import { call } from './fakes.ts'
import { newAccount, registerUser, type TestUser } from './projects.ts'

export const catalog = loadCatalog()

export function wholeSample(): Sample {
  const sample = readSample(catalog)
  if (sample === null) throw new Error('no sample')
  return sample
}

/** The first 1,000 records, in three parts: a record points only to those above it. */
export function smallSample(): Sample {
  const sample = wholeSample()
  return { ...sample, records: sample.records.slice(0, 1000) }
}

export interface Owner {
  readonly user: TestUser
  readonly accountId: string
}

export async function newOwner(app: Hono): Promise<Owner> {
  const user = await registerUser(app)
  return { user, accountId: await newAccount(app, user, 'Örnek Firma') }
}

export interface DemoAnswer {
  readonly status: number
  readonly code: string | null
  readonly project: {
    readonly id: string
    readonly code: string | null
    readonly isDemo: boolean
    readonly demoReady: boolean
    readonly setupPending: boolean
  }
}

/** Opens a demo project, or starts it again with `replaces`. */
export async function postDemo(
  app: Hono,
  { user, accountId }: Owner,
  id: string = randomUUID(),
  replaces?: string,
): Promise<DemoAnswer> {
  const body = { id, timezone: 'Europe/Istanbul', locale: 'tr', replaces }
  const res = await call(app, `/api/accounts/${accountId}/demo`, { body, cookie: user.cookie })
  const { data, error } = (await res.json()) as {
    readonly data: { readonly project: DemoAnswer['project'] } | null
    readonly error: { readonly code: string } | null
  }
  return { status: res.status, code: error?.code ?? null, project: data?.project as never }
}

export type Counts = Readonly<Record<string, number>>

/** Every table of the catalog that belongs to a project -> how many rows this one has in it. */
export const countsOf = (db: ScratchDatabase, projectId: string): Promise<Counts> =>
  withClient(db.owner, async (owner) => {
    const counts: Record<string, number> = {}
    for (const table of await listProjectTables(owner)) {
      const { rows } = await owner.query<{ n: number }>(
        `select count(*)::int as n from public.${table} where project_id = $1`,
        [projectId],
      )
      counts[table] = rows[0]?.n ?? -1
    }
    return counts
  })

export interface Watched {
  readonly store: ProjectStore
  readonly runScope: ScopeRunner
}

/**
 * The store and the scopes of one server, with `after` called for every transaction of a filling, numbered from 1 once
 * it has committed, and `inside` before it commits. What they throw is what cuts the filling off.
 */
export function watched(
  { store, runScope }: Watched,
  {
    after = () => Promise.resolve(),
    inside = () => undefined,
  }: {
    readonly after?: (step: number) => Promise<void>
    readonly inside?: (step: number) => void
  },
): Watched {
  let steps = 0
  const counted = async <T>(run: () => Promise<T>): Promise<T> => {
    steps += 1
    const step = steps
    const value = await run()
    await after(step)
    return value
  }
  return {
    store: {
      ...store,
      openDemo: (args) => counted(() => store.openDemo(args)),
      markDemoReady: (args) => counted(() => store.markDemoReady(args)),
    },
    runScope: <T>(
      request: Parameters<ScopeRunner>[0],
      fn: (tx: ScopedDb, scope: ProjectScope) => Promise<T>,
    ) =>
      counted(() => {
        const step = steps
        return runScope(request, async (tx, scope) => {
          const value = await fn(tx, scope)
          inside(step)
          return value
        })
      }),
  }
}
