import { cleanText, foldKey } from '@qualitek/engine/records'
import type { CellRule, Label } from '../write/cell-rule.ts'
import { namedOptions } from '../write/match-options.ts'
import { visible } from '../write/read-cell.ts'
import { isBlankRow, isBlankText, PASTE_LIMITS } from './clipboard.ts'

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
export const written = (text: string): string =>
  foldKey(cleanText(visible(text).replaceAll('\n', ' ')).replace(/ {2,}/gu, ' '))

/** Also with its unit, as the table writes it over the column. */
function namesOf(
  { label, name, rule: { unit } }: PasteTarget,
  names = [...Object.values(label), ...Object.values(name)],
): readonly string[] {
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
 * two of its cells are names of the table that are no values in it: "RT" may name a column and be what stands in
 * another. Where the second row is one, the first stands over it; but where the first is one itself, what stands right
 * under its names is the first record.
 */
export function headingRowsOf(rows: Rows, targets: readonly PasteTarget[]): HeadingRows {
  const names = namesIn(targets)
  const isValue = (cell: string): boolean =>
    targets.some(({ rule: { options = [] } }) => namedOptions(options, cell).length > 0)
  const [first = [], second = []] = rows
  const isName = (cell: string): boolean => names.has(written(cell)) && !isValue(visible(cell))
  const isHeading = (cells: readonly string[]): boolean =>
    new Set(cells.filter(isName).map(written)).size >= 2
  const isFirst = isHeading(first)
  const isUnderNames =
    isFirst && first.some((cell, at) => isName(cell) && !isBlankText(second[at] ?? ''))
  if (isHeading(second) && !isUnderNames) return 2
  return isFirst ? 1 : 0
}

export interface Heading {
  readonly name: string
  /**
   * What stands over it in the upper one of two rows; empty: nothing. A cell that is merged over several columns has
   * its text over the first of them only, so it goes on until the next one.
   */
  readonly above: string
}

/**
 * The heading of each column; null: the block has none. Of two rows the lower one names the column; the upper one
 * does where the cell is merged over both, which leaves the lower one empty.
 */
export function headingsOf(rows: Rows, headingRows: HeadingRows): readonly Heading[] | null {
  if (headingRows === 0) return null
  const [upper = [], lower] = rows.slice(0, headingRows)
  if (lower === undefined) return upper.map((cell) => ({ name: visible(cell), above: '' }))
  let over = ''
  return lower.map((cell, at) => {
    const [top, name] = [visible(upper[at] ?? ''), visible(cell)]
    if (top !== '') over = top
    return name === '' ? { name: top, above: '' } : { name, above: over }
  })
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
  | 'no_heading'
  | 'no_such_column'
  | 'twice_in_sheet'
  | 'twice_in_table'
  | 'not_writable'
  /** The name is right, but in the worksheet it stands under another heading than in the table. */
  | 'under_another'

export type HeadingMatch = { readonly path: string } | { readonly why: NotMapped }

/** Whether the heading over it, if it has one, is the one of the table; a name in full says so by itself. */
function isUnderOwn({ name, above }: Heading, target: PasteTarget): boolean {
  if (above === '') return true
  const labels = namesOf(target, Object.values(target.label))
  const own = written(name)
  return !labels.includes(own) || namesOf(target).includes(written(`${above}, ${name}`))
}

/** What each column of the block is by its heading alone. */
export function matchHeadings(
  headings: readonly Heading[],
  targets: readonly PasteTarget[],
): readonly HeadingMatch[] {
  const names = namesIn(targets)
  const found = headings.map(({ name }) => names.get(written(name)) ?? [])
  // Two headings may be two names of one column: neither is then the one that is meant.
  const uses = Map.groupBy(found.flat(), ({ path }) => path)
  return headings.map((heading, at) => {
    if (written(heading.name) === '') return { why: 'no_heading' }
    const [target, ...others] = found[at] ?? []
    if (target === undefined) return { why: 'no_such_column' }
    if (others.length > 0) return { why: 'twice_in_table' }
    if ((uses.get(target.path)?.length ?? 0) > 1) return { why: 'twice_in_sheet' }
    if (!isUnderOwn(heading, target)) return { why: 'under_another' }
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
