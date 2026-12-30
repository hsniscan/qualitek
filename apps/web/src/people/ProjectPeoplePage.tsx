import { useEffect, useMemo, useRef, type ReactElement } from 'react'
import type { AuthUser } from '../api/auth-client.ts'
import type { ProjectPeopleClient } from '../api/project-people-client.ts'
import type { ProjectView } from '../api/projects-client.ts'
import { AlertBox, FormAlert } from '../auth/FormAlert.tsx'
import type { Translate } from '../messages.ts'
import { navigate, projectPeoplePath } from '../routing/routing.ts'
import { PlusIcon } from '../ui/icons.tsx'
import { LoadError, PageHeader, Placeholder } from '../ui/parts.tsx'
import { openerId, PAGE_BLOCKED } from './editor.ts'
import { ActionButton, Announcement } from './parts.tsx'
import { blockedKey, ProjectPeopleView, shownLink } from './ProjectPeopleView.tsx'
import { useProjectPeopleActions, type ProjectPeopleActions } from './use-project-people-actions.ts'
import { useProjectPeople, type ProjectPeopleData } from './use-project-people.ts'

export interface ProjectPeoplePageProps {
  readonly t: Translate
  /** The person signed in; their locale is the interface language. */
  readonly user: AuthUser
  readonly client: ProjectPeopleClient
  readonly projectId: string
  /** From the record of the project; null while that is being read, beside the people. */
  readonly project: ProjectView['project'] | null
  /** Reads the record of the project again, after something was done here. */
  readonly renewProject: () => void
  /** The address asks for the invitation form. */
  readonly inviting: boolean
}

/**
 * The address with the form is one page with the address without (decision 0017, section 2): the form
 * opens once somebody can be invited, and when it is gone, sent or given up, the address follows. In
 * place of the old one, so that the back button leads to where the person came from. A project that
 * was archived meanwhile takes the form away: nothing in it could be sent, and the page says why.
 */
function useInvitingAddress(
  { inviting, projectId }: Pick<ProjectPeoplePageProps, 'inviting' | 'projectId'>,
  project: ProjectView['project'] | null,
  { editor, open, close }: Pick<ProjectPeopleActions, 'editor' | 'open' | 'close'>,
): void {
  const blocked = project !== null && (project.isDemo || blockedKey(project) !== null)
  const due = inviting && project !== null && !blocked
  useEffect(() => {
    if (due) open('invite')
  }, [due, open])

  const isOpen = editor === 'invite'
  const over = isOpen && blocked
  useEffect(() => {
    if (over) close('invite')
    // `close` is another function at every render; it matters only when the form is over.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over])
  const wasOpen = useRef(false)
  useEffect(() => {
    if (inviting && wasOpen.current && !isOpen) {
      navigate(projectPeoplePath(projectId), { replace: true })
    }
    wasOpen.current = isOpen
  }, [inviting, isOpen, projectId])
}

/**
 * Members, invitations and parties of one project (decision 0013, section 13). Who may do what
 * comes with the answer; the page only closes the buttons (rule 6).
 */
export function ProjectPeoplePage(props: ProjectPeoplePageProps): ReactElement {
  const { t, user, client, projectId, project, renewProject } = props
  const store = useProjectPeople(client, projectId, renewProject)
  const { loaded, retry } = store
  const actions = useProjectPeopleActions(t, client, projectId, store)
  const read = loaded.kind === 'ready' ? loaded.data : null
  const data = useMemo<ProjectPeopleData | null>(
    () => (read === null || project === null ? null : { ...read, project }),
    [read, project],
  )

  useInvitingAddress(props, data?.project ?? null, actions)

  let body: ReactElement
  if (data !== null) {
    body = <ProjectPeopleView t={t} user={user} data={data} actions={actions} />
  } else if (loaded.kind !== 'error') {
    body = <Placeholder t={t} className="list-placeholder" />
  } else if (loaded.error.code === 'forbidden') {
    // Asking again cannot help someone who may not see the people of this project.
    body = <FormAlert t={t} error={loaded.error} />
  } else if (loaded.error.code === 'not_found') {
    body = <AlertBox lines={[t('project_not_found')]} />
  } else body = <LoadError t={t} error={loaded.error} onRetry={retry} />

  // The heading keeps its place in every state, and with it the focus.
  return (
    <>
      <PageHeader
        title={t('project_people_heading')}
        action={
          data !== null && !data.project.isDemo && actions.editor !== 'invite' ? (
            <ActionButton
              // One blue button at a time: the link that has to be copied comes first.
              kind={shownLink(data, actions) === null ? 'primary' : 'secondary'}
              id={openerId('invite')}
              icon={<PlusIcon />}
              closedBy={blockedKey(data.project) === null ? null : PAGE_BLOCKED}
              onPress={() => {
                actions.open('invite')
              }}
            >
              {t('invite_form_open')}
            </ActionButton>
          ) : null
        }
      />
      {project?.isDemo === true ? <p className="people-blocked">{t('demo_not_invited')}</p> : null}
      <Announcement said={actions.voice.said} />
      {body}
    </>
  )
}
