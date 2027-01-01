import type { MappingDocument, SavedMapping } from '../api/imports-schema.ts'
import type { Answers } from '../grid/paste/answers.ts'
import { canTake } from '../grid/paste/headings.ts'
import { answersOf, notInSheetOf, placeOf } from './mapping-document.ts'
import {
  fileHeadings,
  headerHash,
  identitiesOf,
  isExchanged,
  pairIn,
  pairOf,
  repeatsToAsk,
  signsOf,
  signsOfPath,
  spotOf,
  type Identity,
  type SavedColumn,
} from './mapping-identity.ts'
import { HEADING_SEARCH, headingsAt, type HeadingPlace, type ImportMapping } from './mapping.ts'
import type { SheetRow } from './read/contract.ts'
import type { ImportTarget } from './targets.ts'

// Which of the kept mappings a file belongs to, and what that says of its columns (decision 0034 §6). No value may go
// to a wrong column unseen: what is not surely the column it was is asked about.

/** Where the column went the last time. */
export interface Last {
  readonly path: string | null
  readonly place: string | null
}
/** Per column of the file, the lists. */
export interface Recalled {
  /** The mapping has no such column, or its heading means something by now. */
  readonly news: readonly boolean[]
  /**
   * It is asked about: it went to a column that is gone, or to a place that is called otherwise now; or its name says
   * not which column it is, and another thing stands beside or over it.
   */
  readonly again: readonly boolean[]
  readonly last: readonly (Last | null)[]
  /** Taken over: an answer counts where its question is still the same. */
  readonly answers: Answers
  /** Of all columns, to be shown beside what is asked anew. */
  readonly before: Answers
}

// ----------------------------------------------------------------------------- which one it is
/** So much of a mapping has to be in the file for it to be laid over. */
const ENOUGH = 0.8

export interface Recognised {
  readonly kind: 'exact' | 'part'
  /** Several: the program does not choose. */
  readonly among: readonly SavedMapping[]
  readonly place: HeadingPlace
}

const placesIn = (rows: number): readonly HeadingPlace[] =>
  Array.from({ length: Math.min(rows, HEADING_SEARCH) }, (_, first) => first).flatMap((first) => [
    { first, rows: 1 as const },
    ...(first + 1 < rows ? [{ first, rows: 2 as const }] : []),
  ])

const pairsOf = (all: readonly string[]): Map<string, number> => {
  const count = new Map<string, number>()
  for (const pair of all) {
    if (pair !== '') count.set(pair, (count.get(pair) ?? 0) + 1)
  }
  return count
}
const sum = (numbers: Iterable<number>): number => [...numbers].reduce((all, one) => all + one, 0)

/** `at`: the person said where the heading is. */
export async function recognise(
  rows: readonly SheetRow[],
  width: number,
  saved: readonly SavedMapping[],
  at: HeadingPlace | null,
): Promise<Recognised | null> {
  if (saved.length === 0) return null
  const all = saved.map((one) => {
    const { document } = one
    return { one, pairs: pairsOf(document.columns.map((column) => pairIn(document, column))) }
  })
  const places = (at === null ? placesIn(rows.length) : [at]).flatMap((place) => {
    const headings = place.rows === 0 ? [] : headingsAt(rows, width, place)
    const pairs = pairsOf(headings.map(({ name, above }) => pairOf(above, name)))
    return pairs.size === 0 ? [] : [{ place, headings, pairs }]
  })
  for (const { place, headings } of places) {
    const hash = await headerHash(headings)
    const among = saved.filter(
      ({ headerHash: own, document }) => own === hash && document.header_rows === place.rows,
    )
    if (among.length > 0) return { kind: 'exact', among, place }
  }
  let best: Recognised | null = null
  let most = ENOUGH
  for (const { place, pairs } of places) {
    const shares = all.map(({ one, pairs: own }) => {
      const found = sum([...own].map(([pair, count]) => Math.min(count, pairs.get(pair) ?? 0)))
      return one.document.header_rows === place.rows ? found / Math.max(1, sum(own.values())) : 0
    })
    const top = Math.max(...shares)
    if (top < most || (best !== null && top === most)) continue
    most = top
    best = { kind: 'part', among: saved.filter((_, i) => shares[i] === top), place }
  }
  return best
}

// ----------------------------------------------------------------------------- what it says
/** Somebody to whom a column is closed may have left a second row for it, that it goes nowhere. */
function columnsOf(document: MappingDocument): readonly SavedColumn[] {
  const rows = new Map<string, SavedColumn>()
  for (const one of document.columns) {
    const key = JSON.stringify([pairIn(document, one), one.nth])
    if ((rows.get(key)?.path ?? null) === null) rows.set(key, one)
  }
  return [...rows.values()]
}

