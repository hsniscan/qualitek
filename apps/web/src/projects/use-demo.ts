import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ErrorCode } from '../api/contract.ts'
import type { DemoOpenInput, ProjectsClient } from '../api/projects-client.ts'
import type { ErrorWording } from '../auth/FormAlert.tsx'
import type { Locale } from '../messages.ts'
import { usePageAction, type PageAction } from '../people/use-page-action.ts'
import type { WriteDesk } from '../session/write-desk.ts'
import { browserTimeZone } from './TimeZoneField.tsx'
import type { AccountsStore } from './use-accounts.ts'

// The demo project (decision 0026, section 5): opening it, or another one in its place, and what is shown until it is
// full. The server fills it within the request; until then nobody is let into it.

/** One that is not ready by then was cut off: only another in its place helps. */
export const DEMO_FILL_MS = 60_000
const LOOK_AGAIN_MS = 5_000

export const DEMO_WORDING: ErrorWording = {
  service_busy: 'demo_busy',
  network_error: 'demo_no_answer',
  conflict: 'demo_changed',
}

interface DemoFacts {
  readonly isDemo: boolean
  readonly demoReady: boolean
}
export const isUnfilled = ({ isDemo, demoReady }: DemoFacts): boolean => isDemo && !demoReady

/** Reads again while one is being filled, and after it: what is on screen must not call a full one unfinished. */
export function useDemoWatch(isWaiting: boolean, renew: () => void): void {
  useEffect(() => {
    if (!isWaiting) return
    const timer = setInterval(renew, LOOK_AGAIN_MS)
    return () => {
      clearInterval(timer)
    }
  }, [isWaiting, renew])
}

/**
 * Whether filling it has taken too long: counted from when it came on this page, for the clock of the computer may be
 * wrong, and a minute later at the most the way out is there also for one that was cut off long ago.
 */
export function useDemoLate(): boolean {
  const [isLate, setIsLate] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => {
      setIsLate(true)
    }, DEMO_FILL_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [])
  return isLate
}

/** Answers after which the same request finishes what it began, and opens no second project. */
const TO_REPEAT: ReadonlySet<ErrorCode> = new Set(['network_error', 'service_busy'])

export interface DemoOpening {
  readonly action: PageAction
  /** The company account it is being opened in. */
  readonly pendingIn: string | null
  /** The last request may have been carried out all the same: the old project may be gone by it. */
  readonly isUnanswered: boolean
  /** `replaces`: the demo project whose place it takes, and which is gone for good then. */
  readonly open: (accountId: string, replaces?: string) => void
}

export interface DemoOpeningOptions {
  readonly client: Pick<ProjectsClient, 'openDemo'>
  readonly store: Pick<AccountsStore, 'invalidate' | 'renew'>
  readonly desk: Pick<WriteDesk, 'drop'>
  readonly locale: Locale
  /** Not called once the page is gone. */
  readonly onOpened: (projectId: string) => void
  /** It came to nothing. */
  readonly onFailed?: () => void
}

export function useDemoOpening(options: DemoOpeningOptions): DemoOpening {
  const { client, store, desk, locale, onOpened, onFailed } = options
  const action = usePageAction()
  const [accountId, setAccountId] = useState<string | null>(null)
  const unanswered = useRef<{ readonly at: string; readonly input: DemoOpenInput } | null>(null)
  const isHere = useRef(true)
  useEffect(() => {
    isHere.current = true
    return () => {
      isHere.current = false
    }
  }, [])

  const { run } = action
  const { invalidate, renew } = store
  const open = useCallback<DemoOpening['open']>(
    (at, replaces) => {
      void run(async () => {
        setAccountId(at)
        const last = unanswered.current?.at === at ? unanswered.current.input : null
        const isSame = last !== null && (last.replaces === replaces || last.id === replaces)
        const input = isSame
          ? last
          : {
              id: crypto.randomUUID(),
              timezone: browserTimeZone(),
              locale,
              ...(replaces === undefined ? {} : { replaces }),
            }
        const result = await client.openDemo(at, input)
        unanswered.current = !result.ok && TO_REPEAT.has(result.error.code) ? { at, input } : null
        if (result.ok) {
          // An account has one demo project (project_live_demo_key): where another is answered, also one that was there
          // already, the old one is deleted, as the person agreed to.
          const { replaces: old } = input
          if (old !== undefined && old !== result.data.id) desk.drop(old)
          invalidate()
          if (isHere.current) onOpened(result.data.id)
        } else {
          onFailed?.()
          if (unanswered.current === null) renew()
        }
        return result
      })
    },
    [client, desk, locale, invalidate, renew, run, onOpened, onFailed],
  )
  const pendingIn = action.pending ? accountId : null
  const isUnanswered = !action.pending && action.error !== null && TO_REPEAT.has(action.error.code)
  return useMemo(
    () => ({ action, pendingIn, isUnanswered, open }),
    [action, pendingIn, isUnanswered, open],
  )
}
