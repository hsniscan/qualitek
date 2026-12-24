import { foldKey } from '@qualitek/engine/records'
import { visible } from '../write/read-cell.ts'
import { isEmptyCell, type Choices, type PastedColumn } from './column.ts'
import { isBlankText } from './clipboard.ts'
import type { PastedRow } from './headings.ts'

// Empty cells in the number a record is found by (decision 0027, section 3). A cell that is merged in the worksheet
// has its value in its first row only; taken for "has none", the same record would be made a second time.

export type KeyPartCode =
  /** Asked, and not answered yet. */
  | 'key_part_not_said'
  /** The person said these rows are not written. */
  | 'key_part_left_out'
  /** Merged with the one above, and there is none above it with the same parts before it. */
  | 'nothing_above'
  /** A part that no record can be without. */
  | 'key_part_missing'

export interface KeyPart {
  /** As it was copied, or as it stands above; empty: this record has no such part. */
  readonly text: string
  readonly isFromAbove: boolean
  readonly code?: KeyPartCode
}

/** Per row, by its place in the block, the parts by their paths. */
export type KeyPartsOf = ReadonlyMap<number, Readonly<Record<string, KeyPart>>>

export interface EmptyParts {
  readonly count: number
  /** Whether the cell above may be taken: not where nothing before it says that it is still the same. */
  readonly canTakeAbove: boolean
  /** Some have a sign the person said means nothing: that is not the empty cell a merged one leaves. */
  readonly hasSigns: boolean
}

/** Null: every cell has something, or none has. */
export function emptyParts(
  rows: readonly PastedRow[],
  column: PastedColumn,
  columns: readonly PastedColumn[],
  choices: Pick<Choices, 'nothing'>,
): EmptyParts | null {
  const filled = rows.filter(({ isBlank }) => !isBlank)
  const empty = filled
    .map(({ cells }) => cells[column.at] ?? '')
    .filter((text) => isEmptyCell(text, column.rule, choices))
  const count = empty.length
  if (count === 0 || count === filled.length) return null
  const isOptional = column.key?.isOptional === true
  const isAfterAnother = columns.some(
    ({ key }) =>
      key !== undefined && !key.isOptional && key.place < (column.key?.place ?? Number.NaN),
  )
  return {
    count,
    canTakeAbove: !isOptional || isAfterAnother,
    hasSigns: !empty.every(isBlankText),
  }
}

/** One part in every row; `parts`: those before it, as they were found. */
function onePart(
  rows: readonly PastedRow[],
  { at, path, rule, key }: PastedColumn,
  choices: Choices,
  { hasQuestion, canTakeAbove }: { hasQuestion: boolean; canTakeAbove: boolean },
  before: ReadonlyMap<number, string>,
): ReadonlyMap<number, KeyPart> {
  const answer = choices.emptyPart[path]
  const isOptional = key?.isOptional === true
  const found = new Map<number, KeyPart>()
  let above: { readonly text: string; readonly of: string } | null = null
  const empty = (of: string): KeyPart => {
    const none = { text: '', isFromAbove: false }
    if (!hasQuestion) return isOptional ? none : { ...none, code: 'key_part_missing' }
    if (answer === 'leave_rows') return { ...none, code: 'key_part_left_out' }
    if (answer === 'none' && isOptional) return none
    if (answer !== 'above' || !canTakeAbove) return { ...none, code: 'key_part_not_said' }
    return above?.of === of
      ? { text: above.text, isFromAbove: true }
      : { ...none, code: 'nothing_above' }
  }
  for (const { row, cells, isBlank } of rows) {
    if (isBlank) {
      above = null
      continue
    }
    const text = cells[at] ?? ''
    const of = before.get(row) ?? ''
    if (isEmptyCell(text, rule, choices)) {
      const part = empty(of)
      if (part.code === 'nothing_above') above = null
      found.set(row, part)
    } else {
      above = { text, of }
      found.set(row, { text, isFromAbove: false })
    }
  }
  return found
}

/** `columns` in the order of the number. */
export function keyPartsOf(
  rows: readonly PastedRow[],
  columns: readonly PastedColumn[],
  choices: Choices,
): KeyPartsOf {
  const parts = columns.filter(({ key }) => key !== undefined)
  let before: ReadonlyMap<number, string> = new Map()
  let all: KeyPartsOf = new Map(rows.map(({ row }) => [row, {}]))
  for (const column of parts) {
    const asked = emptyParts(rows, column, columns, choices)
    const found = onePart(
      rows,
      column,
      choices,
      { hasQuestion: asked !== null, canTakeAbove: asked?.canTakeAbove === true },
      before,
    )
    const [was, soFar] = [before, all]
    before = new Map(
      rows.map(({ row }) => [
        row,
        // No sign of a cell can be the one between two parts.
        `${was.get(row) ?? ''}\t${foldKey(visible(found.get(row)?.text ?? ''))}`,
      ]),
    )
    all = new Map(
      rows.map(({ row }) => {
        const part = found.get(row)
        return [row, { ...soFar.get(row), ...(part === undefined ? {} : { [column.path]: part }) }]
      }),
    )
  }
  return all
}
