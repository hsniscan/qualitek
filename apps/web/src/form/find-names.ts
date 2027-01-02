import { createContext } from 'react'
import type { GridColumn } from '../grid/types.ts'
import type { CellOptions } from '../grid/write/cell-names.ts'

/** What a box of names can be set to, by what is typed. Null: it could not be read. */
export type FindNames = (
  column: GridColumn,
  search: string,
  /** The records beside which it is looked for, by the fields of their links. */
  beside: Readonly<Record<string, string>>,
) => Promise<CellOptions | null>

/** Null: this window has no such box. */
export const FindNamesIn = createContext<FindNames | null>(null)
