// Every column of the tables of the ready packages, for each of their roles: what the definition of a view lets a person
// show, sort or filter by (decision 0021 §4, 6-1a) the list takes, and it refuses the rest with the code of decision
// 0019 §1. The list is asked itself: it says no before it asks the database anything, so one that reaches the database
// has said yes. That the statements run too is held over HTTP (apps/api/src/records/records.db.test.ts).
import { describe, expect, it } from 'vitest'
import type { ScopedDb } from '@qualitek/db/query'
import type { JsonObject } from '@qualitek/definition'
import {
  compileAccess,
  compileRecords,
  effectiveAccess,
  listRecords,
  viewDefinition,
} from '../src/index.ts'
import type { CompiledAccess, CompiledRecords, ListRequest } from '../src/index.ts'
import type { Runs } from '../src/access/readiness.ts'
import { queryPath } from '../src/access/query.ts'
import { person, readRealDefinition } from './support.ts'
import { JOB_VIEW, withJobView } from './view-fixture.ts'

interface Compiled {
  readonly compiled: CompiledAccess
  readonly models: CompiledRecords
}
const compiledOf = (definition: JsonObject): Compiled => ({
  compiled: compileAccess(definition),
  models: compileRecords(definition),
})
const DEFINITIONS = {
  'the ready packages': compiledOf(readRealDefinition()),
  // whole tables and who changed a record last are columns of no ready table
  'a made-up table': compiledOf(withJobView({ columns: [...JOB_VIEW.columns, 'readings'] })),
}
const ROLES = Object.entries(DEFINITIONS).flatMap(([name, { compiled }]) =>
  [...compiled.roles.keys()].map((role) => [name as keyof typeof DEFINITIONS, role] as const),
)
const AT = { projectId: '00000000-0000-4000-8000-0000000000ff' }
/** With everything running a column says nothing of "not yet": what is left is what the list may answer. */
const ALL: Runs = { computed: true, steps: true, rules: true }

const REACHED = new Error('the list asked the database')
const NO_DATABASE = new Proxy<object>(
  {},
  {
    get: () => {
      throw REACHED
    },
  },
) as ScopedDb

describe('what a table shows, sorts and filters by the list takes, and no more', () => {
  const asked = new Set<string>()
  const refused = new Set<string>()
  it.each(ROLES)('%s: %s', async (name, role) => {
    const { compiled, models } = DEFINITIONS[name]
    const access = effectiveAccess(compiled, person([role]))
    const reader = { access, models, userId: AT.projectId, at: AT }
    for (const id of compiled.tables.keys()) {
      const offered = viewDefinition(access, id, ALL)
      if (offered === null) continue
      const { view, grant } = offered
      const answer = async (request: Partial<ListRequest>): Promise<string | null> => {
        const whole = { columns: [], sort: [], offset: 0, limit: 1, ...request }
        try {
          const page = await listRecords(NO_DATABASE, reader, { read: grant }, whole)
          return page.ok ? null : page.code
        } catch (error) {
          if (error === REACHED) return null
          throw error
        }
      }
      for (const { path, sort, filter } of [...view.columns, ...(view.others ?? [])]) {
        const where = `${id}: ${path}`
        const isKnown = queryPath(access, grant, path) !== null
        const no = (code: string): string => (isKnown ? code : 'unknown_field')
        expect(await answer({ columns: [path] }), where).toBeNull()
        const sorted = await answer({ sort: [{ field: path }] })
        expect(sorted, where).toBe(sort === true ? null : no('not_sortable'))
        const filtered = await answer({ filter: { field: path, is: null } })
        expect(filtered, where).toBe(filter === true ? null : no('not_filterable'))
        asked.add(`${name}, ${role}`)
        for (const code of [sorted, filtered]) if (code !== null) refused.add(`${path} ${code}`)
      }
    }
  })

  it('and all of it was asked', () => {
    // a role that reads no table is asked nothing
    expect(asked.size).toBeGreaterThan(10)
    for (const one of ['updated_by not_sortable', 'updated_by not_filterable'])
      expect([...refused]).toContain(one)
    expect([...refused]).toContain('readings not_filterable')
  })
})
