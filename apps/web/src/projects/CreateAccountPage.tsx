import { useEffect, useState, type ReactElement } from 'react'
import type { ApiResult, FormField } from '../api/contract.ts'
import type { Account, AccountList, ProjectsClient } from '../api/projects-client.ts'
import { FormAlert, type ErrorWording } from '../auth/FormAlert.tsx'
import { TextField } from '../auth/TextField.tsx'
import { useAuthForm } from '../auth/use-auth-form.ts'
import type { Translate } from '../messages.ts'
import { followLink, navigate, PATHS } from '../routing/routing.ts'
import { PageHeader, Placeholder } from '../ui/parts.tsx'
import { AccountLimit } from './AccountLimit.tsx'
import { FORM_TIMING, useFormId } from './form-support.ts'
import type { AccountsState, AccountsStore } from './use-accounts.ts'
import { checkAccount } from './validation.ts'

const ORDER: readonly FormField[] = ['name']
const FORM_ID = 'account-new'
const WORDING: ErrorWording = { limit_reached: 'account_limit_reached' }

export interface CreateAccountPageProps {
  readonly t: Translate
  readonly client: ProjectsClient
  readonly store: AccountsStore
}

/** 'open' shows the form; a list is that of somebody who can create no account. */
type Entry = 'open' | AccountList

/** Null while the list is on its way. Unread, it does not stand in the way: the server decides. */
function entryOf(state: AccountsState): Entry | null {
  if (state.kind === 'error') return 'open'
  if (state.kind !== 'ready') return null
  return state.canCreateAccount ? 'open' : state
}

/**
 * Whether the person can create an account is asked once, when the page opens, and never again: a
 * form that was sent stays, so that a request whose answer was lost can be repeated with the same id
 * and find the account it made (decision 0017, section 8).
 */
export function CreateAccountPage({ t, client, store }: CreateAccountPageProps): ReactElement {
  const { state, ensure, invalidate } = store
  const [entry, setEntry] = useState<Entry | null>(() => entryOf(state))
  const answered = entry === null ? entryOf(state) : null
  if (answered !== null) setEntry(answered)

  useEffect(() => {
    if (entry === null) ensure()
  }, [ensure, entry, state.kind])

  let body: ReactElement
  if (entry === null) body = <Placeholder t={t} className="form-placeholder" />
  else if (entry === 'open') {
    body = <CreateAccountForm t={t} client={client} onAnswered={invalidate} />
  } else {
    body = (
      <AccountLimit t={t} accounts={entry.accounts}>
        <a href={PATHS.home} onClick={followLink}>
          {t('back_to_projects')}
        </a>
      </AccountLimit>
    )
  }

  return (
    <div className="form-page">
      <PageHeader title={t('account_create')} />
      {body}
    </div>
  )
}

interface CreateAccountFormProps {
  readonly t: Translate
  readonly client: ProjectsClient
  /**
   * Called after every attempt, whatever came back and wherever the person is by then: an account
   * may exist that the list does not have, a lost answer or a refusal at the limit included.
   */
  readonly onAnswered: () => void
}

function CreateAccountForm({ t, client, onAnswered }: CreateAccountFormProps): ReactElement {
  const id = useFormId()
  const [name, setName] = useState('')
  const form = useAuthForm(ORDER, FORM_TIMING)

  const create = async (): Promise<ApiResult<Account>> => {
    const result = await client.createAccount({ id, name })
    onAnswered()
    return result
  }

  const onSubmit = (): void => {
    void form.run(checkAccount(name), create, () => {
      navigate(PATHS.home)
    })
  }

  return (
    <>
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
    </>
  )
}
