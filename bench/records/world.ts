/**
 * What the record functions are measured on: the data of bench/access/load.ts, with people added. 300 of them opened and
 * changed the welds, and most of what they changed is not in the history, so that the search for their last change walks
 * through all of it. The project has the definition of the ready packages, for the server (http.ts).
 */
import { randomUUID } from 'node:crypto'
import type { ScratchDatabase } from '../../db/src/testing/scratch.ts'
import { compileAccess, compileRecords, effectiveAccess } from '../../libs/engine/src/index.ts'
import type { Access, CompiledAccess } from '../../libs/engine/src/index.ts'
import { readRealDefinition } from '../../libs/engine/tests/support.ts'
import { load, PARTY } from '../access/load.ts'
import type { Loaded } from '../access/load.ts'

export { PARTY }

type Client = Awaited<ReturnType<ScratchDatabase['owner']>>

const PEOPLE = 300
export const definition = readRealDefinition()
const compiled = compileAccess(definition)
export const models = compileRecords(definition)

/** The people the lines of the table are about: their roles and their company. */
export const WHO = {
  sub: { roleKeys: ['subcon_quality'], partyId: PARTY.sub1 },
  lab: { roleKeys: ['ndt_contractor'], partyId: PARTY.labBig },
  both: { roleKeys: ['ndt_contractor', 'third_party'], partyId: PARTY.labBig },
  wide: { roleKeys: ['qc_engineer'], partyId: PARTY.main },
} as const
/** `by`: another definition than that of the ready packages. */
export const accessOf = (who: (typeof WHO)[keyof typeof WHO], by: CompiledAccess = compiled): Access =>
  effectiveAccess(by, { accountOwner: false, isMember: true, people: null, ...who })

interface View {
  readonly columns: readonly (string | { readonly group: string })[]
}

/** The columns of a table of the definition, its groups taken apart. */
function columnsOf(view: string, type: string): readonly string[] {
  const { columns } = (definition['views'] as unknown as Record<string, View>)[view] ?? { columns: [] }
  const group = (name: string): readonly string[] => {
    const field = compiled.types.get(type)?.fields.get(name)
    return [...(field?.items ?? [])].flatMap((item) =>
      [...(field?.inner.keys() ?? [])]
        .map((part) => `${item}.${part}`)
        .filter((path) => compiled.steps(type, path) !== undefined),
    )
  }
  return columns.flatMap((column) => {
    if (typeof column !== 'string') return group(column.group)
    return column.startsWith('group:') ? group(column.slice('group:'.length)) : [column]
  })
}

/** Those of the weld log, and beside them the people of each record. */
export const WELD_LOG = columnsOf('weld_log_grid', 'weld')
const isLinked = (path: string): boolean =>
  compiled.types.get('weld')?.fields.get(path.split(/[.[]/u)[0] ?? '')?.kind === 'link'
export const PLAIN = WELD_LOG.filter((path) => !isLinked(path) && path !== 'company')

export interface World extends Loaded {
  /** Whoever asks: one of the people. */
  readonly me: string
}

/** Fills a freshly migrated database, as its owner. */
export async function loadWorld(client: Client): Promise<World> {
  const loaded = await load(client, definition)
  const users = Array.from({ length: PEOPLE }, () => randomUUID())
  await client.query(
    `insert into app_user (id, email, display_name) select u, u || '@example.test', 'Kişi ' || n
       from unnest($1::uuid[]) with ordinality x (u, n)`,
    [users],
  )
  await client.query(
    `insert into project_member (account_id, project_id, user_id, party_id, created_by)
     select $1, $2, u, ($4::uuid[])[1 + n % cardinality($4::uuid[])], u
       from unnest($3::uuid[]) with ordinality x (u, n)`,
    [loaded.accountId, loaded.projectId, users, Object.values(PARTY)],
  )
  await client.query(
    `update record set created_by = ($1::uuid[])[1 + abs(hashtext(id::text)) % $2],
                       updated_by = ($1::uuid[])[1 + abs(hashtext(key)) % $2]
      where type = 'weld'`,
    [users, PEOPLE],
  )
  await client.query(
    `update record set data = data || jsonb_build_object('area', 'A' || right(key, 1), 'revision', right(key, 1), 'iso_no', key)
      where type = 'isometric'`,
  )
  await client.query(`update record set data = data || '{"process": "GTAW"}' where type = 'wps'`)
  await client.query('vacuum analyze')
  return { ...loaded, me: users[0] ?? '' }
}
