import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import type { ColumnRequest, GridNow } from './Grid.tsx'
import { HEADING } from './keys.ts'
import { drawableRows, type GridLayout } from './layout.ts'
import { leadBack } from './lead.ts'
import { isStanding, recordStoodOn } from './row-acts.ts'
import type { KnownRow, OpenCard, RowCard } from './row-card.ts'
import { newName } from './row-name.ts'
import type { RowsSeen } from './row-store.ts'
import type { GridRow } from './types.ts'
import type { GridWrites } from './writing.ts'

export interface RowCardOptions {
  /** Undefined: no card is opened from this table. */
  readonly card: RowCard | undefined
  readonly writes: GridWrites | undefined
  readonly now: GridNow | null
  readonly seen: RowsSeen
  readonly layout: GridLayout
  readonly rowHeight: number
  readonly scrollerRef: RefObject<HTMLElement | null>
  readonly onRequest: (request: ColumnRequest) => void
  /** To a cell of the record, also in a column that is hidden. */
  readonly onCell: (path: string, record: GridRow, row: number) => void
}

export interface RowCardAround {
  /** Null: there is no card. Both keep their identity. */
  readonly onCard: OpenCard | null
  readonly onHistory: ((record: GridRow) => void) | null
  /** The record whose row is told from the others, since the card is about it; null: none is. */
  readonly inCard: string | null
}

/** Somebody types into a filter, or stands on one: what comes into the table meanwhile is not where they went. */
const isInTools = (): boolean => document.activeElement?.closest('.grid-tools') != null

/** The next row that is a record, or is not read yet; null: the list ends before. */
function rowBeside(from: number, way: 1 | -1, options: RowCardOptions): number | null {
  const { seen, writes, rowHeight } = options
  const total = drawableRows(seen.total, rowHeight)
  for (let row = from + way; row >= 0 && row < total; row += way) {
    const record = seen.rowAt(row)
    if (record === undefined || isStanding(record, writes)) return row
  }
  return null
}

/** Where the record stands, by the list and never by what stood beside it. */
function placeIn(id: string, { seen, now }: RowCardOptions): number | null {
  const place = seen.placeOf(id) ?? seen.placeOf(newName(id))
  if (place !== null) return place
  // The page of the row they stand on may have been let go of; one that has left the list is stood on no more.
  const active = now?.active ?? null
  return active?.record?.id === id ? active.row : null
}

/** What the table does for a card beside it (row-card.ts). */
export function useRowCard(options: RowCardOptions): RowCardAround {
  const { card, writes, now, seen, scrollerRef } = options
  const latest = useRef(options)
  useLayoutEffect(() => {
    latest.current = options
  })
  /** The last step was made from the card: it goes there, also when they stood on that row before. */
  const isLed = useRef(false)

  const onCard = useCallback<OpenCard>((record, isBeside) => {
    latest.current.card?.onOpen(record, false, isBeside !== true)
  }, [])
  const onHistory = useCallback((record: GridRow) => {
    latest.current.card?.onOpen(record, true, true)
  }, [])

  // The rows may come and go as they like: only a move of the person is told (use-active-cell.ts). One to a row that is
  // still on its way is told once it is there, and one that is typed along once the cell is closed.
  const stood = useRef<{ readonly move: number; readonly id: string | null }>({ move: 0, id: null })
  const onRow = card?.onRow
  const inCard = card?.record ?? null
  useEffect(() => {
    const active = now?.active ?? null
    if (onRow === undefined || active === null || active.move === stood.current.move) return
    if (active.record === undefined || active.edit !== null || isInTools()) return
    const record = recordStoodOn(now, writes)
    const { id } = stood.current
    stood.current = { move: active.move, id: record?.id ?? id }
    if (record === null) return
    // The card may have gone elsewhere without them, as with the back button: it comes to the row they go on in.
    const isAgain = record.id === id && !isLed.current
    if (isAgain && (inCard === null || inCard === record.id)) return
    isLed.current = false
    onRow(record, isAgain)
  }, [now, writes, onRow, inCard])

  const step = useCallback((way: 1 | -1): void => {
    const { now: here, card: own, layout, onRequest } = latest.current
    const active = here?.active ?? null
    const isComing = active !== null && active.row !== HEADING && active.record === undefined
    const id = own?.record ?? null
    const from =
      isLed.current && isComing ? active.row : id === null ? null : placeIn(id, latest.current)
    const row = from === null ? null : rowBeside(from, way, latest.current)
    const path = active?.path ?? layout.columns[0]?.parts.at(-1)?.path
    if (row === null || path === undefined) return
    isLed.current = true
    onRequest({ path, row })
  }, [])

  const id = card?.record ?? null
  const place = id === null ? null : placeIn(id, options)
  const row = place === null ? undefined : (seen.rowAt(place) ?? now?.active?.record)
  const over = row === undefined ? null : (writes?.over(row) ?? null)
  const canUp = place !== null && rowBeside(place, -1, options) !== null
  const canDown = place !== null && rowBeside(place, 1, options) !== null
  const isCounted = typeof seen.counted === 'number' || seen.isEndRead
  const total = isCounted
    ? seen.total - seen.newRows.filter((one) => !isStanding(one, writes)).length
    : null
  const steps = useMemo(() => {
    const go = (way: 1 | -1) => (): void => {
      step(way)
    }
    return { up: go(-1), down: go(1) }
  }, [step])
  const known = useMemo((): KnownRow | null => {
    if (row === undefined || place === null) return null
    const looks = [...(over?.cells.values() ?? [])].map(({ look }) => look)
    return {
      ...{ id: row.id, place: place + 1, total, version: (over?.row ?? row).version },
      isGone: over?.isGone === true,
      isSaving: looks.some((look) => look === 'saving' || look === 'waiting'),
      restoring:
        writes === undefined
          ? null
          : {
              use: (past) => writes.restorable(row, past),
              write: (past) => {
                const path = writes.restore(row, past)
                if (path !== null) latest.current.onCell(path, row, place)
              },
            },
      onUp: canUp ? steps.up : null,
      onDown: canDown ? steps.down : null,
    }
  }, [row, place, over, total, writes, canUp, canDown, steps])
  const onKnown = card?.onKnown
  useEffect(() => {
    onKnown?.(known)
  }, [known, onKnown])
  useEffect(
    () => () => {
      onKnown?.(null)
    },
    [onKnown],
  )

  // It had the focus, unless they have gone to something else. A window gives it back while it closes, and the table
  // has not heard of that.
  const isOpen = id !== null
  const isFocused = now?.focused === true
  const wasOpen = useRef(false)
  useLayoutEffect(() => {
    const { activeElement: focused } = document
    const isNowhere = focused === null || focused === document.body
    const isUnheard = !isFocused && scrollerRef.current?.contains(focused) === true
    if (wasOpen.current && !isOpen && (isNowhere || isUnheard)) leadBack(scrollerRef.current)
    wasOpen.current = isOpen
  }, [isOpen, isFocused, scrollerRef])

  if (card === undefined) return { onCard: null, onHistory: null, inCard: null }
  return {
    ...{ onCard, onHistory },
    inCard: isOpen && card.isLinked ? (recordStoodOn(now, writes)?.id ?? null) : id,
  }
}
