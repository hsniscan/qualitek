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
import type { Grant, GrantAction } from './grant.ts'
import { rowMarks } from './row-marks.ts'
import type { PermitMark, RowMarks } from './row-marks.ts'
import { ALWAYS, both, column, either, existing, inSet, NEVER, union } from './sql-parts.ts'
import type { Condition, Fragment, InProject } from './sql-parts.ts'
import type { Permit, Way } from './types.ts'
import { holds, opens } from './way-probes.ts'
import { sharedSets, waySets } from './way-sets.ts'
import type { SharedSets } from './way-sets.ts'

/** The answers for one row in the order of the questions; null: a way that did not open it, or a row not asked. */
type Answers = readonly (boolean | null)[] | null

/** What stands in the column: the stamp of the filter that made it, the id of the row, and the answers. */
export type MarkColumn = readonly [stamp: number, id: string, answers: Answers]

export interface RowFilter<A extends GrantAction = GrantAction> {
  readonly grant: Grant<A>
  /** Records of the type that are not deleted, seen or not: for the targets of a link, which are marked afterwards. */
  readonly exists: (alias: string) => Condition
  /** The records the person sees. */
  readonly covers: (alias: string) => Condition
  /** One column; `alias` is a row of `record` with its id, type, project, party columns and deleted_at. */
  readonly marks: (alias: string) => RawBuilder<MarkColumn>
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

/** A narrow permit without a party (effectiveAccess makes none) opens nothing, not even what is shared. */
function askedOf({ perWay, ways, partyId }: Questions, alias: string, at: InProject): Fragment[] {
  if (partyId === null) return perWay ? ways.map(() => NEVER) : [NEVER]
  const opened = ways.map((way) => opens(alias, way, partyId, at))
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
function setsOf(grant: Grant, at: InProject, shared?: SharedSets): readonly Fragment[] | null {
  const parties = waysByParty(grant)
  return (
    parties && [...parties].flatMap(([party, ways]) => waySets(grant.type, ways, party, at, shared))
  )
}

function inScope(grant: Grant, at: InProject, shared?: SharedSets): (alias: string) => Condition {
  const sets = setsOf(grant, at, shared)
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
 * The ids of every record the grants cover, of several types in one statement; `queries` go into its `with`. The same
 * rows as `covers` of each, but what more than one of them starts from is worked out once.
 */
export function coveredIds(
  grants: readonly Grant[],
  at: InProject,
): { readonly queries: readonly Fragment[]; readonly ids: Fragment } {
  const ways = grants.flatMap((grant) =>
    [...(waysByParty(grant) ?? [])].flatMap(([party, all]) =>
      all.map((way) => [way, party] as const),
    ),
  )
  const shared = sharedSets(ways)
  const ids = union(
    grants.map((grant) => {
      const covered = both(existing('r', grant.type, at), inScope(grant, at, shared)('r'))
      return sql`select r.id from record r where ${covered}`
    }),
  )
  return { queries: shared.queries(), ids }
}

const isAnswers = (value: unknown, length: number): value is Answers =>
  value === null ||
  (Array.isArray(value) &&
    value.length === length &&
    value.every((v) => v === null || typeof v === 'boolean'))

/** Never the same twice while the process runs, and nothing else reads the column of a statement it sent. */
let stamps = 0

/** The marks out of the answers, which stand one after the other in the order of the permits. */
function readAnswers(value: Answers, questions: readonly (Questions | null)[]): PermitMark[] {
  let start = 0
  return questions.map((asked) => {
    const answers = value === null ? null : value.slice(start, start + countOf(asked))
    start += countOf(asked)
    return markOf(asked, answers)
  })
}

export function rowFilter<A extends GrantAction>(grant: Grant<A>, at: InProject): RowFilter<A> {
  requireGrant(grant)
  stamps += 1
  const stamp = stamps
  const questions = grant.permits.map(questionsOf)
  const length = questions.reduce((sum, q) => sum + countOf(q), 0)
  const scope = inScope(grant, at)
  const exists = (alias: string): Condition => existing(alias, grant.type, at)
  return {
    grant,
    exists,
    covers: (alias) => both(exists(alias), scope(alias)),
    marks: (alias) => {
      const answers = questions.flatMap((q) => (q === null ? [] : askedOf(q, alias, at)))
      return sql<MarkColumn>`jsonb_build_array(${stamp}::int8, ${column(alias, 'id')},
        case when ${exists(alias)} then array[${sql.join(answers)}]::boolean[] end)`
    },
    marksOf: (value, id) => {
      const [made, of, answers, ...more] = Array.isArray(value) ? (value as readonly unknown[]) : []
      if (made !== stamp || more.length > 0 || !isAnswers(answers, length))
        throw new Error('row filter: not the marks of this filter')
      if (of !== id) throw new Error('row filter: not the marks of this row')
      return rowMarks(grant, readAnswers(answers, questions))
    },
  }
}
