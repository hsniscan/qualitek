import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod/mini'
import { AUTH_REQUEST_TIMEOUT_MS, createApiClient } from './api-client.ts'
import { createAuthClient } from './auth-client.ts'
import { startSession } from '../session/use-auth-session.ts'

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const failure = (status: number, code: string, details?: unknown): Response =>
  json(
    { success: false, data: null, error: details === undefined ? { code } : { code, details } },
    status,
  )

const dataSchema = z.object({ value: z.number() })

describe('createApiClient.request', () => {
  it('sends same-origin JSON with a content type on POST and returns the data', async () => {
    const fetchFn = vi.fn<typeof fetch>(() =>
      Promise.resolve(json({ success: true, data: { value: 1 }, error: null })),
    )
    const client = createApiClient({ fetchFn })

    const result = await client.request('POST', '/api/x', dataSchema, { a: ' b ' })

    expect(result).toEqual({ ok: true, data: { value: 1 } })
    const [path, init] = fetchFn.mock.calls[0] ?? []
    expect(path).toBe('/api/x')
    expect(init?.method).toBe('POST')
    expect(init?.credentials).toBe('same-origin')
    expect(new Headers(init?.headers).get('content-type')).toBe('application/json')
    expect(init?.body).toBe('{"a":" b "}')
  })

  it('sends no body and no content type on GET', async () => {
    const fetchFn = vi.fn<typeof fetch>(() =>
      Promise.resolve(json({ success: true, data: { value: 2 }, error: null })),
    )
    await createApiClient({ fetchFn }).request('GET', '/api/x', dataSchema)
    const init = fetchFn.mock.calls[0]?.[1]
    expect(init?.body).toBeUndefined()
    expect(new Headers(init?.headers).get('content-type')).toBeNull()
  })

  it('maps a rejected fetch to network_error', async () => {
    const client = createApiClient({ fetchFn: () => Promise.reject(new TypeError('down')) })
    const result = await client.request('GET', '/api/x', dataSchema)
    expect(result).toEqual({
      ok: false,
      error: { code: 'network_error', fields: [], retryAfterSeconds: null },
    })
  })

  it('maps a non-JSON gateway error to network_error and other non-JSON to unknown_error', async () => {
    const gateway = createApiClient({
      fetchFn: () => Promise.resolve(new Response('Bad gateway', { status: 502 })),
    })
    const odd = createApiClient({
      fetchFn: () => Promise.resolve(new Response('<html>', { status: 200 })),
    })
    expect(await gateway.request('GET', '/x', dataSchema)).toMatchObject({
      ok: false,
      error: { code: 'network_error' },
    })
    expect(await odd.request('GET', '/x', dataSchema)).toMatchObject({
      ok: false,
      error: { code: 'unknown_error' },
    })
  })

  it('maps a success body that does not match the schema to unknown_error', async () => {
    const client = createApiClient({
      fetchFn: () => Promise.resolve(json({ success: true, data: { value: 'x' }, error: null })),
    })
    expect(await client.request('GET', '/x', dataSchema)).toMatchObject({
      ok: false,
      error: { code: 'unknown_error' },
    })
  })

  it('maps an unknown error code to unknown_error', async () => {
    const client = createApiClient({
      fetchFn: () => Promise.resolve(failure(418, 'teapot')),
    })
    expect(await client.request('GET', '/x', dataSchema)).toMatchObject({
      ok: false,
      error: { code: 'unknown_error' },
    })
  })

  it('keeps known field errors and drops unknown ones', async () => {
    const client = createApiClient({
      fetchFn: () =>
        Promise.resolve(
          failure(400, 'validation_failed', {
            fields: [
              { field: 'email', rule: 'invalid' },
              { field: 'nickname', rule: 'required' },
              { field: 'password', rule: 'too_weak' },
              { field: 'password', rule: 'too_short' },
            ],
          }),
        ),
    })
    expect(await client.request('POST', '/x', dataSchema, {})).toEqual({
      ok: false,
      error: {
        code: 'validation_failed',
        fields: [
          { field: 'email', rule: 'invalid' },
          { field: 'password', rule: 'too_short' },
        ],
        retryAfterSeconds: null,
      },
    })
  })

  it('reads where a name is in use, and only of a name that is taken', async () => {
    const takenIn = { kind: 'table', label: { tr: 'Kaynaklar', en: 'Welds' } }
    const answered = async (code: string, details: object): Promise<unknown> => {
      const fetchFn = (): Promise<Response> => Promise.resolve(failure(409, code, details))
      const result = await createApiClient({ fetchFn }).request('POST', '/x', dataSchema, {})
      return result.ok ? null : result.error
    }
    expect(await answered('column_name_taken', { takenIn })).toMatchObject({ takenIn })
    for (const [code, details] of [
      ['column_name_taken', {}],
      ['column_name_taken', { takenIn: { ...takenIn, kind: 'elsewhere' } }],
      ['column_in_use', { takenIn }],
    ] as const)
      expect(await answered(code, details)).not.toHaveProperty('takenIn')
  })

  it('reads what keeps a column, and only of one that cannot be removed', async () => {
    const answered = async (code: string, details: object): Promise<unknown> => {
      const fetchFn = (): Promise<Response> => Promise.resolve(failure(409, code, details))
      const result = await createApiClient({ fetchFn }).request('POST', '/x', dataSchema, {})
      return result.ok ? null : result.error
    }
    const places = [
      { kind: 'rule', labels: [{ tr: 'NDT', en: 'NDT' }] },
      { kind: 'screen', labels: [], part: 'new_row' },
    ]
    expect(await answered('column_not_removable', { places })).toMatchObject({ keptBy: places })
    for (const [code, details] of [
      ['column_not_removable', {}],
      ['column_not_removable', { places: [{ kind: 'elsewhere', labels: [] }] }],
      ['column_in_use', { places }],
    ] as const)
      expect(await answered(code, details)).not.toHaveProperty('keptBy')
  })

  it('reads why other options were refused, and only of the refusals that say it', async () => {
    const answered = async (code: string, details: object): Promise<unknown> => {
      const fetchFn = (): Promise<Response> => Promise.resolve(failure(409, code, details))
      const result = await createApiClient({ fetchFn }).request('POST', '/x', dataSchema, {})
      return result.ok ? null : result.error
    }
    const taken = { at: 'added.1', isOpen: false, like: { tr: 'Kuzey', en: 'North' } }
    const keptBy = [{ kind: 'rule_rows', labels: [{ tr: 'Kurallar', en: 'Rules' }], rows: 3 }]
    const kept = { options: [{ option: 'north', keptBy }] }
    for (const [code, details, is] of [
      ['option_name_taken', taken, 'taken'],
      ['option_not_closable', kept, 'kept'],
      ['options_full', { limit: 200 }, 'full'],
    ] as const)
      expect(await answered(code, details)).toMatchObject({
        ...{ code, optionRefusal: { is, ...details } },
      })
    for (const [code, details] of [
      ['option_name_taken', { ...taken, like: 'Kuzey' }],
      ['option_not_closable', { options: [{ option: 'north' }] }],
      ['options_full', {}],
      ['option_in_use', taken],
    ] as const) {
      const error = await answered(code, details)
      expect(error).toMatchObject({ code })
      expect(error).not.toHaveProperty('optionRefusal')
    }
  })

  it('reads retryAfterSeconds from too_many_attempts', async () => {
    const client = createApiClient({
      fetchFn: () => Promise.resolve(failure(429, 'too_many_attempts', { retryAfterSeconds: 61 })),
    })
    expect(await client.request('POST', '/x', dataSchema, {})).toMatchObject({
      ok: false,
      error: { code: 'too_many_attempts', retryAfterSeconds: 61 },
    })
  })

  it.each([
    ['4', 4],
    ['soon', null],
    [null, null],
  ])('reads how long to wait from the header %j of a busy server', async (said, expected) => {
    const busy = failure(503, 'service_busy')
    if (said !== null) busy.headers.set('Retry-After', said)
    const client = createApiClient({ fetchFn: () => Promise.resolve(busy) })
    expect(await client.request('POST', '/x', dataSchema, {})).toMatchObject({
      ok: false,
      error: { code: 'service_busy', retryAfterSeconds: expected },
    })
  })

  it('tells subscribers about not_authenticated and stops after unsubscribe', async () => {
    const client = createApiClient({
      fetchFn: () => Promise.resolve(failure(401, 'not_authenticated')),
    })
    const listener = vi.fn()
    const unsubscribe = client.onUnauthenticated(listener)

    await client.request('GET', '/x', dataSchema)
    expect(listener).toHaveBeenCalledTimes(1)

    unsubscribe()
    await client.request('GET', '/x', dataSchema)
    expect(listener).toHaveBeenCalledTimes(1)
  })
})

