import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ErrorCode } from '../api/contract.ts'
import type { DemoOpenInput, ProjectsClient } from '../api/projects-client.ts'
import type { ErrorWording } from '../auth/FormAlert.tsx'
import type { Locale } from '../messages.ts'
import { usePageAction, type PageAction } from '../people/use-page-action.ts'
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

/** Whether filling it has taken too long. */
export function useDemoLate(createdAt: string): boolean {
  const until = Date.parse(createdAt) + DEMO_FILL_MS
  const [now, setNow] = useState(() => Date.now())
  const isLate = now >= until
  useEffect(() => {
    if (isLate) return
    const timer = setTimeout(
      () => {
        setNow(until)
      },
      Math.max(0, until - Date.now()),
    )
    return () => {
      clearTimeout(timer)
    }
  }, [isLate, until])
  return isLate
}

/** Answers after which the same request finishes what it began, and opens no second project. */
const TO_REPEAT: ReadonlySet<ErrorCode> = new Set(['network_error', 'service_busy'])

export interface DemoOpening {
  readonly action: PageAction
  /** The company account it is being opened in. */
  readonly pendingIn: string | null
  /** `replaces`: the demo project whose place it takes, and which is gone for good then. */
  readonly open: (accountId: string, replaces?: string) => void
}

export interface DemoOpeningOptions {
  readonly client: Pick<ProjectsClient, 'openDemo'>
  readonly store: Pick<AccountsStore, 'invalidate' | 'renew'>
  readonly locale: Locale
  /** Not called once the page is gone. */
  readonly onOpened: (projectId: string) => void
  /** It came to nothing. */
  readonly onFailed?: () => void
}

export function useDemoOpening(options: DemoOpeningOptions): DemoOpening {
  const { client, store, locale, onOpened, onFailed } = options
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
          invalidate()
          if (isHere.current) onOpened(result.data.id)
        } else {
          onFailed?.()
          if (unanswered.current === null) renew()
        }
        return result
      })
    },
    [client, locale, invalidate, renew, run, onOpened, onFailed],
  )
  const pendingIn = action.pending ? accountId : null
  return useMemo(() => ({ action, pendingIn, open }), [action, pendingIn, open])
}
