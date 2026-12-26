import { useRef, type MouseEvent, type PointerEvent, type RefObject } from 'react'
import { HEADING, type Cell } from './keys.ts'
import type { MenuAt } from './row-acts.ts'
import { columnUnder, type GridLayout, type PlacedColumn } from './layout.ts'
import { isInEditor, writeOpen } from './lead.ts'
import { rowName } from './row-name.ts'
import type { RowsSeen } from './row-store.ts'
import type { GridColumn, GridRow } from './types.ts'
import { columnPlace, type ActiveCells } from './use-active-cell.ts'
import type { Editing } from './use-editing.ts'
import { isClick, pressedBy, usePress, type Press } from './use-press.ts'

export interface GridPressOptions {
  readonly columns: readonly GridColumn[]
  readonly layout: GridLayout
  readonly seen: RowsSeen
  readonly scrollerRef: RefObject<HTMLDivElement | null>
  readonly cells: ActiveCells
  readonly editing: Editing
  /** From now on the focus belongs in the table. */
  readonly hold: () => void
  readonly goToPlace: (row: number, column: number) => void
  readonly sortBy: (heading: PlacedColumn | undefined) => void
  /** As in GridProps. */
  readonly onRowMenu: ((record: GridRow | undefined, at: MenuAt) => void) | undefined
  /** Where the menu stands when it is asked for with a key: at the cell they are in. */
  readonly atCell: () => MenuAt
}

export interface GridPress {
  readonly onClick: (event: MouseEvent) => void
  readonly onDoubleClick: (event: MouseEvent) => void
  readonly onPointerDown: (event: PointerEvent) => void
  readonly onContextMenu: (event: MouseEvent) => void
  /** With a key: whoever has pressed a cell with the mouse is in it by now, also when the button is still down. */
  readonly goOn: () => void
  /** The button of the mouse is down: what lies under it stays there. */
  readonly isDown: boolean
}

/** Where something happened on screen. */
interface Place {
  readonly target: EventTarget | null
  readonly clientX: number
}

/** The cell something happened in, by what is written on it. */
function cellOf(target: EventTarget | null): Cell | null {
  if (!(target instanceof Element)) return null
  const column = target.closest<HTMLElement>('[data-column]')?.dataset['column']
  const row = target.closest<HTMLElement>('[data-row]')?.dataset['row']
  return column === undefined || row === undefined
    ? null
    : { row: Number(row), column: Number(column) }
}

/**
 * Choosing a cell with the mouse, a pen or a finger (decision 0024, section 1): the one that was pressed, or none.
 * Never do they stay in the one before, for what they type now is not meant for that.
 */
