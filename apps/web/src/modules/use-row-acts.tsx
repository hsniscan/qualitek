import { useEffect, useLayoutEffect, useRef, useState, type ReactElement } from 'react'
import type { RecordsClient } from '../api/records-client.ts'
import type { TableView } from '../api/views-client.ts'
import type { CellContext } from '../grid/cell-value.ts'
import { reasonText } from '../grid/marks/marks.ts'
import type { RowAct, RowActs } from '../grid/row-acts.ts'
import type { GridRow } from '../grid/types.ts'
import type { CellWrites } from '../grid/write/cell-writes.ts'
import type { RecordActs } from '../record-acts/acts.ts'
import type { DeletionRun } from '../record-acts/deletion-run.ts'
import type { StandingRun } from '../standing/standing-run.ts'
import { labelText } from '../ui/show.ts'
import { useLate } from '../ui/use-late.ts'

export interface RowActsProps {
  readonly context: CellContext
  readonly records: RecordsClient
  readonly projectId: string
  /** On whose behalf it is done. */
  readonly person: string
  readonly view: TableView
  /** Null: nothing is written here, or not yet. */
  readonly writes: CellWrites | null
  /** Who puts the rules of the table to the records is told how many each has given a value; null: this person does not. */
  readonly standing: StandingRun | null
  readonly onOtherPerson: () => Promise<void>
  readonly onSignInAgain: () => void
  /** The rows on screen are older than what the server has said. */
  readonly onOutdated: () => void
  /** Nobody knows whether a row is still there: they are read from the beginning, for the person to look. */
  readonly onUnsure: () => void
  /** What the row is changed with in a window; null for one in which nothing is (use-record-change.tsx). */
  readonly changeOf: (row: GridRow) => RowAct | null
}

export interface RowActsAround {
  readonly acts: RowActs
  /** The one that was asked for could not be loaded. */
  readonly note: ReactElement | null
  /** Over the table, while one is open. */
  readonly window: ReactElement | null
}

/**
 * This person may delete records here; which of them, each row says. In a table that is only read, as a list of what is
 * still to be done, it is not offered: there a row that goes would be taken for one that is done.
 */
export const canBin = ({ bin, edit }: Pick<TableView, 'bin' | 'edit'>): boolean =>
  bin === true && edit !== 'none'

/** What the windows of records take; also that of the deleted ones (use-deleted-records.tsx). */
export const loadActs = (): Promise<RecordActs> =>
  import('../record-acts/acts.ts').then((loaded) => loaded.recordActs)

interface Open {
  /** Another question is another one: nothing that was said of the one before stays. */
  readonly id: string
  readonly run: DeletionRun
  /** As in DeleteQuestionProps. */
  readonly used: number | null
}

/** Of each yellow cell of the row: that it is right. Of one that is no column here nobody sees that it is yellow. */
function judgeActs(
  row: GridRow,
  {
    view: { columns },
    writes,
    context,
  }: { readonly view: TableView; readonly writes: CellWrites; readonly context: CellContext },
): readonly RowAct[] {
  const own = (row.doubts ?? []).filter(({ mayApprove }) => mayApprove === true)
  if (own.length === 0) return []
  const { t, locale } = context
  const held = writes.seen().judgeable(row.id)
  const off = held === null ? {} : { off: t(held === 'saving' ? 'mark_saving' : 'mark_unsaved') }
  return own.flatMap((doubt) => {
    const { path, rule } = doubt
    const column = columns.find((one) => one.path === path)
    if (column === undefined) return []
    const name = labelText(column.name, locale, path)
    const isOne = own.filter((one) => one.path === path).length === 1
    const reason = isOne ? '' : reasonText(doubt, context)
    return [
      {
        id: `right ${path} ${rule}`,
        label: t('mark_right_of', { name: reason === '' ? name : `${name} (${reason})` }),
        ...off,
        run: () => {
          writes.judge(row, doubt, true)
        },
      },
    ]
  })
}

/** What can be done with a row of this table, and the window each act opens (decision 0023, NK-3). */
export function useRowActs(props: RowActsProps): RowActsAround {
  const { context, records, projectId, person, view, writes, standing } = props
  const { t } = context
  const hasBin = canBin(view)
  /** What the window takes is on its way. */
  const [asked, setAsked] = useState<GridRow | null>(null)
  const [open, setOpen] = useState<Open | null>(null)
  /** Known at once, and not only with what is drawn next. */
  const openNow = useRef<DeletionRun | null>(null)
  const { part, hasFailed } = useLate(
    loadActs,
    { isNear: hasBin, isWanted: asked !== null },
    () => {
      setAsked(null)
    },
  )

  const ask = (row: GridRow, { createDeletionRun, columnsAsked }: RecordActs): void => {
    if (writes === null || openNow.current !== null) return
    const rowNow = (): GridRow => writes.over(row)?.row ?? row
    const run = createDeletionRun({
      ...{ store: writes.store, view: writes.view, row: rowNow(), rowNow },
      send: (what) => {
        const said = { ...what, person, columns: columnsAsked(view) }
        return records.deleteRecord(projectId, view.recordType, row.id, said)
      },
      read: () => records.record(projectId, view.recordType, row.id),
      onSession: async (whose) => {
        if (whose === 'nobody') props.onSignInAgain()
        else await props.onOtherPerson()
      },
      onEnd: (rows) => {
        // One that ends late is not to close another one.
        if (openNow.current === run) openNow.current = null
        setOpen((last) => (last?.run === run ? null : last))
        if (rows === 'older') props.onOutdated()
        if (rows === 'unsure') props.onUnsure()
      },
    })
    openNow.current = run
    // One that is not named may have been written since they were counted, or put to the records by somebody else.
    const used = standing?.seen().used?.get(row.id) ?? null
    setOpen({ id: crypto.randomUUID(), run, used })
  }
  const asking = useRef(ask)
  useLayoutEffect(() => {
    asking.current = ask
  })
  useEffect(() => {
    if (asked === null || part === null) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- what it takes has only arrived now
    setAsked(null)
    asking.current(asked, part)
  }, [asked, part])

  // The table is taken away under it: what is on its way goes on, and the queue is still told what came of it.
  useEffect(
    () => () => {
      openNow.current?.leave()
    },
    [],
  )

  return {
    acts: (row) => {
      const change = props.changeOf(row)
      const judge = writes === null ? [] : judgeActs(row, { view, writes, context })
      const mayDelete = hasBin && writes !== null && row.can?.delete === true
      const erase: RowAct = {
        ...{ id: 'delete', label: t('grid_delete'), isApart: true },
        run: () => {
          if (part === null) setAsked(row)
          else ask(row, part)
        },
      }
      return [...(change === null ? [] : [change]), ...judge, ...(mayDelete ? [erase] : [])]
    },
    note: hasFailed ? (
      <p role="alert" className="table-note">
        {t('grid_acts_failed')}
      </p>
    ) : null,
    window:
      open === null || part === null ? null : (
        <part.DeleteQuestion key={open.id} {...{ run: open.run, used: open.used, context, view }} />
      ),
  }
}
