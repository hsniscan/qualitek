import { useState } from 'react'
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
