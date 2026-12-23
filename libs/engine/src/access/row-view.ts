/**
 * Which fields of one row a person sees (decision 0014 §2, §6). The row filter marks every row with the permits that
 * cover it; a field is seen when one of those shows it.
 */
import type { Grant, GrantAction } from './grant.ts'
import type { OpenedWay, PermitMark, RowMarks } from './row-marks.ts'
import { common, without } from './sets.ts'
import type { Permit, Way } from './types.ts'

export interface RowView {
  readonly shows: (path: string) => boolean
  /** Fields the person would see, closed on this row because other records are in them too; sorted. */
  readonly closed: readonly string[]
}

/** The fields closed under one permit; null: the permit does not cover the row. */
type Closed = ReadonlySet<string> | null

const NOTHING: ReadonlySet<string> = new Set()

const wholeOf = (way: Way): ReadonlySet<string> =>
  way.kind === 'via' && way.whole !== undefined ? way.whole.closes : NOTHING

const closedBy = (way: Way, { whole }: OpenedWay): ReadonlySet<string> =>
  whole ? NOTHING : wholeOf(way)

/** Everything a condition of the permit can close: what a row is shown without when its ways are not told. */
const closable = ({ reach }: Permit): ReadonlySet<string> =>
  reach === 'all' ? NOTHING : new Set(reach.flatMap((way) => [...wholeOf(way)]))

function closedUnder(
  { reach }: Permit,
  mark: PermitMark | undefined,
  untold: ReadonlySet<string>,
): Closed {
  // a deleted row or one of another type: not even a permit for every record covers it
  if (mark === false) return null
  if (reach === 'all') return NOTHING
  if (mark === true) return untold
  if (mark === undefined) return null
  const [first, ...rest] = mark.flatMap((opened) => {
    const way = reach[opened.way]
    return way === undefined ? [] : [closedBy(way, opened)]
  })
  // one way that leaves the field open is enough
  return first === undefined ? null : rest.reduce(common, first)
}

function viewOf(permits: readonly Permit[], closed: readonly Closed[]): RowView {
  const visible = new Set<string>()
  const shut = new Set<string>()
  permits.forEach((permit, i) => {
    const under = closed[i] ?? null
    if (under === null) return
    for (const path of permit.visible) (under.has(path) ? shut : visible).add(path)
  })
  return {
    shows: (path) => visible.has(path),
    closed: [...without(shut, visible)].sort(),
  }
}

/** Rows with the same marks share one view. */
const keyOf = (closed: readonly Closed[]): string =>
  closed.map((c) => (c === null ? '-' : [...c].join(','))).join(';')

/** The view of a row by its marks, or null when no permit of the grant covers it. */
export function rowViews<A extends GrantAction>(
  grant: Grant<A>,
): (marks: RowMarks<A>) => RowView | null {
  const permits = grant.permits.map((permit) => ({ permit, untold: closable(permit) }))
  const views = new Map<string, RowView>()
  return (rowMarks) => {
    const marks = rowMarks.of(grant)
    const closed = permits.map(({ permit, untold }, i) => closedUnder(permit, marks[i], untold))
    if (closed.every((c) => c === null)) return null
    const key = keyOf(closed)
    const view = views.get(key) ?? viewOf(grant.permits, closed)
    views.set(key, view)
    return view
  }
}
