import type { ReactElement } from 'react'
import type { ProjectSummary } from '../api/projects-client.ts'
import type { Translate } from '../messages.ts'
import { StatusTag } from '../ui/parts.tsx'
import { PROJECT_STATUS } from './labels.ts'

/** "Etkin" only when there is nothing more to say: an archived or a waiting project says that. */
export function ProjectTags({
  t,
  project,
}: {
  readonly t: Translate
  readonly project: ProjectSummary
}): ReactElement {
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
