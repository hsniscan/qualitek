import { useEffect, type ReactElement } from 'react'
import { Announcement } from '../people/parts.tsx'
import { usePageVoice } from '../people/use-page-voice.ts'
import { ProjectTemplateSection } from '../templates/ProjectTemplateSection.tsx'
import { moveOn } from '../routing/move-on.ts'
import { projectPath } from '../routing/routing.ts'
import { InfoList } from '../ui/InfoList.tsx'
import { PageHeader, StatusTag } from '../ui/parts.tsx'
import { PROJECT_STATUS } from './labels.ts'
import { PACKAGES_HEADING, ProjectSetup } from './ProjectSetup.tsx'
import type { SetupPageProps } from './ProjectStartPage.tsx'
import { useArrivalNotice } from './use-arrival-notice.ts'
import { useSetup } from './use-setup.ts'

/**
 * What the project is, its packages and undoing their installation; every member may read it
 * (decision 0017, section 2). Also where somebody lands who has nothing else to open: then it says so
 * first.
 */
export function ProjectSettingsPage(props: SetupPageProps): ReactElement {
  const { t, locale, view, arrival, onArrive, onArrived } = props
  const { project, access, menu } = view
  const setup = useSetup({
    ...props,
    attempt: null,
    onDone: (kind, fromTemplate) => {
      onArrive({ kind, projectId: project.id, fromTemplate })
    },
  })
  const { pending } = setup.form
  const reverted = arrival?.kind === 'reverted' && project.setupPending && !pending
  useEffect(() => {
    if (reverted) moveOn(projectPath(project.id))
  }, [reverted, project.id])

  const voice = usePageVoice()
  const isWithTemplate = arrival?.kind === 'installed' && arrival.fromTemplate === true
  useArrivalNotice(voice, {
    arrival,
    kind: 'installed',
    ready: !project.setupPending && !pending,
    text: t(isWithTemplate ? 'template_applied' : 'settings_installed'),
    focus: PACKAGES_HEADING,
    onArrived,
  })

  const status = PROJECT_STATUS[project.status]
  return (
    <>
      <PageHeader title={t('settings_heading')} />
      <Announcement said={voice.said} />
      {!project.setupPending && (menu?.modules ?? []).length === 0 ? (
        <p className="people-blocked">{t('menu_empty')}</p>
      ) : null}
      <InfoList
        t={t}
        items={[
          { term: t('project_name_label'), value: project.name },
          { term: t('company_account_label'), value: project.accountName },
          { term: t('project_code_label'), value: project.code },
          { term: t('project_timezone_label'), value: project.timezone },
          {
            term: t('project_status_label'),
            value: <StatusTag tone={status.tone}>{t(status.key)}</StatusTag>,
          },
        ]}
      />
      {!project.setupPending && access.permissions?.manageRoles === true ? (
        <ProjectTemplateSection
          t={t}
          locale={locale}
          client={props.client}
          project={project}
          isOwner={access.accountRole === 'owner'}
          voice={voice}
        />
      ) : null}
      <ProjectSetup
        t={t}
        locale={locale}
        client={props.client}
        view={view}
        attempt={null}
        setup={setup}
        chooseAt={projectPath(project.id)}
      />
    </>
  )
}
