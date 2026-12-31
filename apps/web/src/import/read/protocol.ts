import type { ReadProgress, RefusalCode, SheetEnd, SheetInfo, SheetRow } from './contract.ts'
import type { ImportLimits } from './limits.ts'

/** From the window to the Worker. `more` says that the rows sent last were received. */
export type ReaderRequest =
  | { readonly type: 'open'; readonly file: Blob; readonly limits: ImportLimits | undefined }
  | { readonly type: 'read'; readonly id: number; readonly sheet: number }
  | { readonly type: 'more'; readonly id: number }
  | { readonly type: 'cancel'; readonly id: number }

/** From the Worker to the window. The opening has the id 0. */
export type ReaderReply =
  | { readonly type: 'opened'; readonly sheets: readonly SheetInfo[] }
  | { readonly type: 'rows'; readonly id: number; readonly rows: readonly SheetRow[] }
  | { readonly type: 'progress'; readonly id: number; readonly progress: ReadProgress }
  | { readonly type: 'end'; readonly id: number; readonly end: SheetEnd }
  | { readonly type: 'refused'; readonly id: number; readonly code: RefusalCode }

export const OPEN_ID = 0
