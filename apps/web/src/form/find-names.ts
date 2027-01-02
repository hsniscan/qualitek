import { createContext } from 'react'
import type { RecordsClient } from '../api/records-client.ts'
import type { GridColumn } from '../grid/types.ts'
import { partsOf, type CellOptions } from '../grid/write/cell-names.ts'
import { saidOf } from '../grid/write/lookup-state.ts'
import type { LookedUp } from '../grid/write/lookup.ts'
import type { RefusalCode } from '../grid/write/refusal-text.ts'

// What the boxes of a window ask about records, companies and people. Whom a text means only the server says, and its
// answer is read as the queue of the table reads it (decision 0024, section 3).

/** The records beside which one is looked for, by the fields of their links. */
export type Beside = Readonly<Record<string, string>>

/** What a box of names can be set to, by what is typed. Null: it could not be read. */
export type FindNames = (
  column: GridColumn,
  search: string,
  beside: Beside,
) => Promise<CellOptions | null>

export type Meant =
  | { readonly ids: readonly string[] }
  /** lookup_unread: nobody could be asked. */
  | { readonly code: RefusalCode | 'lookup_unread' }

export interface NameAsker {
  readonly find: FindNames
  /** Whom a text typed in full means; `names` is told what they are called. */
  readonly whom: (
    column: GridColumn,
    typed: string,
    asked: { readonly beside: Beside; readonly names: Map<string, string> | undefined },
  ) => Promise<Meant>
  /** Whether others see the record with one of these companies; null: nobody could be asked. */
  readonly isShared: (column: GridColumn, ids: readonly string[]) => Promise<boolean | null>
}

/** Null: this window has no such box. */
export const NamesIn = createContext<NameAsker | null>(null)

export interface NameAskerOptions {
  readonly records: Pick<RecordsClient, 'options' | 'resolve'>
  readonly projectId: string
  readonly type: string
  readonly person: string
}

export function createNameAsker(options: NameAskerOptions): NameAsker {
  const { records, projectId, type, person } = options
  const byIds = async (
    { path }: GridColumn,
    ids: readonly string[],
  ): Promise<CellOptions | null> => {
    const asked = { field: path, for: 'write', ids } as const
    const result = await records.options(projectId, type, asked)
    return result.ok ? result.data : null
  }
  return {
    find: async ({ path }, search, beside) => {
      const asked = { field: path, for: 'write', search, with: beside } as const
      const result = await records.options(projectId, type, asked)
      return result.ok ? result.data : null
    },
    whom: async (column, typed, { beside, names }) => {
      const texts = column.write?.many === true ? partsOf(typed) : [typed.trim()]
      const resolve = texts.map((text) => ({ text, with: beside }))
      const result = await records.resolve(projectId, type, { field: column.path, person, resolve })
      if (!result.ok || result.data.resolved.length !== texts.length)
        return { code: 'lookup_unread' }
      const said = saidOf(result.data.resolved, column.type as LookedUp)
      const wrong = said.find((one) => 'code' in one)
      if (wrong !== undefined) return wrong
      const ids = said.flatMap((one) => ('id' in one ? [one.id] : []))
      const called = await byIds(column, ids)
      ids.forEach((id, at) => {
        const label = called?.options.find((one) => one.id === id)?.label ?? texts[at] ?? ''
        names?.set(id, label)
      })
      return { ids }
    },
    isShared: async (column, ids) => {
      const found = await byIds(column, ids)
      return found === null ? null : found.options.some(({ shares }) => shares === true)
    },
  }
}
