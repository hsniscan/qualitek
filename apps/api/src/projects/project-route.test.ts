// The call before the scope in projectRoute (decision 0012 §3a): what it receives, when it runs,
// and that an error reply or a thrown error from it never opens the scope. The runner is a fake;
// the scope itself is tested against a real database in scope.db.test.ts.
import { Hono } from 'hono'
import { describe, expect, it, vi } from 'vitest'
import type { ProjectScope, ScopedDb, ScopeRequest } from '@qualitek/db/query'
import type { AuthEnv } from '../auth/routes.ts'
import { cookieSettings, tokenHashFromCookie } from '../auth/session-token.ts'
import {
  call,
  captureLogger,
  scriptedProjectStore,
  scriptedStore,
  someUser,
  TEST_ORIGIN,
  testApp,
  testReader,
  type Call,
} from '../test-support/fakes.ts'
import { createChangeSlots } from './change-slots.ts'
import {
  projectRoute,
  replyNotFound,
  replyOk,
  type BeforeScope,
  type ProjectErrorReply,
  type ProjectReply,
  type ScopeRunner,
} from './project-route.ts'
import type { ProjectStore } from './project-store.ts'

const TOKEN = 'A'.repeat(43)
const COOKIE = `qk_session=${TOKEN}`
const USER = someUser()
const ACCOUNT = '0190a000-0000-7000-8000-0000000000a1'
const PROJECT = '0190a000-0000-7000-8000-0000000000b1'
const NOTES = `/api/projects/${PROJECT}/notes`

const SCOPE: ProjectScope = {
  userId: USER.userId,
  accountId: ACCOUNT,
  projectId: PROJECT,
  accountRole: 'owner',
  isMember: true,
  roleKeys: [],
  partyId: null,
  projectStatus: 'active',
  hasDefinition: false,
  definitionVersionId: null,
}

interface Note {
  readonly text: string
}

interface Fixture {
  readonly app: Hono
  /** What ran, in order. */
  readonly steps: string[]
  readonly contexts: Parameters<BeforeScope<Note, unknown>>[0][]
  readonly scopes: ScopeRequest[]
  /** The input and the value of the call before the scope, as the handler received them. */
  readonly handled: { readonly input: Note; readonly before: unknown }[]
  /** One entry for each scope whose callback threw: there the real scope rolls back. */
  readonly rollbacks: unknown[]
  readonly logText: () => string
}

/**
 * The real application (guards, error handler) with one more write route, POST .../notes, whose
 * validation trims the text, so the raw body and the validated input differ.
 */
function notesApp(
  before: BeforeScope<Note, unknown>,
  options: {
    readonly signedIn?: boolean
    readonly access?: boolean
    /** The handler's reply; 201 unless given. */
    readonly answer?: ProjectReply
    /** Thrown by the scope after the handler has answered: a commit that fails. */
    readonly commitError?: Error
  } = {},
): Fixture {
  const steps: string[] = []
  const contexts: Fixture['contexts'] = []
  const scopes: ScopeRequest[] = []
  const handled: { input: Note; before: unknown }[] = []
  const rollbacks: unknown[] = []
  const log = captureLogger()
  const sessions = scriptedStore({
    sessionUser: () => {
      steps.push('session')
      return Promise.resolve(options.signedIn === false ? null : USER)
    },
  })
  const runScope: ScopeRunner = async (request, fn) => {
    steps.push('runScope')
    scopes.push(request)
    // Opening a transaction takes a round trip; other requests run in the meantime.
    await new Promise((resolve) => setImmediate(resolve))
    if (options.access === false) return null
    try {
      const value = await fn({} as never, SCOPE)
      if (options.commitError !== undefined) throw options.commitError
      return { value }
    } catch (error) {
      rollbacks.push(error)
      throw error
    }
  }
  const extra = new Hono<AuthEnv>()
  projectRoute<Note, unknown>(
    extra,
    {
      sessions,
      cookie: cookieSettings(TEST_ORIGIN),
      runScope,
      changes: createChangeSlots(),
      reader: testReader(),
    },
    {
      method: 'post',
      path: '/notes',
      mode: 'write',
      access: { kind: 'account_owner' },
      validate: (body) => {
        steps.push('validate')
        return typeof body['text'] === 'string'
          ? { ok: true, value: { text: body['text'].trim() } }
          : { ok: false, fields: [{ field: 'text', rule: 'required' }] }
      },
      beforeScope: (ctx) => {
        steps.push('beforeScope')
        contexts.push(ctx)
        return before(ctx)
      },
      handler: (_tx, _scope, input, value) => {
        steps.push('handler')
        handled.push({ input, before: value })
        return Promise.resolve(options.answer ?? replyOk({ done: true }, 201))
      },
    },
  )
  const app = testApp({ store: sessions, logger: log.logger })
  app.route('/', extra)
  return { app, steps, contexts, scopes, handled, rollbacks, logText: log.text }
}

