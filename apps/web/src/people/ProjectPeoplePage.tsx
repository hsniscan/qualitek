import type { ReactElement } from 'react'
import type { AuthUser } from '../api/auth-client.ts'
import type { ProjectPeopleClient } from '../api/project-people-client.ts'
import type { ProjectsClient } from '../api/projects-client.ts'
import { FormAlert } from '../auth/FormAlert.tsx'
import type { Translate } from '../messages.ts'
import { BackLink } from '../projects/ProjectPage.tsx'
import { followLink, projectPath } from '../routing/routing.ts'
import { documentTitle, useDocumentTitle } from '../ui/document-title.ts'
import { ChevronLeftIcon, PlusIcon } from '../ui/icons.tsx'
import { LoadError, PageHeader, Placeholder } from '../ui/parts.tsx'
import { openerId, PAGE_BLOCKED } from './editor.ts'
import { ActionButton, Announcement } from './parts.tsx'
import { blockedKey, ProjectPeopleView, shownLink } from './ProjectPeopleView.tsx'
import { useProjectPeopleActions } from './use-project-people-actions.ts'
import { useProjectPeople } from './use-project-people.ts'

export interface ProjectPeoplePageProps {
  readonly t: Translate
  /** The person signed in; their locale is the interface language. */
  readonly user: AuthUser
  readonly client: ProjectPeopleClient
  /** For the project's name and status, which the people answer does not carry. */
  readonly projects: ProjectsClient
  readonly projectId: string
}

function BackToProject({
  t,
  projectId,
}: {
  readonly t: Translate
  readonly projectId: string
}): ReactElement {
  return (
    <p className="back-link back-link-top">
      <a href={projectPath(projectId)} onClick={followLink}>
        <ChevronLeftIcon />
        {t('people_back_to_project')}
      </a>
    </p>
  )
}

/**
 * Members, invitations and parties of one project (decision 0013, section 13). Who may do what
 * comes with the answer; the page only closes the buttons (rule 6).
 */
export function ProjectPeoplePage(props: ProjectPeoplePageProps): ReactElement {
  const { t, user, client, projects, projectId } = props
  const store = useProjectPeople(client, projects, projectId)
  const { loaded, retry } = store
  const actions = useProjectPeopleActions(t, client, projectId, store)
  const missing = loaded.kind === 'error' && loaded.error.code === 'not_found'
  useDocumentTitle(missing ? documentTitle(t, t('project_not_found')) : null)

  let body: ReactElement | null = null
  if (loaded.kind === 'loading') body = <Placeholder t={t} className="list-placeholder" />
  else if (loaded.kind === 'ready') {
    body = <ProjectPeopleView t={t} user={user} data={loaded.data} actions={actions} />
  } else if (loaded.error.code === 'forbidden') {
    // Asking again cannot help someone who may not see the people of this project.
    body = <FormAlert t={t} error={loaded.error} />
  } else if (!missing) body = <LoadError t={t} error={loaded.error} onRetry={retry} />

  // The heading keeps its place in every state, and with it the focus.
  return (
    <>
      {missing ? <BackLink t={t} top /> : <BackToProject t={t} projectId={projectId} />}
      <PageHeader
        title={t(missing ? 'project_not_found' : 'project_people_heading')}
        action={
          loaded.kind === 'ready' && actions.editor !== 'invite' ? (
            <ActionButton
              // One blue button at a time: the link that has to be copied comes first.
              kind={shownLink(loaded.data, actions) === null ? 'primary' : 'secondary'}
              id={openerId('invite')}
              icon={<PlusIcon />}
              closedBy={blockedKey(loaded.data.project) === null ? null : PAGE_BLOCKED}
              onPress={() => {
                actions.open('invite')
              }}
            >
              {t('invite_form_open')}
            </ActionButton>
          ) : null
        }
      />
      {/* There before the name is, so that nothing moves when it arrives. */}
      {missing ? null : (
        <p className="people-of">{loaded.kind === 'ready' ? loaded.data.project.name : null}</p>
      )}
      <Announcement said={actions.voice.said} />
      {body}
    </>
  )
}
