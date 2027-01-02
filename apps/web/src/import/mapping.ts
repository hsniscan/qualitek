import { NO_ANSWERS, withoutColumns, type Answers } from '../grid/paste/answers.ts'
import {
  canTake,
  headingRowsOf,
  headingsOf,
  matchHeadings,
  written,
  type Heading,
  type HeadingMatch,
  type HeadingRows,
  type NotMapped,
} from '../grid/paste/headings.ts'
import { keyState, mapColumn, type KeyState, type Mapping } from '../grid/paste/mapping.ts'
import { visible } from '../grid/write/read-cell.ts'
import { shownText } from './file-cell.ts'
import type { SheetRow } from './read/contract.ts'
import type { Recalled } from './mapping-recall.ts'
import type { ImportTarget } from './targets.ts'

// Which column of the file goes where, as the person leaves it (decision 0034 §6). By the headings alone one that the
// file has twice is asked about every time; what an earlier upload says of it is laid over this (mapping-recall.ts).

const NOT_UNDER_OWN = { why: 'under_another' } as const

/** Rows above the heading that are looked through for it: a title, the name of the project. */
export const HEADING_SEARCH = 20

export interface HeadingPlace {
  /** Counted among the rows that have something in them, from 0. */
  readonly first: number
  readonly rows: HeadingRows
}

/** How many columns of the table have the name: a heading that `several` have does not say by itself which one it is. */
export type Fits = 'none' | 'one' | 'several'

export interface ImportMapping {
  readonly place: HeadingPlace
  readonly headings: readonly Heading[]
  /** What the row over a heading of one row says of each column, up to the next text; empty: nothing. */
  readonly over: readonly string[]
  readonly fits: readonly Fits[]
  readonly mapping: Mapping
  /** Where the person said it: also that a column goes nowhere. */
  readonly said: readonly boolean[]
  readonly why: readonly (NotMapped | null)[]
  /** The file has the heading more than once, and the heading over it does not tell them apart: each is asked about. */
  readonly twice: readonly boolean[]
  /**
   * Several columns of the table are called so, or it is known by a name of the entry but under a heading that other
   * columns have: each is asked about.
   */
  readonly elsewhere: readonly boolean[]
  readonly notInSheet: readonly string[]
  readonly answers: Answers
  /** What an earlier upload said; not there: nothing. */
  readonly recalled?: Recalled
}

const texts = (rows: readonly SheetRow[], width: number): readonly (readonly string[])[] =>
  rows.map(({ cells }) => Array.from({ length: width }, (_, at) => shownText(cells[at])))

export function findHeading(
  rows: readonly SheetRow[],
  width: number,
  targets: readonly ImportTarget[],
): HeadingPlace {
  const top = texts(rows.slice(0, HEADING_SEARCH + 1), width)
  for (let first = 0; first < Math.min(top.length, HEADING_SEARCH); first += 1) {
    const found = headingRowsOf(top.slice(first, first + 2), targets)
    if (found === 0) continue
    const here: HeadingPlace = { first, rows: found }
    if (found === 1) return here
    // The upper of two may be a title, which is the heading of nothing: then the lower one says more by itself.
    const lower: HeadingPlace = { first: first + 1, rows: 1 }
    const known = (place: HeadingPlace): number =>
      mapHeadings(rows, width, place, targets).mapping.filter((path) => path !== null).length
    return known(lower) > known(here) ? lower : here
  }
  return { first: 0, rows: 1 }
}

/** Columns whose heading, with the one over it, comes more than once. */
function twiceIn(headings: readonly Heading[]): readonly boolean[] {
  const names = headings.map(({ name, above }) =>
    written(name) === '' ? '' : `${written(above)}\t${written(name)}`,
  )
  const count = Map.groupBy(names, (name) => name)
  return names.map((name) => name !== '' && (count.get(name)?.length ?? 0) > 1)
}

export function headingsAt(
  rows: readonly SheetRow[],
  width: number,
  { first, rows: count }: HeadingPlace,
): readonly Heading[] {
  const block = texts(rows.slice(first, first + count), width)
  return headingsOf(block, count) ?? Array.from({ length: width }, () => ({ name: '', above: '' }))
}

/** A group may be named there though its row was not taken for a part of the heading. */
function overIn(
  rows: readonly SheetRow[],
  width: number,
  { first, rows: count }: HeadingPlace,
): readonly string[] {
  const upper = count === 1 && first > 0 ? texts(rows.slice(first - 1, first), width)[0] : undefined
  let over = ''
  return Array.from({ length: width }, (_, at) => (over = visible(upper?.[at] ?? '') || over))
}

