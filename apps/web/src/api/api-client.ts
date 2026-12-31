import { z } from 'zod/mini'
import {
  isFieldRule,
  isFormField,
  isKnownFieldError,
  isServerErrorCode,
  type ApiError,
  type ApiResult,
  type ErrorCode,
  type FieldError,
  type KeptBy,
  type TakenIn,
} from './contract.ts'
import { labelSchema } from './install-client.ts'
import { keptBySchema } from './kept-by.ts'
import { installProblems } from './install-problems.ts'
import { optionRefusal } from './option-refusal.ts'
import { recordRefusal } from './record-refusals.ts'
import { roleRefusal } from './role-refusals.ts'

// Same envelope as apps/api: { success, data, error }. Every answer is external data: validated.
const errorEnvelopeSchema = z.object({
  success: z.literal(false),
  error: z.object({ code: z.string(), details: z.optional(z.unknown()) }),
})
const fieldDetailsSchema = z.object({
  fields: z.array(z.object({ field: z.string(), rule: z.string() })),
})
// already_member when accepting an invitation (decision 0013, section 12).
const projectDetailsSchema = z.object({ projectId: z.guid() })
const takenDetailsSchema = z.object({
  takenIn: z.object({ kind: z.enum(['table', 'records']), label: labelSchema }),
  at: z.optional(z.string()),
})
const keptDetailsSchema = z.object({ places: z.array(keptBySchema) })
const retryDetailsSchema = z.object({
  retryAfterSeconds: z.number().check(z.minimum(0)),
})

const GATEWAY_STATUSES: ReadonlySet<number> = new Set([502, 503, 504])

/** Answers after which what is known of a project is to be read again (decision 0017, section 6). */
const REFUSED_STATUSES: ReadonlySet<number> = new Set([403, 404])
const REFUSED_CODES: ReadonlySet<string> = new Set(['project_archived', 'setup_pending'])

/** A call (auth, projects) that has not answered by then is given up. */
export const AUTH_REQUEST_TIMEOUT_MS = 15_000

export type Method = 'GET' | 'POST' | 'PUT'

export interface RequestOptions {
  /** The caller deals with 401 not_authenticated itself: onUnauthenticated is not told. */
  readonly ownUnauthenticated?: boolean
  /** Of one the server works on for longer than the others. */
  readonly timeoutMs?: number
  /** Nobody waits for the answer any more: it ends as network_error. */
  readonly signal?: AbortSignal
  /** The body as it is sent, in place of `body`: sent again, it has the very same bytes (decision 0034 §2). */
  readonly raw?: string
}

export interface ApiClient {
  request<T>(
    method: Method,
    path: string,
    dataSchema: z.ZodMiniType<T>,
    body?: unknown,
    options?: RequestOptions,
  ): Promise<ApiResult<T>>
  /** Called whenever a request answers 401 not_authenticated. Returns an unsubscribe. */
  onUnauthenticated(listener: () => void): () => void
  /**
   * Called with the path of a request whose answer says that the project is not what the page takes
   * it for: something in it is closed to the person or gone, or it cannot be changed now. Returns an
   * unsubscribe.
   */
  onRefused(listener: (path: string) => void): () => void
}

export interface ApiClientOptions {
  readonly fetchFn?: typeof fetch
  /** Whole request, headers and body together; ends as network_error. */
  readonly timeoutMs?: number
}

const failure = (code: ErrorCode, extra: Partial<ApiError> = {}): ApiResult<never> => ({
  ok: false,
  error: { code, fields: [], retryAfterSeconds: null, ...extra },
})

function fieldErrors(details: unknown): readonly FieldError[] {
  const parsed = fieldDetailsSchema.safeParse(details)
  if (!parsed.success) return []
  return parsed.data.fields.flatMap(({ field, rule }) =>
    isFormField(field) && isFieldRule(rule) && isKnownFieldError(field, rule)
      ? [{ field, rule }]
      : [],
  )
}

function projectIdOf(details: unknown): string | null {
  const parsed = projectDetailsSchema.safeParse(details)
  return parsed.success ? parsed.data.projectId : null
}

function takenOf(
  code: string,
  details: unknown,
): { readonly takenIn: TakenIn; readonly at?: string | undefined } | undefined {
  if (code !== 'column_name_taken') return undefined
  const parsed = takenDetailsSchema.safeParse(details)
  return parsed.success ? parsed.data : undefined
}

function keptByOf(code: string, details: unknown): readonly KeptBy[] | undefined {
  if (code !== 'column_not_removable' && code !== 'place_not_removable') return undefined
  const parsed = keptDetailsSchema.safeParse(details)
  return parsed.success ? parsed.data.places : undefined
}

/** Whole seconds; the server says nothing else in it. */
function retryAfterOf({ headers }: Response): number | null {
  const said = headers.get('retry-after')
  return said !== null && /^\d{1,6}$/.test(said) ? Number(said) : null
}

