import { useEffect, useMemo, useState, type ReactElement } from 'react'
import type { FormField } from '../api/contract.ts'
import type { Account, ProjectsClient } from '../api/projects-client.ts'
import { FormAlert, type ErrorWording } from '../auth/FormAlert.tsx'
import { TextField } from '../auth/TextField.tsx'
import { useAuthForm } from '../auth/use-auth-form.ts'
import { errorKey, type Translate } from '../messages.ts'
import { followLink, navigate, PATHS, projectPath } from '../routing/routing.ts'
import { LoadError, PageHeader, Placeholder } from '../ui/parts.tsx'
import { FORM_TIMING, useFormId } from './form-support.ts'
import { browserTimeZone, TimeZoneField, timeZoneOptions } from './TimeZoneField.tsx'
import type { AccountsStore } from './use-accounts.ts'
import { checkProject, codeToSend, normaliseCode } from './validation.ts'

const ORDER: readonly FormField[] = ['name', 'code', 'timezone']
const FORM_ID = 'project-new'
const WORDING: ErrorWording = { limit_reached: 'project_limit_reached' }

/** "You cannot create a project here": unknown account, not the owner, or account not active. */
export function CreateBlocked({ t }: { readonly t: Translate }): ReactElement {
  return (
    <div className="empty-state">
      <p>{t('project_create_blocked')}</p>
      <a href={PATHS.home} onClick={followLink}>
        {t('back_to_projects')}
      </a>
    </div>
  )
}

export interface NewProjectPageProps {
  readonly t: Translate
  readonly client: ProjectsClient
  readonly store: AccountsStore
  readonly accountId: string
}

export function NewProjectPage(props: NewProjectPageProps): ReactElement {
  const { t, store, accountId } = props
  const { state, ensure, reload } = store

  useEffect(() => {
    ensure()
  }, [ensure, state.kind])

  let body: ReactElement
  if (state.kind === 'ready') {
    const account = state.accounts.find((candidate) => candidate.id === accountId)
    body =
      account?.canCreateProject === true ? (
        <NewProjectForm {...props} account={account} />
      ) : (
        <CreateBlocked t={t} />
      )
  } else if (state.kind === 'error') {
    body = <LoadError t={t} error={state.error} onRetry={reload} />
  } else {
    body = <Placeholder t={t} className="form-placeholder" />
  }

  return (
    <div className="form-page">
      <PageHeader title={t('project_new')} />
      {body}
    </div>
  )
}

function NewProjectForm({
  t,
  client,
  store,
  account,
}: NewProjectPageProps & { readonly account: Account }): ReactElement {
  const id = useFormId()
  const ownZone = useMemo(() => browserTimeZone(), [])
  const zones = useMemo(() => timeZoneOptions(ownZone), [ownZone])
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [timezone, setTimezone] = useState(ownZone)
  const form = useAuthForm(ORDER, FORM_TIMING)

  const onSubmit = (): void => {
    setCode(normaliseCode(code))
    const input = { id, name, code: codeToSend(code), timezone: timezone.trim() }
    void form.run(
      checkProject({ name, code, timezone }),
      () => client.createProject(account.id, input),
      (project) => {
        store.invalidate()
        navigate(projectPath(project.id))
      },
    )
  }

  const fieldProps = (field: FormField, set: (value: string) => void) =>
    ({
      t,
      formId: FORM_ID,
      inputRef: form.fieldRef,
      field,
      onValue: (value: string) => {
        set(value)
        form.clearField(field)
      },
      rule: form.fieldRules[field],
      invalid: form.invalid.has(field),
    }) as const
  const codeMessage = form.fieldCodes.code

  return (
    <>
      <p className="muted">{t('project_new_account', { name: account.name })}</p>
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
          {...fieldProps('name', setName)}
          label={t('project_name_label')}
          value={name}
          autoComplete="off"
        />
        <TextField
          {...fieldProps('code', setCode)}
          label={t('project_code_label')}
          hint={t('project_code_hint')}
          message={codeMessage === undefined ? undefined : t(errorKey(codeMessage))}
          value={code}
          onBlur={() => {
            setCode(normaliseCode(code))
          }}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
        />
        <TimeZoneField {...fieldProps('timezone', setTimezone)} value={timezone} options={zones} />
        <div className="form-actions">
          <button type="submit" className="button-primary button-link" disabled={form.pending}>
            {t(form.pending ? 'project_create_pending' : 'project_create_submit')}
          </button>
          <a href={PATHS.home} onClick={followLink}>
            {t('cancel')}
          </a>
        </div>
      </form>
    </>
  )
}
