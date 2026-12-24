import {
  canTake,
  matchHeadings,
  type Heading,
  type NotMapped,
  type PasteTarget,
} from './headings.ts'
import type { Answers } from './answers.ts'

// Which column of the block goes to which column of the table, as the person leaves it (decision 0027, section 5).

/** Per column of the block the path it goes to; null: it is not written. */
export type Mapping = readonly (string | null)[]

/** By the path the column of the block that goes there. */
export type Places = Readonly<Record<string, number>>
export const placesOf = (mapping: Mapping): Places =>
  Object.fromEntries(mapping.flatMap((path, at) => (path === null ? [] : [[path, at]])))

/** Without headings nothing is taken by its place: the column beside it may be the right one. */
export function firstMapping(
  headings: readonly Heading[] | null,
  width: number,
  targets: readonly PasteTarget[],
): { readonly mapping: Mapping; readonly why: readonly (NotMapped | null)[] } {
  if (headings === null) {
    const none = Array.from({ length: width }, () => null)
    return { mapping: none, why: none.map(() => 'no_heading') }
  }
  const found = matchHeadings(headings, targets)
  return {
    mapping: found.map((one) => ('path' in one ? one.path : null)),
    why: found.map((one) => ('why' in one ? one.why : null)),
  }
}

export type Mapped =
  | { readonly kind: 'mapped'; readonly mapping: Mapping }
  | { readonly kind: 'refused'; readonly code: 'no_such_column' | 'not_writable' }
  /** Another column of the block goes there; the person first takes it away. */
  | { readonly kind: 'refused'; readonly code: 'taken'; readonly by: number }

export function mapColumn(
  mapping: Mapping,
  at: number,
  path: string | null,
  targets: readonly PasteTarget[],
): Mapped {
  if (at < 0 || at >= mapping.length) return { kind: 'refused', code: 'no_such_column' }
  if (path !== null) {
    const target = targets.find((one) => one.path === path)
    if (target === undefined) return { kind: 'refused', code: 'no_such_column' }
    if (!canTake(target)) return { kind: 'refused', code: 'not_writable' }
    const by = mapping.indexOf(path)
    if (by !== -1 && by !== at) return { kind: 'refused', code: 'taken', by }
  }
  return { kind: 'mapped', mapping: mapping.with(at, path) }
}

export type KeyState =
  | { readonly kind: 'ready' }
  /** The table has no number to find a record by: nothing can be pasted into it. */
  | { readonly kind: 'no_key' }
  /** Which record a row is cannot be said without these; nothing is written. */
  | { readonly kind: 'missing'; readonly paths: readonly string[] }
  /** These may be missing in the worksheet, and the person says that they are. */
  | { readonly kind: 'not_said'; readonly paths: readonly string[] }

/** `notInSheet`: the parts of the number the person said the worksheet does not have. */
export function keyState(
  mapping: Mapping,
  targets: readonly PasteTarget[],
  notInSheet: readonly string[],
): KeyState {
  const parts = keyParts(targets)
  if (parts.length === 0) return { kind: 'no_key' }
  const open = parts.filter(({ path }) => !mapping.includes(path))
  const missing = open.filter(({ key }) => key?.isOptional !== true).map(({ path }) => path)
  if (missing.length > 0) return { kind: 'missing', paths: missing }
  const notSaid = open.map(({ path }) => path).filter((path) => !notInSheet.includes(path))
  return notSaid.length > 0 ? { kind: 'not_said', paths: notSaid } : { kind: 'ready' }
}

/** In the order the number is made of them. */
export const keyParts = (targets: readonly PasteTarget[]): readonly PasteTarget[] =>
  targets
    .filter(({ key }) => key !== undefined)
    .toSorted((a, b) => (a.key?.place ?? 0) - (b.key?.place ?? 0))

/** How one part of a long worksheet was pasted, for the next one; kept in memory while the tab is open. */
export interface PastedBefore {
  /** The table it went to: the same heading means another column in another one. */
  readonly table: string
  readonly headings: readonly Heading[] | null
  readonly copiedWidth: number
  readonly mapping: Mapping
  readonly notInSheet: readonly string[]
  /** Each says what it was asked: `doubtsOf` leaves aside those that the next part does not ask. */
  readonly answers: Answers
}

const KEPT = 20

const sameHeadings = (a: readonly Heading[] | null, b: readonly Heading[] | null): boolean =>
  a === null || b === null
    ? a === b
    : a.length === b.length &&
      a.every(({ name, above }, i) => name === b[i]?.name && above === b[i].above)

/** The latest first. */
export function remember(
  before: readonly PastedBefore[],
  now: PastedBefore,
): readonly PastedBefore[] {
  const isSame = (one: PastedBefore): boolean =>
    one.table === now.table &&
    one.copiedWidth === now.copiedWidth &&
    sameHeadings(one.headings, now.headings)
  return [now, ...before.filter((one) => !isSame(one))].slice(0, KEPT)
}

/**
 * What the last part with the same headings was; for one without headings the last part that was copied as wide,
 * which is how the second part of a long worksheet comes; its last columns may be empty here, or have been there. A column that is gone or closed since then is left open. It only
 * fills the page of the mapping in: the person always sees it.
 */
export function recall(
  before: readonly PastedBefore[],
  table: string,
  {
    headings,
    copiedWidth,
    width,
  }: Pick<PastedBefore, 'headings' | 'copiedWidth'> & {
    readonly width: number
  },
  targets: readonly PasteTarget[],
): (Pick<PastedBefore, 'mapping' | 'notInSheet' | 'answers'> & { readonly places: Places }) | null {
  const found = before.find(
    (one) =>
      one.table === table &&
      (headings === null ? one.copiedWidth === copiedWidth : sameHeadings(one.headings, headings)),
  )
  if (found === undefined) return null
  const open = new Set(targets.filter(canTake).map(({ path }) => path))
  return {
    mapping: Array.from({ length: width }, (_, at) => {
      const path = found.mapping[at] ?? null
      return path !== null && open.has(path) ? path : null
    }),
    notInSheet: found.notInSheet.filter((path) => open.has(path)),
    answers: found.answers,
    places: placesOf(found.mapping),
  }
}
