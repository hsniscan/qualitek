/**
 * The row filter (decision 0014 §1, §8): a grant as SQL, and the only place where a right becomes SQL. `covers` goes
 * into the where clause of every list, count and single read; `marks` is a column of the rows that are given, and says
 * for each of them which permits cover it, for the projection.
 *
 *   const rows = rowFilter(grant, scope)
 *   select r.*, ${rows.marks('r')} as marks from record r where ${rows.covers('r')} order by r.key limit 100
 *   project(row, rows.marksOf(row.marks, row.id))
 *
 * No grant, no filter: who may not read the type has nothing to call it with.
 */
import { sql } from '@qualitek/db/query'
import type { RawBuilder } from '@qualitek/db/query'
import { requireGrant } from './grant.ts'
import type { Grant, GrantAction, RecordGrant, SeeAction } from './grant.ts'
import { rowMarks } from './row-marks.ts'
import type { PermitMark, RowMarks } from './row-marks.ts'
import {
  ALWAYS,
  both,
  column,
  either,
  existing,
  inProject,
  inSet,
  isDeleted,
  isLive,
  NEVER,
  ofType,
  union,
} from './sql-parts.ts'
import type { Condition, Fragment, InProject } from './sql-parts.ts'
import type { Permit, Way } from './types.ts'
import { holds, opens } from './way-probes.ts'
import { stampedColumn } from './stamped.ts'
import type { Stamped } from './stamped.ts'
import { openedSets, ownCondition, sharedRecords, sharedSets, waySets } from './way-sets.ts'

/** The answers for one row in the order of the questions; null: a way that did not open it, or a row not asked. */
type Answers = readonly (boolean | null)[] | null

export type MarkColumn = Stamped<Answers>

export interface RowFilter<A extends GrantAction = GrantAction> {
  readonly grant: Grant<A>
  /**
   * Records of the type that are not deleted, seen or not: for the targets of a link, which are marked afterwards. Of
   * the filter of the bin (binFilter) those that are deleted.
   */
  readonly exists: (alias: string) => Condition
  /** The records the person sees. */
  readonly covers: (alias: string) => Condition
  /**
   * One column; `alias` is a row of `record` with its id, type, project, party columns and deleted_at. `asked`: 'many'
   * where a page of rows points to these; the answers are the same, only the time is not (isHub).
   */
  readonly marks: (alias: string, asked?: 'few' | 'many') => RawBuilder<MarkColumn>
  /**
   * The value of that column, read back. That of any other filter is an error, also of one made with the same grant: in
   * a row that carries the marks of a list and of its links side by side, make a filter for each of them. `id`: that of
   * the row they are read for, as the database gives it; the marks of another row are an error too.
   */
  readonly marksOf: (value: unknown, id: string) => RowMarks<A>
}

/** The conditions of a permit on one row, in the order their answers are read; null: every record is covered. */
interface Questions {
  /** One per way when a way has a `whole`, whose answer is then needed; otherwise one for all of them. */
  readonly perWay: boolean
  readonly ways: readonly Way[]
  readonly partyId: string | null
}

const hasWhole = (way: Way): boolean => way.kind === 'via' && way.whole !== undefined

const questionsOf = ({ reach, partyId }: Permit): Questions | null =>
  reach === 'all' ? null : { perWay: reach.some(hasWhole), ways: reach, partyId }

const countOf = (asked: Questions | null): number => {
  if (asked === null) return 0
  return asked.perWay ? asked.ways.length : 1
}

/**
 * A way back over one link: hundreds of records can point to the row, and one that is not seen has all of them looked
 * at. 200 welds stand on 150 lines of 290 isometrics each: that took 380 ms, and the set of the lines a company has
 * isometrics on takes 15. Not over more links: what an NDT company reaches in two steps are most of the welds.
 */
const isHub = (way: Way): boolean =>
  way.kind === 'via' &&
  way.link.length === 1 &&
  way.link[0]?.reverse === true &&
  way.holder !== 'assigned'

/** A narrow permit without a party (effectiveAccess makes none) opens nothing, not even what is shared. */
function askedOf(
  { perWay, ways, partyId }: Questions,
  { alias, type, many }: { readonly alias: string; readonly type: string; readonly many: boolean },
  at: InProject,
): Fragment[] {
  if (partyId === null) return perWay ? ways.map(() => NEVER) : [NEVER]
  const opened = ways.map((way) =>
    many && isHub(way)
      ? inSet(column(alias, 'id'), union(waySets(type, [way], partyId, at)))
      : opens(alias, way, partyId, at),
  )
  if (!perWay) return [sql`${either(opened)} is true`]
  return ways.map((way, i) => {
    const whole = way.kind === 'via' ? way.whole : undefined
    const answer = whole === undefined ? ALWAYS : holds(alias, whole, partyId, at)
    return sql`case when ${opened[i] ?? NEVER} then ${answer} end`
  })
}

