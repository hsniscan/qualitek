import { LIMITS } from './limits.ts'

/**
 * How much an upload may carry (decision 0034 §2, §8): the half the server asks for. The page cuts its chunks by the same
 * numbers. What a file itself may be (bytes, columns, unpacked) only the reader of the page knows.
 */
export const IMPORT_LIMITS = {
  /** Rows with something in them, of one file; a project takes several files. */
  fileRows: 100_000,
  chunk: { records: 400, values: 20_000, bytes: 2 * 1024 * 1024 },
  /** An upload no part of which came for so long is told as left half done. */
  staleAfterMs: 120_000,
  /** Left between two chunks, so that an undoing gets its turn. */
  pauseMs: 100,
  /** An undoing waits so long for the chunk that is being written. */
  undoWaitMs: 3000,
  /** Characters of a text that does not fit its field, and of the name of a file. */
  textLength: LIMITS.unfit,
  fileNameLength: 200,
} as const