/** Of a heading that comes more than once: what it most likely was. It is only shown. */
function lastOf(own: Identity, before: readonly SavedColumn[]): Last | null {
  const besides: readonly ((one: SavedColumn) => boolean)[] = [
    (one) => spotOf(one) === spotOf(own),
    (one) => one.left !== null && one.left === own.left && one.left_gap === own.left_gap,
    (one) => one.right !== null && one.right === own.right && one.right_gap === own.right_gap,
    (one) => one.nth === own.nth,
  ]
  for (const isIt of besides) {
    const found = before.find(isIt)
    if (found !== undefined) return { path: found.path, place: found.place }
  }
  return null
}

type Said =
  | { readonly is: 'open'; readonly last: Last | null }
  | { readonly is: 'new' }
  | { readonly is: 'again'; readonly last: Last }
  | { readonly is: 'kept'; readonly path: string | null; readonly isSaid: boolean }
  /** Nobody said where it goes, and it went nowhere. */
  | { readonly is: 'unknown' }

/** `found`: what the headings say by themselves. */
export function recall(
  document: MappingDocument,
  found: ImportMapping,
  targets: readonly ImportTarget[],
  hasData: (at: number) => boolean,
): ImportMapping {
  const before = columnsOf(document)
  const byPair = Map.groupBy(before, (one) => pairIn(document, one))
  const pathOf = (at: number): string | null => {
    const { name = '', above = '' } = found.headings[at] ?? {}
    return byPair.get(pairOf(above, name))?.[0]?.path ?? null
  }
  const now = identitiesOf(fileHeadings(found, targets, pathOf))
  const toAsk = repeatsToAsk(byPair, now, signsOf(targets), signsOfPath(targets))
  const areVagueAsked = isExchanged(byPair, now)
  const open = new Map(targets.filter(canTake).map((target) => [target.path, target]))
  const uses = Map.groupBy(before, ({ path }) => path)
  const isStill = ({ path, place }: SavedColumn): boolean => {
    const target = open.get(path ?? '')
    return target !== undefined && placeOf(target) === place && uses.get(path)?.length === 1
  }
  // A column without a heading is known by nothing.
  const unnamed = now.map(({ name }, at) => name === '' && hasData(at))
  const unnamedBefore = byPair.get('') ?? []
  const areUnnamedNew =
    unnamedBefore.some(({ path }) => path !== null) ||
    unnamedBefore.length !== unnamed.filter(Boolean).length

  const said = now.map((own, at): Said => {
    const { pair } = own
    if (pair === '')
      return unnamed[at] === true && areUnnamedNew ? { is: 'new' } : { is: 'unknown' }
    const all = byPair.get(pair) ?? []
    if (toAsk.has(pair)) return { is: 'open', last: lastOf(own, all) }
    const same = all.find((each) => spotOf(each) === spotOf(own))
    const one = same ?? all[0]
    if (one === undefined || one.origin === 'suggested') return { is: 'new' }
    const { path, place, origin } = one
    if (path === null && origin !== 'person') return { is: 'unknown' }
    if (own.isVague && (same === undefined || areVagueAsked))
      return { is: 'again', last: { path, place } }
    if (path === null) return { is: 'kept', path, isSaid: true }
    return isStill(one)
      ? { is: 'kept', path, isSaid: origin === 'person' }
      : { is: 'again', last: { path, place } }
  })
  const taken = new Set(said.flatMap((one) => (one.is === 'kept' ? [one.path] : [])))
  // The table may have a column of that name by now.
  const byName = said.map(({ is }, at) => {
    const path = found.mapping[at] ?? null
    return (is === 'new' || is === 'unknown') && path !== null && !taken.has(path) ? path : null
  })
  const twice = said.map(({ is }) => is === 'open')
  const elsewhere = said.map(
    ({ is }, at) => found.elsewhere[at] === true && (is === 'new' || is === 'unknown'),
  )
  const news = said.map(
    ({ is }, at) => elsewhere[at] !== true && (is === 'new' || byName[at] !== null),
  )
  const mapping = said.map((one, at) => (one.is === 'kept' ? one.path : (byName[at] ?? null)))
  const answers = answersOf(document, (path) => taken.has(path))
  const isAnyNew = news.includes(true)
  return {
    ...found,
    ...{ mapping, twice, elsewhere, answers },
    said: said.map((one) => one.is === 'kept' && one.isSaid),
    why: mapping.map((path, at) => (path === null ? (found.why[at] ?? null) : null)),
    notInSheet: notInSheetOf(document).filter((path) => {
      // A new column may be the very one that was not there.
      return !isAnyNew && open.get(path)?.key?.isOptional === true && !mapping.includes(path)
    }),
    recalled: {
      ...{ news, answers, before: answersOf(document, () => true) },
      again: said.map(({ is }) => is === 'again'),
      last: said.map((one) => ('last' in one ? one.last : null)),
    },
  }
}
