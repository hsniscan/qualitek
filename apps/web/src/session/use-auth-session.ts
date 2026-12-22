import { useCallback, useEffect, useRef, useState } from 'react'
import type { AuthClient, AuthUser } from '../api/auth-client.ts'
import type { ApiError, ApiResult, ErrorCode } from '../api/contract.ts'

export type SessionState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'signedOut'; readonly notice: ErrorCode | null }
  | { readonly kind: 'signedIn'; readonly user: AuthUser }

export interface BootResult {
  readonly state: Exclude<SessionState, { kind: 'loading' }>
  readonly registrationEnabled: boolean
}

function stateOf(me: ApiResult<AuthUser>): BootResult['state'] {
  if (me.ok) return { kind: 'signedIn', user: me.data }
  const { code } = me.error
  return { kind: 'signedOut', notice: code === 'not_authenticated' ? null : code }
}

/** Nobody knows yet whether there is a session: /me could not be read, and may answer later. */
export const isSessionUnread = (notice: ErrorCode | null): boolean =>
  notice !== null && notice !== 'not_authenticated'

/**
 * Asks /me and /options in parallel. main.tsx calls it before React renders, so the first
 * paint (the reserved card) never waits for the network. Options that cannot be read count as
 * registration open: the server refuses where it is closed, while a page that says "closed" after
 * one failed request turns away a person who could register.
 */
export async function startSession(client: AuthClient): Promise<BootResult> {
  const [me, options] = await Promise.all([client.me(), client.options()])
  return {
    state: stateOf(me),
    registrationEnabled: !options.ok || options.data.registrationEnabled,
  }
}

export interface Session {
  readonly state: SessionState
  readonly registrationEnabled: boolean
  readonly signedIn: (user: AuthUser) => void
  /** Returns the error when the server could not end the session; the user stays signed in. */
  readonly signOut: () => Promise<ApiError | null>
  /** Asks again who is signed in, when that could not be read; otherwise does nothing. */
  readonly recheck: () => Promise<void>
}

const SIGNED_OUT: SessionState = { kind: 'signedOut', notice: null }

export function useAuthSession(client: AuthClient, boot: Promise<BootResult>): Session {
  const [state, setState] = useState<SessionState>({ kind: 'loading' })
  const [registrationEnabled, setRegistrationEnabled] = useState(false)

  useEffect(() => {
    let active = true
    void boot.then((result) => {
      if (!active) return
      setRegistrationEnabled(result.registrationEnabled)
      setState(result.state)
    })
    return () => {
      active = false
    }
  }, [boot])

  // How many recheck() calls wait for /me. Each was sent without a session, so its 401 says nothing
  // about a sign-in that went through meanwhile.
  const rechecks = useRef(0)

  // Any 401 not_authenticated from any later call ends the session on screen.
  useEffect(
    () =>
      client.onUnauthenticated(() => {
        if (rechecks.current > 0) return
        setState((previous) =>
          previous.kind === 'signedIn'
            ? { kind: 'signedOut', notice: 'not_authenticated' }
            : previous,
        )
      }),
    [client],
  )

  // Coming back to the tab re-checks the session: the cookie may have expired meanwhile (the 401
  // listener above ends it), or another tab may have signed in as someone else. Then this tab
  // switches to that person; App keys the signed-in pages by user id, so nothing loaded for the
  // previous person stays on screen.
  const signedInNow = state.kind === 'signedIn'
  useEffect(() => {
    if (!signedInNow) return undefined
    let active = true
    const recheck = (): void => {
      if (document.visibilityState !== 'visible') return
      void client.me().then((result) => {
        if (!active || !result.ok) return
        const user = result.data
        setState((previous) =>
          previous.kind === 'signedIn' && previous.user.id !== user.id
            ? { kind: 'signedIn', user }
            : previous,
        )
      })
    }
    document.addEventListener('visibilitychange', recheck)
    return () => {
      active = false
      document.removeEventListener('visibilitychange', recheck)
    }
  }, [client, signedInNow])

  const signedIn = useCallback((user: AuthUser) => {
    setState({ kind: 'signedIn', user })
  }, [])

  const signOut = useCallback(async (): Promise<ApiError | null> => {
    const result = await client.logout()
    if (!result.ok && result.error.code !== 'not_authenticated') return result.error
    setState(SIGNED_OUT)
    return null
  }, [client])

  const unread = state.kind === 'signedOut' && isSessionUnread(state.notice)
  const recheck = useCallback(async (): Promise<void> => {
    if (!unread) return
    rechecks.current += 1
    const asked = client.me().finally(() => {
      rechecks.current -= 1
    })
    const [me, options] = await Promise.all([asked, client.options()])
    if (options.ok) setRegistrationEnabled(options.data.registrationEnabled)
    // Someone may have signed in on the page meanwhile: that is newer than this answer.
    setState((previous) => (previous.kind === 'signedOut' ? stateOf(me) : previous))
  }, [client, unread])

  return { state, registrationEnabled, signedIn, signOut, recheck }
}
