import type { PartyScope } from '../api/role-parts.ts'
import type { ProjectRoles } from '../api/roles-client.ts'
import type { ErrorWording } from '../auth/FormAlert.tsx'
import type { MessageKey } from '../messages.ts'
import { PARTY_KIND_KEY } from '../people/labels.ts'
import type { PartyKindOfRole } from './grants.ts'

// Which text each value of the "Roles" page gets, as in people/labels.ts.

/** Codes whose general text speaks about something else on this page. */
export const ROLES_WORDING: ErrorWording = {
  project_archived: 'roles_project_archived',
  not_found: 'project_not_found',
  conflict: 'install_conflict',
  state_changed: 'roles_state_changed',
  definition_changed: 'roles_definition_changed',
  not_latest: 'roles_not_latest',
  forbidden: 'roles_forbidden',
  party_required: 'roles_party_required',
  party_mismatch: 'roles_party_mismatch',
  person_removed: 'roles_person_removed',
}

export const SCOPES = ['all', 'own', 'assigned'] as const satisfies readonly PartyScope[]
export const SCOPE_KEY: Readonly<Record<PartyScope, MessageKey>> = {
  all: 'roles_scope_all',
  own: 'roles_scope_own',
  assigned: 'roles_scope_assigned',
}
export const SCOPE_HINT_KEY: Readonly<Record<PartyScope, MessageKey>> = {
  all: 'roles_scope_all_hint',
  own: 'roles_scope_own_hint',
  assigned: 'roles_scope_assigned_hint',
}

export const ROLE_PARTY_KEY: Readonly<Record<PartyKindOfRole, MessageKey>> = {
  ...PARTY_KIND_KEY,
  any: 'roles_fact_party_any',
}

export type LastChange = NonNullable<ProjectRoles['lastChange']>
export const LAST_CHANGE_KEY: Readonly<Record<LastChange['action'], MessageKey>> = {
  create: 'roles_last_create',
  copy: 'roles_last_copy',
  rename: 'roles_last_rename',
  grants: 'roles_last_grants',
  remove: 'roles_last_remove',
  revert: 'roles_last_revert',
}
