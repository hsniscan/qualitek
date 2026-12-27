import { useEffect, useRef, useState, type ReactElement } from 'react'
import type { RecordsClient } from '../api/records-client.ts'
import { canBeFilled } from '../form/fillable.ts'
import type { RecordFormDialog } from '../form/RecordFormDialog.tsx'
import type { FormDefinition } from '../form/types.ts'
import type { SaveRecord, SaveResult } from '../form/use-record-form.ts'
import type { Locale, Translate } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import { comparedFields, otherRow } from './other-rows.ts'
import { useOthers } from './use-others.ts'
import { useFormNow, useSending, useWindowLock, type TableNow } from './window-lock.ts'

export interface AddRecordProps {
  readonly t: Translate
  readonly locale: Locale
  readonly records: RecordsClient
  readonly projectId: string
  /** On whose behalf it is saved. */
  readonly person: string
  readonly table: TableNow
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
}
export interface Adding {
  /** Null: this person adds none here; nothing says then that others may. */
  readonly offer: AddRecord | null
  /** The window, while it is open: also over a table that is read anew. */
  readonly window: ReactElement | null
}

type RecordWindow = typeof RecordFormDialog
/** What reads a value and says a sentence comes with the window, not with the first page. */
const loadWindow = (): Promise<RecordWindow> =>
  import('../form/RecordFormDialog.tsx').then((loaded) => loaded.RecordFormDialog)

/**
 * Adding a record to a table: the button, whose words the definition has, and the window it opens
 * (decision 0023, section 3).
 * `onAdded`: the window was closed and something may be there that the table does not show.
 */
export function useAddRecord(props: AddRecordProps, onAdded: () => void): Adding {
  const { t, locale, records, projectId, person, table, onOpened } = props
  const { view } = table
  const form = view.form !== null && canBeFilled(view.form) ? view.form : null
  const [Window, setWindow] = useState<RecordWindow | null>(null)
  const [opened, setOpened] = useState<{ readonly drawn: FormDefinition } | null>(null)
  const isOpen = opened !== null
  const lock = useWindowLock(opened, form, table.isClosed)
  const drawn = useFormNow(opened?.drawn ?? null, form, lock)
  const send = useSending(table.whenRead, lock)
  const [hasFailed, setHasFailed] = useState(false)
  const actionRef = useRef<HTMLButtonElement>(null)
  /** Something was sent from the window that is open, whatever came of it. */
  const wasSent = useRef(false)
  const isDone = useRef(false)
  const wasOpen = useRef(false)
  /** What was sent last and has no answer that says what became of it. */
  const sentLast = useRef<string | null>(null)
  const own = lock === null ? drawn : null
  const [others, addOthers] = useOthers({ records, projectId, view }, own, isOpen)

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
    if (isOpen) return
    // Of a table that was read anew meanwhile the button is another one: nothing has given it the focus back.
    const isNowhere = wasOpen.current && document.activeElement === document.body
    if (isDone.current || isNowhere) actionRef.current?.focus()
    isDone.current = false
    wasOpen.current = false
  }, [isOpen])

  const open = (ofNow: FormDefinition): void => {
    setHasFailed(false)
    setOpened({ drawn: ofNow })
    wasOpen.current = true
    if (Window !== null) return
    loadWindow().then(
      (loaded) => {
        setWindow(() => loaded)
      },
      () => {
        setOpened(null)
        setHasFailed(true)
      },
    )
  }

  const save: SaveRecord = async ({ requestId, id, values }): Promise<SaveResult> => {
    const columns = own === null ? [] : comparedFields(own)
    const result = await send(requestId, () => {
      wasSent.current = true
      sentLast.current = id
      const asked = { requestId, person, id, values, columns }
      return records.createRecord(projectId, view.recordType, asked)
    })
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
    setOpened(null)
    // What was done last is this, whether it is there or not: "Undo" must not go past it.
    if (mayBeSaved && sentLast.current !== null)
      onOpened({ record: sentLast.current, name: undefined, operation: null })
    sentLast.current = null
    if (!wasSent.current) return
    wasSent.current = false
    isDone.current = true
    onAdded()
  }

  return {
    offer: form === null ? null : offerOf(form),
    window:
      drawn !== null && Window !== null ? (
        <Window {...{ locale, form: drawn, save, others, lock }} onClose={close} />
      ) : null,
  }

  function offerOf(ofNow: FormDefinition): AddRecord {
    const button = {
      type: 'button',
      className: 'button-primary',
      onClick: () => {
        open(ofNow)
      },
    } as const
    const words = labelText(ofNow.label, locale, t('table_add'))
    const action = (
      <>
        {hasFailed ? <p role="alert">{t('table_add_failed')}</p> : null}
        <button ref={actionRef} {...button}>
          {words}
        </button>
      </>
    )
    return { action, start: <button {...button}>{words}</button> }
  }
}
