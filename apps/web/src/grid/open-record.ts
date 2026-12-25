import { createContext } from 'react'
import type { MissingRecord } from './write/openings.ts'

// How a record is opened from inside the table that its number was typed into and that is not there yet (decision 0024,
// section 10). The window itself is loaded behind what writing takes (modules/use-open-target.tsx).

/** `record`: of the cell it is opened from, which may not be known to wait for it yet. */
export type OpenRecordFrom = (asked: MissingRecord, record?: string) => void

/** Opens the window; null: it is not there yet, or nobody opens anything here, and no button says so. */
export const OpenRecord = createContext<OpenRecordFrom | null>(null)