const post = (f: Fixture, over: Call = {}, path = NOTES): Promise<Response> =>
  call(f.app, path, { body: { text: '  not  ', extra: 1 }, cookie: COOKIE, ...over })

const failure = (code: string, details?: unknown): unknown => ({
  success: false,
  data: null,
  error: details === undefined ? { code } : { code, details },
})

const passes: BeforeScope<Note, unknown> = () => Promise.resolve({ ok: true, value: 'önce' })

const stops =
  (reply: ProjectErrorReply): BeforeScope<Note, unknown> =>
  () =>
    Promise.resolve({ ok: false, reply })

describe('beforeScope: an error reply', () => {
  it.each<ProjectErrorReply>([
    { ok: false, status: 403, code: 'forbidden' },
    { ok: false, status: 404, code: 'not_found' },
    { ok: false, status: 409, code: 'conflict', details: { n: 1 } },
    { ok: false, status: 422, code: 'install_rejected', details: { problems: [] } },
    { ok: false, status: 429, code: 'rate_limited' },
  ])('$status $code is sent as it is and the scope never opens', async (reply) => {
    const f = notesApp(stops(reply))
    const res = await post(f)
    expect(res.status).toBe(reply.status)
    expect(await res.json()).toEqual(failure(reply.code, reply.details))
    expect(f.steps).toEqual(['session', 'validate', 'beforeScope'])
    expect(f.scopes).toEqual([])
    expect(f.handled).toEqual([])
  })

  it('not_found is the same answer as a scope that refuses the project', async () => {
    const stopped = await post(notesApp(stops(replyNotFound)))
    const refused = await post(notesApp(passes, { access: false }))
    expect(stopped.status).toBe(404)
    expect(refused.status).toBe(404)
    expect(await stopped.text()).toBe(await refused.text())
    expect([...stopped.headers.entries()]).toEqual([...refused.headers.entries()])
  })
})

describe('beforeScope: only ok: true opens the scope', () => {
  // The types forbid these; a cast or an untyped value must still leave the scope closed.
  it.each<[string, object]>([
    ['missing', { value: 'önce' }],
    ['undefined', { ok: undefined, value: 'önce' }],
    ["'false'", { ok: 'false', value: 'önce' }],
    ['1', { ok: 1, value: 'önce' }],
  ])('ok %s without a reply answers 500 and the scope stays closed', async (_name, result) => {
    const f = notesApp(() => Promise.resolve(result as never))
    const res = await post(f)
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual(failure('internal_error'))
    expect(f.steps).toEqual(['session', 'validate', 'beforeScope'])
  })

  it.each([undefined, 'false', 1])(
    'ok %j with an error reply sends that reply',
    async (okValue) => {
      const f = notesApp(() => Promise.resolve({ ok: okValue, reply: replyNotFound } as never))
      expect((await post(f)).status).toBe(404)
      expect(f.scopes).toEqual([])
    },
  )

  it('ok false stops the request whatever status a cast lets through', async () => {
    const reply = { ok: false, status: 200, code: 'conflict' } as never
    const f = notesApp(() => Promise.resolve({ ok: false, value: 'önce', reply }))
    expect(await (await post(f)).json()).toEqual(failure('conflict'))
    expect(f.steps).toEqual(['session', 'validate', 'beforeScope'])
  })
})

describe('handler reply: only ok: true commits', () => {
  it.each(['false', 1, {}, undefined, false])(
    'ok %j rolls back and is answered as an error',
    async (okValue) => {
      const answer = { ok: okValue, status: 409, code: 'conflict' } as never
      const f = notesApp(passes, { answer })
      const res = await post(f)
      expect(res.status).toBe(409)
      expect(await res.json()).toEqual(failure('conflict'))
      expect(f.rollbacks).toHaveLength(1)
    },
  )

  it('a success reply is committed', async () => {
    const f = notesApp(passes)
    expect((await post(f)).status).toBe(201)
    expect(f.rollbacks).toEqual([])
  })
})

