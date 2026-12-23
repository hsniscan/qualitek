import {
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react'
import type { AccountList } from '../api/projects-client.ts'
import type { Locale, Translate } from '../messages.ts'
import { markProjectsLoaded } from '../perf.ts'
import { AccountLimit } from '../projects/AccountLimit.tsx'
import { groupAccounts } from '../projects/project-lists.ts'
import { followLink, PATHS } from '../routing/routing.ts'
import { PlusIcon } from '../ui/icons.tsx'
import { LinkButton } from '../ui/parts.tsx'
import { AccountSection } from './AccountSection.tsx'
import { countProjects, needsSearch, projectFinder } from './find-projects.ts'
import { ProjectSearch } from './ProjectSearch.tsx'
import { SharedProjects } from './SharedProjects.tsx'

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

/** Under the list: the way to one's own company account, or why there is no other one. */
function OwnAccountNote({
  t,
  canCreateAccount,
}: {
  readonly t: Translate
  readonly canCreateAccount: boolean
}): ReactElement {
  return (
    <p className="page-note">
      {canCreateAccount ? null : <>{t('account_limit_note')} </>}
      <a href={PATHS.accountNew} onClick={followLink}>
        {t(canCreateAccount ? 'selection_account_create' : 'selection_limit_details')}
      </a>
    </p>
  )
}

export interface ProjectListProps extends AccountList {
  readonly t: Translate
  readonly locale: Locale
}

/** The person's own company accounts, then the projects of others (decision 0017, section 3). */
export function ProjectList({
  t,
  locale,
  accounts,
  canCreateAccount,
}: ProjectListProps): ReactElement {
  useEffect(() => {
    markProjectsLoaded()
  }, [accounts])

  const [query, setQuery] = useState('')
  // A letter is on screen at once; a list of thousands may follow a moment later.
  const wanted = useDeferredValue(query)
  const find = useMemo(() => projectFinder(accounts, locale), [accounts, locale])
  const found = useMemo(() => find(wanted), [find, wanted])
  const searching = found !== null
  const { own, shared } = useMemo(() => groupAccounts(found ?? accounts), [found, accounts])

  if (accounts.length === 0) {
    return canCreateAccount ? <EmptyState t={t} /> : <AccountLimit t={t} />
  }
  // One blue button on the page: the first account where a project can be opened.
  const main = own.find(({ canCreateProject }) => canCreateProject)
  return (
    <>
      {needsSearch(accounts) ? (
        <ProjectSearch
          t={t}
          query={query}
          onQuery={setQuery}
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
            />
          ))}
        </Group>
      )}
      {shared.length === 0 ? null : (
        <Group headingId="shared-projects-heading" title={t('selection_shared_heading')}>
          <SharedProjects t={t} accounts={shared} searching={searching} />
        </Group>
      )}
      <OwnAccountNote t={t} canCreateAccount={canCreateAccount} />
    </>
  )
}
