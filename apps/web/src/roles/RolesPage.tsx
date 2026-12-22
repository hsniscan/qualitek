import { useMemo, type ReactElement } from 'react'
import type { AuthUser } from '../api/auth-client.ts'
import type { ProjectsClient } from '../api/projects-client.ts'
import type { RolesClient } from '../api/roles-client.ts'
import { AlertBox, FormAlert } from '../auth/FormAlert.tsx'
import type { Translate } from '../messages.ts'
import { ActionButton, Announcement } from '../people/parts.tsx'
import { BackToProject } from '../people/ProjectPeoplePage.tsx'
import { BackLink } from '../projects/ProjectPage.tsx'
import { PlusIcon } from '../ui/icons.tsx'
import { LoadError, PageHeader, Placeholder } from '../ui/parts.tsx'
import { ROLES_WORDING } from './labels.ts'
import { arranged, roleNames } from './names.ts'
import { RolesView } from './RolesView.tsx'
import { useRoles } from './use-roles.ts'
import { NEW, PAGE_CLOSED, useRolesPage, WAITING } from './use-roles-page.ts'

export interface RolesPageProps {
  readonly t: Translate
  /** The person signed in; their locale is the interface language. */
  readonly user: AuthUser
  readonly client: RolesClient
  /** For the project's name and time zone, which the roles do not carry. */
  readonly projects: ProjectsClient
  readonly projectId: string
}

/**
 * The roles of one project (decision 0014, sections 12, 13 and 15). What may be changed and why not
 * comes with the answer; the page only closes the boxes (rule 6).
 */
export function RolesPage(props: RolesPageProps): ReactElement {
  const { t, user, client, projects, projectId } = props
  const store = useRoles(client, projects, projectId)
  const { loaded, retry } = store
  const page = useRolesPage(t, user.locale, client, projectId, store)
  const missing = loaded.kind === 'error' && loaded.error.code === 'not_found'
  const data = loaded.kind === 'ready' ? loaded.data : null
  const shown = useMemo(() => {
    if (data === null) return null
    const names = roleNames(data.roles, t, user.locale)
    return { names, data: { ...data, roles: arranged(data.roles, names, user.locale) } }
  }, [data, t, user.locale])
  const roles = shown?.data.roles

  let body: ReactElement
  if (loaded.kind === 'loading') body = <Placeholder t={t} className="list-placeholder" />
  else if (shown !== null) body = <RolesView t={t} user={user} {...shown} page={page} />
  else if (loaded.kind === 'error' && !missing) {
    const { error } = loaded
    // Asking again cannot help somebody who may not see the roles, or a project without any.
    body =
      error.code === 'forbidden' || error.code === 'setup_pending' ? (
        <FormAlert t={t} error={error} wording={ROLES_WORDING} />
      ) : (
        <LoadError t={t} error={error} onRetry={retry} />
      )
  } else body = <AlertBox lines={[t('project_not_found')]} />

  const canBegin = roles?.canManage === true && page.place !== NEW
  const waits = canBegin && page.draft !== null
  return (
    <>
      {missing ? <BackLink t={t} top /> : <BackToProject t={t} projectId={projectId} />}
      <PageHeader
        title={t('roles_heading')}
        action={
          canBegin ? (
            <ActionButton
              kind="secondary"
              icon={<PlusIcon />}
              closedBy={roles.projectStatus === 'archived' ? PAGE_CLOSED : waits ? WAITING : null}
              onPress={() => {
                page.begin(null)
              }}
            >
              {t('roles_new')}
            </ActionButton>
          ) : null
        }
      />
      {missing ? null : (
        <p className="people-of">{loaded.kind === 'ready' ? loaded.data.project.name : null}</p>
      )}
      {waits ? (
        <p id={WAITING} className="role-hint">
          {t('roles_new_waiting')}
        </p>
      ) : null}
      <Announcement said={page.voice.said} />
      {body}
    </>
  )
}
