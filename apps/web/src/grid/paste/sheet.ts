import { NO_ANSWERS, withoutColumns, type Answers } from './answers.ts'
import type { Clipboard } from './clipboard.ts'
import { columnsOf, type PastedColumn } from './column.ts'
import {
  dataRows,
  headingRowsOf,
  headingsOf,
  type DataRows,
  type Heading,
  type HeadingRows,
  type NotMapped,
  type PasteTarget,
} from './headings.ts'
import {
  firstMapping,
  keyState,
  mapColumn,
  placesOf,
  recall,
  type KeyState,
  type Mapping,
  type PastedBefore,
  type Places,
} from './mapping.ts'

// One paste while it is asked about: the block and what the person has said of it so far. It lives as long as the
// window is open and is written nowhere.

export type Block = Extract<Clipboard, { readonly kind: 'block' }>

/** Who said where a column goes: its own name, the paste before this one, or the person now. */
export type Origin = 'name' | 'before' | 'person'

export interface Sheet {
  readonly block: Block
  readonly headingRows: HeadingRows
  readonly headings: readonly Heading[] | null
  readonly mapping: Mapping
  /** Per column; null: it goes nowhere, and nobody said that it should not. */
  readonly origins: readonly (Origin | null)[]
  /** Why its name did not say it. */
  readonly why: readonly (NotMapped | null)[]
  /** Parts of the number the worksheet does not have. */
  readonly notInSheet: readonly string[]
  readonly answers: Answers
  /** The column of the worksheet that went to a path last: what was said of the path was said of it. */
  readonly places: Places
}

/** Whatever changes where the columns go passes here: what was said of others is gone. */
function settled(sheet: Sheet): Sheet {
  const now = Object.entries(placesOf(sheet.mapping))
  const others = now.filter(([path, at]) => sheet.places[path] !== at).map(([path]) => path)
  return {
    ...sheet,
    notInSheet: sheet.notInSheet.filter((path) => !sheet.mapping.includes(path)),
    answers: withoutColumns(sheet.answers, new Set(others)),
    places: { ...sheet.places, ...Object.fromEntries(now) },
  }
}

/** What was pasted into this table before, the latest first. */
export interface Before {
  readonly table: string
  readonly pastes: readonly PastedBefore[]
}

/** With the names in these rows. Where a column goes that the person has said themselves stays as it is. */
export function withHeadingRows(
  sheet: Sheet,
  headingRows: HeadingRows,
  targets: readonly PasteTarget[],
  { table, pastes }: Before,
): Sheet {
  const { rows, width, copiedWidth } = sheet.block
  const headings = headingsOf(rows, headingRows)
  const first = firstMapping(headings, width, targets)
  const last = recall(pastes, table, { headings, copiedWidth, width }, targets)
  const isOwn = (at: number): boolean => sheet.origins[at] === 'person'
  const taken = new Set(sheet.mapping.filter((path, at) => path !== null && isOwn(at)))
  const found = last?.mapping ?? first.mapping
  const mapping = found.map((path, at) => {
    if (isOwn(at)) return sheet.mapping[at] ?? null
    return path !== null && taken.has(path) ? null : path
  })
  // Each answer says what it was asked: those that do not fit are left aside by whoever reads them.
  const { answers, places } = sheet.answers === NO_ANSWERS && last !== null ? last : sheet
  return settled({
    ...sheet,
    ...{ headingRows, headings, mapping, why: first.why, answers, places },
    origins: mapping.map((path, at) => {
      if (isOwn(at)) return 'person'
      if (path === null) return null
      return last === null || first.mapping[at] === path ? 'name' : 'before'
    }),
    notInSheet: [...new Set([...sheet.notInSheet, ...(last?.notInSheet ?? [])])],
  })
}

export function openSheet(block: Block, targets: readonly PasteTarget[], before: Before): Sheet {
  const none = Array.from({ length: block.width }, () => null)
  const empty: Sheet = {
    ...{ block, headingRows: 0, headings: null, mapping: none, origins: none, why: none },
    ...{ notInSheet: [], answers: NO_ANSWERS, places: {} },
  }
  return withHeadingRows(empty, headingRowsOf(block.rows, targets), targets, before)
}

/** Two columns never go to the same place: the page offers only those that are free. */
export function withColumn(
  sheet: Sheet,
  at: number,
  path: string | null,
  targets: readonly PasteTarget[],
): Sheet {
  const mapped = mapColumn(sheet.mapping, at, path, targets)
  if (mapped.kind === 'refused') return sheet
  return settled({
    ...{ ...sheet, mapping: mapped.mapping },
    origins: sheet.origins.with(at, 'person'),
  })
}

export const withPartMissing = (sheet: Sheet, path: string, isMissing: boolean): Sheet => ({
  ...sheet,
  notInSheet: [...sheet.notInSheet.filter((one) => one !== path), ...(isMissing ? [path] : [])],
})

export interface Laid {
  readonly data: DataRows
  readonly columns: readonly PastedColumn[]
  readonly number: KeyState
}

/** The rows under the headings, and where their columns go. */
export function laidOut(
  { block, headingRows, mapping, notInSheet }: Omit<Sheet, 'answers' | 'places'>,
  targets: readonly PasteTarget[],
): Laid {
  return {
    data: dataRows(block.rows, headingRows),
    columns: columnsOf(mapping, targets),
    number: keyState(mapping, targets, notInSheet),
  }
}

/** For the next part of the same worksheet. */
export const kept = (
  { block, headings, mapping, notInSheet, answers }: Sheet,
  table: string,
): PastedBefore => ({
  ...{ table, headings, copiedWidth: block.copiedWidth, mapping, notInSheet, answers },
})
