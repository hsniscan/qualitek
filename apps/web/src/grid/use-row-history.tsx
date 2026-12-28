import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type RefObject,
} from 'react'
import { useLate } from '../ui/use-late.ts'
import type { CellContext } from './cell-value.ts'
import type { GridNow } from './Grid.tsx'
import type { HistoryPanel } from './history/HistoryPanel.tsx'
import { leadBack } from './lead.ts'
import { recordStoodOn } from './row-acts.ts'
import type { RowHistory } from './row-history.ts'
import { rowName } from './row-name.ts'
import type { RowsSeen } from './row-store.ts'
import { keepFocus } from './StatusRow.tsx'
import type { GridRow } from './types.ts'
import { standsOn } from './use-active-cell.ts'
import type { GridWrites, PastCell } from './writing.ts'

export interface RowHistoryOptions {
  /** Undefined: this table tells of none. */
  readonly history: RowHistory | undefined
  readonly context: CellContext
  readonly writes: GridWrites | undefined
  readonly now: GridNow | null
  readonly seen: RowsSeen
  /** To a cell of the record, also in a column that is hidden; `row`: where it stands, null: it has left the list. */
  readonly onCell: (path: string, record: GridRow, row: number | null) => void
  readonly scrollerRef: RefObject<HTMLElement | null>
  /** The record is not there any more for this person: what is on screen is read again. */
  readonly onGone: () => void
  /** The card of the row tells of it, and there is no panel; null: there is no card. */
  readonly onCard: ((record: GridRow) => void) | null
}

export interface RowHistoryAround {
  /** Null: there is none. */
  readonly open: ((record: GridRow) => void) | null
  /** Beside what the cell they stand on says. */
  readonly button: ReactElement | null
  readonly panel: ReactElement | null
}

const loadPanel = (): Promise<typeof HistoryPanel> =>
  import('./history/HistoryPanel.tsx').then((loaded) => loaded.HistoryPanel)

/**
 * The history of the row somebody stands on (decision 0029, section 5): the button that opens it, and the panel. They
 * come back to the cell they were in, and go on typing there.
 */
export function useRowHistory(options: RowHistoryOptions): RowHistoryAround {
  const { history, context, writes, now, seen, scrollerRef, onCell, onGone, onCard } = options
  const [shown, setShown] = useState<{ readonly record: GridRow; readonly number: string } | null>(
    null,
  )
  const close = useCallback(() => {
    setShown(null)
  }, [])

  const record = recordStoodOn(now, writes)
  const isNear = history !== undefined && record !== null && onCard === null
  const { part: Panel, hasFailed } = useLate(loadPanel, { isNear, isWanted: shown !== null }, close)

  const openPanel = (row: GridRow): void => {
    // An open cell stays open until the panel is there and takes the focus, by which it is written: whoever types on
    // meanwhile types into that cell (decision 0024, section 1).
    setShown({ record: row, number: writes?.over(row)?.row.key ?? row.key })
  }

  // Not before the panel is gone, which keeps the focus to itself. To be led there is no choice of a cell.
  const isOpen = shown !== null && Panel !== null
  const wasOpen = useRef(false)
  useLayoutEffect(() => {
    if (wasOpen.current && !isOpen) leadBack(scrollerRef.current)
    wasOpen.current = isOpen
  }, [isOpen, scrollerRef])

  const open = onCard ?? openPanel
  if (history === undefined) return { open: null, button: null, panel: null }
  const { t } = context
  // As it is known by now: it may have been read again since the panel is there.
  const place = shown === null ? null : seen.placeOf(rowName(shown.record))
  const current = (place === null ? undefined : seen.rowAt(place)) ?? shown?.record
  const drawn = current === undefined ? null : (writes?.over(current) ?? null)
  const cells = drawn?.cells.values()
  const restoring =
    writes === undefined || current === undefined
      ? null
      : {
          use: (past: PastCell) => writes.restorable(current, past),
          write: (past: PastCell) => {
            const path = writes.restore(current, past)
            if (path === null) return
            setShown(null)
            onCell(path, current, place ?? standsOn(now?.active ?? null, current))
          },
        }
  return {
    open,
    button:
      record !== null ? (
        <>
          <button
            type="button"
            className="button-quiet row-history"
            aria-haspopup={onCard === null ? 'dialog' : undefined}
            onMouseDown={keepFocus}
            onClick={() => {
              open(record)
            }}
          >
            {t('grid_history')}
          </button>
          {hasFailed ? <span role="alert">{t('grid_history_failed')}</span> : null}
        </>
      ) : null,
    panel:
      shown === null || current === undefined || Panel === null ? null : (
        <Panel
          key={shown.record.id}
          {...{ context, history, restoring, onGone }}
          record={shown.record.id}
          version={(drawn?.row ?? current).version}
          number={shown.number}
          isSaving={[...(cells ?? [])].some(({ look }) => look === 'saving' || look === 'waiting')}
          onClose={close}
        />
      ),
  }
}
