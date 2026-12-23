import { useEffect, type ReactElement } from 'react'
import type { AccountList as Accounts } from '../api/projects-client.ts'
import type { HealthState } from '../health-client.ts'
import type { Locale, Translate } from '../messages.ts'
import { markProjectsLoaded } from '../perf.ts'
import { AccountLimit, accountLimitKey } from '../projects/AccountLimit.tsx'
import type { AccountsStore } from '../projects/use-accounts.ts'
import { PATHS } from '../routing/routing.ts'
import { PlusIcon } from '../ui/icons.tsx'
import { LinkButton, LoadError, PageHeader, Placeholder } from '../ui/parts.tsx'
import { AccountSection } from './AccountSection.tsx'
import { SystemStatus } from './SystemStatus.tsx'

export interface HomePageProps {
  readonly t: Translate
  readonly locale: Locale
  readonly store: AccountsStore
  readonly loadHealth: () => Promise<HealthState>
}

function EmptyState({ t }: { readonly t: Translate }): ReactElement {
  return (
    <div className="empty-state">
      <h2>{t('accounts_empty_title')}</h2>
      <p className="muted">{t('accounts_empty_text')}</p>
      <LinkButton kind="primary" href={PATHS.accountNew} icon={<PlusIcon />}>
        {t('account_create')}
      </LinkButton>
    </div>
  )
}

function AccountList({
  t,
  accounts,
  canCreateAccount,
}: Accounts & { readonly t: Translate }): ReactElement {
  useEffect(() => {
    markProjectsLoaded()
  }, [accounts])

  if (accounts.length === 0) {
    return canCreateAccount ? <EmptyState t={t} /> : <AccountLimit t={t} accounts={accounts} />
  }
  // One blue button on the page: the first account where a project can be opened.
  const main = accounts.find(({ canCreateProject }) => canCreateProject)
  return (
    <>
      {accounts.map((account) => (
        <AccountSection key={account.id} t={t} account={account} main={account === main} />
      ))}
      {canCreateAccount ? null : (
        <p className="account-limit muted">{t(accountLimitKey(accounts))}</p>
      )}
    </>
  )
}

/** "Projelerim": the person's company accounts with their projects (decision 0011, section 7). */
export function HomePage({ t, locale, store, loadHealth }: HomePageProps): ReactElement {
  const { state, ensure, reload } = store

  useEffect(() => {
    ensure()
  }, [ensure, state.kind])

  let body: ReactElement
  if (state.kind === 'ready') {
    const { accounts, canCreateAccount } = state
    body = <AccountList t={t} accounts={accounts} canCreateAccount={canCreateAccount} />
  } else if (state.kind === 'error') body = <LoadError t={t} error={state.error} onRetry={reload} />
  else body = <Placeholder t={t} className="list-placeholder" />

  // Without an account the empty state has this button, with an explanation; without the right to
  // create one the page says why instead.
  const offersAccount =
    state.kind === 'ready' && state.accounts.length > 0 && state.canCreateAccount
  return (
    <>
      <PageHeader
        title={t('projects_heading')}
        action={
          offersAccount ? (
            <LinkButton kind="secondary" href={PATHS.accountNew} icon={<PlusIcon />}>
              {t('account_create')}
            </LinkButton>
          ) : null
        }
      />
      {body}
      <details className="system-details">
        <summary>{t('health_heading')}</summary>
        <SystemStatus locale={locale} loadHealth={loadHealth} headingHidden />
      </details>
    </>
  )
}
