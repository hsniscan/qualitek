import { useCallback, useMemo, useState } from 'react'
import { HEADING, type Cell } from './keys.ts'
import type { GridLayout } from './layout.ts'
import { rowName } from './row-name.ts'
import type { ListSeen, RowsSeen } from './row-store.ts'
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
  /**
   * So many rows from a record, and not read yet, or the page of that one was let go of: others may have come in
   * above it since. Which row it is will be known once both are read; until then it is on its way. Never of a row
   * under the list.
   */
  readonly from: { readonly record: string; readonly by: number } | null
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
  /** It is on its way, and is known once the row here has been read as well. */
  readonly countedFrom: number | null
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
  /** With `edit` the cell is opened there. `isBeside`: they count from the row they stand in. */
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

/** Where their row stands now; null: it is no longer there. */
function rowNow({ row, record, list, from }: Held, all: RowsSeen): number | null {
  if (row === HEADING) return row
  // It is there or it is not, and never on its way.
  if (record?.isNew !== undefined) return all.placeOf(rowName(record))
  // What was chosen in the list is not found under it: nobody has chosen a new row by that.
  const seen = all.inList
  if (from !== null) {
    const place = seen.placeOf(from.record)
    // Somebody else stands where it stood: it has left. In another list, or read anew, nobody knows what comes
    // after it.
    const isGone =
      seen.stale ||
      list !== seen.list ||
      (place === null && seen.rowAt(row - from.by) !== undefined)
    const to = place === null ? row : place + from.by
    return isGone || to < 0 || isPastEnd(to, seen) ? null : to
  }
  const place = record === null ? null : seen.placeOf(record.id)
  if (place !== null) return place
  if (record === null && list !== seen.list) return null
  // Its page was let go: it is where it was. Somebody else in that place, or an end before it, means that it
  // has left.
  return isPastEnd(row, seen) || (record !== null && seen.rowAt(row) !== undefined) ? null : row
}

/** What there is to remember by now: that they have lost it, or which record it is and where. */
function heldNow(held: Held, seen: RowsSeen): Held {
  if (!held.isOn) return held
  const row = rowNow(held, seen)
  if (row === null) return { ...held, isOn: false }
  if (row === HEADING) return held
  const { from } = held
  if (from !== null) {
    const isRead = seen.inList.placeOf(from.record) !== null
    const record = isRead ? seen.inList.rowAt(row) : undefined
    if (record !== undefined) return { ...held, row, record, list: seen.list, from: null }
    return row === held.row ? held : { ...held, row }
  }
  // The row somebody moved to may have arrived just now: from then on it is that record. It stays known once its
  // page is let go of.
  const isNew = held.record?.isNew !== undefined
  const record = (isNew ? seen : seen.inList).rowAt(row) ?? held.record
  return row === held.row && record === held.record ? held : { ...held, row, record }
}

const placeIn = (seen: RowsSeen, row: number): Pick<Held, 'record' | 'list' | 'from'> => ({
  record: (row === HEADING ? undefined : seen.rowAt(row)) ?? null,
  ...{ list: seen.list, from: null },
})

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
    const { row, move, first, edit, from, column: path } = now
    const countedFrom = from === null ? null : row - from.by
    const column = columnPlace(layout, all, path)
    if (!now.isOn) return { active: null, gone: { row, column } }
    const record = now.record ?? undefined
    return { active: { row, column, record, move, first, edit, path, countedFrom }, gone: null }
  }, [now, layout, all])

  const goTo: ActiveCells['goTo'] = useCallback(
    (row, column, first, edit = null, isBeside = false, isRecord) => {
      setHeld((last) => {
        const own = { isOn: true, row, column, move: (last?.move ?? 0) + 1, first, edit }
        if (isRecord !== undefined) return { ...own, record: isRecord, list: seen.list, from: null }
        if (last?.isOn !== true || row === HEADING || last.row === HEADING)
          return { ...own, ...placeIn(seen, row) }
        // Along its own row it stays what it is, also when its page was let go of long ago.
        const { record, list, from } = last
        if (row === last.row && from !== null) return { ...own, record, list, from }
        if (row === last.row) return { ...own, record: seen.rowAt(row) ?? record, list, from }
        const [id, by] = from === null ? [record?.id, 0] : [from.record, from.by]
        const isUnder = record?.isNew !== undefined
        const isStarted = id !== undefined && seen.inList.placeOf(id) !== null
        // A row that is there is the one they see beside theirs; of the list before nobody knows what comes after.
        const isKnown = isUnder || (isStarted && (seen.stale || seen.rowAt(row) !== undefined))
        if (!isBeside || id === undefined || isKnown) return { ...own, ...placeIn(seen, row) }
        const beside = { record: id, by: by + row - last.row }
        return { ...own, record: null, list: seen.list, from: beside }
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