function toApiError(code: string, details: unknown, response: Response): ApiResult<never> {
  if (!isServerErrorCode(code)) return failure('unknown_error')
  const retry = retryDetailsSchema.safeParse(details)
  const refusal = roleRefusal(code, details)
  const ofRecord = recordRefusal(code, details)
  const taken = takenOf(code, details)
  const keptBy = keptByOf(code, details)
  const ofOption = optionRefusal(code, details)
  return failure(code, {
    fields: code === 'validation_failed' ? fieldErrors(details) : [],
    retryAfterSeconds: retry.success ? retry.data.retryAfterSeconds : retryAfterOf(response),
    ...(code === 'install_rejected' || code === 'template_rejected'
      ? { problems: installProblems(details) }
      : {}),
    ...(code === 'already_member' ? { projectId: projectIdOf(details) } : {}),
    ...(refusal === undefined ? {} : { roleRefusal: refusal }),
    ...(ofRecord === undefined ? {} : { recordRefusal: ofRecord }),
    ...(taken === undefined ? {} : { takenIn: taken.takenIn }),
    ...(taken?.at === undefined ? {} : { takenAt: taken.at }),
    ...(keptBy === undefined ? {} : { keptBy }),
    ...(ofOption === undefined ? {} : { optionRefusal: ofOption }),
  })
}

function requestInit(
  method: Method,
  body: unknown,
  raw: string | undefined,
  signal: AbortSignal,
): RequestInit {
  const headers: Record<string, string> = { accept: 'application/json' }
  if (method === 'GET') return { method, credentials: 'same-origin', headers, signal }
  headers['content-type'] = 'application/json'
  return {
    ...{ method, credentials: 'same-origin', headers, signal },
    body: raw ?? JSON.stringify(body ?? {}),
  }
}

interface Deadline {
  readonly signal: AbortSignal
  /** Settles like `work`, or rejects once the deadline passes. */
  readonly race: <T>(work: Promise<T>) => Promise<T>
  readonly clear: () => void
}

/**
 * Aborts the fetch when time is up and also stops waiting on our side, so a fetch (or a test
 * double) that ignores the signal still cannot hold the page.
 */
function startDeadline(timeoutMs: number, given?: AbortSignal): Deadline {
  const controller = new AbortController()
  const abort = (): void => {
    controller.abort()
  }
  const expired = new Promise<never>((_resolve, reject) => {
    controller.signal.addEventListener(
      'abort',
      () => {
        reject(new Error('request timed out'))
      },
      { once: true },
    )
  })
  expired.catch(() => undefined)
  const timer = setTimeout(abort, timeoutMs)
  if (given?.aborted === true) abort()
  given?.addEventListener('abort', abort, { once: true })
  return {
    signal: controller.signal,
    race: (work) => Promise.race([work, expired]),
    clear: () => {
      clearTimeout(timer)
      given?.removeEventListener('abort', abort)
    },
  }
}

export function createApiClient({
  fetchFn = fetch,
  timeoutMs = AUTH_REQUEST_TIMEOUT_MS,
}: ApiClientOptions = {}): ApiClient {
  const listeners = new Set<() => void>()
  const refusalListeners = new Set<(path: string) => void>()

  async function request<T>(
    method: Method,
    path: string,
    dataSchema: z.ZodMiniType<T>,
    body?: unknown,
    { ownUnauthenticated = false, timeoutMs: ownTimeoutMs, signal, raw }: RequestOptions = {},
  ): Promise<ApiResult<T>> {
    const deadline = startDeadline(ownTimeoutMs ?? timeoutMs, signal)
    let result: ApiResult<T>
    try {
      result = await send(deadline, method, path, dataSchema, { body, raw })
    } finally {
      deadline.clear()
    }
    if (!ownUnauthenticated && !result.ok && result.error.code === 'not_authenticated') {
      for (const listener of [...listeners]) listener()
    }
    return result
  }

  async function send<T>(
    deadline: Deadline,
    method: Method,
    path: string,
    dataSchema: z.ZodMiniType<T>,
    { body, raw }: { readonly body: unknown; readonly raw: string | undefined },
  ): Promise<ApiResult<T>> {
    let response: Response
    try {
      response = await deadline.race(fetchFn(path, requestInit(method, body, raw, deadline.signal)))
    } catch {
      return failure('network_error')
    }
    const unreadable = (): ApiResult<never> =>
      failure(GATEWAY_STATUSES.has(response.status) ? 'network_error' : 'unknown_error')
    let payload: unknown
    try {
      payload = await deadline.race(response.json() as Promise<unknown>)
    } catch {
      // A body cut off by the deadline is a timeout, not an unreadable answer.
      return deadline.signal.aborted ? failure('network_error') : unreadable()
    }
    if (response.ok) {
      const parsed = z
        .object({ success: z.literal(true), data: dataSchema, error: z.null() })
        .safeParse(payload)
      return parsed.success ? { ok: true, data: parsed.data.data } : failure('unknown_error')
    }
    const parsed = errorEnvelopeSchema.safeParse(payload)
    if (!parsed.success) return unreadable()
    const { code, details } = parsed.data.error
    if (REFUSED_STATUSES.has(response.status) || REFUSED_CODES.has(code)) {
      for (const listener of [...refusalListeners]) listener(path)
    }
    return toApiError(code, details, response)
  }

  return {
    request,
    onUnauthenticated(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    onRefused(listener) {
      refusalListeners.add(listener)
      return () => {
        refusalListeners.delete(listener)
      }
    },
  }
}