describe('beforeScope: what it receives and hands on', () => {
  it('gets the session, the lower-case project id and the validated input, nothing else', async () => {
    const f = notesApp(passes)
    const res = await post(f, {}, NOTES.replace(PROJECT, PROJECT.toUpperCase()))
    expect(res.status).toBe(201)
    const tokenHash = tokenHashFromCookie(TOKEN)
    expect(tokenHash).toBeInstanceOf(Buffer)
    expect(f.contexts).toStrictEqual([
      { tokenHash, userId: USER.userId, projectId: PROJECT, input: { text: 'not' } },
    ])
    // The scope is asked for the same session and project.
    expect(f.scopes).toEqual([
      { tokenHash, userId: USER.userId, projectId: PROJECT, mode: 'write' },
    ])
    expect(f.handled).toEqual([{ input: { text: 'not' }, before: 'önce' }])
  })

  it.each([undefined, null, false, 0, ''])(
    'a value of %j still opens the scope: only ok decides',
    async (value) => {
      const f = notesApp(() => Promise.resolve({ ok: true, value }))
      expect((await post(f)).status).toBe(201)
      expect(f.handled).toEqual([{ input: { text: 'not' }, before: value }])
    },
  )
})

describe('beforeScope: requests and replies stay apart', () => {
  it('two parallel requests resolving in reverse order keep their own input and value', async () => {
    const release = new Map<string, () => void>()
    const f = notesApp(
      ({ input }) =>
        new Promise((resolve) => {
          release.set(input.text, () => {
            resolve({ ok: true, value: `önce ${input.text}` })
          })
        }),
    )
    const first = post(f, { body: { text: 'bir' } })
    const second = post(f, { body: { text: 'iki' } })
    await vi.waitFor(() => {
      expect(release.size).toBe(2)
    })
    // Both values arrive before either handler runs: the fake scope opens on a later turn.
    release.get('iki')?.()
    release.get('bir')?.()
    expect((await first).status).toBe(201)
    expect((await second).status).toBe(201)
    expect(f.handled).toEqual([
      { input: { text: 'iki' }, before: 'önce iki' },
      { input: { text: 'bir' }, before: 'önce bir' },
    ])
  })

  it('a changed ctx does not change the session or project the scope is opened for', async () => {
    const f = notesApp((ctx) => {
      Object.assign(ctx, {
        projectId: ACCOUNT,
        userId: ACCOUNT,
        tokenHash: Buffer.alloc(32),
        input: { text: 'başka' },
      })
      return Promise.resolve({ ok: true, value: 'önce' })
    })
    expect((await post(f)).status).toBe(201)
    expect(f.scopes).toStrictEqual([
      {
        tokenHash: tokenHashFromCookie(TOKEN),
        userId: USER.userId,
        projectId: PROJECT,
        mode: 'write',
      },
    ])
    expect(f.handled).toEqual([{ input: { text: 'not' }, before: 'önce' }])
  })

  it('only code and details of a reply reach the client', async () => {
    const reply = {
      ...{ ok: false, status: 409, code: 'conflict', details: { n: 1 } },
      ...{ message: 'gizli', data: { gizli: 1 }, headers: { 'x-gizli': '1' } },
    } as ProjectErrorReply
    const res = await post(notesApp(stops(reply)))
    expect(res.status).toBe(409)
    expect(res.headers.has('x-gizli')).toBe(false)
    expect(await res.json()).toStrictEqual(failure('conflict', { n: 1 }))
  })

  it.each<ProjectErrorReply>([
    { ok: false, status: 403, code: 'forbidden' },
    { ok: false, status: 409, code: 'conflict', details: { n: 1 } },
    { ok: false, status: 422, code: 'install_rejected' },
    { ok: false, status: 429, code: 'rate_limited' },
    { ok: false, status: 503, code: 'service_busy' },
  ])('$status $code is the same answer before the scope and inside it', async (reply) => {
    const stopped = await post(notesApp(stops(reply)))
    const inside = await post(notesApp(passes, { answer: reply }))
    expect(stopped.status).toBe(reply.status)
    expect(inside.status).toBe(reply.status)
    expect(await stopped.text()).toBe(await inside.text())
    expect([...stopped.headers.entries()]).toEqual([...inside.headers.entries()])
  })
})

