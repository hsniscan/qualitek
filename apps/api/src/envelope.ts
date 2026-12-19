// The single response shape of every API endpoint.

/** `code` is a stable machine-readable key the UI turns into a labelled message. */
export interface ApiError {
  readonly code: string
  /** Optional structured context, e.g. field-level validation problems. */
  readonly details?: unknown
}

export type ApiEnvelope<T> =
  | { readonly success: true; readonly data: T; readonly error: null }
  | { readonly success: false; readonly data: null; readonly error: ApiError }

export const ok = <T>(data: T): ApiEnvelope<T> => ({ success: true, data, error: null })

export const fail = (code: string, details?: unknown): ApiEnvelope<never> => ({
  success: false,
  data: null,
  error: details === undefined ? { code } : { code, details },
})
