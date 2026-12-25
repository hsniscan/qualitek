import { useCallback, useMemo, useState } from 'react'
import { HEADING, type Cell } from './keys.ts'
import type { GridLayout } from './layout.ts'
import { pageOf } from './pages.ts'
import { rowName } from './row-name.ts'
import type { ListSeen, RowsSeen } from './row-store.ts'
import type { GridColumn, GridRow } from './types.ts'
import type { EditStart } from './writing.ts'

// The cell the person stands on. It belongs to a record, not to a place: rows come in between and
// change places, and what is typed must never land in another record (decision 0021, section 1).
//
// A row that is still on its way has no record yet. However they came to it, one rule holds: it is so many rows from
// the page that is read beside its own, its anchor. When it comes, the server must have shown it together with the
// rows at the edge of that page, as they stood (row-store.ts, steady-pages.ts): then it is the one they have chosen,
// and only then does it take what they have typed. Otherwise they are on no cell, and are told. With no such page
// there is nothing to know it by, and it takes no letter at all until it is there.
//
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
  /** Of a row on its way: the page it is counted from. Null: none, and nothing is taken for it. */
  readonly anchor: number | null
  readonly column: string
  /** Goes up with every move somebody makes, not when the list changes under it. */
  readonly move: number
  /** Somebody asked for this column: it comes to stand beside the frozen ones. */
  readonly first: boolean
  /** It is open, or is to be once its row has arrived. */
  readonly edit: EditStart | null
  readonly why: ActiveCells['why']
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
  /** Why a row on its way has taken nothing of what was typed for it. */
  readonly why: 'far' | 'moved' | null
  /** Also of a cell that they have just lost. */
  readonly edit: EditStart | null
  /** The column they stand in, or stood in. */
  readonly path: string | null
  /** With `edit` the cell is opened there. `isBeside`: it is so many rows from the one they stand in. */
  readonly goTo: (
    row: number,
    column: string,
    first: boolean,
    edit?: EditStart | null,
    isBeside?: boolean,
    /** The row itself, where it is so new that it was in no place yet. */
    record?: GridRow,
  ) => void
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

const isPastEnd = (row: number, { stale, counted, total }: ListSeen): boolean =>
  !stale && counted !== null && row >= total

/** Where their row stands now; null: it is no longer there, or nobody can say which it is. */
function rowNow({ row, record, list, anchor }: Held, all: RowsSeen): number | null {
  if (row === HEADING) return row
  // It is there or it is not, and never on its way.
  if (record?.isNew !== undefined) return all.placeOf(rowName(record))
  // What was chosen in the list is not found under it: nobody has chosen a new row by that.
  const seen = all.inList
  const isRead = seen.rowAt(row) !== undefined
  if (record === null) {
    const isOther = isRead && anchor !== null && !seen.isAnchored(row, anchor)
    return list !== seen.list || isPastEnd(row, seen) || isOther ? null : row
  }
  const place = seen.placeOf(record.id)
  if (place !== null) return place
  // Its page was let go: it is where it was. Somebody else in that place, or an end before it, means that it
  // has left.
  return isPastEnd(row, seen) || isRead ? null : row
}

/** What there is to remember by now: that they have lost it, or which record it is and where. */
function heldNow(held: Held, seen: RowsSeen): Held {
  if (!held.isOn || held.row === HEADING) return held
  const row = rowNow(held, seen)
  const isComing = held.record === null
  // Something was typed for a row that nothing is known of.
  const isFar = isComing && held.anchor === null && held.edit !== null
  if (row === null || isFar)
    return { ...held, isOn: false, why: !isComing ? null : row === null ? 'moved' : 'far' }
  // The row somebody moved to may have arrived just now: from then on it is that record. It stays known once its
  // page is let go of.
  const isNew = held.record?.isNew !== undefined
  const record = (isNew ? seen : seen.inList).rowAt(row) ?? held.record
  return row === held.row && record === held.record ? held : { ...held, row, record }
}

type Chosen = Pick<Held, 'record' | 'list' | 'anchor' | 'isOn' | 'why'>

/** A row by its place in the table. `from`: it is so many rows from that one. */
function placeIn(seen: RowsSeen, row: number, from?: number): Chosen {
  const record = (row === HEADING ? undefined : seen.rowAt(row)) ?? null
  const anchor = record === null && row !== HEADING ? seen.anchorOf(row, from) : null
  return { record, list: seen.list, anchor, isOn: true, why: null }
}

/** A row by the one they stand in: only where that stands where the table has it, in one list with the other. */
function besideIn(seen: RowsSeen, row: number, last: Held): Chosen {
  if (last.record?.isNew !== undefined) return placeIn(seen, row)
  const there = placeIn(seen, row, last.row)
  if (last.record === null) {
    const isOnward = last.list === seen.list && pageOf(last.row) === pageOf(row)
    return there.record === null && isOnward ? { ...there, anchor: last.anchor } : there
  }
  const isThere = seen.placeOf(last.record.id) === last.row
  if (there.record === null) return isThere ? there : { ...there, anchor: null }
  // What stands there is not beside theirs: it takes nothing of what they type for that.
  return isThere && seen.isOneWith(last.row, row) ? there : { ...there, isOn: false, why: 'moved' }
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
    if (!now.isOn) return { active: null, gone: { row, column } }
    const record = now.record ?? undefined
    return { active: { row, column, record, move, first, edit, path }, gone: null }
  }, [now, layout, all])

  const goTo: ActiveCells['goTo'] = useCallback(
    (row, column, first, edit = null, isBeside = false, isRecord) => {
      setHeld((last) => {
        const own = { isOn: true, row, column, move: (last?.move ?? 0) + 1, first, edit, why: null }
        if (isRecord !== undefined)
          return { ...own, record: isRecord, list: seen.list, anchor: null }
        if (last?.isOn !== true || row === HEADING || last.row === HEADING)
          return { ...own, ...placeIn(seen, row) }
        // Along its own row it stays what it is, also when its page was let go of long ago.
        const { record, list, anchor } = last
        if (row === last.row) return { ...own, record: seen.rowAt(row) ?? record, list, anchor }
        return { ...own, ...(isBeside ? besideIn(seen, row, last) : placeIn(seen, row)) }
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
  const [edit, path, why] = [now?.edit ?? null, now?.column ?? null, now?.why ?? null]
  return { ...found, edit, path, why, goTo, leave, setEdit }
}