describe('Retry-After', () => {
  it.each([
    [0.2, 1],
    [0, 1],
    [-5, 1],
    [12, 12],
    [12.1, 13],
  ])('%d seconds go out as %i, in the header and in the details', async (given, sent) => {
    const reply: ProjectErrorReply = {
      ok: false,
      status: 429,
      code: 'rate_limited',
      details: { n: 1 },
      retryAfterSeconds: given,
    }
    for (const f of [notesApp(stops(reply)), notesApp(passes, { answer: reply })]) {
      const res = await post(f)
      expect(res.status).toBe(429)
      expect(res.headers.get('retry-after')).toBe(String(sent))
      expect(await res.json()).toEqual(failure('rate_limited', { n: 1, retryAfterSeconds: sent }))
    }
  })

  it('a reply without it sends no header', async () => {
    const res = await post(notesApp(stops({ ok: false, status: 429, code: 'rate_limited' })))
    expect(res.headers.has('retry-after')).toBe(false)
    expect(await res.json()).toEqual(failure('rate_limited'))
  })
})

describe('committed', () => {
  it('runs once after the transaction, and never when the commit fails', async () => {
    const seen: string[] = []
    const answer = replyOk({ done: true }, 201, () => {
      seen.push('committed')
    })
    const done = await post(notesApp(passes, { answer }))
    expect(done.status).toBe(201)
    expect(await done.json()).toEqual({ success: true, data: { done: true }, error: null })
    expect(seen).toEqual(['committed'])
    const failed = await post(notesApp(passes, { answer, commitError: new Error('x') }))
    expect(failed.status).toBe(500)
    expect(seen).toEqual(['committed'])
  })
})

describe('beforeScope: a thrown error', () => {
  it.each<[string, BeforeScope<Note, unknown>]>([
    ['a rejected promise', () => Promise.reject(new Error('gizli ayrıntı'))],
    [
      'a synchronous throw',
      () => {
        throw new Error('gizli ayrıntı')
      },
    ],
  ])('%s answers 500 without opening the scope or echoing the message', async (_name, before) => {
    const f = notesApp(before)
    const res = await post(f)
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual(failure('internal_error'))
    expect(f.steps).toEqual(['session', 'validate', 'beforeScope'])
    expect(f.logText()).not.toContain('gizli')
  })

  it.each([
    ['a lost connection', 'ECONNREFUSED', 503],
    ['a statement timeout', '57014', 503],
    ['a refused argument', 'QK010', 400],
  ])('%s (%s) answers %i without opening the scope', async (_name, code, status) => {
    const f = notesApp(() => Promise.reject(Object.assign(new Error('x'), { code })))
    const res = await post(f)
    expect(res.status).toBe(status)
    expect(f.scopes).toEqual([])
  })
})

describe('the order of a project request', () => {
  it('session, validation, beforeScope, scope, handler', async () => {
    const f = notesApp(passes)
    await post(f)
    expect(f.steps).toEqual(['session', 'validate', 'beforeScope', 'runScope', 'handler'])
  })

  it('no session: 401 before the project id, the body and beforeScope', async () => {
    const f = notesApp(passes, { signedIn: false })
    for (const path of [NOTES, '/api/projects/proje/notes']) {
      const res = await post(f, { body: '{"text":' }, path)
      expect(res.status).toBe(401)
      expect(await res.json()).toEqual(failure('not_authenticated'))
    }
    expect((await call(f.app, NOTES, { body: { text: 'a' } })).status).toBe(401)
    expect(f.steps).toEqual(['session', 'session'])
  })

  it('a malformed project id: 404 before the body and beforeScope', async () => {
    const f = notesApp(passes)
    const res = await post(f, { body: '{"text":' }, '/api/projects/proje/notes')
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual(failure('not_found'))
    expect(f.steps).toEqual(['session'])
  })

  it('a refused body: 400 before beforeScope', async () => {
    const f = notesApp(passes)
    const malformed = await post(f, { body: '{"text":' })
    expect(malformed.status).toBe(400)
    expect(await malformed.json()).toEqual(failure('invalid_request'))
    const invalid = await post(f, { body: { text: 1 } })
    expect(invalid.status).toBe(400)
    expect(await invalid.json()).toEqual(
      failure('validation_failed', { fields: [{ field: 'text', rule: 'required' }] }),
    )
    expect(f.steps).toEqual(['session', 'session', 'validate'])
  })

  it('the request guards (403, 413, 415) answer before beforeScope', async () => {
    const f = notesApp(passes)
    expect((await post(f, { noOrigin: true })).status).toBe(403)
    expect((await post(f, { headers: { 'content-type': 'text/plain' } })).status).toBe(415)
    expect((await post(f, { body: { text: 'x'.repeat(9000) } })).status).toBe(413)
    expect(f.contexts).toEqual([])
    expect(f.scopes).toEqual([])
  })
})

