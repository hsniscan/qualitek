/**
 * The ids of the records a way opens, worked out from the known end: the party (decision 0014 §8, rules 1, 3 and 4).
 * A set may name records of another type or deleted ones; the row filter asks both of the row itself.
 */
import { sql } from '@qualitek/db/query'
import { farEnd, liveLink, nearEnd } from './link-walk.ts'
import {
  both,
  column,
  either,
  existing,
  givenRecords,
  heldBy,
  inProject,
  isParty,
} from './sql-parts.ts'
import type { Condition, Fragment, InProject, PartyColumn } from './sql-parts.ts'
import type { Holder, LinkStep, Way } from './types.ts'

type Via = Extract<Way, { kind: 'via' }>
type Shared = Extract<Way, { kind: 'shared' }>

/** The ways a column of the record itself answers. */
export const COLUMN_OF = {
  owner: 'party_id',
  second: 'second_party_id',
  creator: 'created_party_id',
} as const satisfies Partial<Record<Way['kind'], PartyColumn>>

export const partyColumn = ({ kind }: Way): PartyColumn | undefined =>
  Object.hasOwn(COLUMN_OF, kind) ? COLUMN_OF[kind as keyof typeof COLUMN_OF] : undefined

/** Whether the owner of the record is a party of one of the kinds; a record without an owner is nobody's to share. */
export const sharedOwner = (alias: string, { ownerKinds }: Shared, at: InProject): Condition =>
  sql<boolean>`${column(alias, 'party_id')} in (
    select p.id from party p where ${inProject('p', at)} and p.kind = any(${[...ownerKinds]}::text[]))`

const recordsWhere = (type: string, condition: Condition, at: InProject): Fragment =>
  sql`select o.id from record o where ${both(existing('o', type, at), condition)}`

/**
 * The records before a step whose other end is in `ids`, for the step before it: they must exist themselves. Asked of
 * each once, after the links: tens of thousands of welds have a few hundred welders.
 */
const middle = (step: LinkStep, ids: Fragment, at: InProject): Fragment => sql`
  select m.id from record m where ${existing('m', step.from, at)} and m.id = any (array(
    select distinct ${nearEnd('l', step)} from record_link l
     where ${liveLink('l', step.field, at)} and ${farEnd('l', step)} = any (array(${ids}))))`

/** The records of the type the holder has, from what is known: its party column or the assignments of the party. */
const heldRecords = (type: string, holder: Holder, partyId: string, at: InProject): Fragment =>
  holder === 'assigned'
    ? sql`select s.id from record s
           where ${existing('s', type, at)} and s.id = any (array(${givenRecords(partyId, at)}))`
    : sql`select s.id from record s
           where ${both(existing('s', type, at), heldBy('s', holder, partyId, at))}`

/**
 * Sets that several ways of one statement go through, each worked out once in a `with` query of its own. The list of
 * operations asks for the records of every type together: there the work given to a company is where most ways start.
 */
export interface SharedSets {
  /** The set under the key, made when it is asked for first; null: only one way goes through it. */
  readonly take: (key: string, make: () => Fragment) => Fragment | null
  /** `name as (...)`, each after those it reads. */
  readonly queries: () => readonly Fragment[]
}

/** What the records a way reaches from step `at` on are called; the same for two ways is the same set. */
const keyOf = ({ link, holder }: Via, at: number, partyId: string): string =>
  JSON.stringify([link.slice(at), link.at(-1)?.to, holder, partyId])

/** `ways`: every way of the statement, each with its party. */
export function sharedSets(ways: readonly (readonly [Way, partyId: string])[]): SharedSets {
  const keys = ways.flatMap(([way, partyId]) =>
    way.kind === 'via'
      ? [0, ...way.link.map((_step, i) => i + 1)].map((i) => keyOf(way, i, partyId))
      : [],
  )
  const isShared = new Set(keys.filter((key, i) => keys.indexOf(key) !== i))
  const made = new Map<string, Fragment>()
  const nameOf = (key: string): Fragment => sql.id(`set_${String([...made.keys()].indexOf(key))}`)
  return {
    take: (key, make) => {
      if (!isShared.has(key)) return null
      if (!made.has(key)) made.set(key, make())
      return sql`select id from ${nameOf(key)}`
    },
    queries: () => [...made].map(([key, query]) => sql`${nameOf(key)} as materialized (${query})`),
  }
}

/** Each step is a set of its own, from the held records towards the row; one join over all of them takes seconds. */
function viaSet(
  way: Via,
  partyId: string,
  at: InProject,
  shared: SharedSets | undefined,
): Fragment | null {
  const { link, holder } = way
  const [first] = link
  const last = link.at(-1)
  if (first === undefined || last === undefined) return null
  /** The records the way passes before step `i`; after the last step, those the holder has. */
  const passed = (i: number): Fragment => {
    const make = (): Fragment => {
      const step = link[i]
      return step === undefined
        ? heldRecords(last.to, holder, partyId, at)
        : middle(step, passed(i + 1), at)
    }
    return shared?.take(keyOf(way, i, partyId), make) ?? make()
  }
  const whole = shared?.take(keyOf(way, 0, partyId), () => middle(first, passed(1), at))
  if (whole) return whole
  if (link.length === 1 && holder !== 'assigned') {
    return sql`
      select ${nearEnd('l', first)} from record s
        join record_link l on ${farEnd('l', first)} = s.id and ${liveLink('l', first.field, at)}
       where ${both(existing('s', first.to, at), heldBy('s', holder, partyId, at))}`
  }
  return sql`
    select ${nearEnd('l', first)} from record_link l
     where ${liveLink('l', first.field, at)} and ${farEnd('l', first)} = any (array(${passed(1)}))`
}

/** What a record says of itself, in one condition on its party columns; null: none of the ways asks that. */
export function ownCondition(
  alias: string,
  ways: readonly Way[],
  partyId: string,
): Condition | null {
  const own = ways.flatMap((way) => {
    const name = partyColumn(way)
    return name === undefined ? [] : [isParty(alias, name, partyId)]
  })
  return own.length === 0 ? null : either(own)
}

/** The records of the type that exist and whose owner is of a kind everybody of the scope sees. */
export const sharedRecords = (
  type: string,
  ways: readonly Way[],
  at: InProject,
): readonly Fragment[] =>
  ways.flatMap((way) =>
    way.kind === 'shared' ? [recordsWhere(type, sharedOwner('o', way, at), at)] : [],
  )

/** What other rows point to, records of another type and deleted ones among them. */
export function openedSets(
  ways: readonly Way[],
  partyId: string,
  at: InProject,
  shared?: SharedSets,
): readonly Fragment[] {
  return ways.flatMap((way): Fragment[] => {
    if (way.kind === 'assigned') return [givenRecords(partyId, at)]
    const set = way.kind === 'via' ? viaSet(way, partyId, at, shared) : null
    return set === null ? [] : [set]
  })
}

/** One select for each set the ways need; none when no way can open anything. */
export function waySets(
  type: string,
  ways: readonly Way[],
  partyId: string,
  at: InProject,
  shared?: SharedSets,
): readonly Fragment[] {
  const own = ownCondition('o', ways, partyId)
  return [
    ...(own === null ? [] : [recordsWhere(type, own, at)]),
    ...sharedRecords(type, ways, at),
    ...openedSets(ways, partyId, at, shared),
  ]
}
