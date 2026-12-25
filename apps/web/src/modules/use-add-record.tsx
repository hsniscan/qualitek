import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react'
import type { RecordsClient } from '../api/records-client.ts'
import type { TableView } from '../api/views-client.ts'
import { canBeFilled } from '../form/fillable.ts'
import type { RecordFormDialog } from '../form/RecordFormDialog.tsx'
import type { FormDefinition, OtherRow } from '../form/types.ts'
import type { SaveRecord, SaveResult } from '../form/use-record-form.ts'
import type { Locale, Translate } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import { comparedFields, joined, otherRow, readOthers } from './other-rows.ts'

export interface AddRecordProps {
  readonly t: Translate
  readonly locale: Locale
  readonly records: RecordsClient
  readonly projectId: string
  /** On whose behalf it is saved. */
  readonly person: string
  readonly view: TableView
  /** A record was opened from the window. Without an operation nobody knows whether it was. */
  readonly onOpened: (record: OpenedRecord) => void
}
export interface OpenedRecord {
  readonly record: string
  readonly name: string | undefined
  readonly operation: string | null
  /** Whether this person may delete it; undefined: nobody has said. */
  readonly canDelete?: boolean | undefined
}

export interface AddRecord {
  /** Over the table. */
  readonly action: ReactElement
  /** Where the table has no rows yet. */
  readonly start: ReactElement
  /** The window, while it is open. */
  readonly window: ReactElement | null
}

type RecordWindow = typeof RecordFormDialog
/** What reads a value and says a sentence comes with the window, not with the first page. */
const loadWindow = (): Promise<RecordWindow> =>
  import('../form/RecordFormDialog.tsx').then((loaded) => loaded.RecordFormDialog)

const NO_ROWS: readonly OtherRow[] = []

function useOthers(
  { records, projectId, view }: AddRecordProps,
  form: FormDefinition | null,
  isOpen: boolean,
): readonly [readonly OtherRow[], (more: readonly OtherRow[]) => void] {
  const [others, setOthers] = useState(NO_ROWS)
  const { recordType, stamp } = view
  const add = useCallback((more: readonly OtherRow[]): void => {
    setOthers((last) => joined(last, more))
  }, [])
  useEffect(() => {
    if (!isOpen || form === null || form.lookups.length === 0) return undefined
    let isOver = false
    const isWaiting = (): boolean => !isOver
    const of = { recordType, stamp }
    void readOthers(records, projectId, of, comparedFields(form), isWaiting).then((rows) => {
      if (isWaiting()) add(rows)
    })
    return () => {
      isOver = true
      setOthers(NO_ROWS)
    }
  }, [records, projectId, recordType, stamp, form, isOpen, add])
  return [others, add]
}

/**
 * Adding a record to a table: the button, whose words the definition has, and the window it opens
 * (decision 0023, section 3). Null where this person adds none; nothing says then that others may.
 * `onAdded`: the window was closed and something may be there that the table does not show.
 */
export function useAddRecord(props: AddRecordProps, onAdded: () => void): AddRecord | null {
  const { t, locale, records, projectId, person, view, onOpened } = props
  const form = view.form !== null && canBeFilled(view.form) ? view.form : null
  const [Window, setWindow] = useState<RecordWindow | null>(null)
  const [isOpen, setIsOpen] = useState(false)
  const [hasFailed, setHasFailed] = useState(false)
  const actionRef = useRef<HTMLButtonElement>(null)
  /** Something was sent from the window that is open, whatever came of it. */
  const wasSent = useRef(false)
  const isDone = useRef(false)
  /** What was sent last and has no answer that says what became of it. */
  const sentLast = useRef<string | null>(null)
  const [others, addOthers] = useOthers(props, form, isOpen)

  const hasForm = form !== null
  // Before it is pressed, so that it opens at once.
  useEffect(() => {
    if (!hasForm) return
    loadWindow().then(
      (loaded) => {
        setWindow(() => loaded)
      },
      // said when it is pressed
      () => undefined,
    )
  }, [hasForm])

  // The button in the empty table goes away with the first row: the one over it stays. Not before the window is gone,
  // which keeps the focus to itself.
  useEffect(() => {
    if (isOpen || !isDone.current) return
    isDone.current = false
    actionRef.current?.focus()
  }, [isOpen])

  if (form === null) return null

  const open = (): void => {
    setHasFailed(false)
    setIsOpen(true)
    if (Window !== null) return
    loadWindow().then(
      (loaded) => {
        setWindow(() => loaded)
      },
      () => {
        setIsOpen(false)
        setHasFailed(true)
      },
    )
  }

  const save: SaveRecord = async ({ requestId, id, values }): Promise<SaveResult> => {
    wasSent.current = true
    sentLast.current = id
    const asked = { requestId, person, id, values, columns: comparedFields(form) }
    const result = await records.createRecord(projectId, view.recordType, asked)
    if (!result.ok) {
      const { code, recordRefusal } = result.error
      const fields = recordRefusal?.fields
      return { ok: false, code, ...(fields === undefined ? {} : { fields }) }
    }
    const row = result.data.record && otherRow(result.data.record)
    if (row !== null) addOthers([row])
    sentLast.current = null
    const { operationId, record } = result.data
    onOpened({
      ...{ record: id, name: record?.key ?? undefined, operation: operationId },
      canDelete: record?.can?.delete,
    })
    return { ok: true }
  }

  const close = (mayBeSaved: boolean): void => {
    setIsOpen(false)
    // What was done last is this, whether it is there or not: "Undo" must not go past it.
    if (mayBeSaved && sentLast.current !== null)
      onOpened({ record: sentLast.current, name: undefined, operation: null })
    sentLast.current = null
    if (!wasSent.current) return
    wasSent.current = false
    isDone.current = true
    onAdded()
  }

  const button = { type: 'button', className: 'button-primary', onClick: open } as const
  const words = labelText(form.label, locale, t('table_add'))
  return {
    action: (
      <>
        {hasFailed ? <p role="alert">{t('table_add_failed')}</p> : null}
        <button ref={actionRef} {...button}>
          {words}
        </button>
      </>
    ),
    start: <button {...button}>{words}</button>,
    window:
      isOpen && Window !== null ? (
        <Window {...{ locale, form, save, others }} onClose={close} />
      ) : null,
  }
}
