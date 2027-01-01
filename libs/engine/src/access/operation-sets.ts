/**
 * The older operations, asked with sets of records that are worked out once: whoever has little in a project would have
 * the whole history asked change by change (decision 0014 §8 rule 7). It gives what changeFilter gives, which asks the
 * record itself; the tests hold both against rules written by hand.
 *
 * Only what most changes are asked is a set: whether the record is seen, once for each reach. A file that is closed on
 * some records, an assignment and a deleted record are few, and are asked of their record.
 */
import { sql } from '@qualitek/db/query'
import { armsOf, assignedFilter, showsClosable, targetFilter } from './change-filter.ts'
import type { ChangeArm, Doubts } from './change-filter.ts'
import { ASSIGNED, DELETED } from './marks-of-change.ts'
import { changesOf, changesWhere, hasTarget, KEY, keyOf } from './operation-sql.ts'
import type { Stage } from './operation-sql.ts'
import { readGrants } from './read-grants.ts'
import { coveredSets, coversAny } from './row-filter.ts'
import { ALWAYS, both, either, inProject, inSet, NEVER, union } from './sql-parts.ts'
import type { Condition, Fragment, InProject } from './sql-parts.ts'
import type { Access } from './types.ts'

export interface OperationSets {
  /** What goes into the `with` of the statement. */
  readonly queries: readonly Fragment[]
  /** Whether the changes of all these records are few enough to be fetched; known when the sets are there. */
  readonly isSmall: Condition
  /** The ids of the operations with a change that is told, by the changes of the records. */
  readonly fetched: Fragment
  readonly stage: Stage
}

const name = (group: number): Fragment => sql.id(`seen_${String(group)}`)
const GONE = sql.id('gone')
const MINE = sql.id('mine')
const seenIn = (group: number): Condition =>
  inSet(sql`c.record_id`, sql`select unnest(s.ids) from ${name(group)} s`)

/** A condition for each type; `x` is the record of the change `c`. */
export type ByType = readonly (readonly [type: string, condition: Condition])[]

export function byType(cases: ByType): Condition {
  if (cases.length === 0) return NEVER
  const asked = cases.map(([type, condition]) => sql`when ${type} then ${condition}`)
  return sql<boolean>`case x.type ${sql.join(asked, sql` `)} else false end`
}

/** `x` is looked up for the change, which `offset 0` keeps so: there are few to ask. */
const ofRecord = (condition: Condition, cases: ByType, at: InProject): Condition =>
  cases.length === 0
    ? NEVER
    : sql<boolean>`exists (
        select 1 from record x where x.id = c.record_id
           and ${both(inProject('x', at), condition, byType(cases))} offset 0)`

const keyIn = (keys: readonly string[]): Condition =>
  sql<boolean>`${KEY} = any(${[...keys]}::text[])`

/**
 * The same as keyIn of a change that is of one of the kinds `all`. Most paths are open wherever they can be told at all,
 * which the path alone says: putting the text together for each of a million changes is what takes the time.
 */
function openIn(open: readonly string[], all: readonly string[]): Condition {
  const isOpen = new Set(open)
  const closed = all.filter((key) => !isOpen.has(key)).map((key) => key.slice(key.indexOf(' ') + 1))
  if (closed.length === 0) return ALWAYS
  return sql<boolean>`(c.path <> all(${[...new Set(closed)]}::text[]) or ${keyIn(open)})`
}

/** The arms of every type, the first of each together, then the second: as many sets as somebody has reaches. */
function groupsOf(access: Access, doubts: Doubts): readonly (readonly ChangeArm[])[] {
  const byType = readGrants(access).map((read) => armsOf(read, doubts))
  const count = Math.max(0, ...byType.map((arms) => arms.length))
  return Array.from({ length: count }, (_v, i) => byType.flatMap((arms) => arms[i] ?? []))
}

