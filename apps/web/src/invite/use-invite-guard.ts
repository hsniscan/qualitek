import { useLayoutEffect, useRef } from 'react'
import { resolveRoute } from '../routing/routing.ts'
import type { SessionState } from '../session/use-auth-session.ts'
import { dropInviteLink } from './invite-link.ts'

/**
 * Keeps an invitation from the next person at this computer (decision 0013, section 6): it says who
 * is let into which project. The key goes, however it came,
 *
 * - when nobody is signed in and signing in would not lead to the invitation. Who signs out on its
 *   page to come back with the right account is on the way to it, and keeps it;
 * - when somebody else is suddenly the one signed in, because of another tab.
 */
export function useInviteGuard(state: SessionState, location: string): void {
  const person = state.kind === 'signedIn' ? state.user.id : null
  const leftBehind =
    state.kind === 'signedOut' && resolveRoute(location, 'signedIn').page.name !== 'invite'
  const before = useRef<string | null>(null)
  // A layout effect: the page of the next person is never painted with it.
  useLayoutEffect(() => {
    const replaced = before.current !== null && person !== null && person !== before.current
    before.current = person
    if (leftBehind || replaced) dropInviteLink()
  }, [leftBehind, person])
}
