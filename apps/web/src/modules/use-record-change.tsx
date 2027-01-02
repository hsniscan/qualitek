import { useEffect, useLayoutEffect, useRef, useState, type ReactElement } from 'react'
import type { CardLayout } from '../api/card-schemas.ts'
import type { RecordsClient } from '../api/records-client.ts'
import type { ChangeRun } from '../form/change-run.ts'
import type { ChangingKit } from '../form/changing.ts'
import { isWritable } from '../form/fillable.ts'
import type { NameAsker } from '../form/find-names.ts'
import type { FormDefinition } from '../form/types.ts'
import { columnUse } from '../grid/cell-use.ts'
import type { CellContext } from '../grid/cell-value.ts'
import type { RowAct } from '../grid/row-acts.ts'
import type { GridColumn, GridRow } from '../grid/types.ts'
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
  /**
   * The same of a record whose card is open, which may be of another kind than the table: `writes` is that of the card.
   * Null: this person writes nothing of it.
   */
  readonly onCard: (row: GridRow, writes: CellWrites, layout: CardLayout) => (() => void) | null
  /** The window could not be loaded. */
  readonly note: ReactElement | null
  /** Said while what the window takes is on its way: over the table, and over a card that covers it. */
  readonly opening: ReactElement | null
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

/** The same by the columns of a table or a card: what is written in a place of its own. */
const mayWriteIn = (columns: readonly GridColumn[], row: GridRow): boolean =>
  columns.some((column) => ['open', 'in_record'].includes(columnUse(row, column)))

/** What is to be changed, and in which view of the queue. */
interface Target {
  readonly row: GridRow
  readonly writes: CellWrites
  readonly type: string
  /** Of a card that is open: the answer takes the place of all that was read there. */
  readonly card?: CardLayout
}

interface Open {
  /** Another window for another opening: nothing of the one before is in it. */
  readonly id: string
  readonly run: ChangeRun
  readonly record: string
  /** The form it was opened with. */
  readonly drawn: FormDefinition
  /** Of a kind that has no form of its own: it is made of the card, of this reading of the table. */
  readonly card: {
    readonly type: string
    readonly stamp: string
    readonly names: Map<string, string>
  } | null
  readonly names: NameAsker
}

/** A card that fills the screen covers all but what the browser lays over it. */
const overAll = (element: HTMLElement | null): void => {
  ;(element as { showPopover?: () => void } | null)?.showPopover?.()
}

