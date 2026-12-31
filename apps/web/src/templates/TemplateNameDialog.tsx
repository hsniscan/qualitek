import { useEffect, useState, type ReactElement, type ReactNode } from 'react'
import type { ApiResult, FormField } from '../api/contract.ts'
import { AlertBox, errorText, type ErrorWording } from '../auth/FormAlert.tsx'
import { TextField } from '../auth/TextField.tsx'
import { useAuthForm } from '../auth/use-auth-form.ts'
import { errorKey, type Translate } from '../messages.ts'
import { FORM_TIMING } from '../projects/form-support.ts'
import { nameError } from '../projects/validation.ts'
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx'
import { rejectedLines } from './template-text.ts'

const ORDER: readonly FormField[] = ['name']
const FORM_ID = 'template'
/** The next try has an id of its own: the form can still be sent. */
const WORDING: ErrorWording = { conflict: 'install_conflict' }

export interface TemplateNameDialogProps {
  readonly t: Translate
  readonly title: string
  readonly confirmLabel: string
  /** What stands in the field at first. */
  readonly name: string
  readonly send: (name: string) => Promise<ApiResult<unknown>>
  /** What a refusal means here, where its general text speaks of something else. */
  readonly wording?: ErrorWording
  readonly onDone: () => void
  readonly onCancel: () => void
  /** Under the field: what the name is given to. */
  readonly children?: ReactNode
}

/** The name of a template, new or not. A refusal is said here, and what was written stays. */
export function TemplateNameDialog(props: TemplateNameDialogProps): ReactElement {
  const { t, title, confirmLabel, send, wording, onDone, onCancel, children } = props
  const [name, setName] = useState(props.name)
  const form = useAuthForm(ORDER, FORM_TIMING)
  const { error, fieldCodes, pending } = form
  // After the dialog has put the focus on the button that changes nothing: its effects run first.
  useEffect(() => {
    document.getElementById(`${FORM_ID}-name`)?.focus()
  }, [])

  const onSend = (): void => {
    const wrong = nameError(name)
    void form.run(wrong === null ? [] : [wrong], () => send(name), onDone)
  }
  const lines =
    error === null
      ? []
      : error.code === 'template_rejected'
        ? rejectedLines(t, error)
        : [errorText(t, error, { ...WORDING, ...wording })]
  return (
    <ConfirmDialog
      wide
      title={title}
      confirmLabel={pending ? t('template_saving') : confirmLabel}
      cancelLabel={t('cancel')}
      pending={pending}
      onConfirm={onSend}
      onCancel={onCancel}
    >
      <AlertBox lines={lines} alertRef={form.alertRef} />
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          onSend()
        }}
      >
        <TextField
          t={t}
          formId={FORM_ID}
          field="name"
          label={t('template_name_label')}
          hint={t('template_name_hint')}
          message={fieldCodes.name === undefined ? undefined : t(errorKey(fieldCodes.name))}
          value={name}
          onValue={(value) => {
            setName(value)
            form.clearField('name')
          }}
          rule={form.fieldRules.name}
          invalid={form.invalid.has('name')}
          inputRef={form.fieldRef}
          autoComplete="off"
        />
      </form>
      {children}
    </ConfirmDialog>
  )
}
