/**
 * The same ways asked of one row, from the row outwards: which permit covers it, by which ways, and whether the
 * condition of a `whole` holds. Asked only for the rows that are given, so nothing here works out a set.
 */
import { sql } from '@qualitek/db/query'
import { walk } from './link-walk.ts'
import { heldBy, isParty, NEVER, ofType } from './sql-parts.ts'
import type { Condition, InProject } from './sql-parts.ts'
import type { Way, Whole } from './types.ts'
import { partyColumn, sharedOwner } from './way-sets.ts'

/** Whether the way opens the record; `alias` is known to exist and to be of the type of the way. */
export function opens(alias: string, way: Way, partyId: string, at: InProject): Condition {
  const name = partyColumn(way)
  if (name !== undefined) return isParty(alias, name, partyId)
  if (way.kind === 'shared') return sharedOwner(alias, way, at)
  if (way.kind !== 'via') return NEVER
  const { from, where, last } = walk(alias, way.link, at, 'live')
  const held = heldBy(last, way.holder, partyId)
  if (held === null) return NEVER
  // `offset 0` changes no answer: without it the database may work out everything the way opens and look the row up in
  // that, which for a page of a hundred rows takes longer than the list itself (rule 8)
  return sql<boolean>`exists (select 1 from ${from} where ${where} and ${held} offset 0)`
}

/** Whether every record the link reaches is the holder's, and there is one. */
export function holds(
  alias: string,
  { link, holder }: Whole,
  partyId: string,
  at: InProject,
): Condition {
  const { from, where, last } = walk(alias, link, at, 'any')
  const held = heldBy(last, holder, partyId)
  const type = link.at(-1)?.to
  if (held === null || type === undefined) return NEVER
  return sql<boolean>`coalesce((
    select bool_and((${ofType(last, type)} and ${held}) is true) from ${from} where ${where}), false)`
}