/** "Değiştir": the window a record is added in, over one that is there (decision 0023, NK-3 §4). */
export function useRecordChange(props: RecordChangeProps): RecordChange {
  const { context, records, projectId, person, table, writes } = props
  const { t, locale } = context
  const { view } = table
  const { form } = view
  /** What the window takes is on its way. */
  const [asked, setAsked] = useState<Target | null>(null)
  const [open, setOpen] = useState<Open | null>(null)
  /** Known at once, and not only with what is drawn next. */
  const openNow = useRef<ChangeRun | null>(null)
  /** The form made of the card as it is by now; `of`: the window it was read for. */
  const [cardNow, setCardNow] = useState<{
    readonly of: string
    readonly form: FormDefinition | null
  } | null>(null)
  const formNow =
    open === null || open.card === null ? form : cardNow?.of === open.id ? cardNow.form : open.drawn
  const lock = useWindowLock(open, formNow, table.isClosed)
  const drawn = useFormNow(open?.drawn ?? null, formNow, lock)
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
    { isNear: writes !== null, isWanted: asked !== null },
    () => {
      setAsked(null)
    },
  )

  const isHere = useRef(true)
  /** The card could not be read. */
  const [isUnread, setIsUnread] = useState(false)
  /** Of the row that was pressed last: what comes for one before it opens nothing. */
  const turn = useRef(0)
  const [isComing, setIsComing] = useState(false)
  const begin = (target: Target, part: ChangingKit): void => {
    if (openNow.current !== null) return
    const own = (turn.current += 1)
    setIsUnread(false)
    setIsComing(false)
    if (form !== null && target.type === view.recordType) {
      show(target, part, form, null)
      return
    }
    setIsComing(true)
    const { stamp } = view
    void records.card(projectId, target.type).then((result) => {
      if (!isHere.current || own !== turn.current) return
      setIsComing(false)
      if (!result.ok) {
        setIsUnread(true)
        return
      }
      const names = new Map<string, string>()
      const made = formIn(part, target.writes, result.data, names)
      show(target, part, made, { type: target.type, stamp, names })
    })
  }
  const formIn = (
    { formOfCard }: ChangingKit,
    own: CellWrites,
    layout: CardLayout,
    names: Map<string, string>,
  ): FormDefinition => formOfCard(layout, { locale, today: own.today(), names })

  const show = (
    { row, writes: own, type: recordType, card: onCard }: Target,
    { createChangeRun, createNameAsker, columnsOver, pathsOn }: ChangingKit,
    ofNow: FormDefinition,
    card: Open['card'],
  ): void => {
    if (openNow.current !== null) return
    const { id: record, key: name } = own.over(row)?.row ?? row
    const isOfTable = own.view.id === view.id
    const run = createChangeRun({
      ...{ store: own.store, record, name },
      view: () => ((isOfTable ? lastWrites.current : null) ?? own).view,
      send: (what) =>
        send(what.requestId, () => {
          // Of a column that is gone nothing is told: the whole request would be refused.
          const paths =
            onCard === undefined ? latest.current.columns.map(({ path }) => path) : pathsOn(onCard)
          const columns = columnsOver(ofNow, paths)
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
    const names = createNameAsker({ records, projectId, type: recordType, person })
    setOpen({ id: crypto.randomUUID(), run, record, drawn: ofNow, card, names })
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

  // So is the card its form was made of.
  const { stamp } = view
  const lastPart = useLatest(part)
  const lastForm = useLatest(formIn)
  useEffect(() => {
    if (open === null || open.card === null || open.card.stamp === stamp) return undefined
    const { id, card } = open
    let isOver = false
    void records.card(projectId, card.type).then((result) => {
      const [kit, own] = [lastPart.current, lastWrites.current]
      // Not read: what is saved the server looks at anyway.
      if (isOver || kit === null || own === null) return
      if (result.ok)
        setCardNow({ of: id, form: lastForm.current(kit, own, result.data, card.names) })
      else if (result.error.code === 'not_found' || result.error.code === 'forbidden')
        setCardNow({ of: id, form: null })
    })
    return () => {
      isOver = true
    }
  }, [open, stamp, records, projectId, lastPart, lastForm])

  // The page is left: what is on its way goes on, and the queue is still told what came of it.
  useEffect(() => {
    isHere.current = true
    return () => {
      isHere.current = false
      openNow.current?.leave()
    }
  }, [])

  const ask = (target: Target) => (): void => {
    if (part === null) setAsked(target)
    else begin(target, part)
  }

  return {
    actOf: (row) => {
      if (writes === null) return null
      // A table that is only read, as a list of what is still to be done, is not written in: a row would leave it.
      const isRead = view.edit === 'none'
      const may = form === null ? !isRead && mayWriteIn(view.columns, row) : mayChange(form, row)
      if (!may) return null
      const run = ask({ row, writes, type: view.recordType })
      return { ...{ id: 'change', label: t('grid_change') }, run }
    },
    onCard: (row, own, layout) => {
      const { type } = layout
      const isOfForm = form !== null && type === view.recordType
      const may = isOfForm ? mayChange(form, row) : mayWriteIn(own.columns, row)
      return may ? ask({ row, writes: own, type, card: layout }) : null
    },
    note:
      hasFailed || isUnread ? (
        <p role="alert" className="table-note">
          {t('grid_acts_failed')}
        </p>
      ) : null,
    opening:
      isComing || asked !== null ? (
        <p ref={overAll} popover="manual" role="status" className="change-opening">
          {t('grid_change_opening')}
        </p>
      ) : null,
    window:
      open === null || drawn === null || part === null ? null : (
        <part.ChangeRecordDialog
          key={open.id}
          {...{
            locale,
            others,
            lock,
            form: drawn,
            run: open.run,
            record: open.record,
            names: open.names,
          }}
        />
      ),
  }
}
