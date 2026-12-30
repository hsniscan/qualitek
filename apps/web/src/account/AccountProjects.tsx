import { useRef, type ReactElement } from 'react'
import type { Account, ProjectSummary } from '../api/projects-client.ts'
import type { Translate } from '../messages.ts'
import { ActionButton } from '../people/parts.tsx'
import { shownProjects, splitArchived } from '../projects/project-lists.ts'
import { ProjectTags } from '../projects/ProjectTags.tsx'
import { isUnfilled } from '../projects/use-demo.ts'
import { ACCOUNT_PROJECTS_HEADING, projectNameId } from '../projects/use-project-trash.ts'
import { followLink, newProjectPath, projectInvitePath, projectPath } from '../routing/routing.ts'
import { Collapsed } from '../ui/Collapsed.tsx'
import { PlusIcon } from '../ui/icons.tsx'
import { LinkButton } from '../ui/parts.tsx'
import { RowList } from '../ui/rows.tsx'
import { SectionCard } from '../ui/SectionCard.tsx'

interface RowProps {
  readonly t: Translate
  readonly project: ProjectSummary
  readonly onDelete: (project: ProjectSummary) => void
}

/** The one thing to do next; an archived project has none, and nobody is invited into the demo project. */
function NextStep({ t, project }: Omit<RowProps, 'onDelete'>): ReactElement | null {
  if (project.status === 'archived' || project.isDemo) return null
  const about = projectNameId(project.id)
  return project.setupPending ? (
    <LinkButton kind="quiet" href={projectPath(project.id)} about={about}>
      {t('install_submit')}
    </LinkButton>
  ) : (
    <LinkButton kind="quiet" href={projectInvitePath(project.id)} about={about}>
      {t('invite_form_open')}
    </LinkButton>
  )
}

function ProjectItem({ t, project, onDelete }: RowProps): ReactElement {
  const { id, name, code } = project
  return (
    <li className="account-project">
      {isUnfilled(project) ? (
        <span id={projectNameId(id)} className="account-project-name">
          {name}
        </span>
      ) : (
        <a
          id={projectNameId(id)}
          className="account-project-name"
          href={projectPath(id)}
          onClick={followLink}
        >
          {name}
        </a>
      )}{' '}
      {code === null ? null : <span className="project-detail">{code}</span>}{' '}
      <ProjectTags t={t} project={project} />{' '}
      <span className="account-project-action">
        <NextStep t={t} project={project} />{' '}
        <ActionButton
          kind="quiet"
          about={projectNameId(id)}
          onPress={() => {
            onDelete(project)
          }}
        >
          {t('project_delete')}
        </ActionButton>
      </span>
    </li>
  )
}

function Body({ t, account, onDelete }: AccountProjectsProps): ReactElement {
  if (account.status !== 'active') return <p className="card-note">{t('account_inactive')}</p>
  const { current, archived } = splitArchived(shownProjects(account), (project) => project)
  if (current.length + archived.length === 0) {
    return <p className="card-note">{t('account_projects_empty')}</p>
  }
  const rows = (list: readonly ProjectSummary[]): ReactElement => (
    <RowList>
      {list.map((project) => (
        <ProjectItem key={project.id} t={t} project={project} onDelete={onDelete} />
      ))}
    </RowList>
  )
  return (
    <>
      {current.length === 0 ? null : rows(current)}
      {archived.length === 0 ? null : (
        <Collapsed title={t('selection_archived', { n: archived.length })}>
          {rows(archived)}
        </Collapsed>
      )}
    </>
  )
}

export interface AccountProjectsProps {
  readonly t: Translate
  readonly account: Account
  /** Asks about it first. */
  readonly onDelete: (project: ProjectSummary) => void
}

/** The projects of a company account, each with what is to be done with it next. */
export function AccountProjects(props: AccountProjectsProps): ReactElement {
  const { t, account } = props
  // Takes the focus when a project comes back into a part of the card that is closed.
  const heading = useRef<HTMLHeadingElement>(null)
  return (
    <SectionCard
      header="strip"
      className="account-part"
      headingId={ACCOUNT_PROJECTS_HEADING}
      headingRef={heading}
      title={t('account_page_projects_heading')}
      action={
        account.canCreateProject ? (
          <LinkButton kind="primary" href={newProjectPath(account.id)} icon={<PlusIcon />}>
            {t('project_new')}
          </LinkButton>
        ) : null
      }
    >
      <Body {...props} />
    </SectionCard>
  )
}
