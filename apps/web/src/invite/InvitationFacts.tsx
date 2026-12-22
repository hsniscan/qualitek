import type { ReactElement } from 'react'
import type { InvitationDetails } from '../api/invitations-client.ts'
import type { Locale, MessageKey, Translate } from '../messages.ts'
import { formatDay, labelText } from '../ui/show.ts'

export interface InvitationFactsProps {
  readonly t: Translate
  readonly locale: Locale
  readonly invitation: InvitationDetails
}

/** Who invites, to what, as what, and until when: read before accepting. */
export function InvitationFacts({ t, locale, invitation }: InvitationFactsProps): ReactElement {
  const roles = invitation.roleLabels
    .map((label) => labelText(label, locale, ''))
    .filter((role) => role !== '')
    .join(t('list_separator'))
  const facts: readonly (readonly [MessageKey, string])[] = [
    ['project_label', invitation.projectName],
    ['company_account_label', invitation.accountName],
    ['role_label', roles === '' ? t('not_specified') : roles],
    ['party_label', invitation.partyName],
    ['invite_page_email_label', invitation.maskedEmail],
    // In the project's own zone: the person who invited reads the same day.
    ['invite_page_expires_label', formatDay(invitation.expiresAt, locale, invitation.timezone)],
  ]
  return (
    <dl className="invite-facts">
      {facts.map(([term, value]) => (
        <div key={term}>
          <dt>{t(term)}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}
