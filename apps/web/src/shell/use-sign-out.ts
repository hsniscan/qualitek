import { useEffect, useRef, useState } from 'react'
import type { ApiError } from '../api/contract.ts'
import { useLocation } from '../routing/routing.ts'

export interface SignOut {
  readonly pending: boolean
  readonly error: ApiError | null
  readonly start: () => void
}

/** The sign-out button of both frames, and what came of pressing it. */
export function useSignOut(onSignOut: () => Promise<ApiError | null>): SignOut {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  // The message is about this page and must not follow the person to the next one: a new address
  // drops it.
  const location = useLocation()
  const [shownAt, setShownAt] = useState(location)
  if (shownAt !== location) {
    setShownAt(location)
    setError(null)
  }
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const signOut = async (): Promise<void> => {
    setPending(true)
    setError(null)
    const failure = await onSignOut()
    // On success the frame unmounts with the session; only a failure needs state,
    // and only while the page is still on screen.
    if (failure !== null && mounted.current) {
      setError(failure)
      setPending(false)
    }
  }

  return {
    pending,
    error,
    start: () => {
      void signOut()
    },
  }
}
