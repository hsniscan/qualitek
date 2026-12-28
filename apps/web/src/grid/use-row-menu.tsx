import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type RefObject,
} from 'react'
import { ChevronDownIcon } from '../ui/icons.tsx'
import { useLate } from '../ui/use-late.ts'
import type { CellContext } from './cell-value.ts'
import type { GridNow } from './Grid.tsx'
import { leadBack } from './lead.ts'
import { cardAct, historyAct, recordStoodOn, type MenuAt, type RowActs } from './row-acts.ts'
import type { RowMenu } from './row-menu/RowMenu.tsx'
import { keepFocus } from './StatusRow.tsx'
import type { GridRow } from './types.ts'
import type { GridWrites } from './writing.ts'

export interface RowMenuOptions {
  readonly context: CellContext
  readonly writes: GridWrites | undefined
  readonly now: GridNow | null
  readonly scrollerRef: RefObject<HTMLElement | null>
  /** Undefined: there is nothing but the history. */
  readonly acts: RowActs | undefined
  /** Null: this table tells of none. */
  readonly onHistory: ((record: GridRow) => void) | null
  /** Null: no card is opened from this table. */
  readonly onCard: ((record: GridRow) => void) | null
}

/** Asked for from the table: of this row, there. */
export type OnRowMenu = (record: GridRow | undefined, at: MenuAt) => void

export interface RowMenuAround {
  /** Undefined: nothing can be done with a row here, and the menu of the browser is left alone. */
  readonly onRowMenu: OnRowMenu | undefined
  /** Beside what the cell they stand on says. */
  readonly button: ReactElement | null
  readonly menu: ReactElement | null
}

const loadMenu = (): Promise<typeof RowMenu> =>
  import('./row-menu/RowMenu.tsx').then((loaded) => loaded.RowMenu)

/**
 * What can be done with the row somebody stands on (decision 0023, NK-3 §1): with the other button of the mouse, with
 * the key for menus, and from the line under the table. It is of the record it was opened on, wherever that stands by
 * now, and goes with it.
 */
export function useRowMenu(options: RowMenuOptions): RowMenuAround {
  const { context, writes, now, scrollerRef, acts, onHistory, onCard } = options
  const { t } = context
  const [shown, setShown] = useState<{ readonly record: string; readonly at: MenuAt } | null>(null)
  const openerRef = useRef<HTMLButtonElement>(null)

  const hasMenu = acts !== undefined || onHistory !== null || onCard !== null
  const record = recordStoodOn(now, writes)
  // As it is known by now: what this person may do with it may have changed since it was read.
  const row = record === null ? null : (writes?.over(record)?.row ?? record)
  const isThere = shown !== null && row?.id === shown.record
  // The list was read again without it: nothing is done with whichever stands there now.
  if (shown !== null && !isThere) setShown(null)

  const { part: Menu, hasFailed } = useLate(
    loadMenu,
    { isNear: hasMenu, isWanted: isThere },
    () => {
      setShown(null)
    },
  )

  const onRowMenu = useCallback<OnRowMenu>((asked, at) => {
    if (asked !== undefined) setShown({ record: asked.id, at })
  }, [])

  // It had the focus, unless the person has pressed something else.
  const isOpen = isThere && Menu !== null
  const wasOpen = useRef(false)
  useLayoutEffect(() => {
    const { activeElement: focused } = document
    if (wasOpen.current && !isOpen && (focused === null || focused === document.body))
      leadBack(scrollerRef.current)
    wasOpen.current = isOpen
  }, [isOpen, scrollerRef])

  if (!hasMenu) return { onRowMenu: undefined, button: null, menu: null }
  const close = (): void => {
    leadBack(scrollerRef.current)
    setShown(null)
  }
  const own = row === null ? [] : (acts?.(row) ?? [])
  const isApart = own.findIndex((act) => act.isApart === true)
  const at = isApart === -1 ? own.length : isApart
  const history = row === null || onHistory === null ? [] : [historyAct(context, onHistory, row)]
  const card = row === null || onCard === null ? [] : [cardAct(context, onCard, row)]
  return {
    onRowMenu,
    button:
      row === null ? null : (
        <>
          <button
            ref={openerRef}
            type="button"
            className="button-quiet row-acts"
            aria-haspopup="menu"
            aria-expanded={isOpen}
            onMouseDown={keepFocus}
            onClick={({ currentTarget }) => {
              const { left: x, top, bottom: y } = currentTarget.getBoundingClientRect()
              if (isOpen) close()
              else setShown({ record: row.id, at: { x, y, top, isAbove: true } })
            }}
          >
            {t('grid_acts')}
            <ChevronDownIcon />
          </button>
          {hasFailed ? <span role="alert">{t('grid_acts_failed')}</span> : null}
        </>
      ),
    menu:
      shown === null || row === null || !isThere || Menu === null ? null : (
        <Menu
          key={shown.record}
          {...{ openerRef, at: shown.at, number: row.key, name: t('grid_acts') }}
          acts={[...card, ...own.slice(0, at), ...history, ...own.slice(at)]}
          onClose={close}
          onAct={(act) => {
            // The window it opens gives the focus back to where it was: to the cell.
            close()
            act.run()
          }}
        />
      ),
  }
}
