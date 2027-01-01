import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from 'react'
import type { CardLayout, CardRecord } from '../api/card-schemas.ts'
import { columnUse, type CellUse } from '../grid/cell-use.ts'
import type { Doubt, GridColumn, GridRow } from '../grid/types.ts'
import { NOTHING_TYPED, type EditWay } from '../grid/typing.ts'
import type { CellWrites } from '../grid/write/cell-writes.ts'
import type { CellOver, EditStart, Hint } from '../grid/writing.ts'
import { asRow } from './card-columns.ts'
import type { CardWriting } from './card-writing.ts'
import { useSavedValues } from './use-saved-values.ts'

/** With what the values of the card are changed. */
export interface CardHand {
  readonly cells: CellWrites
  /** As it was read. */
  readonly row: GridRow
  /** By the path of the value; null: this person does not write it on this record. */
  readonly columnOf: (path: string) => GridColumn | null
  /** Whether and how it is changed, by what stands there and what was typed over it. */
  readonly openedAs: (column: GridColumn) => CellUse
  /** The value whose box is open, on this record. */
  readonly open: { readonly path: string; readonly start: EditStart; readonly row: GridRow } | null
  /** `isSheet`: with a finger. */
  readonly onOpen: (path: string, isSheet: boolean) => void
  /** What is drawn over it while something of it waits, or was not saved; null: nothing. */
  readonly lookOf: (path: string) => CellOver | null
  /** Written here a moment ago. */
  readonly saved: ReadonlySet<string>
  /** Why nothing happened there, until they go on. */
  readonly hint: ValueHint | null
  /** `path` null: of the box that is open. */
  readonly onHint: (path: string | null, hint: ValueHint['hint']) => void
  /** The focus goes to it. */
  readonly onFocus: (path: string) => void
  readonly onEnd: (way: EditWay | null) => void
  /** One of its values is right, or to be looked at again. */
  readonly onJudge: (doubt: Doubt, isApproved: boolean) => void
  /** Why that cannot be said now; null: it can. */
  readonly judgeable: 'saving' | 'unsaved' | null
  /** They go elsewhere: what is in the box that is open is written, as with another tab. */
  readonly onLeave: () => void
}

export interface ValueHint {
  readonly path: string
  readonly hint: Hint
}

export interface CardWritten {
  /** What the values of the type are written with, also before the record is read; null: nobody writes here yet. */
  readonly cells: CellWrites | null
  readonly hand: CardHand | null
  /** With what waits to be saved. */
  readonly record: CardRecord | null
  /** Values that are drawn whatever their condition says: their box is open, or a text in them is not saved. */
  readonly held: ReadonlySet<string>
}

interface Edit {
  readonly cells: CellWrites
  readonly column: GridColumn
  /** Of the record it was opened on, whatever the card shows by the time it is written. */
  readonly row: GridRow
  readonly start: EditStart
  /** Of the card: the record and the tab. In another one it is over. */
  readonly place: string
}

const NEVER = (): (() => void) => () => undefined
const NOTHING = (): null => null
const NONE: ReadonlySet<string> = new Set()

/**
 * Writes what is in the box of the edit, as whoever goes elsewhere does. With the rights changed nothing is known of the
 * record any more, and it is listed instead: they have not seen what it would be written over.
 */
function settle({ cells, column, row, start }: Edit): void {
  const draft = cells.draftOf(start)
  if (draft === null) return
  const { text, isTouched, picked, change } = draft
  if (isTouched && cells.known(row.id) !== null)
    cells.commit(row, column, {
      ...{ text, isByKey: false },
      ...(picked === undefined ? {} : { picked }),
      ...(change === undefined ? {} : { change }),
    })
  cells.leave(start)
}

/** All the values that can be pressed, in the order they stand in on the open tab. */
const valuesIn = (panel: HTMLElement | null): readonly HTMLElement[] => [
  ...(panel?.querySelectorAll<HTMLElement>('[data-value]') ?? []),
]

/**
 * Changing the values of the card (decision 0032, "Parça Y"). One box at a time; what is in it goes to the record it was
 * opened on, also when the card goes on to another one, to another tab, or away.
 */
