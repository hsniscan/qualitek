import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type RefObject,
} from 'react'
import type { CellContext } from './cell-value.ts'
import type { GridNow } from './Grid.tsx'
import type { HistoryPanel } from './history/HistoryPanel.tsx'
import { HEADING } from './keys.ts'
import { lead } from './lead.ts'
import type { RowHistory } from './row-history.ts'
import { rowName } from './row-name.ts'
import type { RowsSeen } from './row-store.ts'
import { keepFocus } from './StatusRow.tsx'
import type { GridRow } from './types.ts'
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
}

export interface RowHistoryAround {
  /** Null: there is none. */
  readonly open: ((record: GridRow) => void) | null
  /** Beside what the cell they stand on says. */
  readonly button: ReactElement | null
  readonly panel: ReactElement | null
}

/** Its page may be let go of while the person looks elsewhere in the list: they still stand on it. */
function standsAt(now: GridNow | null, record: GridRow): number | null {
  const { active } = now ?? { active: null }
  const isOn = active?.record !== undefined && rowName(active.record) === rowName(record)
  return isOn && active.row !== HEADING ? active.row : null
}

type Panel = typeof HistoryPanel
const loadPanel = (): Promise<Panel> =>
  import('./history/HistoryPanel.tsx').then((loaded) => loaded.HistoryPanel)

/**
 * The history of the row somebody stands on (decision 0029, section 5): the button that opens it, and the panel. They
 * come back to the cell they were in, and go on typing there.
 */
export function useRowHistory(options: RowHistoryOptions): RowHistoryAround {
  const { history, context, writes, now, seen, scrollerRef, onCell, onGone } = options
  const [Panel, setPanel] = useState<Panel | null>(null)
  const [shown, setShown] = useState<{ readonly record: GridRow; readonly number: string } | null>(
    null,
  )
  const [hasFailed, setHasFailed] = useState(false)

  const record = now?.active?.row === HEADING ? undefined : now?.active?.record
  const over = record === undefined ? null : (writes?.over(record) ?? null)
  // A row that is no record yet has none; one that is closed to them by now is not opened either.
  const isThere = record !== undefined && record.isNew !== 'draft' && over?.isGone !== true
  const hasButton = history !== undefined && isThere

  // Before it is pressed, so that it opens at once.
  useEffect(() => {
    if (!hasButton || Panel !== null) return
    loadPanel().then(
      (loaded) => {
        setPanel(() => loaded)
      },
      // said when it is pressed
      () => undefined,
    )
  }, [hasButton, Panel])

  const open = (row: GridRow): void => {
    // An open cell stays open until the panel is there and takes the focus, by which it is written: whoever types on
    // meanwhile types into that cell (decision 0024, section 1).
    setHasFailed(false)
    setShown({ record: row, number: writes?.over(row)?.row.key ?? row.key })
    if (Panel !== null) return
    loadPanel().then(
      (loaded) => {
        setPanel(() => loaded)
      },
      () => {
        setShown(null)
        setHasFailed(true)
      },
    )
  }
  const close = useCallback(() => {
    setShown(null)
  }, [])

  // Whoever presses anything while it is on its way has gone on: it must not come over what they type.
  const isComing = shown !== null && Panel === null
  useLayoutEffect(() => {
    if (!isComing) return undefined
    const giveUp = (event: Event): void => {
      if (!(event instanceof KeyboardEvent && event.repeat)) setShown(null)
    }
    window.addEventListener('keydown', giveUp, true)
    window.addEventListener('pointerdown', giveUp, true)
    return () => {
      window.removeEventListener('keydown', giveUp, true)
      window.removeEventListener('pointerdown', giveUp, true)
    }
  }, [isComing])

  // Not before the panel is gone, which keeps the focus to itself. To be led there is no choice of a cell.
  const isOpen = shown !== null && Panel !== null
  const wasOpen = useRef(false)
  useLayoutEffect(() => {
    if (wasOpen.current && !isOpen) {
      const grid = scrollerRef.current?.querySelector<HTMLElement>('[role="grid"]')
      const to = grid?.querySelector<HTMLElement>('[role="gridcell"][tabindex="0"]') ?? grid
      // The browser may have put it there while the panel was closed, and the table has not heard of that.
      if (to != null && document.activeElement === to) to.blur()
      lead(to)
    }
    wasOpen.current = isOpen
  }, [isOpen, scrollerRef])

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
            onCell(path, current, place ?? standsAt(now, current))
          },
        }
  return {
    open,
    button: hasButton ? (
      <>
        <button
          type="button"
          className="button-quiet"
          aria-haspopup="dialog"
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
