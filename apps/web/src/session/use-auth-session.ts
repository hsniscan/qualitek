import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { AuthClient, AuthUser } from '../api/auth-client.ts'
import type { ApiError, ApiResult, ErrorCode } from '../api/contract.ts'

export type SessionState =
  | { readonly kind: 'loading' }
  | {
      readonly kind: 'signedOut'
      readonly notice: ErrorCode | null
      /**
       * They pressed "sign out": where they were is theirs. The next person at this computer must
       * not be led there. Kept until someone signs in, so the back button does not either.
       */
      readonly byChoice?: true
    }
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
  /** The client for the sign-in and register forms: what they send outdates a recheck(). */
  readonly formClient: AuthClient
  readonly signedIn: (user: AuthUser) => void
  /** Returns the error when the server could not end the session; the user stays signed in. */
  readonly signOut: () => Promise<ApiError | null>
  /**
   * Asks who the cookie belongs to now, and switches to that person: an answer has shown that it is
   * somebody else, though nobody has come back to this tab (two windows side by side).
   */
  readonly confirmPerson: () => Promise<void>
  /** The same, and says who that is; null: nobody is, or nobody could say. */
  readonly whoIsThere: () => Promise<string | null>
  /** Shows the page to sign in, though a session is there: it is not that of the person who was here. */
  readonly signInAgain: () => void
  /** Asks again who is signed in, when that could not be read; otherwise does nothing. */
  readonly recheck: () => Promise<void>
}

const LEFT: SessionState = { kind: 'signedOut', notice: null, byChoice: true }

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

  // Counts what may change whose session the cookie is: a sign-in or registration, from the moment
  // it is sent, and a sign-out. An answer of recheck() from before the last of them is out of date.
  const changes = useRef(0)
  const formClient = useMemo<AuthClient>(
    () => ({
      ...client,
      login: (input) => {
        changes.current += 1
        return client.login(input)
      },
      register: (input) => {
        changes.current += 1
        return client.register(input)
      },
    }),
    [client],
  )

  // A sign-out is on its way: whichever answer says first that the session is over, it was chosen.
  const leaving = useRef(false)

  // Any 401 not_authenticated from any later call ends the session on screen.
  useEffect(
    () =>
      client.onUnauthenticated(() => {
        setState((previous) =>
          previous.kind !== 'signedIn'
            ? previous
            : leaving.current
              ? LEFT
              : { kind: 'signedOut', notice: 'not_authenticated' },
        )
      }),
    [client],
  )

  // Coming back to the tab re-checks the session: the cookie may have expired meanwhile (the 401
  // listener above ends it), or another tab may have signed in as someone else. Then this tab
  // switches to that person; App keys the signed-in pages by user id, so nothing loaded for the
  // previous person stays on screen.
  const switchTo = useCallback((user: AuthUser): void => {
    setState((previous) =>
      previous.kind === 'signedIn' && previous.user.id !== user.id
        ? { kind: 'signedIn', user }
        : previous,
    )
  }, [])
  const whoIsThere = useCallback(async (): Promise<string | null> => {
    const asked = changes.current
    const me = await client.me()
    if (!me.ok || asked !== changes.current) return null
    switchTo(me.data)
    return me.data.id
  }, [client, switchTo])
  const confirmPerson = useCallback(async (): Promise<void> => {
    await whoIsThere()
  }, [whoIsThere])
  const signInAgain = useCallback((): void => {
    setState({ kind: 'signedOut', notice: 'not_authenticated' })
  }, [])
  const signedInNow = state.kind === 'signedIn'
  useEffect(() => {
    if (!signedInNow) return undefined
    let active = true
    const recheck = (): void => {
      if (document.visibilityState !== 'visible') return
      void client.me().then((result) => {
        if (active && result.ok) switchTo(result.data)
      })
    }
    document.addEventListener('visibilitychange', recheck)
    return () => {
      active = false
      document.removeEventListener('visibilitychange', recheck)
    }
  }, [client, signedInNow, switchTo])

  const signedIn = useCallback((user: AuthUser) => {
    setState({ kind: 'signedIn', user })
  }, [])

  const signOut = useCallback(async (): Promise<ApiError | null> => {
    leaving.current = true
    const result = await client.logout()
    leaving.current = false
    if (!result.ok && result.error.code !== 'not_authenticated') return result.error
    changes.current += 1
    setState(LEFT)
    return null
  }, [client])

  const unread = state.kind === 'signedOut' && isSessionUnread(state.notice)
  const recheck = useCallback(async (): Promise<void> => {
    if (!unread) return
    const asked = changes.current
    void client.options().then((options) => {
      if (options.ok) setRegistrationEnabled(options.data.registrationEnabled)
    })
    // Its 401 is an answer to this question only: it must not end a newer session.
    const me = await client.me({ ownUnauthenticated: true })
    if (asked !== changes.current) return
    setState((previous) => (previous.kind === 'signedOut' ? stateOf(me) : previous))
  }, [client, unread])

  return {
    ...{ state, registrationEnabled, formClient, signedIn, signOut, recheck },
    ...{ confirmPerson, whoIsThere, signInAgain },
  }
}
