import { useEffect, type ReactElement } from 'react'
import type { HealthState } from '../health-client.ts'
import type { Locale, Translate } from '../messages.ts'
import type { AccountsStore } from '../projects/use-accounts.ts'
import { LoadError, PageHeader, Placeholder } from '../ui/parts.tsx'
import { ProjectList } from './ProjectList.tsx'
import { SystemStatus } from './SystemStatus.tsx'

export interface HomePageProps {
  readonly t: Translate
  readonly locale: Locale
  readonly store: AccountsStore
  /** What is searched for in the list; it outlives this page. */
  readonly query: string
  readonly onQuery: (query: string) => void
  readonly loadHealth: () => Promise<HealthState>
}

/** "Projelerim": where a person chooses what to work in (decision 0017, section 3). */
export function HomePage(props: HomePageProps): ReactElement {
  const { t, locale, store, query, onQuery, loadHealth } = props
  const { state, ensure, reload } = store

  useEffect(() => {
    ensure()
  }, [ensure, state.kind])

  let body: ReactElement
  if (state.kind === 'ready') {
    const { accounts, canCreateAccount } = state
    body = (
      <ProjectList
        t={t}
        locale={locale}
        accounts={accounts}
        canCreateAccount={canCreateAccount}
        query={query}
        onQuery={onQuery}
      />
    )
  } else if (state.kind === 'error') body = <LoadError t={t} error={state.error} onRetry={reload} />
  else body = <Placeholder t={t} className="list-placeholder" />

  return (
    <>
      <PageHeader title={t('projects_heading')} />
      {body}
      <details className="system-details">
        <summary>{t('health_heading')}</summary>
        <SystemStatus locale={locale} loadHealth={loadHealth} headingHidden />
      </details>
    </>
  )
}
