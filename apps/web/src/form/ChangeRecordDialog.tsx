import { useCallback, useMemo, useSyncExternalStore, type ReactElement } from 'react'
import { useWayBack } from '../grid/write/back-to-table.ts'
import type { Locale } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import type { ChangeRun } from './change-run.ts'
import { formText } from './messages-form.ts'
import { RecordFormDialog } from './RecordFormDialog.tsx'
import type { FormDefinition, OtherRow } from './types.ts'
import type { SaveResult } from './use-record-form.ts'

export interface ChangeRecordDialogProps {
  readonly locale: Locale
  readonly form: FormDefinition
  readonly run: ChangeRun
  /** Of the record: it is not told that it meets itself. */
  readonly record: string
  /** Its whole number; empty: it has none. */
  readonly name: string
  readonly others: readonly OtherRow[]
}

/** Nothing is added from it. */
const NOT_HERE = (): Promise<SaveResult> => Promise.reject(new Error('this window adds nothing'))

/** The window of `form` over a record that is there, to be put right in it (decision 0023, NK-3 §4). */
export function ChangeRecordDialog(props: ChangeRecordDialogProps): ReactElement {
  const { locale, form, run, record, name, others } = props
  const seen = useSyncExternalStore(run.subscribe, run.seen)
  useWayBack()
  const rest = useMemo(() => others.filter(({ id }) => id !== record), [others, record])
  const onClose = useCallback(() => {
    run.close()
  }, [run])
  const called = name === '' ? labelText(form.recordLabel, locale, '') : name
  return (
    <RecordFormDialog
      {...{ locale, form, onClose }}
      save={NOT_HERE}
      others={rest}
      changing={{
        ...{ run, seen, onReadAgain: run.readAgain },
        title: formText(locale, 'change_title', { name: called }),
      }}
    />
  )
}