describe('createApiClient timeout', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  const networkError = {
    ok: false,
    error: { code: 'network_error', fields: [], retryAfterSeconds: null },
  }

  it('gives up after AUTH_REQUEST_TIMEOUT_MS, aborts the fetch and maps it to network_error', async () => {
    vi.useFakeTimers()
    expect(AUTH_REQUEST_TIMEOUT_MS).toBe(15_000)
    let signal: AbortSignal | null | undefined
    // A fetch that never settles and ignores the signal: the client must not wait for it.
    const fetchFn = vi.fn<typeof fetch>((_path, init) => {
      signal = init?.signal
      return new Promise<Response>(() => undefined)
    })
    const settled = vi.fn()
    const pending = createApiClient({ fetchFn })
      .request('GET', '/api/auth/me', dataSchema)
      .then((result) => {
        settled()
        return result
      })

    await vi.advanceTimersByTimeAsync(AUTH_REQUEST_TIMEOUT_MS - 1)
    expect(settled).not.toHaveBeenCalled()
    expect(signal?.aborted).toBe(false)

    await vi.advanceTimersByTimeAsync(1)
    expect(await pending).toEqual(networkError)
    expect(signal?.aborted).toBe(true)
  })

  it('also times out when the body never finishes arriving', async () => {
    vi.useFakeTimers()
    const stalled = {
      ok: true,
      status: 200,
      json: () => new Promise<unknown>(() => undefined),
    } as unknown as Response
    const pending = createApiClient({ fetchFn: () => Promise.resolve(stalled) }).request(
      'GET',
      '/x',
      dataSchema,
    )

    await vi.advanceTimersByTimeAsync(AUTH_REQUEST_TIMEOUT_MS)
    expect(await pending).toEqual(networkError)
  })

  it('gives a request that says so the time it needs', async () => {
    vi.useFakeTimers()
    const settled = vi.fn()
    const client = createApiClient({ fetchFn: () => new Promise<Response>(() => undefined) })
    const pending = client
      .request('GET', '/x', dataSchema, undefined, { timeoutMs: 60_000 })
      .finally(settled)
    await vi.advanceTimersByTimeAsync(59_999)
    expect(settled).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(await pending).toEqual(networkError)
  })

  it('gives a request up as soon as nobody waits for it', async () => {
    let sent: AbortSignal | null | undefined
    const fetchFn = vi.fn<typeof fetch>((_path, init) => {
      sent = init?.signal
      return new Promise<Response>(() => undefined)
    })
    const gone = new AbortController()
    const client = createApiClient({ fetchFn })
    const pending = client.request('GET', '/x', dataSchema, undefined, { signal: gone.signal })
    gone.abort()
    expect(await pending).toEqual(networkError)
    expect(sent?.aborted).toBe(true)
  })

  it('clears the timer when the answer arrives in time', async () => {
    vi.useFakeTimers()
    const client = createApiClient({
      fetchFn: () => Promise.resolve(json({ success: true, data: { value: 3 }, error: null })),
    })
    expect(await client.request('GET', '/x', dataSchema)).toEqual({ ok: true, data: { value: 3 } })
    expect(vi.getTimerCount()).toBe(0)
  })

  it('ends a hung /me at boot as signed out with the network notice instead of loading forever', async () => {
    vi.useFakeTimers()
    const fetchFn: typeof fetch = (path) =>
      path === '/api/auth/me'
        ? new Promise<Response>(() => undefined)
        : Promise.resolve(json({ success: true, data: { registrationEnabled: true }, error: null }))
    const boot = startSession(createAuthClient(createApiClient({ fetchFn })))

    await vi.advanceTimersByTimeAsync(AUTH_REQUEST_TIMEOUT_MS)
    expect(await boot).toEqual({
      state: { kind: 'signedOut', notice: 'network_error' },
      registrationEnabled: true,
    })
  })
})
