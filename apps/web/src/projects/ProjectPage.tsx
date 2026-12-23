import { useEffect, useState, type ReactElement } from 'react'
import type { ProjectsClient } from '../api/projects-client.ts'
import { AlertBox } from '../auth/FormAlert.tsx'
import type { Locale, Translate } from '../messages.ts'
import { markProjectLoaded } from '../perf.ts'
import {
  accountPath,
  followLink,
  PATHS,
  projectPeoplePath,
  projectRolesPath,
} from '../routing/routing.ts'
import { documentTitle, useDocumentTitle } from '../ui/document-title.ts'
import { ChevronLeftIcon, KeyIcon, PeopleIcon } from '../ui/icons.tsx'
import { InfoList } from '../ui/InfoList.tsx'
import { LinkButton, LoadError, PageHeader, Placeholder, StatusTag } from '../ui/parts.tsx'
import { PROJECT_STATUS } from './labels.ts'
import { ProjectSetup } from './ProjectSetup.tsx'
import { useProject, type LoadedProject } from './use-project.ts'
import type { InstallAttempt, SetupOptions } from './use-setup.ts'

export function BackLink({
  t,
  top = false,
  accountId = null,
}: {
  readonly t: Translate
  /** Above the heading: close to it, so the way back is in reach without scrolling. */
  readonly top?: boolean
  /** To the page of this company account; without it, to the project list. */
  readonly accountId?: string | null
}): ReactElement {
  return (
    <p className={top ? 'back-link back-link-top' : 'back-link'}>
      <a href={accountId === null ? PATHS.home : accountPath(accountId)} onClick={followLink}>
        <ChevronLeftIcon />
        {t(accountId === null ? 'back_to_projects' : 'account_page_back')}
      </a>
    </p>
  )
}

/**
 * Nonexistent and no-access look the same from here (decision 0011, section 5): the page says
 * both and claims neither. Also shown for a malformed id, without asking the server.
 */
export function ProjectNotFound({ t }: { readonly t: Translate }): ReactElement {
  return (
    <>
      <PageHeader title={t('project_label')} />
      <AlertBox lines={[t('project_not_found')]} />
      <BackLink t={t} />
    </>
  )
}

function ProjectSummaryView(
  props: SetupOptions & { readonly t: Translate; readonly locale: Locale },
): ReactElement {
  const { t, view } = props
  const { project, access } = view
  const status = PROJECT_STATUS[project.status]
  useEffect(() => {
    markProjectLoaded()
  }, [project.id])

  return (
    <>
      <BackLink t={t} top />
      <PageHeader
        title={project.name}
        status={
          <span className="page-status">
            <span className="visually-hidden">{t('project_status_label')}</span>{' '}
            <StatusTag tone={status.tone}>{t(status.key)}</StatusTag>
          </span>
        }
        action={
          <div className="account-actions">
            {access.peopleLevel === null ? null : (
              <LinkButton
                kind="secondary"
                href={projectPeoplePath(project.id)}
                icon={<PeopleIcon />}
              >
                {t('people_open')}
              </LinkButton>
            )}
            {/* Missing while setup is pending: there are no roles before the packages. */}
            {(access.permissions?.definition ?? 'none') === 'none' ? null : (
              <LinkButton kind="secondary" href={projectRolesPath(project.id)} icon={<KeyIcon />}>
                {t('roles_open')}
              </LinkButton>
            )}
          </div>
        }
      />
      <InfoList
        t={t}
        items={[
          { term: t('company_account_label'), value: project.accountName },
          { term: t('project_code_label'), value: project.code },
          { term: t('project_timezone_label'), value: project.timezone },
        ]}
      />
      <ProjectSetup {...props} />
    </>
  )
}

export interface ProjectPageProps {
  readonly t: Translate
  readonly locale: Locale
  readonly client: ProjectsClient
  readonly projectId: string
  /** An installation that failed right after this project was created, if any. */
  readonly attempt: InstallAttempt | null
  /** The page has taken the attempt over; it is not shown again on a later visit. */
  readonly onAttemptTaken: () => void
  /** The project list may be out of date. */
  readonly onChanged: () => void
}

/** The project's name once loaded; until then, or when it cannot be shown, a plain word. */
function titleOf(t: Translate, loaded: LoadedProject): string {
  if (loaded.kind === 'ready') return loaded.view.project.name
  return t('project_label')
}

/**
 * The project's summary page; the application shell (module menu) replaces it later. One per
 * project: App gives it a key, so another project never starts with this one's data.
 */
export function ProjectPage(props: ProjectPageProps): ReactElement {
  const { t, locale, client, projectId, onAttemptTaken, onChanged } = props
  const { loaded, refresh, retry } = useProject(client, projectId)
  const [attempt, setAttempt] = useState(() =>
    props.attempt?.projectId === projectId ? props.attempt : null,
  )
  useDocumentTitle(documentTitle(t, titleOf(t, loaded)))

  useEffect(() => {
    onAttemptTaken()
  }, [onAttemptTaken])

  if (loaded.kind === 'ready') {
    return (
      <ProjectSummaryView
        t={t}
        locale={locale}
        client={client}
        view={loaded.view}
        refresh={refresh}
        attempt={attempt}
        onDone={() => {
          setAttempt(null)
        }}
        onChanged={onChanged}
      />
    )
  }
  if (loaded.kind === 'loading') {
    // The way back is already in place, so a phone user need not wait or scroll for it.
    return (
      <>
        <BackLink t={t} top />
        <Placeholder t={t} className="page-placeholder" />
      </>
    )
  }
  if (loaded.error.code === 'not_found') return <ProjectNotFound t={t} />
  return (
    <>
      <BackLink t={t} top />
      <LoadError t={t} error={loaded.error} onRetry={retry} />
    </>
  )
}
