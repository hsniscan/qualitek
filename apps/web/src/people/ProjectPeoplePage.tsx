import type { ReactElement } from 'react'
import type { AuthUser } from '../api/auth-client.ts'
import type { ProjectPeopleClient } from '../api/project-people-client.ts'
import type { ProjectsClient } from '../api/projects-client.ts'
import type { Translate } from '../messages.ts'
import { PageHeader } from '../ui/parts.tsx'

export interface ProjectPeoplePageProps {
  readonly t: Translate
  /** The person signed in; their locale is the interface language. */
  readonly user: AuthUser
  readonly client: ProjectPeopleClient
  /** For the project's name and status, which the people answer does not carry. */
  readonly projects: ProjectsClient
  readonly projectId: string
}

/**
 * Members, invitations and parties of one project (decision 0013, section 13). The screen comes
 * with 3d-4a; nothing links here until then.
 */
export function ProjectPeoplePage({ t }: ProjectPeoplePageProps): ReactElement {
  return (
    <>
      <PageHeader title={t('project_people_heading')} />
      <p className="muted">{t('page_being_prepared')}</p>
    </>
  )
}
