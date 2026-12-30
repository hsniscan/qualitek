import { useDeferredValue, useEffect, useMemo, type ReactElement, type ReactNode } from 'react'
import type { AccountList, ClosedAccount } from '../api/projects-client.ts'
import type { Locale, Translate } from '../messages.ts'
import { markProjectsLoaded } from '../perf.ts'
import { ClosedAccounts } from '../projects/ClosedAccounts.tsx'
import { DeletedProjects } from '../projects/DeletedProjects.tsx'
import { groupAccounts } from '../projects/project-lists.ts'
import { CLOSED_HEADING } from '../projects/use-account-closing.ts'
import { DELETED_HEADING, type ProjectTrash } from '../projects/use-project-trash.ts'
import type { DemoOpening } from '../projects/use-demo.ts'
import { followLink, PATHS } from '../routing/routing.ts'
import { AccountSection } from './AccountSection.tsx'
import { countProjects, projectFinder } from './find-projects.ts'
import { ProjectSearch } from './ProjectSearch.tsx'
import { SharedProjects } from './SharedProjects.tsx'
import { useSearchOffered } from './use-search-offered.ts'

/** One part of the list under its own heading. */
function Group({
  headingId,
  title,
  children,
}: {
  readonly headingId: string
  readonly title: string
  readonly children: ReactNode
}): ReactElement {
  return (
    <section className="project-group" aria-labelledby={headingId}>
      {/* Takes the focus once something has gone there. */}
      <h2 id={headingId} tabIndex={-1}>
        {title}
      </h2>
      {children}
    </section>
  )
}

/** Under the list: the way into another project, and to one's own company account or why not. */
function Notes({
  t,
  canCreateAccount,
  isAllClosed,
}: {
  readonly t: Translate
  readonly canCreateAccount: boolean
  /** The person had a company account, and has none that is open. */
  readonly isAllClosed: boolean
}): ReactElement {
  return (
    <div className="page-notes">
      <p className="page-note">
        {t('selection_invite_question')}{' '}
        <a href={PATHS.invite} onClick={followLink}>
          {t('selection_invite_open')}
        </a>
      </p>
      <p className="page-note">
        {canCreateAccount ? null : <>{t('account_limit_note')} </>}
        {canCreateAccount && isAllClosed ? <>{t('closed_accounts_only')} </> : null}
        <a href={PATHS.accountNew} onClick={followLink}>
          {t(
            !canCreateAccount
              ? 'selection_limit_details'
              : isAllClosed
                ? 'account_create'
                : 'selection_account_create',
          )}
        </a>
      </p>
    </div>
  )
}

export interface ProjectListProps extends AccountList {
  readonly t: Translate
  readonly locale: Locale
  readonly trash: ProjectTrash
  readonly reopen: (account: ClosedAccount) => void
  readonly demo: DemoOpening
  /** What is searched for; kept outside, so that it is still there after a look at a project. */
  readonly query: string
  readonly onQuery: (query: string) => void
}

/**
 * The person's own company accounts, then the projects of others (decision 0017, section 3), then the
 * closed accounts and the deleted projects, which a search leaves out: nothing in them can be opened.
 */
export function ProjectList({
  t,
  locale,
  accounts,
  canCreateAccount,
  deletedProjects,
  closedAccounts,
  trash,
  reopen,
  demo,
  query,
  onQuery,
}: ProjectListProps): ReactElement {
  useEffect(() => {
    markProjectsLoaded()
  }, [accounts])

  // Without the field nothing may be left out: nobody could see why.
  const withSearch = useSearchOffered(accounts)
  // A letter is on screen at once; a list of thousands may follow a moment later.
  const wanted = useDeferredValue(withSearch ? query : '')
  const find = useMemo(() => projectFinder(accounts, locale), [accounts, locale])
  const found = useMemo(() => find(wanted), [find, wanted])
  const searching = found !== null
  const { own, shared } = useMemo(() => groupAccounts(found ?? accounts), [found, accounts])

  // One blue button on the page: the first account where a project can be opened.
  const main = own.find(({ canCreateProject }) => canCreateProject)
  return (
    <>
      {withSearch ? (
        <ProjectSearch
          t={t}
          query={query}
          onQuery={onQuery}
          found={found === null ? null : countProjects(found)}
        />
      ) : null}
      {own.length === 0 ? null : (
        <Group headingId="own-projects-heading" title={t('selection_own_heading')}>
          {own.map((account) => (
            <AccountSection
              key={account.id}
              t={t}
              account={account}
              main={account === main}
              searching={searching}
              demo={demo}
            />
          ))}
        </Group>
      )}
      {shared.length === 0 ? null : (
        <Group headingId="shared-projects-heading" title={t('selection_shared_heading')}>
          <SharedProjects t={t} accounts={shared} searching={searching} />
        </Group>
      )}
      {searching || closedAccounts.length === 0 ? null : (
        <Group headingId={CLOSED_HEADING} title={t('closed_accounts_heading')}>
          <div className="card card-strip card-bare">
            <ClosedAccounts
              {...{ t, locale }}
              accounts={closedAccounts}
              pending={trash.action.pending}
              onReopen={reopen}
            />
          </div>
        </Group>
      )}
      {searching || deletedProjects.length === 0 ? null : (
        <Group headingId={DELETED_HEADING} title={t('deleted_projects_heading')}>
          <div className="card card-strip card-bare">
            <DeletedProjects
              {...{ t, locale, trash, closedAccounts }}
              projects={deletedProjects}
              withAccount
            />
          </div>
        </Group>
      )}
      <Notes
        t={t}
        canCreateAccount={canCreateAccount}
        isAllClosed={closedAccounts.length > 0 && !accounts.some(({ role }) => role === 'owner')}
      />
    </>
  )
}
