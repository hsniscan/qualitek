import { useEffect, type ReactElement } from 'react'
import type { AuthUser } from '../api/auth-client.ts'
import type { ProjectsClient } from '../api/projects-client.ts'
import { FormAlert } from '../auth/FormAlert.tsx'
import type { HealthState } from '../health-client.ts'
import type { Translate } from '../messages.ts'
import { TrashMessages } from '../projects/DeletedProjects.tsx'
import { groupAccounts } from '../projects/project-lists.ts'
import {
  useAccountReopening,
  type AccountClosed,
  type ReopenClient,
} from '../projects/use-account-closing.ts'
import type { AccountsStore } from '../projects/use-accounts.ts'
import { DEMO_WORDING, isUnfilled, useDemoOpening, useDemoWatch } from '../projects/use-demo.ts'
import { useProjectTrash, type TrashClient } from '../projects/use-project-trash.ts'
import { navigate, projectPath } from '../routing/routing.ts'
import type { WriteDesk } from '../session/write-desk.ts'
import { documentTitle, useDocumentTitle } from '../ui/document-title.ts'
import { LoadError, PageHeader, Placeholder } from '../ui/parts.tsx'
import { FirstVisit } from './FirstVisit.tsx'
import { ProjectList } from './ProjectList.tsx'
import { SystemStatus } from './SystemStatus.tsx'
import { useFocusKept } from './use-focus-kept.ts'

export interface HomePageProps {
  readonly t: Translate
  /** The person signed in; their locale is the interface language. */
  readonly user: AuthUser
  readonly store: AccountsStore
  readonly desk: Pick<WriteDesk, 'drop'>
  readonly client: TrashClient & ReopenClient & Pick<ProjectsClient, 'openDemo'>
  /** The company account that was closed on the page the person comes from; said once. */
  readonly closed: AccountClosed | null
  readonly onClosedSaid: () => void
  /** What is searched for in the list; it outlives this page. */
  readonly query: string
  readonly onQuery: (query: string) => void
  readonly loadHealth: () => Promise<HealthState>
}

const enter = (projectId: string): void => {
  navigate(projectPath(projectId))
}

/**
 * "Projelerim": where a person chooses what to work in (decision 0017, section 3). Who has nothing to
 * choose from yet is shown how to begin instead (section 4); not somebody whose only project was
 * deleted, or whose only company account was closed: they are told so (decision 0026, sections 3 and 6).
 */
export function HomePage(props: HomePageProps): ReactElement {
  const { t, user, store, desk, client, query, onQuery, loadHealth } = props
  const { closed, onClosedSaid } = props
  const { locale } = user
  const { state, ensure, reload, renew } = store

  useEffect(() => {
    ensure()
  }, [ensure, state.kind])

  const trash = useProjectTrash({ t, locale, client, store, desk })
  const reopen = useAccountReopening({
    ...{ t, locale, client, store, closed, onClosedSaid },
    voice: trash.voice,
    action: trash.action,
  })
  const demo = useDemoOpening({ client, store, desk, locale, onOpened: enter })
  useDemoWatch(
    state.kind === 'ready' && state.accounts.some(({ projects }) => projects.some(isUnfilled)),
    renew,
  )

  const { own, shared } = groupAccounts(state.kind === 'ready' ? state.accounts : [])
  const first =
    state.kind === 'ready' &&
    own.length + shared.length + state.deletedProjects.length + state.closedAccounts.length === 0
  const heading = t(first ? 'welcome_heading' : 'projects_heading')
  useDocumentTitle(documentTitle(t, heading))
  const focusKept = useFocusKept(state)

  let body: ReactElement
  if (first) {
    body = <FirstVisit t={t} email={user.email} canCreateAccount={state.canCreateAccount} />
  } else if (state.kind === 'ready') {
    const { accounts, canCreateAccount, deletedProjects, closedAccounts } = state
    body = (
      <ProjectList
        t={t}
        locale={locale}
        accounts={accounts}
        canCreateAccount={canCreateAccount}
        deletedProjects={deletedProjects}
        closedAccounts={closedAccounts}
        reopen={reopen}
        trash={trash}
        demo={demo}
        query={query}
        onQuery={onQuery}
      />
    )
  } else if (state.kind === 'error') body = <LoadError t={t} error={state.error} onRetry={reload} />
  else body = <Placeholder t={t} className="list-placeholder" />

  return (
    <>
      <PageHeader title={heading} />
      {first ? <p className="people-of">{t('welcome_hint')}</p> : null}
      <TrashMessages t={t} trash={trash} />
      <FormAlert
        t={t}
        error={demo.action.error}
        alertRef={demo.action.alertRef}
        wording={DEMO_WORDING}
      />
      <div {...focusKept}>{body}</div>
      <details className="system-details">
        <summary>{t('health_heading')}</summary>
        <SystemStatus locale={locale} loadHealth={loadHealth} headingHidden />
      </details>
    </>
  )
}
