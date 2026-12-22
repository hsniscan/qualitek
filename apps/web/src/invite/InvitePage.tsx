import type { ReactElement } from 'react'
import type { AuthUser } from '../api/auth-client.ts'
import type { ApiError, ErrorCode } from '../api/contract.ts'
import type { InvitationsClient } from '../api/invitations-client.ts'
import { FormAlert, noticeError } from '../auth/FormAlert.tsx'
import type { Locale, Translate } from '../messages.ts'
import { PageHeading } from '../ui/page-heading.tsx'

/** Who is looking at the invitation. App shows the page in the matching frame. */
export type InviteVisitor =
  | {
      readonly kind: 'signedOut'
      readonly registrationEnabled: boolean
      /** Why there is no session: it ended, or the server cannot be reached. */
      readonly notice: ErrorCode | null
    }
  | {
      readonly kind: 'signedIn'
      readonly user: AuthUser
      /** The page stays here after signing out, for the right person to sign in. */
      readonly onSignOut: () => Promise<ApiError | null>
      /** The project list is out of date: there is a new project in it. */
      readonly onAccepted: () => void
    }

export interface InvitePageProps {
  readonly t: Translate
  readonly locale: Locale
  readonly client: InvitationsClient
  readonly visitor: InviteVisitor
}

/**
 * The page behind an invitation link, with or without a session (decision 0013, section 6). The
 * screen, and reading the key after "#", come with 3d-4b.
 */
export function InvitePage({ t, visitor }: InvitePageProps): ReactElement {
  return (
    <>
      <PageHeading>{t('invite_page_heading')}</PageHeading>
      {visitor.kind === 'signedOut' ? (
        <FormAlert t={t} error={noticeError(visitor.notice)} />
      ) : null}
      <p className="muted">{t('page_being_prepared')}</p>
    </>
  )
}
