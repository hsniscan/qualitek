import { useRef, type ReactElement } from 'react'
import type { Invitation } from '../api/project-people-client.ts'
import type { Translate } from '../messages.ts'
import { Collapsed } from '../ui/Collapsed.tsx'
import { StatusTag, type Tone } from '../ui/parts.tsx'
import { RowList } from '../ui/rows.tsx'
import { SectionCard } from '../ui/SectionCard.tsx'
import { daysLeft } from './choice.ts'
import { INVITATIONS_HEADING, PAGE_BLOCKED } from './editor.ts'
import { INVITATION_STATE_KEY } from './labels.ts'
import { ActionButton, Count, idList, PersonRow } from './parts.tsx'
import type { ProjectSectionProps } from './project-section.ts'

const TONE: Readonly<Record<Invitation['state'], Tone>> = {
  open: 'pending',
  expired: 'error',
  accepted: 'ok',
  revoked: 'neutral',
}

/** Not accepted and not withdrawn, also when its time is over: it can still be renewed. */
const isOpen = ({ state }: Invitation): boolean => state === 'open' || state === 'expired'

function stateText(t: Translate, invitation: Invitation, readAt: number): string {
  if (invitation.state !== 'open') return t(INVITATION_STATE_KEY[invitation.state])
  const days = daysLeft(invitation.expiresAt, readAt)
  return t(days === 1 ? 'people_invitation_days_left_one' : 'people_invitation_days_left_other', {
    days,
  })
}

/** Invitations still waiting for someone, then those of the last 30 days behind a heading. */
export function InvitationsSection(props: ProjectSectionProps): ReactElement {
  const { t, data } = props
  const { invitations } = data.people
  const headingRef = useRef<HTMLHeadingElement>(null)
  const open = invitations.filter(isOpen)
  const closed = invitations.filter((invitation) => !isOpen(invitation))
  return (
    <SectionCard
      header="strip"
      headingId={INVITATIONS_HEADING}
      headingRef={headingRef}
      title={t('people_invitations_heading')}
      aside={<Count of={open} />}
    >
      {open.length === 0 ? (
        <p className="card-note">{t('people_invitations_empty')}</p>
      ) : (
        <Rows {...props} invitations={open} />
      )}
      {closed.length === 0 ? null : (
        <Collapsed title={t('people_invitations_closed_heading', { n: closed.length })}>
          <Rows {...props} invitations={closed} />
        </Collapsed>
      )}
    </SectionCard>
  )
}

function Rows({
  invitations,
  ...props
}: ProjectSectionProps & { readonly invitations: readonly Invitation[] }): ReactElement {
  return (
    <RowList>
      {invitations.map((invitation) => (
        <InvitationRow key={invitation.id} {...props} invitation={invitation} />
      ))}
    </RowList>
  )
}

function InvitationRow(
  props: ProjectSectionProps & { readonly invitation: Invitation },
): ReactElement {
  const { t, data, names, invitation } = props
  const { id, email, canChange } = invitation
  const nameId = `invitation-${id}-name`
  // One whose address is hidden is over for everyone: no buttons, and no reason to give.
  const changeable = isOpen(invitation) && email !== null
  const note =
    changeable && !canChange
      ? { id: `invitation-${id}-note`, text: t('error_role_not_allowed') }
      : null
  return (
    <PersonRow
      nameId={nameId}
      name={email ?? t('people_invitation_email_hidden')}
      tags={
        <StatusTag tone={TONE[invitation.state]}>{stateText(t, invitation, data.readAt)}</StatusTag>
      }
      facts={
        <>
          <span className="person-roles">{names.roles(invitation.roleKeys)}</span>{' '}
          <span>{names.party(invitation.partyId)}</span>
        </>
      }
      actions={changeable ? <InvitationButtons {...props} noteId={note?.id ?? null} /> : undefined}
      note={note}
    />
  )
}

function InvitationButtons({
  t,
  blocked,
  actions,
  invitation,
  noteId,
}: ProjectSectionProps & {
  readonly invitation: Invitation
  /** Why this person may not change it; null when they may. */
  readonly noteId: string | null
}): ReactElement {
  const nameId = `invitation-${invitation.id}-name`
  const renewing = actions.renewing === invitation.id
  return (
    <>
      <ActionButton
        kind="quiet"
        about={nameId}
        closedBy={idList(noteId, blocked ? PAGE_BLOCKED : null)}
        pending={renewing}
        onPress={() => {
          actions.renew(invitation)
        }}
      >
        {t(renewing ? 'invite_form_pending' : 'people_invitation_renew')}
      </ActionButton>
      <ActionButton
        kind="quiet"
        about={nameId}
        closedBy={noteId}
        onPress={() => {
          actions.ask({ kind: 'revoke', invitation })
        }}
      >
        {t('people_invitation_revoke')}
      </ActionButton>
    </>
  )
}
