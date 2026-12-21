import { useCallback, useEffect, useState, type ReactElement } from 'react'
import type { ApiError } from '../api/contract.ts'
import type { ProjectsClient, ProjectView } from '../api/projects-client.ts'
import { ProjectCode } from '../home/AccountSection.tsx'
import type { Translate } from '../messages.ts'
import { markProjectLoaded } from '../perf.ts'
import { followLink, PATHS } from '../routing/routing.ts'
import { documentTitle, useDocumentTitle } from '../ui/document-title.ts'
import { LoadError, PageHeader, Placeholder, StatusTag } from '../ui/parts.tsx'
import { PROJECT_STATUS } from './labels.ts'

type Loaded =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly view: ProjectView }
  | { readonly kind: 'error'; readonly error: ApiError }

function BackLink({
  t,
  top = false,
}: {
  readonly t: Translate
  /** Above the heading: close to it, so the way back is in reach without scrolling. */
  readonly top?: boolean
}): ReactElement {
  return (
    <p className={top ? 'back-link back-link-top' : 'back-link'}>
      <a href={PATHS.home} onClick={followLink}>
        {t('back_to_projects')}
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
      <PageHeader title={t('project_not_found')} />
      <BackLink t={t} />
    </>
  )
}

function ProjectSummaryView({
  t,
  view,
}: {
  readonly t: Translate
  readonly view: ProjectView
}): ReactElement {
  const { project } = view
  const status = PROJECT_STATUS[project.status]
  useEffect(() => {
    markProjectLoaded()
  }, [project.id])

  return (
    <>
      <BackLink t={t} top />
      <PageHeader title={project.name} />
      <dl className="detail-list">
        <div>
          <dt>{t('company_account_label')}</dt>
          <dd>{project.accountName}</dd>
        </div>
        <div>
          <dt>{t('project_code_label')}</dt>
          <dd>
            <ProjectCode t={t} code={project.code} />
          </dd>
        </div>
        <div>
          <dt>{t('project_timezone_label')}</dt>
          <dd>{project.timezone}</dd>
        </div>
        <div>
          <dt>{t('project_status_label')}</dt>
          <dd>
            <StatusTag tone={status.tone}>{t(status.key)}</StatusTag>
          </dd>
        </div>
      </dl>
      {project.setupPending ? (
        <section className="notice" aria-labelledby="setup-pending-heading">
          <h2 id="setup-pending-heading">{t('project_setup_pending')}</h2>
          <p>{t('project_setup_pending_help')}</p>
        </section>
      ) : null}
      <BackLink t={t} />
    </>
  )
}

export interface ProjectPageProps {
  readonly t: Translate
  readonly client: ProjectsClient
  readonly projectId: string
}

/** The project's summary page; the application shell (module menu) replaces it later. */
export function ProjectPage(props: ProjectPageProps): ReactElement {
  const [attempt, setAttempt] = useState(0)
  const retry = useCallback(() => {
    setAttempt((count) => count + 1)
  }, [])
  // A new project or a retry starts from a fresh loader, so loading never shows stale data.
  return <ProjectLoader key={`${props.projectId}:${String(attempt)}`} {...props} onRetry={retry} />
}

/** The project's name once loaded; until then, or when it cannot be shown, a plain word. */
function titleOf(t: Translate, loaded: Loaded): string {
  if (loaded.kind === 'ready') return loaded.view.project.name
  if (loaded.kind === 'error' && loaded.error.code === 'not_found') return t('project_not_found')
  return t('project_label')
}

function ProjectLoader({
  t,
  client,
  projectId,
  onRetry,
}: ProjectPageProps & { readonly onRetry: () => void }): ReactElement {
  const [loaded, setLoaded] = useState<Loaded>({ kind: 'loading' })
  useDocumentTitle(documentTitle(t, titleOf(t, loaded)))

  useEffect(() => {
    let active = true
    void client.get(projectId).then((result) => {
      if (!active) return
      setLoaded(
        result.ok ? { kind: 'ready', view: result.data } : { kind: 'error', error: result.error },
      )
    })
    return () => {
      active = false
    }
  }, [client, projectId])

  if (loaded.kind === 'ready') return <ProjectSummaryView t={t} view={loaded.view} />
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
      <LoadError t={t} error={loaded.error} onRetry={onRetry} />
      <BackLink t={t} />
    </>
  )
}
