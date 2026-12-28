import { createContext } from 'react'
import type { RecordHistory } from '../api/records-client.ts'
import type { GridRow } from './types.ts'

// The history of a row (decision 0029, section 5): how it is asked for, and who opens it from the table. It is read in
// the card of the row (card/CardHistory.tsx).

/** `gone`: this person does not see the record any more. `again`: the page has no beginning any more; from the top. */
export type HistoryAnswer =
  | { readonly kind: 'page'; readonly page: RecordHistory }
  | { readonly kind: 'gone' | 'again' | 'failed' }

/** `before`: `next` of the page before. */
export type AskHistory = (record: string, before?: string) => Promise<HistoryAnswer>

export interface RowHistory {
  readonly ask: AskHistory
  /** Of the project: which day and what time it was there. */
  readonly timeZone: string
}

/** Opens the history of a row from inside the table, where its button is far away; null: there is none. */
export const OpenHistory = createContext<((record: GridRow) => void) | null>(null)
