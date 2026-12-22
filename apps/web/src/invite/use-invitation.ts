import { useCallback, useEffect, useRef, useState } from 'react'
import type { ApiError, ApiResult, ClosedPreviewState, ErrorCode } from '../api/contract.ts'
import type {
  InvitationDetails,
  InvitationPreview,
  InvitationsClient,
} from '../api/invitations-client.ts'
import type { MessageKey } from '../messages.ts'
import { ACCEPT_WORDING, PREVIEW_STATE_KEY } from './labels.ts'
import { forgetInviteKey, type InviteLink } from './invite-link.ts'

// What is known about the invitation behind a key, and accepting it (decision 0013, section 6).

export type InvitationView =
  | { readonly kind: 'loading' }
  /** No key: the page was opened without a link, or its key is of no more use. */
  | { readonly kind: 'noLink' }
  /** The link was cut short: opening the same one again does not help. */
  | { readonly kind: 'brokenLink' }
  /** It could not be read this time; the key is kept. */
  | { readonly kind: 'failed'; readonly error: ApiError }
  /** `error`: why accepting did not go through, when trying again may help. */
  | {
      readonly kind: 'open'
      readonly invitation: InvitationDetails
      readonly error: ApiError | null
    }
  /** Made to another address than the one signed in with. */
  | { readonly kind: 'mismatch'; readonly invitation: InvitationDetails }
  /** Cannot be accepted. `retry`: the reason may pass. */
  | { readonly kind: 'closed'; readonly reason: MessageKey; readonly retry: boolean }
  | { readonly kind: 'member'; readonly projectId: string | null }

/** over: the key is of no use to anyone; later: the reason may pass; stale: a new link is needed. */
type End = 'over' | 'later' | 'stale'

const PREVIEW_END: Readonly<Record<ClosedPreviewState, End>> = {
  expired: 'over',
  revoked: 'over',
  used: 'over',
  not_found: 'over',
  unavailable: 'later',
  project_archived: 'later',
}

/** The refusals of accepting that end it here; any other error leaves the button to try again. */
const ACCEPT_END = {
  invitation_expired: 'over',
  invitation_revoked: 'over',
  invitation_used: 'over',
  not_found: 'over',
  invitation_unavailable: 'later',
  project_archived: 'later',
  // Section 6 does not list it among the answers that drop the key: the inviter's rights may
  // come back, and then the same link works again.
  invitation_outdated: 'stale',
} as const satisfies Partial<Record<ErrorCode, End>>

const endsHere = (code: ErrorCode): code is keyof typeof ACCEPT_END =>
  Object.hasOwn(ACCEPT_END, code)

function closed(token: string, reason: MessageKey, end: End): InvitationView {
  if (end === 'over') forgetInviteKey(token)
  return { kind: 'closed', reason, retry: end === 'later' }
}

function afterPreview(token: string, result: ApiResult<InvitationPreview>): InvitationView {
  if (!result.ok) return { kind: 'failed', error: result.error }
  const { state, invitation } = result.data
  if (state === 'open') return { kind: 'open', invitation, error: null }
  return closed(token, PREVIEW_STATE_KEY[state], PREVIEW_END[state])
}

function afterRefusal(
  token: string,
  invitation: InvitationDetails,
  error: ApiError,
): InvitationView {
  if (error.code === 'invitation_email_mismatch') return { kind: 'mismatch', invitation }
  if (error.code === 'already_member') {
    forgetInviteKey(token)
    return { kind: 'member', projectId: error.projectId ?? null }
  }
  if (endsHere(error.code)) {
    return closed(token, ACCEPT_WORDING[error.code], ACCEPT_END[error.code])
  }
  return { kind: 'open', invitation, error }
}

export interface AcceptOptions {
  /** The person has a new project, also when they have left the page meanwhile. */
  readonly onAccepted: () => void
  /** Only while the page is still on screen: nobody is pulled away from another page. */
  readonly onOpenProject: (projectId: string) => void
}

export interface InvitationStore {
  readonly view: InvitationView
  readonly accepting: boolean
  /** Reads the invitation again. */
  readonly retry: () => void
  readonly accept: (options: AcceptOptions) => Promise<void>
}

function atFirst({ token, broken }: InviteLink): InvitationView {
  if (token !== null) return { kind: 'loading' }
  return { kind: broken ? 'brokenLink' : 'noLink' }
}

export function useInvitation(client: InvitationsClient, link: InviteLink): InvitationStore {
  // The key this page was opened with: what is on screen stays after the key is forgotten.
  const [token] = useState(link.token)
  const [view, setView] = useState<InvitationView>(() => atFirst(link))
  const [reads, setReads] = useState(0)
  const [accepting, setAccepting] = useState(false)
  // A ref, not the state: a double click arrives before the button is drawn as disabled.
  const inFlight = useRef(false)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    if (token === null) return undefined
    let latest = true
    void client.preview(token).then((result) => {
      if (latest) setView(afterPreview(token, result))
    })
    return () => {
      latest = false
    }
  }, [client, token, reads])

  const retry = useCallback(() => {
    setView({ kind: 'loading' })
    setReads((count) => count + 1)
  }, [])

  const accept = useCallback(
    async ({ onAccepted, onOpenProject }: AcceptOptions): Promise<void> => {
      if (token === null || view.kind !== 'open' || inFlight.current) return
      inFlight.current = true
      setAccepting(true)
      const result = await client.accept(token)
      inFlight.current = false
      if (result.ok) {
        forgetInviteKey(token)
        onAccepted()
        if (mounted.current) onOpenProject(result.data)
        return
      }
      if (result.error.code === 'already_member') onAccepted()
      const next = afterRefusal(token, view.invitation, result.error)
      if (!mounted.current) return
      setAccepting(false)
      setView(next)
    },
    [client, token, view],
  )

  return { view, accepting, retry, accept }
}
