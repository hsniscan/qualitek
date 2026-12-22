import type { AccountEventAction, InvitationState, PartyKind } from '../api/contract.ts'
import type { ErrorWording } from '../auth/FormAlert.tsx'
import type { MessageKey } from '../messages.ts'

// Which text each value of the people pages gets, as in projects/labels.ts.

/** Codes whose general text speaks about something else on the page of a project. */
export const PROJECT_PEOPLE_WORDING: ErrorWording = {
  project_archived: 'people_project_archived',
  not_found: 'project_not_found',
  conflict: 'install_conflict',
  state_changed: 'people_state_changed',
}
export const INVITE_WORDING: ErrorWording = {
  ...PROJECT_PEOPLE_WORDING,
  limit_reached: 'invite_form_limit_reached',
}
export const PARTY_WORDING: ErrorWording = {
  ...PROJECT_PEOPLE_WORDING,
  limit_reached: 'party_limit_reached',
}

export const PARTY_KIND_KEY: Readonly<Record<PartyKind, MessageKey>> = {
  main_contractor: 'party_kind_main_contractor',
  subcontractor: 'party_kind_subcontractor',
  client: 'party_kind_client',
  third_party: 'party_kind_third_party',
}

export const INVITATION_STATE_KEY: Readonly<Record<InvitationState, MessageKey>> = {
  open: 'people_invitation_state_open',
  accepted: 'people_invitation_state_accepted',
  revoked: 'people_invitation_state_revoked',
  expired: 'people_invitation_state_expired',
}

/** Sentences with {actor} and {person}. */
export const ACCOUNT_EVENT_KEY: Readonly<Record<AccountEventAction, MessageKey>> = {
  owner_added: 'account_event_owner_added',
  owner_removed: 'account_event_owner_removed',
  person_removed: 'account_event_person_removed',
  person_restored: 'account_event_person_restored',
}
