import {
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react'
import type { Account, ProjectSummary } from '../api/projects-client.ts'
import { countProjects, projectFinder } from '../home/find-projects.ts'
import { useSearchOffered } from '../home/use-search-offered.ts'
import type { Locale, Translate } from '../messages.ts'
import { groupAccounts, shownProjects, splitArchived } from '../projects/project-lists.ts'
import { ProjectTags } from '../projects/ProjectTags.tsx'
import { isUnfilled } from '../projects/use-demo.ts'
import type { AccountsStore } from '../projects/use-accounts.ts'
import { followLink, PATHS, projectPath } from '../routing/routing.ts'
import { CheckIcon, ChevronRightIcon } from '../ui/icons.tsx'
import { LoadError, Placeholder } from '../ui/parts.tsx'

interface Choice {
  readonly project: ProjectSummary
  /** The company account, for a project somebody else opened. */
  readonly account: string | null
}

const projectOf = ({ project }: Choice): ProjectSummary => project

interface ListProps {
  readonly t: Translate
  readonly locale: Locale
  readonly accounts: readonly Account[]
  /** The project that is open. */
  readonly projectId: string
}

function Group({
  t,
  title,
  choices,
  projectId,
}: Pick<ListProps, 't' | 'projectId'> & {
  readonly title: string
  readonly choices: readonly Choice[]
}): ReactElement | null {
  const headingId = useId()
  if (choices.length === 0) return null
  const { current, archived } = splitArchived(choices, projectOf)
  return (
    <>
      <p id={headingId} className="popover-group">
        {title}
      </p>
      <ul aria-labelledby={headingId}>
        {[...current, ...archived].map(({ project, account }) => {
          const chosen = project.id === projectId
          return (
            <li key={project.id}>
              <a
                className="popover-item"
                href={projectPath(project.id)}
                title={project.name}
                aria-current={chosen ? 'true' : undefined}
                onClick={followLink}
              >
                <span className="popover-item-text">
                  <span>{project.name}</span>
                  {account === null ? null : (
                    <>
                      {' '}
                      <span className="popover-item-detail">{account}</span>
                    </>
                  )}
                </span>
                {project.status === 'archived' || project.setupPending || isUnfilled(project) ? (
                  <>
                    {' '}
                    <ProjectTags t={t} project={project} />
                  </>
                ) : null}
                {chosen ? <CheckIcon /> : null}
              </a>
            </li>
          )
        })}
      </ul>
    </>
  )
}

/** One's own company accounts by their names, then the projects of others, as in "Projelerim". */
function Projects({ t, locale, accounts, projectId }: ListProps): ReactElement {
  const [query, setQuery] = useState('')
  // A letter is on screen at once; a list of thousands may follow a moment later.
  const wanted = useDeferredValue(query)
  const find = useMemo(() => projectFinder(accounts, locale), [accounts, locale])
  const found = useMemo(() => find(wanted), [find, wanted])
  const { own, shared } = groupAccounts(found ?? accounts)
  const withSearch = useSearchOffered(accounts)
  const count = found === null ? null : countProjects(found)
  return (
    <>
      {withSearch ? (
        <div className="input-row" role="search">
          <input
            type="search"
            autoComplete="off"
            aria-label={t('selection_search_label')}
            placeholder={t('selection_search_label')}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
            }}
          />
          <p role="status" className={count === 0 ? 'popover-note' : 'visually-hidden'}>
            {count === null
              ? null
              : count === 0
                ? t('selection_search_nothing')
                : t('selection_search_found', { n: count })}
          </p>
        </div>
      ) : null}
      <div className="popover-list">
        {own.map((account) => (
          <Group
            key={account.id}
            t={t}
            title={account.name}
            choices={shownProjects(account).map((project) => ({ project, account: null }))}
            projectId={projectId}
          />
        ))}
        <Group
          t={t}
          title={t('selection_shared_heading')}
          choices={shared.flatMap((account) =>
            shownProjects(account).map((project) => ({ project, account: account.name })),
          )}
          projectId={projectId}
        />
      </div>
    </>
  )
}

export interface ProjectChoicesProps {
  readonly t: Translate
  readonly locale: Locale
  readonly store: AccountsStore
  readonly projectId: string
}

/**
 * What the project switcher opens. The list may not have been read yet, when the project was opened
 * by its address: the way to "Projelerim" is there all the same.
 */
export function ProjectChoices({ t, locale, store, projectId }: ProjectChoicesProps): ReactElement {
  const { state, ensure, reload } = store
  useEffect(() => {
    ensure()
  }, [ensure, state.kind])

  let list: ReactNode
  if (state.kind === 'ready') {
    list = <Projects t={t} locale={locale} accounts={state.accounts} projectId={projectId} />
  } else if (state.kind === 'error') {
    list = <LoadError t={t} error={state.error} onRetry={reload} />
  } else {
    list = <Placeholder t={t} className="popover-placeholder" />
  }
  return (
    <>
      {list}
      <a className="popover-item popover-all" href={PATHS.home} onClick={followLink}>
        {t('menu_all_projects')}
        <ChevronRightIcon />
      </a>
    </>
  )
}
