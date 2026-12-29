import {
  useContext,
  useId,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  type RefObject,
  type SyntheticEvent,
} from 'react'
import { useBackClosesIt } from '../../ui/back.ts'
import { ChevronLeftIcon, ChevronRightIcon } from '../../ui/icons.tsx'
import { OpenHistory } from '../row-history.ts'
import type { CellEditorProps } from '../writing.ts'
import { cellWrites, columnName } from './cell-writes.ts'
import { cellsText } from './messages-cells.ts'
import { pageText } from './messages-page.ts'
import type { CellEdit } from './use-cell-edit.ts'
import { AFTER_BOX_MS, useQuiet } from './use-quiet.ts'

export interface EditSheetProps extends Pick<
  CellEditorProps,
  'context' | 'column' | 'record' | 'writes' | 'start'
> {
  readonly edit: CellEdit
  /** The box of the cell. */
  readonly children: ReactNode
  /** What is wrong with what stands in it. */
  readonly problem: ReactNode
  /** What can be chosen. */
  readonly list: ReactNode
  readonly how: string | null
}

/**
 * The keyboard of a phone lies over the page and not beside it: the sheet stands on it, and is no higher than what is
 * left. Enlarged with two fingers the page is moved about, and the sheet stays where it is.
 */
function useKeyboardRoom(sheet: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const view = window.visualViewport
    if (view == null) return undefined
    const fit = ({ type }: Pick<Event, 'type'>): void => {
      const isEnlarged = view.scale > 1.01
      const room = isEnlarged ? window.innerHeight : view.height
      const under = isEnlarged ? 0 : window.innerHeight - view.height - view.offsetTop
      sheet.current?.style.setProperty('--sheet-room', `${String(room)}px`)
      sheet.current?.style.setProperty('--sheet-under', `${String(Math.max(0, under))}px`)
      // Not when the page is moved: whoever reads the list is not to be taken away from it.
      const box: Partial<HTMLElement> | null | undefined = sheet.current?.querySelector('.cell-box')
      if (type === 'resize') box?.scrollIntoView?.({ block: 'nearest' })
    }
    fit(new Event('resize'))
    view.addEventListener('resize', fit)
    view.addEventListener('scroll', fit)
    return () => {
      view.removeEventListener('resize', fit)
      view.removeEventListener('scroll', fit)
    }
  }, [sheet])
}

/** Longer than this the second of two touches is one of its own. */
const TWO_TOUCHES_MS = 500

/** A cell of the table, a field on the page of a new row, a value on the card of a record. */
const PRESSED = '[role="gridcell"], [data-field], [data-value]'

/**
 * Whoever touches a cell twice, on which they stood already, has opened the sheet with the first touch. The second one
 * meant the cell as well, and not what has come to lie over it: it presses nothing there, and does not close it.
 */
function useSecondTouch(
  { start, edit }: Pick<EditSheetProps, 'start' | 'edit'>,
  sheet: RefObject<HTMLElement | null>,
): (event: MouseEvent) => boolean {
  const openedAt = useRef(0)
  useLayoutEffect(() => {
    openedAt.current = performance.now()
  }, [])
  return ({ clientX, clientY }) => {
    // With the arrows of the sheet somebody may go on as fast as they like.
    if (start.mode !== 'fix' || edit.isTouched) return false
    if (performance.now() - openedAt.current > TWO_TOUCHES_MS) return false
    const cell = sheet.current?.closest(PRESSED)?.getBoundingClientRect()
    if (cell === undefined) return false
    const { left, right, top, bottom } = cell
    return clientX >= left && clientX < right && clientY >= top && clientY < bottom
  }
}

/**
 * A finger that touches twice what opens the sheet, wherever that lies, presses nothing in it or beside it with the
 * second touch. Whoever types has seen it, and with its arrows they are in it already: nothing is held then.
 */
function useJustOpened({ start, edit }: Pick<EditSheetProps, 'start' | 'edit'>): {
  readonly isOn: boolean
  readonly holds: (event: MouseEvent) => boolean
} {
  const quiet = useQuiet(start.isOnward === true ? 0 : AFTER_BOX_MS)
  return {
    isOn: quiet.isOn && !edit.isTouched,
    holds: ({ target }) =>
      quiet.isNow() &&
      !edit.isTouched &&
      // A touch in the box does no harm, and may be what brings the keyboard.
      !(target instanceof Element && target.closest('.cell-box') !== null),
  }
}

/**
 * The back button of a phone closes the sheet as a press beside it does: what was typed is written. Only the key Esc
 * drops it, and of that the browser tells in the same words (`cancel`), right after the key itself.
 */
function useIsByEsc(): {
  readonly pressed: (event: KeyboardEvent) => void
  readonly is: () => boolean
} {
  const isDown = useRef(false)
  return {
    pressed: ({ key }) => {
      if (key !== 'Escape') return
      isDown.current = true
      window.setTimeout(() => {
        isDown.current = false
      })
    },
    is: () => isDown.current,
  }
}

