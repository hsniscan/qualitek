import { useCallback, useEffect, useState, type ReactElement } from 'react'
import type { AccountPeopleClient } from '../api/account-people-client.ts'
import type { AuthUser } from '../api/auth-client.ts'
import type { Account } from '../api/projects-client.ts'
import { AlertBox } from '../auth/FormAlert.tsx'
import type { Translate } from '../messages.ts'
import { markAccountLoaded } from '../perf.ts'
import { ACCOUNT_STATUS } from '../projects/labels.ts'
import { BackLink } from '../projects/ProjectPage.tsx'
import { useAccount } from '../projects/use-account.ts'
import type { AccountsStore } from '../projects/use-accounts.ts'
import { documentTitle, useDocumentTitle } from '../ui/document-title.ts'
import { LoadError, PageHeader, Placeholder, StatusTag } from '../ui/parts.tsx'
import { AccountPeopleSection } from './AccountPeopleSection.tsx'
import { AccountProjects } from './AccountProjects.tsx'

/** A malformed id, a missing company account and one this person does not own look the same. */
export function AccountNotFound({ t }: { readonly t: Translate }): ReactElement {
  return (
    <>
      <PageHeader title={t('company_account_label')} />
      <AlertBox lines={[t('account_page_not_found')]} />
      <BackLink t={t} />
    </>
  )
}

export interface AccountPageProps {
  readonly t: Translate
  /** The person signed in; their locale is the interface language. */
  readonly user: AuthUser
  readonly client: AccountPeopleClient
  readonly store: AccountsStore
  readonly accountId: string
}

/**
 * One company account as its owner sees it: its projects and its people (decision 0017, section 9).
 * The projects are in the list the person came from, so only the people are waited for. One per
 * account: App gives it a key.
 */
export function AccountPage(props: AccountPageProps): ReactElement {
  const { t, store, accountId } = props
  const { state, reload, invalidate } = store
  const account = useAccount(store, accountId)
  // The list still says "owner", but the server does not: ownership ended while they were here.
  const [closed, setClosed] = useState(false)
  const onClosed = useCallback(() => {
    setClosed(true)
    invalidate()
  }, [invalidate])
  const owned = !closed && account?.role === 'owner' ? account : null
  useDocumentTitle(documentTitle(t, owned?.name ?? t('company_account_label')))

  if (owned !== null) return <OwnedAccount {...props} account={owned} onClosed={onClosed} />
  if (closed || account !== undefined) return <AccountNotFound t={t} />
  return (
    <>
      <BackLink t={t} top />
      {state.kind === 'error' ? (
        <LoadError t={t} error={state.error} onRetry={reload} />
      ) : (
        <Placeholder t={t} className="page-placeholder" />
      )}
    </>
  )
}

interface OwnedAccountProps extends AccountPageProps {
  readonly account: Account
  readonly onClosed: () => void
}

function OwnedAccount({ t, user, client, account, onClosed }: OwnedAccountProps): ReactElement {
  const status = ACCOUNT_STATUS[account.status]
  useEffect(() => {
    markAccountLoaded()
  }, [])
  return (
    <>
      <BackLink t={t} top />
      <PageHeader
        title={account.name}
        status={
          account.status === 'active' ? null : (
            <StatusTag tone={status.tone}>{t(status.key)}</StatusTag>
          )
        }
      />
      <p className="people-of">{t('account_page_owner')}</p>
      <AccountProjects t={t} account={account} />
      <AccountPeopleSection
        t={t}
        locale={user.locale}
        client={client}
        account={account}
        onClosed={onClosed}
      />
    </>
  )
}
