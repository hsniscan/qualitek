import { memo, type ReactElement } from 'react'
import type { Account, ProjectSummary } from '../api/projects-client.ts'
import type { Translate } from '../messages.ts'
import { ACCOUNT_STATUS, PROJECT_STATUS, ROLE_KEY } from '../projects/labels.ts'
import { accountPeoplePath, newProjectPath, projectPath } from '../routing/routing.ts'
import { PeopleIcon, PlusIcon } from '../ui/icons.tsx'
import { LinkButton, StatusTag } from '../ui/parts.tsx'
import { LinkRow, RowList } from '../ui/rows.tsx'
import { SectionCard } from '../ui/SectionCard.tsx'

export interface AccountSectionProps {
  readonly t: Translate
  readonly account: Account
  /** Its "new project" button is the main one on the page. */
  readonly main?: boolean
}

/** "Etkin" only when there is nothing more to say: an archived or a waiting project says that. */
function ProjectTags({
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

function ProjectRow({
  t,
  project,
}: {
  readonly t: Translate
  readonly project: ProjectSummary
}): ReactElement {
  return (
    <LinkRow className="project-row" href={projectPath(project.id)} name={project.name}>
      {project.code === null ? null : <span className="project-code">{project.code}</span>}{' '}
      <span className="project-zone">{project.timezone}</span>{' '}
      <ProjectTags t={t} project={project} />
    </LinkRow>
  )
}

function AccountBody({ t, account }: AccountSectionProps): ReactElement {
  if (account.status !== 'active') return <p className="card-note">{t('account_inactive')}</p>
  if (account.projects.length === 0) {
    return <p className="card-note">{t('account_projects_empty')}</p>
  }
  return (
    <RowList>
      {account.projects.map((project) => (
        <ProjectRow key={project.id} t={t} project={project} />
      ))}
    </RowList>
  )
}

/** One company account: name, the person's role, status when not active, its projects. */
export const AccountSection = memo(function AccountSection({
  t,
  account,
  main = false,
}: AccountSectionProps): ReactElement {
  const status = ACCOUNT_STATUS[account.status]
  const headingId = `account-${account.id}`
  return (
    <SectionCard
      header="strip"
      data-account={account.id}
      headingId={headingId}
      title={account.name}
      aside={
        <>
          {account.role === null ? null : (
            <span className="role-label">{t(ROLE_KEY[account.role])}</span>
          )}
          {account.status === 'active' ? null : (
            <StatusTag tone={status.tone}>{t(status.key)}</StatusTag>
          )}
        </>
      }
      action={
        <span className="account-actions">
          {account.role === 'owner' ? (
            <LinkButton kind="secondary" href={accountPeoplePath(account.id)} icon={<PeopleIcon />}>
              {t('people_open')}
            </LinkButton>
          ) : null}
          {account.canCreateProject ? (
            <LinkButton
              kind={main ? 'primary' : 'secondary'}
              href={newProjectPath(account.id)}
              icon={<PlusIcon />}
            >
              {t('project_new')}
            </LinkButton>
          ) : null}
        </span>
      }
    >
      <AccountBody t={t} account={account} />
    </SectionCard>
  )
})
