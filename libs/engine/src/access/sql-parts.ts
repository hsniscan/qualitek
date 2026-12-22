/**
 * Small pieces of the SQL of the access layer (decision 0014 §8). Names that come from a definition are always
 * parameters; aliases and columns are written in the code.
 */
import { sql } from '@qualitek/db/query'
import type { RawBuilder } from '@qualitek/db/query'
import type { Holder } from './types.ts'

export type Condition = RawBuilder<boolean>
export type Fragment = RawBuilder<unknown>

/** Where the records are: the project of the scope the statement runs in. */
export interface InProject {
  readonly projectId: string
}

export const NEVER: Condition = sql<boolean>`false`
export const ALWAYS: Condition = sql<boolean>`true`

/** A column of a table alias. */
export const column = (alias: string, name: string): Fragment => sql.ref(`${alias}.${name}`)

export const table = (name: string, alias: string): Fragment =>
  sql`${sql.table(name)} ${sql.id(alias)}`

export const both = (...conditions: readonly Condition[]): Condition =>
  sql<boolean>`${sql.join(conditions, sql` and `)}`

export const either = (conditions: readonly Condition[]): Condition =>
  conditions.length === 0 ? NEVER : sql<boolean>`(${sql.join(conditions, sql` or `)})`

export const inProject = (alias: string, { projectId }: InProject): Condition =>
  sql<boolean>`${column(alias, 'project_id')} = ${projectId}::uuid`

export const ofType = (alias: string, type: string): Condition =>
  sql<boolean>`${column(alias, 'type')} = ${type}`

export const isLive = (alias: string): Condition =>
  sql<boolean>`${column(alias, 'deleted_at')} is null`

/** A record of the type that is not deleted, whoever may see it. */
export const existing = (alias: string, type: string, at: InProject): Condition =>
  both(inProject(alias, at), ofType(alias, type), isLive(alias))

/** The columns of a record that name a party; the row filter never looks for one in `data`. */
export type PartyColumn = 'party_id' | 'second_party_id' | 'created_party_id'

export const isParty = (alias: string, name: PartyColumn, partyId: string): Condition =>
  sql<boolean>`${column(alias, name)} = ${partyId}::uuid`

/**
 * Whether the record is the holder's. Null: it cannot be asked yet, so the way opens nothing. The table of the
 * assignments comes with part 4-3b; its condition belongs here, and its set of ids in way-sets.ts.
 */
export function heldBy(alias: string, holder: Holder, partyId: string): Condition | null {
  if (holder === 'assigned') return null
  return isParty(alias, holder === 'owner' ? 'party_id' : 'second_party_id', partyId)
}

/** `ids` is a select of one column. `is true` makes the database work the set out once and look it up (rule 2). */
export const inSet = (value: Fragment, ids: Fragment): Condition =>
  sql<boolean>`(${value} in (${ids})) is true`

export const NO_IDS: Fragment = sql`select null::uuid where false`

/** One select out of many; none gives no row. Not `union all`: with it the list of operations took 3 seconds at times. */
export const union = (sets: readonly Fragment[]): Fragment =>
  sets.length === 0 ? NO_IDS : sql`${sql.join(sets, sql` union `)}`