describe('beforeScope: types', () => {
  // Checked by tsc (pnpm typecheck): an unused @ts-expect-error is an error there.
  it('a short circuit carries an error reply only', () => {
    const success: BeforeScope<Note, string> = () =>
      // @ts-expect-error -- a success reply cannot skip the scope
      Promise.resolve({ ok: false, reply: { ok: true, status: 200, data: null } })
    const status: BeforeScope<Note, string> = () =>
      // @ts-expect-error -- an error reply cannot carry a success status
      Promise.resolve({ ok: false, reply: { ok: false, status: 200, code: 'conflict' } })
    const either: BeforeScope<Note, string> = () =>
      // @ts-expect-error -- replyOk's type is any reply, which may be a success
      Promise.resolve({ ok: false, reply: replyOk(null) })
    const bare: BeforeScope<Note, string> = () =>
      // @ts-expect-error -- the value must say ok: true
      Promise.resolve('önce')
    const error: BeforeScope<Note, string> = () =>
      Promise.resolve({ ok: false, reply: replyNotFound })
    expect([success, status, either, bare, error]).toHaveLength(5)
  })
})

describe('GET /api/projects/:projectId through the new signature', () => {
  /** Answers the project row of the one query the handler runs. */
  const rowTx = (row: object): ScopedDb => {
    const query = {
      select: () => query,
      where: () => query,
      executeTakeFirst: () => Promise.resolve(row),
    }
    return { selectFrom: () => query } as unknown as ScopedDb
  }

  function projectApp(myAccounts: ProjectStore['myAccounts']): { app: Hono; opened: () => number } {
    let opened = 0
    const tx = rowTx({
      id: PROJECT,
      account_id: ACCOUNT,
      name: 'Proje Bir',
      code: null,
      timezone: 'UTC',
      status: 'active',
      current_definition_id: null,
      created_at: new Date('2026-12-21T10:00:00.000Z'),
      packages: null,
      installs: 0,
      install_id: null,
      install_created_at: null,
      demo_sample: 'sample.1',
      demo_ready_at: null,
    })
    const runScope: ScopeRunner = async (_request, fn) => {
      opened += 1
      return { value: await fn(tx, SCOPE) }
    }
    const app = testApp({
      store: scriptedStore({ sessionUser: () => Promise.resolve(USER) }),
      projects: { store: scriptedProjectStore({ myAccounts }), runScope },
    })
    return { app, opened: () => opened }
  }

  it('answers the project with its account name from the account list', async () => {
    const { app } = projectApp(() =>
      Promise.resolve([{ id: ACCOUNT, name: 'Örnek Firma', status: 'active', role: 'owner' }]),
    )
    const res = await call(app, `/api/projects/${PROJECT}`, { cookie: COOKIE })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      success: true,
      error: null,
      data: {
        project: {
          id: PROJECT,
          accountId: ACCOUNT,
          accountName: 'Örnek Firma',
          name: 'Proje Bir',
          code: null,
          timezone: 'UTC',
          status: 'active',
          setupPending: true,
          createdAt: '2026-12-21T10:00:00.000Z',
          isDemo: true,
          demoReady: false,
          packages: [],
          remainingInstalls: 5,
        },
        access: { accountRole: 'owner', isMember: true, roleKeys: [], peopleLevel: null },
        install: null,
      },
    })
  })

  it('an account missing from the list is 404, decided inside the scope as before', async () => {
    const { app, opened } = projectApp(() => Promise.resolve([]))
    const res = await call(app, `/api/projects/${PROJECT}`, { cookie: COOKIE })
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual(failure('not_found'))
    expect(opened()).toBe(1)
  })

  it('a failed account list answers 500 and opens no scope', async () => {
    const { app, opened } = projectApp(() => Promise.reject(new Error('x')))
    const res = await call(app, `/api/projects/${PROJECT}`, { cookie: COOKIE })
    expect(res.status).toBe(500)
    expect(opened()).toBe(0)
  })
})
