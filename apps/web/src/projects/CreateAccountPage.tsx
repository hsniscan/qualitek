import { useState, type ReactElement } from 'react'
import type { FormField } from '../api/contract.ts'
import type { ProjectsClient } from '../api/projects-client.ts'
import { FormAlert, type ErrorWording } from '../auth/FormAlert.tsx'
import { TextField } from '../auth/TextField.tsx'
import { useAuthForm } from '../auth/use-auth-form.ts'
import type { Translate } from '../messages.ts'
import { followLink, navigate, PATHS } from '../routing/routing.ts'
import { PageHeader } from '../ui/parts.tsx'
import { FORM_TIMING, useFormId } from './form-support.ts'
import { checkAccount } from './validation.ts'

const ORDER: readonly FormField[] = ['name']
const FORM_ID = 'account-new'
const WORDING: ErrorWording = { limit_reached: 'account_limit_reached' }

export interface CreateAccountPageProps {
  readonly t: Translate
  readonly client: ProjectsClient
  /** Called after the account exists, so the list is loaded again on the way home. */
  readonly onCreated: () => void
}

export function CreateAccountPage({ t, client, onCreated }: CreateAccountPageProps): ReactElement {
  const id = useFormId()
  const [name, setName] = useState('')
  const form = useAuthForm(ORDER, FORM_TIMING)

  const onSubmit = (): void => {
    void form.run(
      checkAccount(name),
      () => client.createAccount({ id, name }),
      () => {
        onCreated()
        navigate(PATHS.home)
      },
    )
  }

  return (
    <div className="form-page">
      <PageHeader title={t('account_create')} />
      <FormAlert
        t={t}
        error={form.error}
        field={form.alertField}
        alertRef={form.alertRef}
        wording={WORDING}
      />
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          onSubmit()
        }}
      >
        <TextField
          t={t}
          formId={FORM_ID}
          inputRef={form.fieldRef}
          field="name"
          label={t('account_name_label')}
          hint={t('account_name_hint')}
          value={name}
          onValue={(value) => {
            setName(value)
            form.clearField('name')
          }}
          rule={form.fieldRules.name}
          invalid={form.invalid.has('name')}
          autoComplete="organization"
        />
        <div className="form-actions">
          <button type="submit" className="button-primary button-link" disabled={form.pending}>
            {t(form.pending ? 'account_create_pending' : 'account_create')}
          </button>
          <a href={PATHS.home} onClick={followLink}>
            {t('cancel')}
          </a>
        </div>
      </form>
    </div>
  )
}
