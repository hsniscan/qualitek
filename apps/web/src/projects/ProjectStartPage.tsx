import { useEffect, useState, type ReactElement } from 'react'
import type { ProjectsClient, ProjectView } from '../api/projects-client.ts'
import type { Locale, Translate } from '../messages.ts'
import { hasScreen } from '../modules/ready-views.ts'
import { Announcement } from '../people/parts.tsx'
import { usePageVoice } from '../people/use-page-voice.ts'
import { moveOn } from '../routing/move-on.ts'
import { modulePath, projectSettingsPath } from '../routing/routing.ts'
import { entryModule } from '../shell/menu-model.ts'
import { PageHeader, Placeholder, StatusTag } from '../ui/parts.tsx'
import { PROJECT_STATUS } from './labels.ts'
import { ProjectSetup, SETUP_HEADING } from './ProjectSetup.tsx'
import { useArrivalNotice } from './use-arrival-notice.ts'
import type { RefreshProject } from './use-project.ts'
import { useSetup, type Arrival } from './use-setup.ts'

/** What the two pages about the packages of a project are given. */
export interface SetupPageProps {
  readonly t: Translate
  readonly locale: Locale
  readonly client: ProjectsClient
  readonly view: ProjectView
  readonly refresh: RefreshProject
  /** What was just done to this project, on this page or on the one before it. */
  readonly arrival: Arrival | null
  readonly onArrive: (arrival: Arrival) => void
  /** The page has taken it over; it is not shown again on a later visit. */
  readonly onArrived: () => void
  /** The project list may be out of date. */
  readonly onChanged: () => void
}

/** The page a project with packages opens with. */
function entryPath({ project, menu }: ProjectView): string {
  const first = menu === undefined ? undefined : entryModule(menu, hasScreen)
  return first === undefined ? projectSettingsPath(project.id) : modulePath(project.id, first.id)
}

/**
 * Where a project is entered (decision 0017, section 2). One that waits for its packages gets them
 * here; any other goes on to its first page, without leaving a step for the back button. Only a
 * failure keeps the person here, for it has to be read.
 */
export function ProjectStartPage(props: SetupPageProps): ReactElement {
  const { t, locale, view, arrival, onArrive, onArrived } = props
  const { project } = view
  const [attempt] = useState(() => (arrival?.kind === 'installFailed' ? arrival.attempt : null))
  const setup = useSetup({
    ...props,
    attempt,
    onDone: (kind, fromTemplate) => {
      onArrive({ kind, projectId: project.id, fromTemplate })
    },
  })
  const { form, openedWith } = setup
  // The answer was lost on the way here, and the installation was there after all.
  const landed = attempt !== null && openedWith === null
  const landedTemplate = attempt?.plan.kind === 'template'
  const leaves = !project.setupPending && !form.pending && form.error === null
  const installed = landed || arrival?.kind === 'installed'
  const next = installed ? projectSettingsPath(project.id) : entryPath(view)

  useEffect(() => {
    if (attempt !== null) onArrived()
  }, [attempt, onArrived])
  useEffect(() => {
    if (!leaves) return
    if (landed) {
      onArrive({ kind: 'installed', projectId: project.id, fromTemplate: landedTemplate })
    }
    moveOn(next)
  }, [leaves, landed, landedTemplate, next, onArrive, project.id])

  const voice = usePageVoice()
  useArrivalNotice(voice, {
    arrival,
    kind: 'reverted',
    ready: project.setupPending && !form.pending,
    text: t('start_reverted'),
    focus: SETUP_HEADING,
    onArrived,
  })

  if (leaves) return <Placeholder t={t} className="page-placeholder" />
  const status = PROJECT_STATUS[project.status]
  return (
    <>
      <PageHeader
        title={project.name}
        status={
          <span className="page-status">
            <span className="visually-hidden">{t('project_status_label')}</span>{' '}
            <StatusTag tone={status.tone}>{t(status.key)}</StatusTag>
          </span>
        }
      />
      <Announcement said={voice.said} />
      <ProjectSetup
        t={t}
        locale={locale}
        client={props.client}
        view={view}
        attempt={attempt}
        setup={{
          ...setup,
          // The next thing somebody does ends what the page said about the last one.
          install: (plan) => {
            voice.say(null)
            setup.install(plan)
          },
        }}
      />
    </>
  )
}
