import type { ClosedPreviewState, ErrorCode } from '../api/contract.ts'
import type { MessageKey } from '../messages.ts'

/**
 * Why an invitation cannot be accepted. An archived project may come back, so it reads like
 * "unavailable": the page keeps the key for both (decision 0013, section 6).
 */
export const PREVIEW_STATE_KEY: Readonly<Record<ClosedPreviewState, MessageKey>> = {
  expired: 'error_invitation_expired',
  revoked: 'error_invitation_revoked',
  used: 'error_invitation_used',
  unavailable: 'error_invitation_unavailable',
  project_archived: 'error_invitation_unavailable',
  not_found: 'invite_page_not_found',
}

/**
 * The same for the refusals of accepting: the wording to give errorText() or FormAlert. Every
 * refusal of its own is listed; what any request can answer keeps its general text.
 */
export const ACCEPT_WORDING = {
  invitation_expired: 'error_invitation_expired',
  invitation_revoked: 'error_invitation_revoked',
  invitation_used: 'error_invitation_used',
  invitation_unavailable: 'error_invitation_unavailable',
  invitation_outdated: 'error_invitation_outdated',
  invitation_email_mismatch: 'error_invitation_email_mismatch',
  project_archived: 'error_invitation_unavailable',
  not_found: 'invite_page_not_found',
  already_member: 'invite_page_already_member',
} as const satisfies Partial<Record<ErrorCode, MessageKey>>