export function mapHeadings(
  rows: readonly SheetRow[],
  width: number,
  place: HeadingPlace,
  targets: readonly ImportTarget[],
): ImportMapping {
  const headings = headingsAt(rows, width, place)
  const twice = twiceIn(headings)
  // With the heading over it first: "Report no" is in the table as often as it is in the file.
  const full = matchHeadings(
    headings.map(({ name, above }, at) => ({
      name: above === '' || twice[at] === true ? '' : `${above}, ${name}`,
      above: '',
    })),
    targets,
  )
  const uppers = new Set(targets.flatMap((target) => [...target.uppers]))
  const isElsewhere = ({ name, above }: Heading, match: HeadingMatch): boolean => {
    const target = 'path' in match ? targets.find(({ path }) => path === match.path) : undefined
    if (target?.entryNames.has(written(name)) !== true) return false
    const isTableName = [...Object.values(target.label), ...Object.values(target.ownName)].some(
      (one) => written(one) === written(name),
    )
    return !isTableName && uppers.has(written(above)) && !target.uppers.has(written(above))
  }
  const plain = matchHeadings(headings, targets)
  const elsewhere = headings.map((heading, at) => {
    const [one, other] = [full[at], plain[at]]
    if (twice[at] === true || (one !== undefined && 'path' in one)) return false
    // One that several columns of the table are called as well: left alone, its values would go nowhere unnoticed.
    const isShared = other !== undefined && 'why' in other && other.why === 'twice_in_table'
    return other !== undefined && (isShared || isElsewhere(heading, other))
  })
  const found = headings.map((_, at) => {
    if (twice[at] === true) return { why: 'twice_in_sheet' as const }
    const [one, other] = [full[at], plain[at]]
    if (one !== undefined && 'path' in one) return one
    const isShared = other !== undefined && 'why' in other && other.why === 'twice_in_table'
    if (elsewhere[at] === true && !isShared) return NOT_UNDER_OWN
    return other ?? { why: 'no_heading' as const }
  })
  const fits = headings.map((_, at): Fits => {
    const [one, other] = [full[at], plain[at]]
    if (one !== undefined && 'path' in one) return 'one'
    const why = other !== undefined && 'why' in other ? other.why : null
    if (why === 'twice_in_table') return 'several'
    return why === 'no_such_column' ? 'none' : 'one'
  })
  const paths = found.map((one) => ('path' in one ? one.path : null))
  const uses = Map.groupBy(paths, (path) => path)
  const isFree = (path: string | null): boolean => (uses.get(path)?.length ?? 0) === 1
  return {
    ...{ place, headings, twice, elsewhere, fits, over: overIn(rows, width, place) },
    mapping: paths.map((path) => (path !== null && isFree(path) ? path : null)),
    said: headings.map(() => false),
    why: found.map((one) => {
      if ('why' in one) return one.why
      return isFree(one.path) ? null : 'twice_in_sheet'
    }),
    notInSheet: [],
    answers: NO_ANSWERS,
  }
}

/**
 * Of a file this program has made for this very table (decision 0035 §5): `paths` is where each column came from, and
 * its heading says nothing. A column without one was added by the person and goes by its heading, as in any file.
 * `isOfOthers`: these are columns of other records than those read here, and none of them is read.
 */
export function mapByPaths(
  found: ImportMapping,
  paths: readonly (string | null)[],
  targets: readonly ImportTarget[],
  isOfOthers: boolean,
): ImportMapping {
  const open = new Set(isOfOthers ? [] : targets.filter(canTake).map(({ path }) => path))
  const uses = Map.groupBy(paths, (path) => path)
  const columns = found.headings.map((_, at) => {
    const own = paths[at] ?? null
    const byHeading = found.mapping[at] ?? null
    const plain = { path: null, why: null, isTwice: false, isElsewhere: false, isSaid: false }
    const asked = { ...plain, why: 'twice_in_sheet' as const, isTwice: true }
    if (own === null) {
      const why = found.why[at] ?? null
      const isTaken = byHeading !== null && open.has(byHeading) && uses.has(byHeading)
      if (isTaken || why === 'twice_in_sheet') return asked
      return { ...plain, path: byHeading, why, isElsewhere: found.elsewhere[at] === true }
    }
    if (!open.has(own)) return { ...plain, why: 'not_writable' as const, isSaid: true }
    return uses.get(own)?.length === 1 ? { ...plain, path: own } : asked
  })
  return {
    ...found,
    mapping: columns.map(({ path }) => path),
    why: columns.map(({ why }) => why),
    twice: columns.map(({ isTwice }) => isTwice),
    elsewhere: columns.map(({ isElsewhere }) => isElsewhere),
    said: columns.map(({ isSaid }) => isSaid),
  }
}

/** Unchanged when another column goes there already: the page offers only what is free. */
export function sayColumn(
  state: ImportMapping,
  at: number,
  path: string | null,
  targets: readonly ImportTarget[],
): ImportMapping {
  const mapped = mapColumn(state.mapping, at, path, targets)
  if (mapped.kind === 'refused') return state
  const touched = [state.mapping[at], path].filter((one) => typeof one === 'string')
  return {
    ...state,
    mapping: mapped.mapping,
    said: state.said.with(at, true),
    notInSheet: state.notInSheet.filter((one) => one !== path),
    answers: withoutColumns(state.answers, new Set(touched)),
  }
}

export interface MappingReady {
  readonly key: KeyState
  /** Columns that are asked about (`twice`, `elsewhere`, `again`) and of which nobody has said anything yet. */
  readonly open: readonly number[]
  readonly isReady: boolean
}
/** `stoodIn`: parts of the number the file has no column for and another column says. */
export function readyOf(
  state: ImportMapping,
  targets: readonly ImportTarget[],
  stoodIn: readonly string[] = [],
): MappingReady {
  const key = keyState([...state.mapping, ...stoodIn], targets, state.notInSheet)
  const open = state.twice.flatMap((is, at) =>
    (is || state.elsewhere[at] === true || state.recalled?.again[at] === true) &&
    state.said[at] !== true
      ? [at]
      : [],
  )
  return { key, open, isReady: key.kind === 'ready' && open.length === 0 }
}
