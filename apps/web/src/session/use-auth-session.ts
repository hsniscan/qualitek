import { useCallback, useEffect, useState } from 'react'
import type { AuthClient, AuthUser } from '../api/auth-client.ts'
import type { ApiError, ErrorCode } from '../api/contract.ts'

export type SessionState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'signedOut'; readonly notice: ErrorCode | null }
  | { readonly kind: 'signedIn'; readonly user: AuthUser }

export interface BootResult {
  readonly state: Exclude<SessionState, { kind: 'loading' }>
  readonly registrationEnabled: boolean
}

/**
 * Asks /me and /options in parallel. main.tsx calls it before React renders, so the first
 * paint (the reserved card) never waits for the network.
 */
export async function startSession(client: AuthClient): Promise<BootResult> {
  const [me, options] = await Promise.all([client.me(), client.options()])
  const registrationEnabled = options.ok && options.data.registrationEnabled
  if (me.ok) return { state: { kind: 'signedIn', user: me.data }, registrationEnabled }
  const notice = me.error.code === 'not_authenticated' ? null : me.error.code
  return { state: { kind: 'signedOut', notice }, registrationEnabled }
}

export interface Session {
  readonly state: SessionState
  readonly registrationEnabled: boolean
  readonly signedIn: (user: AuthUser) => void
  /** Returns the error when the server could not end the session; the user stays signed in. */
  readonly signOut: () => Promise<ApiError | null>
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

  // Any 401 not_authenticated from any later call ends the session on screen.
  useEffect(
    () =>
      client.onUnauthenticated(() => {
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

  return { state, registrationEnabled, signedIn, signOut }
}
