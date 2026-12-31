/** Why a file is not read. The screen turns the code into a text. */
export type RefusalCode =
  | 'not_xlsx'
  | 'legacy_xls'
  | 'binary_xlsb'
  | 'encrypted'
  | 'damaged'
  | 'unsafe_xml'
  | 'unsupported_zip'
  | 'unsupported_encoding'
  | 'file_too_large'
  | 'too_large_inside'
  | 'too_many_rows'
  | 'too_many_columns'
  | 'too_many_texts'
  /** The browser can no longer read the file: it was changed, moved or deleted after it was chosen. */
  | 'file_unavailable'
  /** The reader itself stopped, for example because the memory was not enough. */
  | 'reader_failed'

/** Carries the code only: neither a value nor a name of the file may reach a log. */
export class ReadRefusal extends Error {
  readonly code: RefusalCode
  constructor(code: RefusalCode) {
    super(code)
    this.name = 'ReadRefusal'
    this.code = code
  }
}

/** `YYYY-MM-DD`, or `YYYY-MM-DDTHH:MM:SS` if it has a time. Excel knows no time zone. */
export interface DateCell {
  readonly date: string
}
/** What Excel shows, such as `#N/A`; `no_value` is a formula saved without its result. */
export interface ErrorCell {
  readonly error: string
}
/** A number that Excel shows as a name: `001` or `K-014`, although the cell holds 1 or 14. */
export interface NamedCell {
  readonly text: string
  readonly number: number
}
/**
 * Excel shows something else than the number, but the text is not certain, or could be taken for
 * another number. The receiver decides with the format.
 */
export interface UnclearCell {
  readonly number: number
  readonly format: string
}
/** `null` is an empty cell, and also a text of spaces only. */
export type CellValue =
  string | number | boolean | DateCell | ErrorCell | NamedCell | UnclearCell | null

/** Rows and columns are counted from 1, as Excel shows them. */
export interface SheetRow {
  /** The number in the file: rows without a value are left out, so numbers can be missing. */
  readonly number: number
  readonly hidden: boolean
  /** `cells[0]` is column A. The cells after the last value are left out. */
  readonly cells: readonly CellValue[]
}
export interface SheetInfo {
  readonly name: string
  readonly hidden: boolean
}
export interface CellRange {
  readonly fromRow: number
  readonly fromColumn: number
  readonly toRow: number
  readonly toColumn: number
}
/** What is known only after the last row, because the file has it there. */
export interface SheetEnd {
  /** Rows that have a value, with the heading. */
  readonly rowCount: number
  readonly merges: readonly CellRange[]
  readonly hiddenColumns: readonly { readonly from: number; readonly to: number }[]
}
export interface ReadProgress {
  readonly bytes: number
  readonly totalBytes: number
  readonly rows: number
}
/** Waited for, so a slow receiver slows the reader down and no rows pile up. */
export type RowsReceiver = (rows: readonly SheetRow[]) => void | Promise<void>
export interface ReadOptions {
  readonly signal?: AbortSignal | undefined
  readonly onProgress?: ((progress: ReadProgress) => void) | undefined
}
