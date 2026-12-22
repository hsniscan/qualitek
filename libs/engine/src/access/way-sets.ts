/**
 * The ids of the records a way opens, worked out from the known end: the party (decision 0014 §8, rules 1, 3 and 4).
 * A set may name records of another type or deleted ones; the row filter asks both of the row itself.
 */
import { sql } from '@qualitek/db/query'
import { farEnd, liveLink, nearEnd } from './link-walk.ts'
import { both, column, either, existing, heldBy, inProject, isParty } from './sql-parts.ts'
import type { Condition, Fragment, InProject, PartyColumn } from './sql-parts.ts'
import type { LinkStep, Way } from './types.ts'

type Via = Extract<Way, { kind: 'via' }>
type Shared = Extract<Way, { kind: 'shared' }>

/** The ways a column of the record itself answers. */
const COLUMN_OF: Partial<Record<Way['kind'], PartyColumn>> = {
  owner: 'party_id',
  second: 'second_party_id',
  creator: 'created_party_id',
}

export const partyColumn = (way: Way): PartyColumn | undefined => COLUMN_OF[way.kind]

/** Whether the owner of the record is a party of one of the kinds; a record without an owner is nobody's to share. */
export const sharedOwner = (alias: string, { ownerKinds }: Shared, at: InProject): Condition =>
  sql<boolean>`${column(alias, 'party_id')} in (
    select p.id from party p where ${inProject('p', at)} and p.kind = any(${[...ownerKinds]}::text[]))`

const recordsWhere = (type: string, condition: Condition, at: InProject): Fragment =>
  sql`select o.id from record o where ${both(existing('o', type, at), condition)}`

/** The records before a step whose other end is in `ids`, for the step before it: they must exist themselves. */
const middle = (step: LinkStep, ids: Fragment, at: InProject): Fragment => sql`
  select distinct ${nearEnd('l', step)} from record_link l
    join record m on m.id = ${nearEnd('l', step)} and ${existing('m', step.from, at)}
   where ${liveLink('l', step.field, at)} and ${farEnd('l', step)} = any (array(${ids}))`

/** Each step is a set of its own, from the held records towards the row; one join over all of them takes seconds. */
function viaSet({ link, holder }: Via, partyId: string, at: InProject): Fragment | null {
  const [first, ...rest] = link
  const last = link.at(-1)
  const held = heldBy('s', holder, partyId)
  if (first === undefined || last === undefined || held === null) return null
  if (rest.length === 0) {
    return sql`
      select ${nearEnd('l', first)} from record s
        join record_link l on ${farEnd('l', first)} = s.id and ${liveLink('l', first.field, at)}
       where ${both(existing('s', first.to, at), held)}`
  }
  const start = sql`select s.id from record s where ${both(existing('s', last.to, at), held)}`
  const ids = rest.reduceRight((reached, step) => middle(step, reached, at), start)
  return sql`
    select ${nearEnd('l', first)} from record_link l
     where ${liveLink('l', first.field, at)} and ${farEnd('l', first)} = any (array(${ids}))`
}

/** One select for each set the ways need; none when no way can open anything. */
export function waySets(
  type: string,
  ways: readonly Way[],
  partyId: string,
  at: InProject,
): readonly Fragment[] {
  const own = ways.flatMap((way) => {
    const name = partyColumn(way)
    return name === undefined ? [] : [isParty('o', name, partyId)]
  })
  const others = ways.flatMap((way): Fragment[] => {
    if (way.kind === 'shared') return [recordsWhere(type, sharedOwner('o', way, at), at)]
    // way.kind 'assigned': the ids of record_assignment, part 4-3b
    const set = way.kind === 'via' ? viaSet(way, partyId, at) : null
    return set === null ? [] : [set]
  })
  return own.length === 0 ? others : [recordsWhere(type, either(own), at), ...others]
}
