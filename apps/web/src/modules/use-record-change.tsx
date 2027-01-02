import { useEffect, useLayoutEffect, useRef, useState, type ReactElement } from 'react'
import type { RecordsClient } from '../api/records-client.ts'
import type { ChangeRun } from '../form/change-run.ts'
import type { ChangingKit } from '../form/changing.ts'
import { isWritable } from '../form/fillable.ts'
import type { FormDefinition } from '../form/types.ts'
import type { CellContext } from '../grid/cell-value.ts'
import type { RowAct } from '../grid/row-acts.ts'
import type { GridRow } from '../grid/types.ts'
import type { CellWrites } from '../grid/write/cell-writes.ts'
import { useLate } from '../ui/use-late.ts'
import { useOthers } from './use-others.ts'
import { useFormNow, useLatest, useSending, useWindowLock, type TableNow } from './window-lock.ts'

export interface RecordChangeProps {
  readonly context: CellContext
  readonly records: RecordsClient
  readonly projectId: string
  /** On whose behalf it is done. */
  readonly person: string
  readonly table: TableNow
  /** Null: nothing is written here, or not yet. */
  readonly writes: CellWrites | null
  readonly onOtherPerson: () => Promise<void>
  readonly onSignInAgain: () => void
  /** The rows on screen are older than what the server has said. */
  readonly onOutdated: () => void
}

export interface RecordChange {
  /** Null: this person changes nothing of the row in a window. */
  readonly actOf: (row: GridRow) => RowAct | null
  /** The window could not be loaded. */
  readonly note: ReactElement | null
  /** While it is open: also over a table that is read anew. */
  readonly window: ReactElement | null
}

const loadChanging = (): Promise<ChangingKit> =>
  import('../form/changing.ts').then((loaded) => loaded.changing)

/** Whether there is a box in the window that this person may write in the row. */
const mayChange = ({ sections }: FormDefinition, { can }: GridRow): boolean =>
  can !== undefined &&
  sections.some(({ fields }) =>
    fields.some((field) => isWritable(field) && can.writable.includes(field.path)),
  )

interface Open {
  /** Another window for another opening: nothing of the one before is in it. */
  readonly id: string
  readonly run: ChangeRun
  readonly record: string
  /** The form it was opened with. */
  readonly drawn: FormDefinition
}

/** "Değiştir": the window a record is added in, over one that is there (decision 0023, NK-3 §4). */
export function useRecordChange(props: RecordChangeProps): RecordChange {
  const { context, records, projectId, person, table, writes } = props
  const { t, locale } = context
  const { view } = table
  const { form } = view
  /** What the window takes is on its way. */
  const [asked, setAsked] = useState<GridRow | null>(null)
  const [open, setOpen] = useState<Open | null>(null)
  /** Known at once, and not only with what is drawn next. */
  const openNow = useRef<ChangeRun | null>(null)
  const lock = useWindowLock(open, form, table.isClosed)
  const drawn = useFormNow(open?.drawn ?? null, form, lock)
  const send = useSending(table.whenRead, lock)
  const own = lock === null ? drawn : null
  const [others] = useOthers({ records, projectId, view }, own, open !== null)
  /** The table as it is when something is sent, or told to the queue. */
  const latest = useLatest(view)
  const lastWrites = useRef(writes)
  useLayoutEffect(() => {
    if (writes !== null) lastWrites.current = writes
  })
  const { part, hasFailed } = useLate(
    loadChanging,
    { isNear: form !== null, isWanted: asked !== null },
    () => {
      setAsked(null)
    },
  )

  const begin = (row: GridRow, { createChangeRun, columnsOver }: ChangingKit): void => {
    if (writes === null || form === null || openNow.current !== null) return
    const { recordType } = view
    const { id: record, key: name } = writes.over(row)?.row ?? row
    const run = createChangeRun({
      ...{ store: writes.store, record, name },
      view: () => (lastWrites.current ?? writes).view,
      send: (what) =>
        send(what.requestId, () => {
          // Of a column that is gone nothing is told: the whole request would be refused.
          const paths = latest.current.columns.map(({ path }) => path)
          const columns = columnsOver(form, paths)
          // What only somebody else may replace is asked for, as in the table (decision 0034 §7).
          const asked = { ...what, person, columns, proposes: true }
          return records.updateRecord(projectId, recordType, record, asked)
        }),
      read: () => records.record(projectId, recordType, record),
      onSession: async (whose) => {
        if (whose === 'nobody') props.onSignInAgain()
        else await props.onOtherPerson()
      },
      onEnd: (rows) => {
        // One that ends late is not to close another one.
        if (openNow.current === run) openNow.current = null
        setOpen((last) => (last?.run === run ? null : last))
        if (rows === 'older') props.onOutdated()
      },
    })
    openNow.current = run
    setOpen({ id: crypto.randomUUID(), run, record, drawn: form })
  }
  const beginning = useRef(begin)
  useLayoutEffect(() => {
    beginning.current = begin
  })
  useEffect(() => {
    if (asked === null || part === null) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- what it takes has only arrived now
    setAsked(null)
    beginning.current(asked, part)
  }, [asked, part])

  // The table was read anew under it.
  const seenView = useRef(view)
  const isLocked = lock !== null
  useEffect(() => {
    if (seenView.current === view) return
    seenView.current = view
    openNow.current?.renew(isLocked)
  }, [view, isLocked])

  // The page is left: what is on its way goes on, and the queue is still told what came of it.
  useEffect(
    () => () => {
      openNow.current?.leave()
    },
    [],
  )

  return {
    actOf: (row) =>
      form === null || writes === null || !mayChange(form, row)
        ? null
        : {
            ...{ id: 'change', label: t('grid_change') },
            run: () => {
              if (part === null) setAsked(row)
              else begin(row, part)
            },
          },
    note: hasFailed ? (
      <p role="alert" className="table-note">
        {t('grid_acts_failed')}
      </p>
    ) : null,
    window:
      open === null || drawn === null || part === null ? null : (
        <part.ChangeRecordDialog
          key={open.id}
          {...{ locale, others, lock, form: drawn, run: open.run, record: open.record }}
        />
      ),
  }
}
