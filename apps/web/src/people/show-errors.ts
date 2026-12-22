import type { FieldError } from '../api/contract.ts'
import type { AuthForm } from '../auth/use-auth-form.ts'

/** Marks fields the page itself found wrong and moves focus there; nothing is sent. */
export function showErrors(form: AuthForm, errors: readonly [FieldError, ...FieldError[]]): void {
  void form.run(
    errors,
    () => Promise.reject(new Error('there are errors to show, not something to send')),
    () => undefined,
  )
}

export const hasErrors = (
  errors: readonly FieldError[],
): errors is readonly [FieldError, ...FieldError[]] => errors.length > 0
