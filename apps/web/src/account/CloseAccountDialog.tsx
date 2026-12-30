import { useState, type ReactElement } from 'react'
import { TextField } from '../auth/TextField.tsx'
import type { Translate } from '../messages.ts'
import { sameName } from '../projects/same-name.ts'
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx'

const FORM_ID = 'account-close'
/** The hint under the field: it says why the button is closed (TextField names it so). */
const HINT_ID = `${FORM_ID}-name-hint`

export interface CloseAccountDialogProps {
  readonly t: Translate
  readonly name: string
  /** Deleted projects of the account are still waiting for their last day. */
  readonly withDeleted: boolean
  readonly pending: boolean
  readonly onConfirm: (written: string) => void
  readonly onCancel: () => void
}

/** Asked before a company account is closed (decision 0026, section 6), with its name written out. */
export function CloseAccountDialog(props: CloseAccountDialogProps): ReactElement {
  const { t, name, withDeleted, pending, onConfirm, onCancel } = props
  const [written, setWritten] = useState('')
  return (
    <ConfirmDialog
      title={t('account_close_title', { name })}
      confirmLabel={t(pending ? 'account_close_pending' : 'account_close')}
      cancelLabel={t('cancel')}
      pending={pending}
      closedBy={sameName(written, name) ? null : HINT_ID}
      onConfirm={() => {
        onConfirm(written)
      }}
      onCancel={onCancel}
    >
      <p>{t('account_close_closes')}</p>
      <p>{t('account_close_kept')}</p>
      {withDeleted ? <p className="warning">{t('account_close_deleted')}</p> : null}
      <TextField
        t={t}
        formId={FORM_ID}
        inputRef={() => () => undefined}
        field="name"
        label={t('account_close_name_label')}
        hint={t('account_close_name_hint')}
        value={written}
        onValue={setWritten}
        rule={undefined}
        invalid={false}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
      />
    </ConfirmDialog>
  )
}