/** Pressed here the box keeps the focus, and the phone its keyboard. */
const keepFocus = (event: SyntheticEvent): void => {
  event.preventDefault()
}

/** An open cell on a screen that is touched (decision 0024, section 1): a sheet at its foot, over the table. */
export function EditSheet(props: EditSheetProps): ReactElement {
  const { context, column, record, start, edit, children, problem, list, how } = props
  const { locale } = context
  const { ofRow } = start
  /** In the table its arrows go to cells; elsewhere to fields. */
  const wayText = (way: 'before' | 'next'): string =>
    ofRow === undefined && start.isInCard !== true ? cellsText(locale, way) : pageText(locale, way)
  const byEsc = useIsByEsc()
  useBackClosesIt()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useKeyboardRoom(dialogRef)
  const isSecondTouch = useSecondTouch(props, dialogRef)
  const justOpened = useJustOpened(props)
  const isNotMeant = (event: MouseEvent): boolean => isSecondTouch(event) || justOpened.holds(event)
  const held = justOpened.isOn || undefined
  const openHistory = useContext(OpenHistory)
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    return () => {
      dialog?.close()
    }
  }, [])

  // Its number, and before it where it stands: "ISO-1001 / SP-02 / W07".
  const parts = (cellWrites(props.writes).known(record.id)?.key ?? record.key).split(' / ')
  const number = parts.at(-1) ?? ''
  const button = (name: string, onClick: () => void, icon: ReactNode): ReactElement => (
    <button
      type="button"
      className="button-secondary"
      aria-label={name}
      aria-disabled={held}
      onClick={onClick}
    >
      {icon}
    </button>
  )
  return (
    <dialog
      ref={dialogRef}
      data-sheet=""
      className="edit-sheet"
      aria-labelledby={titleId}
      onKeyDownCapture={byEsc.pressed}
      onKeyDown={(event) => {
        // The table under it does nothing with it.
        event.stopPropagation()
      }}
      onCancel={(event) => {
        event.preventDefault()
        if (byEsc.is()) edit.cancel()
        else edit.end(null)
      }}
      // A browser may close it without a word.
      onClose={(event) => {
        if (!event.currentTarget.open) edit.end(null)
      }}
      onMouseDownCapture={(event) => {
        // The box keeps the focus.
        if (isNotMeant(event)) event.preventDefault()
      }}
      onClickCapture={(event) => {
        if (isNotMeant(event)) event.stopPropagation()
      }}
      onClick={(event) => {
        // Beside the sheet: as elsewhere in the table, it is written.
        if (event.target === event.currentTarget) edit.end(null)
      }}
    >
      <div className="edit-sheet-body">
        <div className="edit-sheet-main">
          <div className="edit-sheet-head">
            <h2 id={titleId}>
              {[ofRow === undefined ? number : '', columnName(column, context)]
                .filter((part) => part !== '')
                .join(' · ')}
            </h2>
            {openHistory === null || record.isNew === 'draft' ? null : (
              <button
                type="button"
                className="button-quiet"
                aria-haspopup="dialog"
                aria-disabled={held}
                onClick={() => {
                  // As a press beside the sheet: what is in its box is written, and they stay on this cell.
                  edit.end(null)
                  openHistory(record)
                }}
              >
                {context.t('grid_history')}
              </button>
            )}
          </div>
          {ofRow !== undefined ? (
            <p className="muted">{ofRow}</p>
          ) : parts.length < 2 ? null : (
            <p className="muted">{parts.slice(0, -1).join(' / ')}</p>
          )}
          {children}
          {problem}
          {list === null ? null : (
            <div className="cell-list" onPointerDown={keepFocus} onMouseDown={keepFocus}>
              {list}
            </div>
          )}
          {how === null ? null : <p className="edit-sheet-how">{how}</p>}
        </div>
        <div className="edit-sheet-foot" onPointerDown={keepFocus} onMouseDown={keepFocus}>
          {button(
            wayText('before'),
            () => {
              edit.end('before')
            },
            <ChevronLeftIcon />,
          )}
          {button(
            wayText('next'),
            () => {
              edit.end('next')
            },
            <ChevronRightIcon />,
          )}
          <button
            type="button"
            className="button-secondary"
            aria-disabled={held}
            onClick={edit.cancel}
          >
            {cellsText(locale, 'drop')}
          </button>
          <button type="button" className="button-primary" aria-disabled={held} onClick={edit.save}>
            {/* On the page of a row "Save" is of the row. */}
            {ofRow === undefined ? cellsText(locale, 'save') : pageText(locale, 'done')}
          </button>
        </div>
      </div>
    </dialog>
  )
}
