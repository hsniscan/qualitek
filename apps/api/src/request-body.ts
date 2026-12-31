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
  return (await readJsonBody(c))?.value ?? null
}

export interface JsonBody {
  readonly value: Record<string, unknown>
  /** As they were sent: what a request is known by when it comes again (imports/digest.ts). */
  readonly raw: Uint8Array
}

export async function readJsonBody(c: Context): Promise<JsonBody | null> {
  let value: unknown
  let raw: Uint8Array
  try {
    raw = new Uint8Array(await c.req.arrayBuffer())
    value = JSON.parse(new TextDecoder().decode(raw))
  } catch (error) {
    if (error instanceof BodyTooLargeError) throw error
    return null
  }
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? { value: value as Record<string, unknown>, raw }
    : null
}