/**
 * What the answers of one permit say; none of them is asked when it covers everything. A row without answers is deleted
 * or of another type: no permit covers it, not even one for every record.
 */
function markOf(questions: Questions | null, answers: Answers): PermitMark {
  if (answers === null) return false
  if (questions === null) return true
  if (!questions.perWay) return answers[0] === true
  const opened = answers.flatMap((whole, way) => (whole === null ? [] : [{ way, whole }]))
  return opened.length === 0 ? false : opened
}

/**
 * The ways of all narrow permits for each party, a way several permits share only once; null: a permit covers every
 * record. The permits of a grant are those of one person and so of one party.
 */
function waysByParty({ permits }: Grant): ReadonlyMap<string, readonly Way[]> | null {
  const parties = new Map<string, ReadonlySet<Way>>()
  for (const { reach, partyId } of permits) {
    if (reach === 'all') return null
    if (partyId === null) continue
    parties.set(partyId, new Set([...(parties.get(partyId) ?? []), ...reach]))
  }
  return new Map([...parties].map(([partyId, ways]) => [partyId, [...ways]]))
}

/** The ids of the records the grant covers, among others of the kind `waySets` names; null: every record. */
function setsOf(grant: Grant, at: InProject): readonly Fragment[] | null {
  const parties = waysByParty(grant)
  return parties && [...parties].flatMap(([party, ways]) => waySets(grant.type, ways, party, at))
}

function inScope(grant: Grant, at: InProject): (alias: string) => Condition {
  const sets = setsOf(grant, at)
  if (sets === null) return () => ALWAYS
  return sets.length === 0 ? () => NEVER : (alias) => inSet(column(alias, 'id'), union(sets))
}

/** `covers` asked of one row that exists, from the row outwards: for a few rows of any type (operation-list.ts). */
export function coversRow(grant: Grant, alias: string, at: InProject): Condition {
  const parties = waysByParty(grant)
  if (parties === null) return ALWAYS
  return either(
    [...parties].flatMap(([party, ways]) => ways.map((way) => opens(alias, way, party, at))),
  )
}

/**
 * Whether the person sees the row and this field of it: what `shows` of its view says (row-view.ts), asked in the
 * database, for a number of rows nobody reads. The permit that covers the row must show the field too, and a way with a
 * `whole` that closes the field opens it only where the condition of that holds.
 */
export function showsField(grant: Grant, path: string, alias: string, at: InProject): Condition {
  const asked = grant.permits.filter(({ visible }) => visible.has(path))
  if (asked.some(({ reach }) => reach === 'all')) return ALWAYS
  return either(
    asked.flatMap(({ reach, partyId }) => {
      if (reach === 'all' || partyId === null) return []
      return reach.map((way) => {
        const opened = opens(alias, way, partyId, at)
        const whole = way.kind === 'via' ? way.whole : undefined
        if (whole?.closes.has(path) !== true) return opened
        return both(opened, holds(alias, whole, partyId, at))
      })
    }),
  )
}

/**
 * `coversRow` of a record that may be deleted, of the type of the grant and in the project. Only the record asked for
 * may be: what a way goes through has to be live, links and records, so a deleted record whose links ended with it is
 * covered by no way of that kind.
 *
 * It says that a deleted record is there, which a list of records must not say to whoever may not delete. It does not
 * leave this folder, and who calls it is written down in tests/change-filter.test.ts.
 */
export const coversAny = (grant: Grant, alias: string, at: InProject): Condition =>
  both(inProject(alias, at), ofType(alias, grant.type), coversRow(grant, alias, at))

/** Every record of these types: read once and in no need of a union, which sorts them or hashes them again. */
const everySet = (types: readonly string[], at: InProject): Fragment => sql`
  select r.id from record r
   where ${inProject('r', at)} and r.type = any(${[...types]}::text[]) and ${isLive('r')}`

/**
 * The ids of every record each group of grants covers, of several types in one statement; `queries` go into its `with`.
 * The same rows as `covers` of each grant. But what more than one of them starts from is worked out once, and a record
 * whose own column says that it is covered is not looked up a second time.
 *
 * `lookedUp`: up to so many records of a type are looked up by their ids; for more of them it is faster to read every
 * record of the type. Another number changes the time, never the answer.
 */
