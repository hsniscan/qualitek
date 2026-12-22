// What a handler inside a project answers (decision 0011 §4): data with a success status, or an
// error code. Only a success commits.
import type { Context } from 'hono'
import type { ClientErrorStatusCode, ServerErrorStatusCode } from 'hono/utils/http-status'
import type { AuthEnv } from '../auth/routes.ts'
import { fail } from '../envelope.ts'

/** What a project handler answers: data with a success status, or an error code. */
export type ProjectReply =
  | {
      readonly ok: true
      readonly status: 200 | 201
      readonly data: unknown
      /**
       * Called once, after the transaction has committed and before the answer is sent; for the log
       * line that says the work is done. A handler that logged it itself could report work whose
       * commit then failed.
       */
      readonly committed?: () => void
    }
  | {
      readonly ok: false
      readonly status: ClientErrorStatusCode | ServerErrorStatusCode
      readonly code: string
      readonly details?: Readonly<Record<string, unknown>>
      /**
       * Sent as the Retry-After header and as `details.retryAfterSeconds`, the same whole number of
       * seconds in both: rounded up, at least 1.
       */
      readonly retryAfterSeconds?: number
    }

export const replyOk = (
  data: unknown,
  status: 200 | 201 = 200,
  committed?: () => void,
): ProjectReply => ({
  ok: true,
  status,
  data,
  ...(committed === undefined ? {} : { committed }),
})

/** An error answer: the only kind of reply that may skip the scope or roll it back. */
export type ProjectErrorReply = ProjectReply & { readonly ok: false }

/** Answered the same way as a project the session may not enter. */
export const replyNotFound: ProjectErrorReply = { ok: false, status: 404, code: 'not_found' }

/** What was asked for is there to see, and this person may not do it. */
export const replyForbidden: ProjectErrorReply = { ok: false, status: 403, code: 'forbidden' }

/**
 * Fail closed: only an ok that is exactly true counts as success. A truthy value that is not (a
 * cast, untyped data) must neither open the scope nor commit what the handler wrote.
 */
export const isOk = <T extends { readonly ok: unknown }>(
  reply: T,
): reply is Extract<T, { readonly ok: true }> => reply.ok === true

/**
 * Sends an error reply, whether it came from beforeScope, the gate or the handler; also what the
 * account and invitation routes answer with, which have no project scope (people/).
 */
export function sendError(c: Context<AuthEnv>, reply: ProjectErrorReply): Response {
  if (reply.retryAfterSeconds === undefined) {
    return c.json(fail(reply.code, reply.details), reply.status)
  }
  const retryAfterSeconds = Math.max(1, Math.ceil(reply.retryAfterSeconds))
  c.header('Retry-After', String(retryAfterSeconds))
  return c.json(fail(reply.code, { ...reply.details, retryAfterSeconds }), reply.status)
}
