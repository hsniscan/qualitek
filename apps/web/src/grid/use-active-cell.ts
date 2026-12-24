import { useCallback, useMemo, useState } from 'react'
import { HEADING, type Cell } from './keys.ts'
import type { GridLayout } from './layout.ts'
import type { RowsSeen } from './row-store.ts'
import type { GridColumn, GridRow } from './types.ts'
import type { EditStart } from './writing.ts'

// The cell the person stands on. It belongs to a record, not to a place: rows come in between and
// change places, and what is typed must never land in another record (decision 0021, section 1).

interface Held {
  /** Where it stood last; a heading is over the first row. */
  readonly row: number
  /** Null for a heading, and for a row that is still on its way. */
  readonly record: GridRow | null
  readonly column: string
  /** Goes up with every move somebody makes, not when the list changes under it. */
  readonly move: number
  /** Somebody asked for this column: it comes to stand beside the frozen ones. */
  readonly first: boolean
  /** It is open, or is to be once its row has arrived. */
  readonly edit: EditStart | null
  /** Of a row that was on its way: the reading of the list it is a place in; null: the record is known. */
  readonly list: number | null
}

export interface ActiveCell extends Cell {
  /** As it was read last, also when its page is long gone from memory. */
  readonly record: GridRow | undefined
  readonly move: number
  readonly first: boolean
  readonly edit: EditStart | null
  /** The column somebody went to: of several that are drawn as one, that one. */
  readonly path: string
  /** Somebody went to a place in the list, and the list was read anew before its row was there. */
  readonly isOther: boolean
}

export interface ActiveCells {
  readonly active: ActiveCell | null
  /** The record is no longer in its place, nor in any other that was read: where it was. */
  readonly gone: Cell | null
  /** With `edit` the cell is opened there. */
  readonly goTo: (row: number, column: string, first: boolean, edit?: EditStart | null) => void
  /** Opens the cell they stand on, or closes it. */
  readonly setEdit: (change: (edit: EditStart | null) => EditStart | null) => void
}

/** The column by its path; when its group was folded over it, what is left of the group. */
export function columnPlace(
  { columns }: GridLayout,
  all: readonly GridColumn[],
  path: string,
): number {
  const at = columns.findIndex(({ parts }) => parts.some((part) => part.path === path))
  if (at !== -1) return at
  const group = all.find((column) => column.path === path)?.top?.id
  const near = columns.findIndex(({ parts }) => group !== undefined && parts[0]?.top?.id === group)
  return Math.max(near, 0)
}

export function useActiveCell(
  layout: GridLayout,
  all: readonly GridColumn[],
  seen: RowsSeen,
): ActiveCells {
  const [held, setHeld] = useState<Held | null>(null)

  // With nothing typed for it a place is one in the list there is now.
  if (held !== null && held.edit === null && held.list !== null && held.list !== seen.list) {
    setHeld({ ...held, list: seen.list })
  }
  // The row somebody moved to has arrived: from now on it is that record.
  if (held !== null && held.record === null && held.row !== HEADING && !seen.stale) {
    const arrived = seen.rowAt(held.row)
    const list = held.edit === null || held.list === seen.list ? null : held.list
    if (arrived !== undefined) setHeld({ ...held, record: arrived, list })
  }

  const found = useMemo((): Pick<ActiveCells, 'active' | 'gone'> => {
    if (held === null) return { active: null, gone: null }
    const { record, move, first, edit } = held
    const isOther = held.list !== null && held.list !== seen.list
    const said = { move, first, edit, path: held.column, isOther }
    const column = columnPlace(layout, all, held.column)
    if (record === null)
      return { active: { row: held.row, column, record: undefined, ...said }, gone: null }
    const place = seen.placeOf(record.id)
    if (place !== null) {
      const now = seen.rowAt(place) ?? record
      return { active: { row: place, column, record: now, ...said }, gone: null }
    }
    // Its page was let go: it is where it was. Somebody else in that place, or an end before it,
    // means that it has left.
    const isPastEnd = !seen.stale && seen.counted !== null && held.row >= seen.total
    if (isPastEnd || seen.rowAt(held.row) !== undefined) {
      return { active: null, gone: { row: held.row, column } }
    }
    return { active: { row: held.row, column, record, ...said }, gone: null }
  }, [held, layout, all, seen])

  // Remembered, so that it is still known once the page is let go.
  const { active } = found
  if (
    held !== null &&
    active?.record !== undefined &&
    (active.row !== held.row || active.record !== held.record)
  ) {
    setHeld({ ...held, row: active.row, record: active.record })
  }

  const goTo = useCallback(
    (row: number, column: string, first: boolean, edit: EditStart | null = null) => {
      setHeld((last) => {
        // Along its own row the record stays known, also when its page was let go long ago.
        const same = last?.row === row ? last.record : null
        const record = row === HEADING ? null : (seen.rowAt(row) ?? same)
        const list = record === null && row !== HEADING ? seen.list : null
        return { row, column, record, first, edit, list, move: (last?.move ?? 0) + 1 }
      })
    },
    [seen],
  )
  const setEdit: ActiveCells['setEdit'] = useCallback((change) => {
    setHeld((last) => {
      if (last === null) return last
      const edit = change(last.edit)
      return last.edit === edit ? last : { ...last, edit }
    })
  }, [])
  return { ...found, goTo, setEdit }
}