export function coveredSets(
  groups: readonly (readonly Grant[])[],
  lookedUp: number,
  at: InProject,
): { readonly queries: readonly Fragment[]; readonly sets: readonly Fragment[] } {
  const ways = groups
    .flat()
    .flatMap((grant) =>
      [...(waysByParty(grant) ?? [])].flatMap(([party, all]) =>
        all.map((way) => [way, party] as const),
      ),
    )
  const shared = sharedSets(ways)
  const opened: Fragment[] = []
  const narrowSets = ({ type }: Grant, party: string, all: readonly Way[]): Fragment[] => {
    const live = existing('r', type, at)
    const own = ownCondition('r', all, party)
    const others = openedSets(all, party, at, shared)
    const recordsOf = (...conditions: readonly Condition[]): Fragment =>
      sql`select r.id from record r where ${both(...conditions)}`
    if (others.length === 0) return own === null ? [] : [recordsOf(live, own)]
    // what other rows point to may be deleted or of another type: a few are looked up, for many all records are read,
    // once for both questions. The size is known when the set is there, and only one of the two runs.
    const name = sql.id(`opened_${String(opened.length)}`)
    opened.push(sql`${name} (id) as materialized (${union(others)})`)
    const ids = sql`select o.id from ${name} o`
    const isFew = sql<boolean>`(select count(*) from ${name}) <= ${lookedUp}`
    return [
      ...(own === null ? [] : [recordsOf(isFew, live, own)]),
      recordsOf(isFew, live, sql<boolean>`r.id = any (array(${ids}))`),
      recordsOf(
        sql<boolean>`not ${isFew}`,
        live,
        either([...(own === null ? [] : [own]), inSet(sql`r.id`, ids)]),
      ),
    ]
  }
  const sets = groups.map((grants) => {
    const whole = grants.filter((grant) => waysByParty(grant) === null).map(({ type }) => type)
    const narrow = grants.flatMap((grant) =>
      [...(waysByParty(grant) ?? [])].flatMap(([party, all]) => [
        ...narrowSets(grant, party, all),
        ...sharedRecords(grant.type, all, at),
      ]),
    )
    return union([...(whole.length === 0 ? [] : [everySet(whole, at)]), ...narrow])
  })
  return { queries: [...shared.queries(), ...opened], sets }
}

const isAnswers = (value: unknown, length: number): value is Answers =>
  value === null ||
  (Array.isArray(value) &&
    value.length === length &&
    value.every((v) => v === null || typeof v === 'boolean'))

/** The marks out of the answers, which stand one after the other in the order of the permits. */
function readAnswers(value: Answers, questions: readonly (Questions | null)[]): PermitMark[] {
  let start = 0
  return questions.map((asked) => {
    const answers = value === null ? null : value.slice(start, start + countOf(asked))
    start += countOf(asked)
    return markOf(asked, answers)
  })
}

/** Which rows a filter is about, whoever sees them, and which of them the person does. */
interface Among {
  readonly exists: (alias: string) => Condition
  readonly scope: (alias: string) => Condition
}

function filterAmong<A extends GrantAction>(
  grant: Grant<A>,
  at: InProject,
  { exists, scope }: Among,
): RowFilter<A> {
  const questions = grant.permits.map(questionsOf)
  const length = questions.reduce((sum, q) => sum + countOf(q), 0)
  const column = stampedColumn('marks', (v): v is Answers => isAnswers(v, length))
  return {
    grant,
    exists,
    covers: (alias) => both(exists(alias), scope(alias)),
    marks: (alias, asks = 'few') => {
      const row = { alias, type: grant.type, many: asks === 'many' }
      const answers = questions.flatMap((q) => (q === null ? [] : askedOf(q, row, at)))
      const asked = sql`case when ${exists(alias)} then array[${sql.join(answers)}]::boolean[] end`
      return column.write(alias, asked)
    },
    marksOf: (value, id) => rowMarks(grant, readAnswers(column.read(value, id), questions), id),
  }
}

export function rowFilter<A extends GrantAction>(grant: Grant<A>, at: InProject): RowFilter<A> {
  requireGrant(grant)
  return filterAmong(grant, at, {
    exists: (alias) => existing(alias, grant.type, at),
    scope: inScope(grant, at),
  })
}

/**
 * `rowFilter` of records that may be deleted as well: for undoing an operation, where a record that was thrown away
 * since is a change of the record and not of the rights (decision 0019 §6). As with `coversAny` only the record asked for
 * may be deleted. Asked of records that are named one by one; it has no place in a list (change-filter.test.ts).
 */
export function anyFilter<A extends GrantAction>(grant: Grant<A>, at: InProject): RowFilter<A> {
  requireGrant(grant)
  return filterAmong(grant, at, {
    exists: (alias) => both(inProject(alias, at), ofType(alias, grant.type)),
    scope: (alias) => coversRow(grant, alias, at),
  })
}

/**
 * The deleted records of a type (decision 0019 §7), for whoever may delete them: both grants cover the record, and what
 * is shown of it is what `see` shows. Asked of each row outwards, since the sets hold live records only; no link of a
 * deleted record is live, so a way through one opens none of them.
 */
export function binFilter<A extends SeeAction>(
  bin: RecordGrant<'delete'>,
  see: RecordGrant<A>,
  at: InProject,
): RowFilter<A> {
  requireGrant(bin)
  requireGrant(see)
  if (bin.type !== see.type) throw new Error('row filter: two grants of different types')
  return filterAmong(see, at, {
    exists: (alias) => both(inProject(alias, at), ofType(alias, see.type), isDeleted(alias)),
    scope: (alias) => both(coversRow(bin, alias, at), coversRow(see, alias, at)),
  })
}
