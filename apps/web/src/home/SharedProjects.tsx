import { memo, type ReactElement } from 'react'
import type { Account, ProjectSummary } from '../api/projects-client.ts'
import type { Translate } from '../messages.ts'
import { ACCOUNT_STATUS } from '../projects/labels.ts'
import { shownProjects, splitArchived } from '../projects/project-lists.ts'
import { Collapsed } from '../ui/Collapsed.tsx'
import { StatusTag } from '../ui/parts.tsx'
import { ItemRow, RowList } from '../ui/rows.tsx'
import { ProjectRow } from './ProjectRow.tsx'

export interface SharedProjectsProps {
  readonly t: Translate
  readonly accounts: readonly Account[]
  /** Only what matches is here: every row is in sight, the archived ones too. */
  readonly searching?: boolean
}

interface SharedProject {
  readonly account: Account
  readonly project: ProjectSummary
}

const projectOf = ({ project }: SharedProject): ProjectSummary => project

/** An account without a project to open still says why. */
function SilentAccount({
  t,
  account,
}: {
  readonly t: Translate
  readonly account: Account
}): ReactElement {
  const active = account.status === 'active'
  const status = ACCOUNT_STATUS[account.status]
  return (
    <ItemRow
      name={account.name}
      detail={t(active ? 'selection_shared_none' : 'account_inactive')}
      aside={active ? undefined : <StatusTag tone={status.tone}>{t(status.key)}</StatusTag>}
    />
  )
}

/** The projects other company accounts opened, in one card; each names its account. */
export const SharedProjects = memo(function SharedProjects({
  t,
  accounts,
  searching = false,
}: SharedProjectsProps): ReactElement {
  const all = accounts.flatMap((account) =>
    shownProjects(account).map((project) => ({ account, project })),
  )
  const silent = accounts.filter((account) => shownProjects(account).length === 0)
  const split = splitArchived(all, projectOf)
  const { current, archived } = searching ? { current: all, archived: [] } : split
  const rows = (list: readonly SharedProject[]): readonly ReactElement[] =>
    list.map(({ account, project }) => (
      <ProjectRow key={project.id} t={t} project={project} detail={account.name} />
    ))
  return (
    <div className="card card-strip card-bare">
      {current.length + silent.length === 0 ? null : (
        <RowList>
          {rows(current)}
          {silent.map((account) => (
            <SilentAccount key={account.id} t={t} account={account} />
          ))}
        </RowList>
      )}
      {archived.length === 0 ? null : (
        <Collapsed title={t('selection_archived', { n: archived.length })}>
          <RowList>{rows(archived)}</RowList>
        </Collapsed>
      )}
    </div>
  )
})
