import { useCallback, useMemo, useState } from 'react'
import { HEADING, type Cell } from './keys.ts'
import type { GridLayout } from './layout.ts'
import type { RowsSeen } from './row-store.ts'
import type { GridColumn, GridRow } from './types.ts'
import type { EditStart } from './writing.ts'

// The cell the person stands on. It belongs to a record, not to a place: rows come in between and
// change places, and what is typed must never land in another record (decision 0021, section 1).
// Whoever has lost their cell stands in none until they choose one: nothing that arrives later puts
// them back, for by then they may have typed on (decision 0024, section 1).

interface Held {
  /** False: they are on no cell any more, and this is only where an arrow leads on from. */
  readonly isOn: boolean
  /** Where it stood last; a heading is over the first row. */
  readonly row: number
  /** Null for a heading, and for a row that is still on its way. */
  readonly record: GridRow | null
  /** The reading of the list in which it was chosen: a row on its way is a place in that one alone. */
  readonly list: number
  readonly column: string
  /** Goes up with every move somebody makes, not when the list changes under it. */
  readonly move: number
  /** Somebody asked for this column: it comes to stand beside the frozen ones. */
  readonly first: boolean
  /** It is open, or is to be once its row has arrived. */
  readonly edit: EditStart | null
}

export interface ActiveCell extends Cell {
  /** As it was read last, also when its page is long gone from memory. */
  readonly record: GridRow | undefined
  readonly move: number
  readonly first: boolean
  readonly edit: EditStart | null
  /** The column somebody went to: of several that are drawn as one, that one. */
  readonly path: string
}

export interface ActiveCells {
  readonly active: ActiveCell | null
  /** They stand on no cell any more: where they did. */
  readonly gone: Cell | null
  /** Also of a cell that they have just lost. */
  readonly edit: EditStart | null
  /** The column they stand in, or stood in. */
  readonly path: string | null
  /** With `edit` the cell is opened there. */
  readonly goTo: (row: number, column: string, first: boolean, edit?: EditStart | null) => void
  /** From now on they are on no cell. With `edit`: unless they have gone on from that one. */
  readonly leave: (edit?: EditStart) => void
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

/** Where their row stands now; null: it is no longer there. */
function rowNow({ row, record, list }: Held, seen: RowsSeen): number | null {
  if (row === HEADING) return row
  const place = record === null ? null : seen.placeOf(record.id)
  if (place !== null) return place
  if (record === null && list !== seen.list) return null
  // Its page was let go: it is where it was. Somebody else in that place, or an end before it, means that it
  // has left.
  const isPastEnd = !seen.stale && seen.counted !== null && row >= seen.total
  return isPastEnd || (record !== null && seen.rowAt(row) !== undefined) ? null : row
}

export function useActiveCell(
  layout: GridLayout,
  all: readonly GridColumn[],
  seen: RowsSeen,
): ActiveCells {
  const [held, setHeld] = useState<Held | null>(null)

  const found = useMemo((): Pick<ActiveCells, 'active' | 'gone'> => {
    if (held === null) return { active: null, gone: null }
    const { move, first, edit } = held
    const column = columnPlace(layout, all, held.column)
    const row = held.isOn ? rowNow(held, seen) : null
    if (row === null) return { active: null, gone: { row: held.row, column } }
    // The row somebody moved to may have arrived just now: from then on it is that record.
    const record = row === HEADING ? undefined : (seen.rowAt(row) ?? held.record ?? undefined)
    return { active: { row, column, record, move, first, edit, path: held.column }, gone: null }
  }, [held, layout, all, seen])

  // Remembered, so that it is still known once the page is let go; and that they have lost it.
  const { active } = found
  if (held !== null && active === null && held.isOn) setHeld({ ...held, isOn: false })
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
        const same = last?.isOn === true && last.row === row ? last.record : null
        const record = row === HEADING ? null : (seen.rowAt(row) ?? same)
        const move = (last?.move ?? 0) + 1
        return { isOn: true, row, record, list: seen.list, column, move, first, edit }
      })
    },
    [seen],
  )
  const leave: ActiveCells['leave'] = useCallback((edit) => {
    setHeld((last) => {
      if (last === null || (edit !== undefined && last.edit !== edit)) return last
      return { ...last, isOn: false, edit: null }
    })
  }, [])
  const setEdit: ActiveCells['setEdit'] = useCallback((change) => {
    setHeld((last) => {
      if (last === null) return last
      const edit = change(last.edit)
      return last.edit === edit ? last : { ...last, edit }
    })
  }, [])
  return { ...found, edit: held?.edit ?? null, path: held?.column ?? null, goTo, leave, setEdit }
}
