import { cleanText, foldKey } from '@qualitek/engine/records'
import type { CellRule, Label } from '../write/cell-rule.ts'
import { visible } from '../write/read-cell.ts'
import { isBlankRow, PASTE_LIMITS } from './clipboard.ts'

// Which row of a pasted block names its columns, and what each of them is in the table (decision 0027, section 5).
// Only the very name is taken; one that stands twice, on either side, is left to the person.

/** A column of the table, as far as pasting knows it. */
export interface PasteTarget {
  readonly path: string
  /** Under its upper heading ("Report no"), and by itself ("RT, Report no"). */
  readonly label: Label
  readonly name: Label
  readonly rule: CellRule
  readonly canWrite: boolean
  /** A part of the number a record is found by: its place in it, counted from 0. It may be pasted unwritten. */
  readonly key?: { readonly place: number; readonly isOptional: boolean } | undefined
}

export const canTake = ({ canWrite, key }: PasteTarget): boolean => canWrite || key !== undefined

/** In one line, without regard to capitals: a heading is often broken into lines to be narrow. */
const written = (text: string): string =>
  foldKey(cleanText(visible(text).replaceAll('\n', ' ')).replace(/ {2,}/gu, ' '))

/** Also with its unit, as the table writes it over the column. */
function namesOf({ label, name, rule: { unit } }: PasteTarget): readonly string[] {
  const names = [...Object.values(label), ...Object.values(name)]
  const all = unit === undefined ? names : names.flatMap((one) => [one, `${one} (${unit})`])
  return [...new Set(all.map(written))].filter((one) => one !== '')
}

type Names = ReadonlyMap<string, readonly PasteTarget[]>

function namesIn(targets: readonly PasteTarget[]): Names {
  const pairs = targets.flatMap((target) => namesOf(target).map((name) => ({ name, target })))
  const groups = Map.groupBy(pairs, ({ name }) => name)
  return new Map([...groups].map(([name, all]) => [name, all.map(({ target }) => target)]))
}

export type HeadingRows = 0 | 1 | 2

type Rows = readonly (readonly string[])[]

/**
 * How many rows at the top are headings; 0: none was recognized, and the person may say otherwise. A row is one when
 * two of its cells are names of the table. Where the second is, the first stands over it.
 */
export function headingRowsOf(rows: Rows, targets: readonly PasteTarget[]): HeadingRows {
  const names = namesIn(targets)
  const [first, second] = [0, 1].map(
    (at) => new Set((rows[at] ?? []).map(written).filter((cell) => names.has(cell))).size,
  )
  if ((second ?? 0) >= 2) return 2
  return (first ?? 0) >= 2 ? 1 : 0
}

/**
 * The heading of each column; null: the block has none. Of two rows the lower one names the column; the upper one
 * does where the cell is merged over both, which leaves the lower one empty.
 */
export function headingsOf(rows: Rows, headingRows: HeadingRows): readonly string[] | null {
  if (headingRows === 0) return null
  const [upper = [], lower = upper] = rows.slice(0, headingRows)
  return lower.map((cell, at) => visible(visible(cell) === '' ? (upper[at] ?? '') : cell))
}

export interface PastedRow {
  /** Counted from 1 in what was copied, headings and empty rows included: the clipboard knows no other number. */
  readonly row: number
  readonly cells: readonly string[]
  /** Nothing is written of it, and what is above it is not taken for what is below. */
  readonly isBlank: boolean
}

export type DataRows =
  | { readonly kind: 'rows'; readonly rows: readonly PastedRow[] }
  | { readonly kind: 'refused'; readonly code: 'empty' }
  | { readonly kind: 'refused'; readonly code: 'too_many_rows'; readonly count: number }

export function dataRows(block: Rows, headingRows: HeadingRows): DataRows {
  const rows = block
    .map((cells, at) => ({ row: at + 1, cells, isBlank: isBlankRow(cells) }))
    .slice(headingRows)
  const count = rows.filter(({ isBlank }) => !isBlank).length
  if (count === 0) return { kind: 'refused', code: 'empty' }
  return count > PASTE_LIMITS.rows
    ? { kind: 'refused', code: 'too_many_rows', count }
    : { kind: 'rows', rows }
}

export type NotMapped =
  /** The block has no headings, or this column has none. */
  'no_heading' | 'no_such_column' | 'twice_in_sheet' | 'twice_in_table' | 'not_writable'

export type HeadingMatch = { readonly path: string } | { readonly why: NotMapped }

/** What each column of the block is by its heading alone. */
export function matchHeadings(
  headings: readonly string[],
  targets: readonly PasteTarget[],
): readonly HeadingMatch[] {
  const names = namesIn(targets)
  const found = headings.map((heading) => names.get(written(heading)) ?? [])
  // Two headings may be two names of one column: neither is then the one that is meant.
  const uses = Map.groupBy(found.flat(), ({ path }) => path)
  return headings.map((heading, at) => {
    if (written(heading) === '') return { why: 'no_heading' }
    const [target, ...others] = found[at] ?? []
    if (target === undefined) return { why: 'no_such_column' }
    if (others.length > 0) return { why: 'twice_in_table' }
    if ((uses.get(target.path)?.length ?? 0) > 1) return { why: 'twice_in_sheet' }
    return canTake(target) ? { path: target.path } : { why: 'not_writable' }
  })
}

const INCH: ReadonlySet<string> = new Set(['in', 'inch', 'inç', 'nps'])
const MEASURES: ReadonlySet<string> = new Set([
  ...[...INCH, 'mm', 'cm', 'dn', 'm', 'ft', 'kg', 'g', 'bar', 'mpa', 'psi', '%'],
])
/** Also words of a sentence ("Date in"): a unit only where they stand in brackets. */
const WORDS: ReadonlySet<string> = new Set(['in', 'm', 'g', 'bar'])

/** A measure the heading speaks of that is not the unit of the column it goes to; null: none. */
export function otherMeasure(heading: string, unit: string | undefined): string | null {
  if (unit === undefined) return null
  const own = foldKey(unit)
  const line = written(heading)
  const inside = [...line.matchAll(/[([]([^()[\]]*)[)\]]/gu)].map(([, text = '']) => text)
  const wordsOf = (text: string): readonly string[] => text.match(/%|\p{L}+/gu) ?? []
  const said = [
    ...wordsOf(line).filter((word) => !WORDS.has(word)),
    ...inside.flatMap(wordsOf).filter((word) => WORDS.has(word)),
  ]
  const isOther = (word: string): boolean =>
    MEASURES.has(word) && word !== own && !(INCH.has(own) && INCH.has(word))
  return said.find(isOther) ?? null
}
