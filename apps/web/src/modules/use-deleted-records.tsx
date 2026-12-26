import { useEffect, useLayoutEffect, useRef, useState, type ReactElement } from 'react'
import type { RecordsClient } from '../api/records-client.ts'
import type { TableView } from '../api/views-client.ts'
import type { CellContext } from '../grid/cell-value.ts'
import type { CellWrites } from '../grid/write/cell-writes.ts'
import type { RecordActs } from '../record-acts/acts.ts'
import type { AskDeleted, BinList } from '../record-acts/bin-list.ts'
import type { RestoringRun } from '../record-acts/restoring-run.ts'
import { PutBackIcon } from '../ui/icons.tsx'
import { useLate } from '../ui/use-late.ts'
import { canBin, loadActs } from './use-row-acts.tsx'

export interface DeletedRecordsProps {
  readonly context: CellContext
  readonly records: RecordsClient
  readonly projectId: string
  /** On whose behalf it is done. */
  readonly person: string
  readonly view: TableView
  /** Null: nothing is written here, or not yet. */
  readonly writes: CellWrites | null
  readonly ask: AskDeleted
  /** Of the project: when it was there. */
  readonly timeZone: string
  /** Records are there again that the list on screen may not have; `isGone`: as in RestoringOptions. */
  readonly onReturned: (isGone: boolean) => void
  readonly onOtherPerson: () => Promise<void>
  readonly onSignInAgain: () => void
}

export interface DeletedRecordsAround {
  /** Over the table. Null: this person deletes nothing here. */
  readonly button: ReactElement | null
  /** The window could not be loaded. */
  readonly note: ReactElement | null
  /** Beside the table, while it is open. */
  readonly window: ReactElement | null
}

interface Open {
  readonly list: BinList
  readonly run: RestoringRun
  /** Another window for another opening: nothing of the one before is in it. */
  readonly id: string
}

/** "Silinenler": the deleted records of this table, for whoever may delete some of them (decision 0023, NK-3 §3). */
export function useDeletedRecords(props: DeletedRecordsProps): DeletedRecordsAround {
  const { context, records, projectId, person, view, writes, ask, timeZone, onReturned } = props
  const { t } = context
  const hasBin = canBin(view)
  /** What the window takes is on its way. */
  const [isAsked, setIsAsked] = useState(false)
  const [open, setOpen] = useState<Open | null>(null)
  const { part, hasFailed } = useLate(loadActs, { isNear: hasBin, isWanted: isAsked }, () => {
    setIsAsked(false)
  })

  /** All of them: also of one whose window has gone something may still be on its way. */
  const runs = useRef<readonly RestoringRun[]>([])
  const begin = (parts: RecordActs): void => {
    if (writes === null || open !== null) return
    const columns = parts.columnsAsked(view)
    const list = parts.createBinList({ ask, columns: parts.columnsOfBin(view) })
    const run = parts.createRestoringRun({
      ...{ store: writes.store, view: writes.view, onReturned },
      send: (record, requestId) =>
        records.restoreRecord(projectId, view.recordType, record, { requestId, person, columns }),
      read: (record) => records.record(projectId, view.recordType, record),
      onSession: async (whose) => {
        if (whose === 'other') await props.onOtherPerson()
        else props.onSignInAgain()
      },
      onEnd: () => {
        list.stop()
        setOpen(null)
      },
    })
    runs.current = [...runs.current, run]
    list.more()
    setOpen({ list, run, id: crypto.randomUUID() })
  }
  const beginning = useRef(begin)
  useLayoutEffect(() => {
    beginning.current = begin
  })
  useEffect(() => {
    if (!isAsked || part === null) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- what it takes has only arrived now
    setIsAsked(false)
    beginning.current(part)
  }, [isAsked, part])

  // The table is taken away under it: what is on its way goes on, and the queue is still told what came of it.
  useEffect(
    () => () => {
      for (const run of runs.current) run.leave()
    },
    [],
  )

  return {
    button: hasBin ? (
      <button
        type="button"
        className="button-secondary gives-word"
        title={t('grid_bin')}
        aria-haspopup="dialog"
        // What is brought back is undone in the queue: not before that is there.
        disabled={writes === null}
        onClick={() => {
          if (part === null) setIsAsked(true)
          else begin(part)
        }}
      >
        {/* One of the two is seen, as there is room (grid-filters.css). */}
        <PutBackIcon />
        <span>{t('grid_bin')}</span>
      </button>
    ) : null,
    note: hasFailed ? (
      <p role="alert" className="table-note">
        {t('grid_bin_failed')}
      </p>
    ) : null,
    window:
      open === null || part === null ? null : (
        <part.DeletedPanel
          key={open.id}
          {...{ list: open.list, run: open.run, context, view, timeZone }}
        />
      ),
  }
}
