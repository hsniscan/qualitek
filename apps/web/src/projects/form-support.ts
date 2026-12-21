import { useMemo, useRef, useState } from 'react'
import type { FormTiming } from '../auth/use-auth-form.ts'
import { markFormDone, markFormSubmit } from '../perf.ts'

export const FORM_TIMING: FormTiming = { submit: markFormSubmit, done: markFormDone }

/**
 * The id of the record a form creates (decision 0011, section 3): made once when the form opens
 * and sent with every attempt. A double click, or a retry after a timeout whose request did reach
 * the server, then repeats the same create instead of making a second one.
 */
export function useFormId(): string {
  const [id] = useState(() => crypto.randomUUID())
  return id
}

export interface RequestId {
  /** The id to send; the same one until renew(), or until it is about something else. */
  readonly current: (subject?: string) => string
  readonly renew: () => void
}

/**
 * Like useFormId, for an action that can be done more than once on the same page (install, undo,
 * install again): every attempt at one action shares an id, the next action gets a new one.
 */
export function useRequestId(first?: string): RequestId {
  const held = useRef<{ readonly id: string; readonly subject: string } | null>(
    first === undefined ? null : { id: first, subject: '' },
  )
  return useMemo(
    () => ({
      current: (subject = '') => {
        if (held.current?.subject !== subject) {
          held.current = { id: crypto.randomUUID(), subject }
        }
        return held.current.id
      },
      renew: () => {
        held.current = null
      },
    }),
    [],
  )
}
