import { useEffect, useRef, useState, type ReactElement } from 'react'
import type { AuthUser } from '../api/auth-client.ts'
import type { ApiError, ErrorCode } from '../api/contract.ts'
import type { InvitationDetails } from '../api/invitations-client.ts'
import { FormAlert } from '../auth/FormAlert.tsx'
import type { SignOutAnswer } from '../session/use-signing-out.tsx'
import type { Translate } from '../messages.ts'
import { PATHS, projectPath, withNext } from '../routing/routing.ts'
import { LinkButton } from '../ui/parts.tsx'
import type { InvitationView } from './use-invitation.ts'
import { WaitForInvitation } from './WaitForInvitation.tsx'

// What the person can do about the invitation: the buttons under it, for every state of it.

/** Who is looking at the invitation. App shows the page in the matching frame. */
export type InviteVisitor =
  | {
      readonly kind: 'signedOut'
      readonly registrationEnabled: boolean
      /** Why there is no session: it ended, or the server cannot be reached. */
      readonly notice: ErrorCode | null
      /** Asks for the session again when it could not be read. */
      readonly onRecheck: () => Promise<void>
    }
  | {
      readonly kind: 'signedIn'
      readonly user: AuthUser
      /** The page stays here after signing out, for the right person to sign in. */
      readonly onSignOut: () => Promise<SignOutAnswer>
      /** The project list is out of date: there is a new project in it. */
      readonly onAccepted: () => void
    }

interface NextStepProps {
  readonly t: Translate
  readonly visitor: InviteVisitor
  readonly view: InvitationView
  readonly accepting: boolean
  readonly onRetry: () => void
  readonly onAccept: (onAccepted: () => void) => void
}

/** What the person can do now. Every state has one: no dead ends. */
export function NextStep(props: NextStepProps): ReactElement | null {
  const { t, visitor, view, accepting, onRetry, onAccept } = props
  switch (view.kind) {
    case 'loading':
      return null
    case 'open':
      return visitor.kind === 'signedOut' ? (
        <SignInChoice t={t} registrationEnabled={visitor.registrationEnabled} />
      ) : (
        <>
          <p>{t('invite_page_signed_in_as', { email: visitor.user.email })}</p>
          <div className="invite-actions">
            <button
              type="button"
              className="button-primary"
              disabled={accepting}
              onClick={() => {
                onAccept(visitor.onAccepted)
              }}
            >
              {t(accepting ? 'invite_page_accept_pending' : 'invite_page_accept')}
            </button>
          </div>
        </>
      )
    case 'mismatch':
      return visitor.kind === 'signedOut' ? null : (
        <OtherAccount t={t} invitation={view.invitation} onSignOut={visitor.onSignOut} />
      )
    case 'member':
      return (
        <div className="invite-actions">
          {view.projectId === null ? (
            <LinkButton kind="primary" href={PATHS.home}>
              {t('back_to_projects')}
            </LinkButton>
          ) : (
            <LinkButton kind="primary" href={projectPath(view.projectId)}>
              {t('invite_page_open_project')}
            </LinkButton>
          )}
        </div>
      )
    case 'failed':
      return <WayOn t={t} visitor={visitor} onRetry={onRetry} />
    case 'closed':
      return <WayOn t={t} visitor={visitor} onRetry={view.retry ? onRetry : null} />
    case 'noLink':
    case 'brokenLink':
      return (
        <>
          <WaitForInvitation
            t={t}
            email={visitor.kind === 'signedOut' ? null : visitor.user.email}
          />
          <WayOn t={t} visitor={visitor} onRetry={null} />
        </>
      )
  }
}

/** Both come back here; the key waits in this tab. */
function SignInChoice({
  t,
  registrationEnabled,
}: {
  readonly t: Translate
  readonly registrationEnabled: boolean
}): ReactElement {
  return (
    <>
      <p>
        {t(registrationEnabled ? 'invite_page_sign_in_hint' : 'invite_page_registration_disabled')}
      </p>
      <div className="invite-actions">
        <LinkButton kind="primary" href={withNext(PATHS.login, PATHS.invite)}>
          {t('login_heading')}
        </LinkButton>
        {registrationEnabled ? (
          <LinkButton kind="secondary" href={withNext(PATHS.register, PATHS.invite)}>
            {t('register_heading')}
          </LinkButton>
        ) : null}
      </div>
    </>
  )
}

/** Signing out keeps the key: the right person signs in and goes on. */
function OtherAccount({
  t,
  invitation,
  onSignOut,
}: {
  readonly t: Translate
  readonly invitation: InvitationDetails
  readonly onSignOut: () => Promise<SignOutAnswer>
}): ReactElement {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const alertRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (error !== null) alertRef.current?.focus()
  }, [error])

  const signOut = async (): Promise<void> => {
    setPending(true)
    setError(null)
    // When it goes through, this page goes with the session.
    const failure = await onSignOut()
    if (failure === null) return
    if (failure !== 'stayed') setError(failure)
    setPending(false)
  }

  return (
    <>
      <p>{t('invite_page_mismatch_hint', { email: invitation.maskedEmail })}</p>
      <FormAlert t={t} error={error} alertRef={alertRef} />
      <div className="invite-actions">
        <button
          type="button"
          className="button-primary"
          disabled={pending}
          onClick={() => {
            void signOut()
          }}
        >
          {t(pending ? 'sign_out_pending' : 'sign_out')}
        </button>
      </div>
    </>
  )
}

/** Trying again where that may help, and the way to the rest of the program. */
function WayOn({
  t,
  visitor,
  onRetry,
}: {
  readonly t: Translate
  readonly visitor: InviteVisitor
  readonly onRetry: (() => void) | null
}): ReactElement {
  const signedOut = visitor.kind === 'signedOut'
  return (
    <div className="invite-actions">
      {onRetry === null ? null : (
        <button type="button" className="button-primary" onClick={onRetry}>
          {t('retry')}
        </button>
      )}
      <LinkButton kind="secondary" href={signedOut ? PATHS.login : PATHS.home}>
        {t(signedOut ? 'login_heading' : 'back_to_projects')}
      </LinkButton>
    </div>
  )
}
