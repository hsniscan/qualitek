import type { ReactElement } from 'react'
import type { ProjectSummary } from '../api/projects-client.ts'
import type { Translate } from '../messages.ts'
import { StatusTag } from '../ui/parts.tsx'
import { PROJECT_STATUS } from './labels.ts'
import { useDemoLate } from './use-demo.ts'

/** Of the demo project: sample data, or not there yet. */
function DemoTag({
  t,
  project: { demoReady, createdAt },
}: {
  readonly t: Translate
  readonly project: ProjectSummary
}): ReactElement {
  const isLate = useDemoLate(createdAt)
  if (demoReady) return <StatusTag tone="pending">{t('demo_tag')}</StatusTag>
  return isLate ? (
    <StatusTag tone="error">{t('demo_failed_tag')}</StatusTag>
  ) : (
    <StatusTag tone="pending">{t('demo_filling_tag')}</StatusTag>
  )
}

/** "Etkin" only when there is nothing more to say: an archived or a waiting project says that. */
export function ProjectTags({
  t,
  project,
}: {
  readonly t: Translate
  readonly project: ProjectSummary
}): ReactElement {
  if (project.isDemo) {
    return (
      <span className="project-tags">
        <DemoTag t={t} project={project} />
      </span>
    )
  }
  const status = PROJECT_STATUS[project.status]
  return (
    <span className="project-tags">
      {project.status === 'active' && project.setupPending ? null : (
        <StatusTag tone={status.tone}>{t(status.key)}</StatusTag>
      )}
      {project.setupPending ? (
        <StatusTag tone="pending">{t('project_setup_pending')}</StatusTag>
      ) : null}
    </span>
  )
}