export function useGridPress(options: GridPressOptions): GridPress {
  const { columns, layout, seen, scrollerRef, cells, editing, hold, goToPlace, sortBy } = options
  const { onRowMenu, atCell } = options
  const { active, leave } = cells
  const isTouch = useRef(false)
  /** What lay under the button of the mouse when it went down; undefined: nothing was pressed with it since a key was. */
  const mouse = useRef<Cell | null | undefined>(undefined)

  /** Where no cell is drawn, as in a row that is still on its way: which one it is, the place says. */
  const cellAt = ({ target, clientX }: Place): Cell | null => {
    const drawn = cellOf(target)
    if (drawn !== null) return drawn
    const row = target instanceof Element ? target.closest<HTMLElement>('.grid-row') : null
    const scroller = scrollerRef.current
    if (row === null || scroller === null) return null
    const x = clientX - scroller.getBoundingClientRect().left
    return {
      row: Number(row.dataset['row']),
      column: columnUnder(layout, x, scroller.scrollLeft),
    }
  }
  const isActive = ({ row, column }: Cell): boolean =>
    row === active?.row && column === active.column
  /** While it waits it is shown as theirs, though Enter or Tab has led them on to the ones after it. */
  const isLeft = editing.waits !== null && cells.edit?.onward != null
  const recordAt = (row: number): string | null => {
    const record = row === active?.row ? active.record : seen.rowAt(row)
    return record === undefined ? null : rowName(record)
  }

  const choose = (cell: Cell): void => {
    writeOpen()
    hold()
    // Pressed once more, the cell that waits to be opened is still that cell.
    if (isActive(cell) && editing.waits !== null && !isLeft) return
    goToPlace(cell.row, cell.column)
  }
  /** What was pressed is not chosen, and the cell before it is no longer theirs. */
  const chooseNone = (): void => {
    hold()
    editing.abandon()
    leave()
  }
  /** The cell that was pressed, where it is by now; null: it is there no more. */
  const pressedNow = ({ row, record, list, path }: Press): Cell | null => {
    const isOwn =
      record !== null && active?.record !== undefined && record === rowName(active.record)
    const place = isOwn ? active.row : record === null ? row : seen.placeOf(record)
    // A row of the list that is on its way is a place in that list alone, and none under it.
    const isElsewhere = row !== HEADING && (list !== seen.list || row >= seen.listed)
    if (place === null || (record === null && isElsewhere)) return null
    return { row: place, column: columnPlace(layout, columns, path) }
  }
  const choosePressed = (press: Press): void => {
    const cell = pressedNow(press)
    if (cell === null) chooseNone()
    else choose(cell)
  }
  const isThere = (press: Press, release: Place): boolean => {
    const [was, now] = [pressedNow(press), cellAt(release)]
    return was !== null && was.row === now?.row && was.column === now.column
  }
  const presses = usePress((press, release) => {
    // A finger or a pen that moves has moved the table. A finger that has not is told of by a click.
    if (press.by === 'touch' || (press.by === 'pen' && release === null)) return release !== null
    if (release === null || !isClick(press, release, () => isThere(press, release))) {
      chooseNone()
      return false
    }
    if (press.by === 'pen') choosePressed(press)
    return true
  })

  const onPointerDown = (event: PointerEvent): void => {
    const by = pressedBy(event)
    isTouch.current = by === 'touch'
    presses.take()
    const under = isInEditor(event.target) ? null : cellAt(event)
    mouse.current = by === 'mouse' ? under : undefined
    // The other button opens the menu of the row, over the cell it was pressed on: that one is chosen, as in every
    // sheet. Were the cell before it kept, what is typed after the menu would go there.
    if (by === 'mouse' && event.button === 2 && under !== null) choose(under)
    const cell = event.button === 0 ? under : null
    const path = cell === null ? undefined : layout.columns[cell.column]?.parts.at(-1)?.path
    if (cell === null || path === undefined) return
    const { row } = cell
    const { clientX: x, clientY: y } = event
    presses.begin({ by, row, path, record: recordAt(row), list: seen.list, x, y })
    // At once, and let go of again if nothing comes of it: no letter goes to the cell before.
    if (by === 'mouse') choose(cell)
  }

  const onClick = (event: MouseEvent): void => {
    const press = presses.take()
    // Without a press it comes from a program that reads the page aloud, and only then.
    if (isInEditor(event.target) || (press === null && event.detail > 0)) return
    const cell = press === null ? cellAt(event) : pressedNow(press)
    const isWhole = cell !== null && (layout.columns[cell.column]?.parts.length ?? 0) > 1
    const isFinger = press === null || press.by === 'touch'
    if (isFinger && isWhole && editing.page(cell.row)) return
    if (press?.by === 'touch' && cell !== null && isActive(cell) && !isLeft) {
      // A finger has no double click: pressed once more, the cell is opened.
      hold()
      editing.open('fix', null, true)
      return
    }
    if (press?.by === 'touch') choosePressed(press)
    else if (press === null && cell !== null) choose(cell)
    if (cell?.row === HEADING) sortBy(layout.columns[cell.column])
  }

  const onDoubleClick = (event: MouseEvent): void => {
    // Two quick touches: the second of them has opened it already.
    if (isTouch.current) return
    const cell = isInEditor(event.target) ? null : cellAt(event)
    if (cell === null || !isActive(cell)) return
    // The word under the pointer was selected by the first press.
    window.getSelection()?.removeAllRanges()
    editing.open('fix')
  }
  /**
   * The browser asks for its own menu; with the mouse or with a key, for a finger that rests on the table does so too
   * and means nothing by it. In a heading, in an open cell and beside the rows that menu stays.
   */
  const onContextMenu = (event: MouseEvent): void => {
    const { pointerType = '' } = event.nativeEvent as Partial<globalThis.PointerEvent>
    const isByHand = pointerType === 'touch' || pointerType === 'pen'
    const pressed = mouse.current
    mouse.current = undefined
    if (onRowMenu === undefined || isInEditor(event.target) || isByHand) return
    if (pressed === undefined && isTouch.current && pointerType !== 'mouse') return
    if (pressed === null || pressed?.row === HEADING) return
    if (active === null || active.row === HEADING) return
    event.preventDefault()
    const { clientX: x, clientY: y } = event
    // Of the cell that was pressed, wherever the hand has slid since: they are in that one.
    onRowMenu(active.record, pressed === undefined ? atCell() : { x, y, top: y })
  }
  const goOn = (): void => {
    mouse.current = undefined
    // A key now comes from the keyboard, whatever was touched before.
    isTouch.current = false
    presses.drop()
  }
  return { onClick, onDoubleClick, onPointerDown, onContextMenu, goOn, isDown: presses.isDown }
}
