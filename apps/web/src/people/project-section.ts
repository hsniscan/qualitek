import type { AuthUser } from '../api/auth-client.ts'
import type { Locale, Translate } from '../messages.ts'
import type { ProjectNames } from './names.ts'
import type { ProjectPeopleActions } from './use-project-people-actions.ts'
import type { ProjectPeopleData } from './use-project-people.ts'

/** What every section of a project's people page is given. */
export interface ProjectSectionProps {
  readonly t: Translate
  readonly locale: Locale
  readonly user: AuthUser
  readonly data: ProjectPeopleData
  readonly names: ProjectNames
  /** Archived, or waiting for its packages: only what narrows access can still be done. */
  readonly blocked: boolean
  readonly actions: ProjectPeopleActions
}
