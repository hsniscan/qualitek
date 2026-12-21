import type { Account, ProjectSummary } from '../api/projects-client.ts'
import type { MessageKey } from '../messages.ts'
import type { Tone } from '../ui/parts.tsx'

// Which label and tone each role and status gets. Kept apart from the components so the list,
// the project page and later screens name things the same way.

export const ROLE_KEY: Readonly<Record<NonNullable<Account['role']>, MessageKey>> = {
  owner: 'account_role_owner',
  project_manager: 'account_role_project_manager',
  member: 'account_role_member',
}

export const ACCOUNT_STATUS: Readonly<
  Record<Account['status'], { readonly key: MessageKey; readonly tone: Tone }>
> = {
  active: { key: 'account_status_active', tone: 'ok' },
  suspended: { key: 'account_status_suspended', tone: 'pending' },
  closed: { key: 'account_status_closed', tone: 'neutral' },
}

export const PROJECT_STATUS: Readonly<
  Record<ProjectSummary['status'], { readonly key: MessageKey; readonly tone: Tone }>
> = {
  active: { key: 'project_status_active', tone: 'ok' },
  archived: { key: 'project_status_archived', tone: 'neutral' },
}
