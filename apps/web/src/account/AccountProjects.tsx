import type { ReactElement } from 'react'
import type { Account, ProjectSummary } from '../api/projects-client.ts'
import type { Translate } from '../messages.ts'
import { shownProjects, splitArchived } from '../projects/project-lists.ts'
import { ProjectTags } from '../projects/ProjectTags.tsx'
import { followLink, newProjectPath, projectInvitePath, projectPath } from '../routing/routing.ts'
import { Collapsed } from '../ui/Collapsed.tsx'
import { PlusIcon } from '../ui/icons.tsx'
import { LinkButton } from '../ui/parts.tsx'
import { RowList } from '../ui/rows.tsx'
import { SectionCard } from '../ui/SectionCard.tsx'

interface RowProps {
  readonly t: Translate
  readonly project: ProjectSummary
}

/** The one thing to do next; an archived project has none. */
function NextStep({ t, project }: RowProps): ReactElement | null {
  if (project.status === 'archived') return null
  const about = nameId(project)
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

const nameId = ({ id }: ProjectSummary): string => `project-${id}-name`

function ProjectItem({ t, project }: RowProps): ReactElement {
  const { id, name, code } = project
  return (
    <li className="account-project">
      <a
        id={nameId(project)}
        className="account-project-name"
        href={projectPath(id)}
        onClick={followLink}
      >
        {name}
      </a>{' '}
      {code === null ? null : <span className="project-detail">{code}</span>}{' '}
      <ProjectTags t={t} project={project} />{' '}
      <span className="account-project-action">
        <NextStep t={t} project={project} />
      </span>
    </li>
  )
}

function Body({ t, account }: AccountProjectsProps): ReactElement {
  if (account.status !== 'active') return <p className="card-note">{t('account_inactive')}</p>
  const { current, archived } = splitArchived(shownProjects(account), (project) => project)
  if (current.length + archived.length === 0) {
    return <p className="card-note">{t('account_projects_empty')}</p>
  }
  const rows = (list: readonly ProjectSummary[]): ReactElement => (
    <RowList>
      {list.map((project) => (
        <ProjectItem key={project.id} t={t} project={project} />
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
}

/** The projects of a company account, each with what is to be done with it next. */
export function AccountProjects({ t, account }: AccountProjectsProps): ReactElement {
  return (
    <SectionCard
      header="strip"
      className="account-part"
      headingId="account-projects-heading"
      title={t('account_page_projects_heading')}
      action={
        account.canCreateProject ? (
          <LinkButton kind="primary" href={newProjectPath(account.id)} icon={<PlusIcon />}>
            {t('project_new')}
          </LinkButton>
        ) : null
      }
    >
      <Body t={t} account={account} />
    </SectionCard>
  )
}
