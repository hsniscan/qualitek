import type { ReactElement } from 'react'
import type { DeletedProject } from '../api/projects-client.ts'
import { FormAlert } from '../auth/FormAlert.tsx'
import type { Locale, Translate } from '../messages.ts'
import { ActionButton, Announcement } from '../people/parts.tsx'
import { ItemRow, RowList } from '../ui/rows.tsx'
import { formatDay, formatMoment } from '../ui/show.ts'
import { TRASH_WORDING, type ProjectTrash } from './use-project-trash.ts'

/** What was done, or why not. Apart from the list, which goes away with its last row. */
export function TrashMessages({
  t,
  trash,
}: {
  readonly t: Translate
  readonly trash: ProjectTrash
}): ReactElement {
  const { voice, action } = trash
  return (
    <>
      <Announcement said={voice.said} />
      <FormAlert t={t} error={action.error} alertRef={action.alertRef} wording={TRASH_WORDING} />
    </>
  )
}

export interface DeletedProjectsProps {
  readonly t: Translate
  readonly locale: Locale
  readonly projects: readonly DeletedProject[]
  /** On the page of one company account its name need not be on every row. */
  readonly withAccount: boolean
  readonly trash: ProjectTrash
}

/**
 * Deleted projects, until they are gone for good (decision 0026, section 3). An owner can open them
 * again; whoever worked in one reads what became of it. Nothing here leads into the project.
 */
export function DeletedProjects(props: DeletedProjectsProps): ReactElement {
  const { t, projects } = props
  return (
    <>
      <RowList className="deleted-projects">
        {projects.map((project) => (
          <Row key={project.id} {...props} project={project} />
        ))}
      </RowList>
      {projects.some(({ canRestore }) => canRestore) ? (
        <p className="card-note">{t('deleted_projects_note')}</p>
      ) : null}
    </>
  )
}

function Row({
  t,
  locale,
  withAccount,
  trash,
  project,
}: DeletedProjectsProps & { readonly project: DeletedProject }): ReactElement {
  const { id, name, code, accountName, timezone, restoreUntil, canRestore } = project
  const nameId = `deleted-${id}-name`
  return (
    <ItemRow
      name={
        <>
          <span id={nameId}>{name}</span>{' '}
          {code === null ? null : <span className="project-detail">{code}</span>}
        </>
      }
      detail={
        <>
          {withAccount ? <span className="deleted-account">{accountName}</span> : null}{' '}
          <span>
            {canRestore
              ? t('deleted_project_until', { when: formatMoment(restoreUntil, locale, timezone) })
              : t('deleted_project_by_owner', { day: formatDay(restoreUntil, locale, timezone) })}
          </span>
        </>
      }
      aside={
        canRestore ? (
          <ActionButton
            kind="secondary"
            about={nameId}
            pending={trash.action.pending}
            onPress={() => {
              trash.restore(project)
            }}
          >
            {t('project_restore')}
          </ActionButton>
        ) : null
      }
    />
  )
}
