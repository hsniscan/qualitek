import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react'
import type { InvitationsClient } from '../api/invitations-client.ts'
import { AlertBox, errorText } from '../auth/FormAlert.tsx'
import type { Locale, Translate } from '../messages.ts'
import { navigate, projectPath } from '../routing/routing.ts'
import { PageHeading } from '../ui/page-heading.tsx'
import { InvitationFacts } from './InvitationFacts.tsx'
import { useInviteLink, type InviteLink } from './invite-link.ts'
import { ACCEPT_WORDING } from './labels.ts'
import { NextStep, type InviteVisitor } from './NextStep.tsx'
import { SessionNotice } from './SessionNotice.tsx'
import { useInvitation, type InvitationView } from './use-invitation.ts'

export interface InvitePageProps {
  readonly t: Translate
  readonly locale: Locale
  readonly client: InvitationsClient
  readonly visitor: InviteVisitor
}

/**
 * The page behind an invitation link, with or without a session (decision 0013, section 6).
 * Nothing is accepted without pressing the button.
 */
export function InvitePage(props: InvitePageProps): ReactElement {
  const link = useInviteLink()
  const [first] = useState(link.opened)
  // Keyed by the opening: another link in the same tab starts from nothing.
  const invitation = (
    <Invitation key={link.opened} link={link} reopened={link.opened !== first} {...props} />
  )
  // A visitor already stands in the card of the sign-in pages.
  return props.visitor.kind === 'signedOut' ? (
    invitation
  ) : (
    <section className="card card-plain invite-card">{invitation}</section>
  )
}

/** Why the invitation cannot be shown or accepted as things are; null when nothing is wrong. */
function problemText(t: Translate, view: InvitationView): string | null {
  switch (view.kind) {
    case 'brokenLink':
      return t('invite_page_broken_link')
    case 'failed':
      return errorText(t, view.error, ACCEPT_WORDING)
    case 'closed':
      return t(view.reason)
    case 'mismatch':
      return t('error_invitation_email_mismatch')
    case 'open':
      return view.error === null ? null : errorText(t, view.error, ACCEPT_WORDING)
    case 'loading':
    case 'noLink':
    case 'member':
      return null
  }
}

function statusText(t: Translate, view: InvitationView): string | null {
  switch (view.kind) {
    case 'loading':
      return t('loading')
    // Not a fault: someone who has joined comes back here with the back button.
    case 'noLink':
      return t('invite_page_no_link')
    case 'open':
      return t('invite_page_intro')
    case 'member':
      return t('invite_page_already_member')
    default:
      return null
  }
}

interface InvitationProps extends InvitePageProps {
  readonly link: InviteLink
  /** The link was opened over this page: what was here, and had focus, is gone. */
  readonly reopened: boolean
}

function Invitation(props: InvitationProps): ReactElement {
  const { t, locale, client, visitor, link, reopened } = props
  const { view, accepting, retry, accept } = useInvitation(client, link)
  const alertRef = useRef<HTMLDivElement>(null)
  const statusRef = useRef<HTMLParagraphElement>(null)
  // The person did something here and what had focus may be gone: focus goes to what comes of it.
  const moveFocus = useRef(reopened)

  const focusMessage = useCallback((): void => {
    const alert = alertRef.current
    const target = alert?.textContent === '' ? statusRef.current : alert
    target?.focus()
  }, [])

  useEffect(() => {
    if (!moveFocus.current) return
    if (view.kind !== 'loading') moveFocus.current = false
    focusMessage()
  }, [view, focusMessage])

  const problem = problemText(t, view)
  const canRetry = view.kind === 'failed' || (view.kind === 'closed' && view.retry)
  return (
    <>
      <PageHeading>{t('invite_page_heading')}</PageHeading>
      {visitor.kind === 'signedOut' ? (
        <SessionNotice
          t={t}
          notice={visitor.notice}
          // The server that cannot be reached is said once, and one button asks for everything.
          saidBelow={view.kind === 'failed' && view.error.code === visitor.notice}
          retryBelow={canRetry || view.kind === 'loading'}
          onRecheck={visitor.onRecheck}
          onCleared={focusMessage}
        />
      ) : null}
      <AlertBox lines={problem === null ? [] : [problem]} alertRef={alertRef} />
      <p ref={statusRef} role="status" tabIndex={-1} className="invite-status">
        {statusText(t, view)}
      </p>
      {view.kind === 'open' || view.kind === 'mismatch' ? (
        <InvitationFacts t={t} locale={locale} invitation={view.invitation} />
      ) : null}
      <NextStep
        t={t}
        visitor={visitor}
        view={view}
        accepting={accepting}
        onRetry={() => {
          moveFocus.current = true
          retry()
          if (visitor.kind === 'signedOut') void visitor.onRecheck()
        }}
        onAccept={(onAccepted) => {
          moveFocus.current = true
          void accept({
            onAccepted,
            onOpenProject: (projectId) => {
              // In place of this page: the way back does not lead to a link that is used up.
              navigate(projectPath(projectId), { replace: true })
            },
          })
        }}
      />
    </>
  )
}
