import { useCallback, useMemo, useState } from 'react'
import { HEADING, type Cell } from './keys.ts'
import type { GridLayout } from './layout.ts'
import { rowName } from './row-name.ts'
import type { ListSeen, RowsSeen } from './row-store.ts'
import type { GridColumn, GridRow } from './types.ts'
import type { EditStart } from './writing.ts'

// The cell the person stands on. It belongs to a record, not to a place: rows come in between and
// change places, and what is typed must never land in another record (decision 0021, section 1).
// A row that is still on its way is no record yet, only a place, and takes no letter (use-editing.ts):
// which record it is they see when it is there, and by no count is it known before.
// Whoever has lost their cell stands in none until they choose one: nothing that arrives later puts
// them back, for by then they may have typed on (decision 0024, section 1).

interface Held {
  /** False: they are on no cell any more, and this is only where an arrow leads on from. */
  readonly isOn: boolean
  /** A key of a text was refused there: no key does anything until Esc brings them back. */
  readonly isRefused?: boolean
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
  readonly gone: (Cell & { readonly isRefused: boolean }) | null
  /** Also of a cell that they have just lost. */
  readonly edit: EditStart | null
  /** The column they stand in, or stood in. */
  readonly path: string | null
  /** With `edit` the cell is opened there. */
  readonly goTo: (
    row: number,
    column: string,
    first: boolean,
    edit?: EditStart | null,
    /** The row itself, where it is so new that it was in no place yet. */
    record?: GridRow,
  ) => void
  /** From now on they are on no cell. With `edit`: unless they have gone on from that one. */
  readonly leave: (edit?: EditStart) => void
  /** `true`: they are on no cell either, and the table takes no key. `false`: it does again. */
  readonly refuse: (isRefused: boolean) => void
  /** Opens the cell they stand on, or closes it. */
  readonly setEdit: (change: (edit: EditStart | null) => EditStart | null) => void
}

/** The place of the record they are in already, also when its page was let go of while they looked elsewhere. */
export const standsOn = (active: ActiveCell | null, record: GridRow): number | null =>
  active?.record !== undefined && rowName(active.record) === rowName(record) ? active.row : null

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

const isPastEnd = (row: number, { stale, counted, total }: ListSeen): boolean =>
  !stale && counted !== null && row >= total

/** Where their row stands now; null: it is no longer there. */
function rowNow({ row, record }: Held, all: RowsSeen): number | null {
  if (row === HEADING) return row
  // It is there or it is not, and never on its way.
  if (record?.isNew !== undefined) return all.placeOf(rowName(record))
  // What was chosen in the list is not found under it: nobody has chosen a new row by that.
  const seen = all.inList
  // Another list begins at its top: nobody waits for a row of the one before.
  if (record === null) return seen.stale || isPastEnd(row, seen) ? null : row
  const place = seen.placeOf(record.id)
  if (place !== null) return place
  // Its page was let go: it is where it was. Somebody else in that place, or an end before it, means that it
  // has left.
  return isPastEnd(row, seen) || seen.rowAt(row) !== undefined ? null : row
}

/** What there is to remember by now: that they have lost it, or which record it is and where. */
function heldNow(held: Held, seen: RowsSeen): Held {
  if (!held.isOn) return held
  const row = rowNow(held, seen)
  if (row === null) return { ...held, isOn: false }
  if (row === HEADING) return held
  // The row somebody moved to may have arrived just now: from then on it is that record. It stays known once its
  // page is let go of.
  const isNew = held.record?.isNew !== undefined
  const record = (isNew ? seen : seen.inList).rowAt(row) ?? held.record
  return row === held.row && record === held.record ? held : { ...held, row, record }
}

export function useActiveCell(
  layout: GridLayout,
  all: readonly GridColumn[],
  seen: RowsSeen,
): ActiveCells {
  const [held, setHeld] = useState<Held | null>(null)

  const now = useMemo(() => (held === null ? null : heldNow(held, seen)), [held, seen])
  if (now !== held) setHeld(now)

  const found = useMemo((): Pick<ActiveCells, 'active' | 'gone'> => {
    if (now === null) return { active: null, gone: null }
    const { row, move, first, edit, column: path } = now
    const column = columnPlace(layout, all, path)
    if (!now.isOn) return { active: null, gone: { row, column, isRefused: now.isRefused === true } }
    const record = now.record ?? undefined
    return { active: { row, column, record, move, first, edit, path }, gone: null }
  }, [now, layout, all])

  const goTo: ActiveCells['goTo'] = useCallback(
    (row, column, first, edit = null, isRecord) => {
      setHeld((last) => {
        const move = (last?.move ?? 0) + 1
        // Along its own row it stays what it is, also when its page was let go of long ago.
        const own = last?.isOn === true && row === last.row ? last.record : null
        const record = isRecord ?? (row === HEADING ? null : (seen.rowAt(row) ?? own))
        return { isOn: true, row, record, column, move, first, edit }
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
  const refuse: ActiveCells['refuse'] = useCallback((isRefused) => {
    setHeld((last) => (last === null ? last : { ...last, isOn: false, edit: null, isRefused }))
  }, [])
  const setEdit: ActiveCells['setEdit'] = useCallback((change) => {
    setHeld((last) => {
      if (last === null) return last
      const edit = change(last.edit)
      return last.edit === edit ? last : { ...last, edit }
    })
  }, [])
  const [edit, path] = [held?.edit ?? null, held?.column ?? null]
  return { ...found, edit, path, goTo, leave, refuse, setEdit }
}
