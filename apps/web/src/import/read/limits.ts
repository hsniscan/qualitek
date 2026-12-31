/** What one file may hold (decision 0034, section 8). The texts of the screen read these numbers. */
export interface ImportLimits {
  readonly fileBytes: number
  /** Everything the zip unpacks to, counted while it is unpacked: what the zip says is not trusted. */
  readonly inflatedBytes: number
  /** Rows of data. The heading is not counted, but only the matching step knows how long it is. */
  readonly rows: number
  /** So the reader stops only after this many rows more; the exact limit is checked with the heading. */
  readonly headingRows: number
  readonly columns: number
  /** Different texts, which stay in memory until the sheet is read. */
  readonly sharedTexts: number
  readonly sharedTextChars: number
  readonly cellChars: number
}

export const IMPORT_LIMITS: ImportLimits = {
  fileBytes: 100 * 1024 * 1024,
  inflatedBytes: 1024 * 1024 * 1024,
  rows: 100_000,
  headingRows: 20,
  columns: 500,
  sharedTexts: 2_000_000,
  sharedTextChars: 100_000_000,
  cellChars: 1_000_000,
}
