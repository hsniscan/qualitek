import { memo, type ReactElement } from 'react'
import type { ProjectSummary } from '../api/projects-client.ts'
import type { Translate } from '../messages.ts'
import { ActionButton } from '../people/parts.tsx'
import { ProjectTags } from '../projects/ProjectTags.tsx'
import { isUnfilled, useDemoLate } from '../projects/use-demo.ts'
import { projectPath } from '../routing/routing.ts'
import { LinkRow } from '../ui/rows.tsx'

export interface ProjectRowProps {
  readonly t: Translate
  readonly project: ProjectSummary
  /** The code of one's own project, the company account of one somebody else opened. */
  readonly detail: string | null
  /** Opens another demo project in place of this one; missing where the person may not. */
  readonly onAgain?: ((project: ProjectSummary) => void) | undefined
}

/** A demo project that is not full yet leads nowhere; cut off, it can only be opened anew (decision 0026, section 5). */
function UnfilledRow({ t, project, detail, onAgain }: ProjectRowProps): ReactElement {
  const isLate = useDemoLate(project.createdAt)
  const nameId = `unfilled-${project.id}`
  return (
    <li className="project-row project-unfilled">
      <span className="project-unfilled-text">
        <span id={nameId} className="project-unfilled-name">
          {project.name}
        </span>{' '}
        {isLate ? (
          <span className="project-unfilled-why">{t('demo_failed')}</span>
        ) : detail === null ? null : (
          <span className="project-detail">{detail}</span>
        )}
      </span>{' '}
      {isLate && onAgain !== undefined ? (
        <ActionButton
          kind="secondary"
          about={nameId}
          onPress={() => {
            onAgain(project)
          }}
        >
          {t('demo_again')}
        </ActionButton>
      ) : (
        <ProjectTags t={t} project={project} />
      )}
    </li>
  )
}

/** One project to open: its name, what tells it apart, how it stands. */
export const ProjectRow = memo(function ProjectRow(props: ProjectRowProps): ReactElement {
  const { t, project, detail } = props
  if (isUnfilled(project)) return <UnfilledRow {...props} />
  return (
    <LinkRow className="project-row" href={projectPath(project.id)} name={project.name}>
      {detail === null ? null : <span className="project-detail">{detail}</span>}{' '}
      <ProjectTags t={t} project={project} />
    </LinkRow>
  )
})
