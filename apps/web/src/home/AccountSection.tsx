import { memo, useRef, type ReactElement } from 'react'
import type { Account, ProjectSummary } from '../api/projects-client.ts'
import type { Translate } from '../messages.ts'
import { ACCOUNT_STATUS } from '../projects/labels.ts'
import { shownProjects, splitArchived } from '../projects/project-lists.ts'
import { accountHeadingId } from '../projects/use-account-closing.ts'
import { accountPath, newProjectPath } from '../routing/routing.ts'
import { Collapsed } from '../ui/Collapsed.tsx'
import { BuildingIcon, PlusIcon } from '../ui/icons.tsx'
import { LinkButton, StatusTag } from '../ui/parts.tsx'
import { RowList } from '../ui/rows.tsx'
import { SectionCard } from '../ui/SectionCard.tsx'
import type { DemoOpening } from '../projects/use-demo.ts'
import { DemoOffer } from './DemoOffer.tsx'
import { ProjectRow } from './ProjectRow.tsx'

export interface AccountSectionProps {
  readonly t: Translate
  readonly account: Account
  /** Its "new project" button is the main one on the page. */
  readonly main?: boolean
  /** Only what matches is here: every row is in sight, the archived ones too. */
  readonly searching?: boolean
  readonly demo: DemoOpening
}

const itself = (project: ProjectSummary): ProjectSummary => project

function AccountBody({ t, account, searching = false, demo }: AccountSectionProps): ReactElement {
  if (account.status !== 'active') return <p className="card-note">{t('account_inactive')}</p>
  const projects = shownProjects(account)
  if (projects.length === 0) return <p className="card-note">{t('account_projects_empty')}</p>
  const onAgain = ({ id }: ProjectSummary): void => {
    demo.open(account.id, id)
  }
  const rows = (list: readonly ProjectSummary[]): ReactElement => (
    <RowList>
      {list.map((project) => (
        <ProjectRow
          key={project.id}
          t={t}
          project={project}
          detail={project.code}
          onAgain={onAgain}
        />
      ))}
    </RowList>
  )
  if (searching) return rows(projects)
  const { current, archived } = splitArchived(projects, itself)
  return (
    <>
      {current.length === 0 ? null : rows(current)}
      {archived.length === 0 ? null : (
        <Collapsed level={4} title={t('selection_archived', { n: archived.length })}>
          {rows(archived)}
        </Collapsed>
      )}
    </>
  )
}

/** One company account of the person: the way to its page, a new project, its projects. */
export const AccountSection = memo(function AccountSection(
  props: AccountSectionProps,
): ReactElement {
  const { t, account, main = false, searching = false, demo } = props
  const isOpening = demo.pendingIn === account.id
  const status = ACCOUNT_STATUS[account.status]
  // Takes the focus when the account has been opened again.
  const heading = useRef<HTMLHeadingElement>(null)
  return (
    <SectionCard
      header="strip"
      level={3}
      className="account-card"
      data-account={account.id}
      headingId={accountHeadingId(account.id)}
      headingRef={heading}
      title={account.name}
      aside={
        <>
          <span className="role-label">{t('account_role_owner')}</span>
          {account.status === 'active' ? null : (
            <StatusTag tone={status.tone}>{t(status.key)}</StatusTag>
          )}
        </>
      }
      action={
        <span className="account-actions">
          <LinkButton kind="secondary" href={accountPath(account.id)} icon={<BuildingIcon />}>
            {t('company_account_label')}
          </LinkButton>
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
      <AccountBody {...props} />
      {account.canOpenDemo && !searching ? (
        <DemoOffer
          t={t}
          accountId={account.id}
          pending={isOpening}
          onOpen={() => {
            demo.open(account.id)
          }}
        />
      ) : null}
    </SectionCard>
  )
})