function groupCondition(
  arms: readonly ChangeArm[],
  group: number,
  keys: readonly string[],
  at: InProject,
): Condition {
  const open = arms.flatMap(({ grant, open: paths }) =>
    paths.map((path) => keyOf(grant.type, path)),
  )
  const closable = arms.flatMap((arm) =>
    arm.closable.map((fields) =>
      both(
        keyIn(fields.paths.map((path) => keyOf(arm.grant.type, path))),
        ofRecord(ALWAYS, [[arm.grant.type, showsClosable(arm, fields, 'x', at)]], at),
      ),
    ),
  )
  // the record first and once: most changes of a large operation are of records somebody narrow does not see
  return both(seenIn(group), either([openIn(open, keys), ...closable]))
}

/** How many records there are: of all sets, and only when those are few, of the deleted ones. */
function fewRecords(sets: readonly Fragment[], hasGone: boolean, most: number): Condition {
  const sizes = sets.map((_ids, i) => sql`(select cardinality(s.ids) from ${name(i)} s)`)
  const isSmall = sql<boolean>`${sql.join(sizes, sql` + `)} <= ${most}`
  if (!hasGone) return isSmall
  return sql<boolean>`case when ${isSmall} then (select cardinality(g.ids) from ${GONE} g) <= ${most} else false end`
}

export interface SetLimits {
  /** Up to so many records and changes of them these are fetched; with more, the operations are walked. */
  readonly fetched: { readonly records: number; readonly changes: number }
  /** Of coveredSets. */
  readonly lookedUp: number
}

/** Null: the person reads no type. */
export function operationSets(
  access: Access,
  {
    keys,
    limits,
    doubts,
  }: {
    readonly keys: readonly string[]
    readonly limits: SetLimits
    readonly doubts: Doubts
  },
  at: InProject,
): OperationSets | null {
  const groups = groupsOf(access, doubts)
  if (groups.length === 0) return null
  const { queries, sets } = coveredSets(
    groups.map((arms) => arms.map(({ grant }) => grant)),
    limits.lookedUp,
    at,
  )
  const assigned: ByType = readGrants(access).flatMap((read) => {
    const told = assignedFilter(access, read, at)
    return told === null ? [] : [[read.type, told('c', 'x')] as const]
  })
  const gone: ByType = [...access.compiled.types.keys()].flatMap((type) => {
    const grant = access.record(type, 'delete')
    return grant === null ? [] : [[type, coversAny(grant, 'x', at)] as const]
  })
  const isGone = sql<boolean>`x.deleted_at is not null`
  const isSeen = either(groups.map((_arms, i) => seenIn(i)))
  const told = either([
    ...groups.map((arms, i) => groupCondition(arms, i, keys, at)),
    both(sql<boolean>`c.path = ${ASSIGNED}`, isSeen, ofRecord(ALWAYS, assigned, at)),
    both(sql<boolean>`c.path = ${DELETED}`, ofRecord(isGone, gone, at)),
  ])
  const goneIds = sql`${GONE} as materialized (select array(
    select x.id from record x
     where ${both(inProject('x', at), isGone)} and ${byType(gone)}) as ids)`
  // one array: put together with "||" the database finds no change by its index (0014 §8, "Yazım kuralları")
  const all = union([
    ...sets.map((_ids, i) => sql`select unnest(s.ids) from ${name(i)} s`),
    ...(gone.length === 0 ? [] : [sql`select unnest(g.ids) from ${GONE} g`]),
  ])
  const isFew = fewRecords(sets, gone.length > 0, limits.fetched.records)
  const ofRecords = sql<boolean>`c.record_id = any (array(${all}))`
  const mine = sql`${MINE} as materialized (
    select * from ${changesWhere(both(isFew, ofRecords), keys, at)} limit ${limits.fetched.changes + 1})`
  const target = targetFilter(access, at)
  const stage: Stage = {
    told: (operation) => sql`from ${changesOf(operation, keys, at)} where ${told}`,
    target,
  }
  return {
    queries: [
      ...queries,
      ...sets.map((ids, i) => sql`${name(i)} as materialized (select array(${ids}) as ids)`),
      ...(gone.length === 0 ? [] : [goneIds]),
      mine,
    ],
    isSmall: sql<boolean>`case when ${isFew} then (select count(*) from ${MINE}) <= ${limits.fetched.changes} else false end`,
    fetched: sql`select c.operation_id from ${MINE} c where ${told} and ${hasTarget(target)}`,
    stage,
  }
}
