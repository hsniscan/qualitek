import { useDeferredValue, useEffect, useMemo, type ReactElement, type ReactNode } from 'react'
import type { AccountList } from '../api/projects-client.ts'
import type { Locale, Translate } from '../messages.ts'
import { markProjectsLoaded } from '../perf.ts'
import { DeletedProjects } from '../projects/DeletedProjects.tsx'
import { groupAccounts } from '../projects/project-lists.ts'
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
      <h2 id={headingId}>{title}</h2>
      {children}
    </section>
  )
}

/** Under the list: the way into another project, and to one's own company account or why not. */
function Notes({
  t,
  canCreateAccount,
}: {
  readonly t: Translate
  readonly canCreateAccount: boolean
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
        <a href={PATHS.accountNew} onClick={followLink}>
          {t(canCreateAccount ? 'selection_account_create' : 'selection_limit_details')}
        </a>
      </p>
    </div>
  )
}

export interface ProjectListProps extends AccountList {
  readonly t: Translate
  readonly locale: Locale
  readonly trash: ProjectTrash
  readonly demo: DemoOpening
  /** What is searched for; kept outside, so that it is still there after a look at a project. */
  readonly query: string
  readonly onQuery: (query: string) => void
}

/**
 * The person's own company accounts, then the projects of others (decision 0017, section 3), then the
 * deleted ones, which a search leaves out: nothing in them can be opened.
 */
export function ProjectList({
  t,
  locale,
  accounts,
  canCreateAccount,
  deletedProjects,
  trash,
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
      {searching || deletedProjects.length === 0 ? null : (
        <Group headingId={DELETED_HEADING} title={t('deleted_projects_heading')}>
          <div className="card card-strip card-bare">
            <DeletedProjects {...{ t, locale, trash }} projects={deletedProjects} withAccount />
          </div>
        </Group>
      )}
      <Notes t={t} canCreateAccount={canCreateAccount} />
    </>
  )
}
