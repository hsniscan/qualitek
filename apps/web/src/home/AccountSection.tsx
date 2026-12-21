import { memo, type ReactElement } from 'react'
import type { Account, ProjectSummary } from '../api/projects-client.ts'
import type { Translate } from '../messages.ts'
import { ACCOUNT_STATUS, PROJECT_STATUS, ROLE_KEY } from '../projects/labels.ts'
import { followLink, newProjectPath, projectPath } from '../routing/routing.ts'
import { LinkButton, StatusTag } from '../ui/parts.tsx'

export interface AccountSectionProps {
  readonly t: Translate
  readonly account: Account
}

/** The project code, or a dash that screen readers hear as "no code". */
export function ProjectCode({
  t,
  code,
}: {
  readonly t: Translate
  readonly code: string | null
}): ReactElement {
  if (code !== null) return <span className="project-code">{code}</span>
  return (
    <span className="project-code muted">
      <span aria-hidden="true">{t('code_missing_mark')}</span>
      <span className="visually-hidden">{t('code_missing')}</span>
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
    <li className="project-row">
      <a
        className="project-name"
        href={projectPath(project.id)}
        title={project.name}
        onClick={followLink}
      >
        {project.name}
      </a>
      <ProjectCode t={t} code={project.code} />
      <span className="project-tags">
        {project.status === 'archived' ? (
          <StatusTag tone={PROJECT_STATUS.archived.tone}>
            {t(PROJECT_STATUS.archived.key)}
          </StatusTag>
        ) : null}
        {project.setupPending ? (
          <StatusTag tone="pending">{t('project_setup_pending')}</StatusTag>
        ) : null}
      </span>
    </li>
  )
}

function AccountBody({ t, account }: AccountSectionProps): ReactElement {
  if (account.status !== 'active') return <p className="muted">{t('account_inactive')}</p>
  if (account.projects.length === 0) return <p className="muted">{t('account_projects_empty')}</p>
  return (
    <ul className="project-list">
      {account.projects.map((project) => (
        <ProjectRow key={project.id} t={t} project={project} />
      ))}
    </ul>
  )
}

/** One company account: name, the person's role, status when not active, its projects. */
export const AccountSection = memo(function AccountSection({
  t,
  account,
}: AccountSectionProps): ReactElement {
  const headingId = `account-${account.id}`
  const status = ACCOUNT_STATUS[account.status]
  return (
    <section className="account-section" data-account={account.id} aria-labelledby={headingId}>
      <div className="section-header">
        <div className="section-title">
          <h2 id={headingId}>{account.name}</h2>
          {account.role === null ? null : (
            <span className="role-label">{t(ROLE_KEY[account.role])}</span>
          )}
          {account.status === 'active' ? null : (
            <StatusTag tone={status.tone}>{t(status.key)}</StatusTag>
          )}
        </div>
        {account.canCreateProject ? (
          <LinkButton kind="secondary" href={newProjectPath(account.id)}>
            {t('project_new')}
          </LinkButton>
        ) : null}
      </div>
      <AccountBody t={t} account={account} />
    </section>
  )
})
