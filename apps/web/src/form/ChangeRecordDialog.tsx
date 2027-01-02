import { useCallback, useMemo, useSyncExternalStore, type ReactElement } from 'react'
import { useWayBack } from '../grid/write/back-to-table.ts'
import type { Locale } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import { ChangeOutcome } from './ChangeOutcome.tsx'
import { FindNamesIn, type FindNames } from './find-names.ts'
import type { ChangeRun } from './change-run.ts'
import type { WindowLock } from './locked.ts'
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
  readonly others: readonly OtherRow[]
  /** For the boxes that name records, companies and people; null: the form has none. */
  readonly find?: FindNames | null
  /** The form is not that of this person any more; null: it is. */
  readonly lock: WindowLock | null
}

/** Nothing is added from it. */
const NOT_HERE = (): Promise<SaveResult> => Promise.reject(new Error('this window adds nothing'))

/** The window of `form` over a record that is there, to be put right in it (decision 0023, NK-3 §4). */
export function ChangeRecordDialog(props: ChangeRecordDialogProps): ReactElement {
  const { locale, form, run, record, others, find = null } = props
  const seen = useSyncExternalStore(run.subscribe, run.seen)
  useWayBack()
  const rest = useMemo(() => others.filter(({ id }) => id !== record), [others, record])
  const onClose = useCallback(() => {
    run.close()
  }, [run])
  // With other rights nobody can say whether it is deleted, or closed to them.
  const isGone = seen.isRenewed && seen.stage === 'gone'
  const lock = props.lock ?? (isGone ? 'gone' : null)
  // Its number was read as well.
  const name = lock === null || lock === 'changed' ? seen.name : ''
  const called = name === '' ? labelText(form.recordLabel, locale, '') : name
  if (seen.stage === 'told') return <ChangeOutcome {...{ locale, form, run, seen, called }} />
  return (
    <FindNamesIn value={find}>
      <RecordFormDialog
        {...{ locale, form, lock, onClose }}
        save={NOT_HERE}
        others={rest}
        changing={{
          ...{ run, seen, onReadAgain: run.readAgain },
          title: formText(locale, 'change_title', { name: called }),
        }}
      />
    </FindNamesIn>
  )
}
