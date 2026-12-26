import { useEffect, useLayoutEffect, useRef, useState, type ReactElement } from 'react'
import type { RecordsClient } from '../api/records-client.ts'
import type { TableView } from '../api/views-client.ts'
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

export interface RecordChangeProps {
  readonly context: CellContext
  readonly records: RecordsClient
  readonly projectId: string
  /** On whose behalf it is done. */
  readonly person: string
  readonly view: TableView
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
  /** Over the table, while it is open. */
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
  readonly name: string
}

/** "Değiştir": the window a record is added in, over one that is there (decision 0023, NK-3 §4). */
export function useRecordChange(props: RecordChangeProps): RecordChange {
  const { context, records, projectId, person, view, writes } = props
  const { t, locale } = context
  const { form } = view
  /** What the window takes is on its way. */
  const [asked, setAsked] = useState<GridRow | null>(null)
  const [open, setOpen] = useState<Open | null>(null)
  /** Known at once, and not only with what is drawn next. */
  const openNow = useRef<ChangeRun | null>(null)
  const [others] = useOthers({ records, projectId, view }, form, open !== null)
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
    const columns = columnsOver(
      form,
      view.columns.map(({ path }) => path),
    )
    const { id: record, key: name } = writes.over(row)?.row ?? row
    const run = createChangeRun({
      ...{ store: writes.store, view: writes.view, record, name },
      send: (what) =>
        records.updateRecord(projectId, recordType, record, { ...what, person, columns }),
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
    setOpen({ id: crypto.randomUUID(), run, record, name })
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

  // The table is taken away under it: what is on its way goes on, and the queue is still told what came of it.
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
      open === null || part === null || form === null ? null : (
        <part.ChangeRecordDialog
          key={open.id}
          {...{ locale, form, others, run: open.run, record: open.record, name: open.name }}
        />
      ),
  }
}
