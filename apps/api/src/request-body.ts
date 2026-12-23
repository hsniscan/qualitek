import type { Context } from 'hono'

/** The body is longer than its limit, found out while it was read (guards.ts): 413 payload_too_large. */
export class BodyTooLargeError extends Error {
  override readonly name = 'BodyTooLargeError'
}

/**
 * The body when it is a JSON object, else null (malformed JSON, an array, a string, null or
 * nothing): those get 400 invalid_request. The text is never logged. Throws BodyTooLargeError.
 */
export async function readJsonObject(c: Context): Promise<Record<string, unknown> | null> {
  let value: unknown
  try {
    value = JSON.parse(await c.req.text())
  } catch (error) {
    if (error instanceof BodyTooLargeError) throw error
    return null
  }
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}
