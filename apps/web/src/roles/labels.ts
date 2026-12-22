import type { ErrorWording } from '../auth/FormAlert.tsx'

// Which text a refusal gets where the roles are changed, as in people/labels.ts.

/** Codes whose general text speaks about something else on this page. */
export const ROLES_WORDING: ErrorWording = {
  project_archived: 'roles_project_archived',
  not_found: 'project_not_found',
  conflict: 'install_conflict',
  state_changed: 'roles_state_changed',
  party_required: 'roles_party_required',
  party_mismatch: 'roles_party_mismatch',
  person_removed: 'roles_person_removed',
}
