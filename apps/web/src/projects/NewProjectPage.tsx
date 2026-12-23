import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import type { ApiResult, FormField } from '../api/contract.ts'
import type { Account, ProjectsClient } from '../api/projects-client.ts'
import { FormAlert, type ErrorWording } from '../auth/FormAlert.tsx'
import { TextField } from '../auth/TextField.tsx'
import { useAuthForm } from '../auth/use-auth-form.ts'
import { errorKey, type Locale, type MessageKey, type Translate } from '../messages.ts'
import { moveOn } from '../routing/move-on.ts'
import {
  followLink,
  navigate,
  PATHS,
  projectPath,
  projectSettingsPath,
} from '../routing/routing.ts'
import { LoadError, PageHeader, Placeholder } from '../ui/parts.tsx'
import { FORM_TIMING, useFormId } from './form-support.ts'
import { checkPackages, effectiveSelection, packagesToSend } from './package-selection.ts'
import { PackagePicker } from './PackagePicker.tsx'
import { browserTimeZone, TimeZoneField, timeZoneOptions } from './TimeZoneField.tsx'
import { useAccount } from './use-account.ts'
import type { AccountsStore } from './use-accounts.ts'
import { useCatalog, type Catalog } from './use-packages.ts'
import type { Arrival, InstallAttempt } from './use-setup.ts'
import { checkProject, codeToSend, normaliseCode } from './validation.ts'

const ORDER: readonly FormField[] = ['name', 'code', 'timezone', 'packages']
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
  readonly locale: Locale
  readonly client: ProjectsClient
  readonly store: AccountsStore
  readonly accountId: string
  /** Where giving up leads: the page the person came from. */
  readonly cancelTo: string
  /** The project is there; the page it opens with says whether its packages are too. */
  readonly onArrive: (arrival: Arrival) => void
}

export function NewProjectPage(props: NewProjectPageProps): ReactElement {
  const { t, client, store, accountId } = props
  const { state, reload } = store
  const account = useAccount(store, accountId)
  // Asked for next to the accounts, not after them, so the form does not wait twice.
  const catalog = useCatalog(client, true)

  let body: ReactElement
  if (account?.canCreateProject === true) {
    body = <NewProjectForm {...props} account={account} catalog={catalog} />
  } else if (state.kind === 'ready') {
    body = <CreateBlocked t={t} />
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

const submitKey = (pending: boolean, installing: boolean): MessageKey => {
  if (!pending) return 'project_create_submit'
  return installing ? 'install_pending' : 'project_create_pending'
}

interface NewProjectFormProps extends NewProjectPageProps {
  readonly account: Account
  readonly catalog: Catalog
}

/** What the two requests led to: a project, and the installation that did not go with it. */
interface Created {
  readonly projectId: string
  readonly attempt: InstallAttempt | null
}

function NewProjectForm({
  t,
  locale,
  client,
  store,
  account,
  catalog,
  cancelTo,
  onArrive,
}: NewProjectFormProps): ReactElement {
  const id = useFormId()
  const installId = useFormId()
  const ownZone = useMemo(() => browserTimeZone(), [])
  const zones = useMemo(() => timeZoneOptions(ownZone), [ownZone])
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [timezone, setTimezone] = useState(ownZone)
  const [selected, setSelected] = useState<ReadonlySet<string> | null>(null)
  const [installing, setInstalling] = useState(false)
  const form = useAuthForm(ORDER, FORM_TIMING)
  const { offered } = catalog

  const invalidate = store.invalidate
  const onScreen = useRef(true)
  useEffect(() => {
    onScreen.current = true
    return () => {
      onScreen.current = false
    }
  }, [])

  /** Two requests (decision 0012, section 2): the project, then its packages. */
  const create = async (packages: readonly string[]): Promise<ApiResult<Created>> => {
    const input = { id, name, code: codeToSend(code), timezone: timezone.trim() }
    const project = await client.createProject(account.id, input)
    if (!project.ok) return project
    setInstalling(true)
    const projectId = project.data.id
    const installed = await client.install(projectId, { id: installId, packages })
    // The person left while this ran: the list they went to does not have the project yet.
    if (!onScreen.current) invalidate()
    const attempt = installed.ok
      ? null
      : { projectId, id: installId, packages, offered, error: installed.error }
    return { ok: true, data: { projectId, attempt } }
  }

  const onSubmit = (): void => {
    if (offered.length === 0) return
    setCode(normaliseCode(code))
    const packages = packagesToSend(offered, effectiveSelection(offered, selected))
    void form.run(
      [...checkProject({ name, code, timezone }), ...checkPackages(packages)],
      () => create(packages),
      ({ projectId, attempt }) => {
        // The project is there either way; its page shows why the packages are not. The form is no
        // step to come back to: sent again, it would open a second project.
        invalidate()
        if (attempt === null) {
          onArrive({ kind: 'installed', projectId })
          moveOn(projectSettingsPath(projectId))
        } else {
          onArrive({ kind: 'installFailed', projectId, attempt })
          navigate(projectPath(projectId), { replace: true })
        }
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
        <PackagePicker
          t={t}
          locale={locale}
          formId={FORM_ID}
          catalog={catalog}
          selected={selected}
          onSelected={(next) => {
            setSelected(next)
            form.clearField('packages')
          }}
          rule={form.fieldRules.packages}
          invalid={form.invalid.has('packages')}
          inputRef={form.fieldRef}
        />
        <div className="form-actions">
          <button
            type="submit"
            className="button-primary button-link"
            disabled={form.pending || offered.length === 0}
          >
            {t(submitKey(form.pending, installing))}
          </button>
          <a href={cancelTo} onClick={followLink}>
            {t('cancel')}
          </a>
        </div>
      </form>
    </>
  )
}
