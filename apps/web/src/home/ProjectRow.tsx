import { memo, type ReactElement } from 'react'
import type { ProjectSummary } from '../api/projects-client.ts'
import type { Translate } from '../messages.ts'
import { ProjectTags } from '../projects/ProjectTags.tsx'
import { projectPath } from '../routing/routing.ts'
import { LinkRow } from '../ui/rows.tsx'

/** One project to open: its name, what tells it apart, how it stands. */
export const ProjectRow = memo(function ProjectRow({
  t,
  project,
  detail,
}: {
  readonly t: Translate
  readonly project: ProjectSummary
  /** The code of one's own project, the company account of one somebody else opened. */
  readonly detail: string | null
}): ReactElement {
  return (
    <LinkRow className="project-row" href={projectPath(project.id)} name={project.name}>
      {detail === null ? null : <span className="project-detail">{detail}</span>}{' '}
      <ProjectTags t={t} project={project} />
    </LinkRow>
  )
})