export function useCardHand({
  writing,
  layout,
  read,
  turn,
  tab,
  panelRef,
}: {
  readonly writing: CardWriting | null
  readonly layout: CardLayout | null
  readonly read: CardRecord | null
  /** Of the queue, before the record was asked for. */
  readonly turn: number
  readonly tab: string
  readonly panelRef: RefObject<HTMLElement | null>
}): CardWritten {
  const [made, setMade] = useState<{ of: CardWriting; type: string; cells: CellWrites } | null>(
    null,
  )
  useLayoutEffect(() => {
    if (writing === null || layout === null) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- made only now: it tells the queue of the view
    setMade({ of: writing, type: layout.type, cells: writing.cellsOf(layout) })
  }, [writing, layout])
  const cells =
    made !== null && made.of === writing && made.type === layout?.type ? made.cells : null
  const seen = useSyncExternalStore(cells?.subscribe ?? NEVER, cells?.seen ?? NOTHING)
  const row = useMemo(() => (read === null ? null : asRow(read)), [read])
  useLayoutEffect(() => {
    if (cells !== null && row !== null) cells.saw([row], turn)
  }, [cells, row, turn])

  const place = row === null || cells === null ? '' : `${cells.view.id} ${row.id} ${tab}`
  const [edit, setEdit] = useState<Edit | null>(null)
  const [hint, setHint] = useState<(ValueHint & { readonly place: string }) | null>(null)
  const [focus, setFocus] = useState<{ readonly path: string } | null>(null)
  if (edit !== null && (edit.place !== place || edit.cells !== cells)) setEdit(null)
  const current = useRef<Edit | null>(null)
  useLayoutEffect(
    () => () => {
      const last = current.current
      current.current = null
      if (last !== null) settle(last)
    },
    [place, cells],
  )
  useLayoutEffect(() => {
    if (focus === null) return
    valuesIn(panelRef.current)
      .find(({ dataset }) => dataset['value'] === focus.path)
      ?.focus()
  }, [focus, panelRef])

  const inRecord = row === null ? undefined : cells?.over(row)?.row.inRecord
  const openedAs = useCallback(
    (column: GridColumn): CellUse =>
      row === null
        ? 'locked'
        : columnUse(inRecord === undefined ? row : { ...row, inRecord }, column),
    [row, inRecord],
  )
  const columnOf = useCallback(
    (path: string): GridColumn | null => {
      const column = cells?.columns.find((one) => one.path === path)
      if (column === undefined) return null
      return ['open', 'in_record'].includes(openedAs(column)) ? column : null
    },
    [cells, openedAs],
  )
  const openAt = (path: string, sheet: Pick<EditStart, 'isSheet' | 'isOnward'>): void => {
    const column = columnOf(path)
    if (cells === null || row === null || column === null) return
    const list = openedAs(column) === 'in_record' ? ({ isList: true } as const) : {}
    const start: EditStart = {
      ...{ ...NOTHING_TYPED, mode: 'fix', run: path, isInCard: true },
      ...{ ...sheet, ...list },
    }
    setHint(null)
    const next = { ...{ cells, column, row, start, place } }
    current.current = next
    setEdit(next)
  }
  const onFocus = useCallback((path: string): void => {
    setFocus({ path })
  }, [])
  const onEnd = (way: EditWay | null): void => {
    const path = current.current?.column.path
    const isSheet = current.current?.start.isSheet === true
    current.current = null
    setEdit(null)
    setHint(null)
    if (path === undefined) return
    const panel = panelRef.current
    const isInBox = document.activeElement?.matches('.record-edit [data-editor]') === true
    if (way === 'next' || way === 'before') {
      const paths = valuesIn(panel).flatMap(({ dataset }) => dataset['value'] ?? [])
      const beside = paths[paths.indexOf(path) + (way === 'next' ? 1 : -1)]
      if (beside !== undefined) {
        openAt(beside, isSheet ? { isSheet, isOnward: true } : {})
        return
      }
    }
    // Pressed elsewhere they have gone already. A sheet has the screen to itself, also with its keyboard put away.
    if (way !== null || isInBox || isSheet) setFocus({ path })
  }

  const onLeave = (): void => {
    const last = current.current
    if (last === null) return
    current.current = null
    settle(last)
    setEdit(null)
    setHint(null)
  }

  const saved = useSavedValues(cells, row?.id ?? null)
  if (cells === null || row === null || read === null || seen === null)
    return { cells, hand: null, record: read, held: NONE }
  const drawn = cells.over(row)
  const over = drawn?.row ?? row
  const open = edit?.place === place ? edit : null
  const waiting = seen.unsettled.has(row.id)
    ? cells.columns.filter(({ write }) => write !== undefined && seen.cellAt(row.id, write))
    : []
  return {
    cells,
    hand: {
      ...{ cells, row, columnOf, openedAs, onEnd, onLeave, saved },
      onOpen: (path, isSheet) => {
        openAt(path, isSheet ? { isSheet } : {})
      },
      lookOf: (path) => drawn?.cells.get(path) ?? null,
      hint: hint?.place === place ? hint : null,
      onHint: (path, said) => {
        const at = path ?? open?.column.path
        if (at !== undefined) setHint({ path: at, hint: said, place })
      },
      onFocus,
      onJudge: (doubt, isApproved) => {
        cells.judge(over, doubt, isApproved)
      },
      judgeable: seen.judgeable(row.id),
      open: open === null ? null : { path: open.column.path, start: open.start, row: open.row },
    },
    record: {
      ...{ ...read, version: over.version, values: { ...over.values } },
      ...{ texts: over.texts, doubts: over.doubts && [...over.doubts] },
      approved: over.approved && [...over.approved],
    },
    held: new Set([...waiting, ...(open === null ? [] : [open.column])].map(({ path }) => path)),
  }
}
