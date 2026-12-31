// The HTTP layer of accounts and projects with a scripted store and a fake scope runner. The same
// flows against a real database are in projects.db.test.ts and scope.db.test.ts.
import { createHash } from 'node:crypto'
import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'
import type { ScopeRequest } from '@qualitek/db/query'
import type { AuthEnv } from '../auth/routes.ts'
import {
  call,
  captureLogger,
  scriptedProjectStore,
  scriptedStore,
  someUser,
  testApp,
  testReader,
  type TestAppOptions,
} from '../test-support/fakes.ts'
import { createChangeSlots } from './change-slots.ts'
import {
  isProjectRouteHandler,
  projectRoute,
  PROJECT_ROUTE_PREFIX,
  type ScopeRunner,
} from './project-route.ts'
import type { AccountCreateArgs, ProjectCreateArgs, ProjectStore } from './project-store.ts'

const TOKEN = 'A'.repeat(43)
const COOKIE = `qk_session=${TOKEN}`
const USER = someUser()
const A1 = '0190a000-0000-7000-8000-0000000000a1'
const A2 = '0190a000-0000-7000-8000-0000000000a2'
const P1 = '0190a000-0000-7000-8000-0000000000b1'
const P2 = '0190a000-0000-7000-8000-0000000000b2'
const P3 = '0190a000-0000-7000-8000-0000000000b3'
const AT = new Date('2026-12-21T10:00:00.000Z')
const MALFORMED = ['proje', `${P1}x`, P1.replace(/-/g, ''), '%20', `${P1.slice(0, -1)}g`]

interface Recorder {
  readonly calls: string[]
  readonly accounts: AccountCreateArgs[]
  readonly projects: ProjectCreateArgs[]
  readonly scopes: ScopeRequest[]
}

function recorder(over: Partial<ProjectStore> = {}): { store: ProjectStore; rec: Recorder } {
  const rec: Recorder = { calls: [], accounts: [], projects: [], scopes: [] }
  const inner = scriptedProjectStore(over)
  const store: ProjectStore = {
    createAccount: (args) => {
      rec.calls.push('createAccount')
      rec.accounts.push(args)
      return inner.createAccount(args)
    },
    createProject: (args) => {
      rec.calls.push('createProject')
      rec.projects.push(args)
      return inner.createProject(args)
    },
    myAccounts: (hash) => {
      rec.calls.push('myAccounts')
      return inner.myAccounts(hash)
    },
    myProjects: (hash) => {
      rec.calls.push('myProjects')
      return inner.myProjects(hash)
    },
    myDeletedProjects: (hash) => {
      rec.calls.push('myDeletedProjects')
      return inner.myDeletedProjects(hash)
    },
    myClosedAccounts: (hash) => {
      rec.calls.push('myClosedAccounts')
      return inner.myClosedAccounts(hash)
    },
    closeAccount: (args) => {
      rec.calls.push('closeAccount')
      return inner.closeAccount(args)
    },
    reopenAccount: (args) => {
      rec.calls.push('reopenAccount')
      return inner.reopenAccount(args)
    },
    deleteProject: (args) => {
      rec.calls.push('deleteProject')
      return inner.deleteProject(args)
    },
    restoreProject: (args) => {
      rec.calls.push('restoreProject')
      return inner.restoreProject(args)
    },
    templateForProject: (args) => {
      rec.calls.push('templateForProject')
      return inner.templateForProject(args)
    },
    accountTemplates: (args) => {
      rec.calls.push('accountTemplates')
      return inner.accountTemplates(args)
    },
    renameTemplate: (args) => {
      rec.calls.push('renameTemplate')
      return inner.renameTemplate(args)
    },
    removeTemplate: (args) => {
      rec.calls.push('removeTemplate')
      return inner.removeTemplate(args)
    },
    openDemo: (args) => {
      rec.calls.push('openDemo')
      return inner.openDemo(args)
    },
    markDemoReady: (args) => {
      rec.calls.push('markDemoReady')
      return inner.markDemoReady(args)
    },
    deleteDemo: (args) => {
      rec.calls.push('deleteDemo')
      return inner.deleteDemo(args)
    },
    canCreateAccount: (hash) => {
      rec.calls.push('canCreateAccount')
      return inner.canCreateAccount(hash)
    },
  }
  return { store, rec }
}

const signedIn = scriptedStore({ sessionUser: () => Promise.resolve(USER) })

function appWith(
  over: Partial<ProjectStore> = {},
  options: TestAppOptions & { scope?: ScopeRunner } = {},
): { app: ReturnType<typeof testApp>; rec: Recorder } {
  const { store, rec } = recorder(over)
  const runScope: ScopeRunner =
    options.scope ??
    ((request) => {
      rec.scopes.push(request)
      rec.calls.push('runScope')
      return Promise.resolve(null)
    })
  const app = testApp({ store: signedIn, ...options, projects: { store, runScope } })
  return { app, rec }
}

const json = async (res: Response): Promise<unknown> => res.json()
const failure = (code: string, details?: unknown): unknown => ({
  success: false,
  data: null,
  error: details === undefined ? { code } : { code, details },
})

const accountBody = { id: A1.toUpperCase(), name: '  Örnek Firma  ' }
const installBody = { id: A1, packages: ['base'] }
const revertBody = { id: A1, installId: A2 }
const projectBody = { id: P1, name: 'Proje Bir', code: ' fg-01 ', timezone: 'Europe/Istanbul' }

describe('every route needs a session', () => {
  it.each([
    ['GET', '/api/projects', undefined],
    ['POST', '/api/accounts', accountBody],
    ['POST', `/api/accounts/${A1}/projects`, projectBody],
    ['POST', `/api/accounts/${A1}/projects/${P1}/delete`, { name: 'Proje Bir' }],
    ['POST', `/api/accounts/${A1}/projects/${P1}/restore`, {}],
    ['POST', `/api/accounts/${A1}/close`, { name: 'Alfa' }],
    ['POST', `/api/accounts/${A1}/reopen`, {}],
    ['POST', `/api/accounts/${A1}/demo`, { id: P1, timezone: 'UTC', locale: 'tr' }],
    ['POST', `/api/accounts/${A1}/demo/${P1}/delete`, {}],
    ['GET', `/api/projects/${P1}`, undefined],
    ['POST', `/api/projects/${P1}/install`, installBody],
    ['POST', `/api/projects/${P1}/install/template`, { id: P1, templateId: P1 }],
    ['POST', `/api/projects/${P1}/install/revert`, revertBody],
    ['GET', '/api/packages', undefined],
  ])('%s %s answers 401 and calls nothing', async (method, path, body) => {
    const { app, rec } = appWith({}, { store: scriptedStore() })
    for (const cookie of [undefined, COOKIE, 'qk_session=kisa']) {
      const res = await call(app, path, {
        method,
        ...(body === undefined ? {} : { body }),
        ...(cookie === undefined ? {} : { cookie }),
      })
      expect(res.status).toBe(401)
      expect(await json(res)).toEqual(failure('not_authenticated'))
      expect(res.headers.get('cache-control')).toBe('no-store')
    }
    expect(rec.calls).toEqual([])
  })
})

describe('GET /api/projects', () => {
  it('joins the two lists by account in the database order and skips an orphan project', async () => {
    const { app, rec } = appWith({
      canCreateAccount: () => Promise.resolve(true),
      myAccounts: () =>
        Promise.resolve([
          { id: A2, name: 'Zeta', status: 'suspended', role: 'owner' },
          { id: A1, name: 'Alfa', status: 'active', role: null },
        ]),
      myProjects: () =>
        Promise.resolve([
          {
            id: P2,
            accountId: A1,
            name: 'Proje',
            code: null,
            timezone: 'UTC',
            status: 'archived',
            hasDefinition: true,
            createdAt: AT,
            isDemo: false,
            demoReady: false,
          },
          {
            id: P1,
            accountId: '0190a000-0000-7000-8000-0000000000ff',
            name: 'Yetim',
            code: 'X',
            timezone: 'UTC',
            status: 'active',
            hasDefinition: false,
            createdAt: AT,
            isDemo: false,
            demoReady: false,
          },
          // Deleted between the two calls: it is in the list of the deleted ones only.
          {
            id: P3,
            accountId: A1,
            name: 'Silinen',
            code: null,
            timezone: 'UTC',
            status: 'active',
            hasDefinition: true,
            createdAt: AT,
            isDemo: false,
            demoReady: false,
          },
        ]),
      myDeletedProjects: () =>
        Promise.resolve([
          {
            id: P3,
            accountId: A1,
            accountName: 'Alfa',
            name: 'Silinen',
            code: null,
            timezone: 'UTC',
            restoreUntil: AT,
            canRestore: false,
          },
        ]),
      myClosedAccounts: () => Promise.resolve([{ id: P3, name: 'Kapanan', reopenUntil: AT }]),
    })
    const res = await call(app, '/api/projects', { cookie: COOKIE })
    expect(res.status).toBe(200)
    expect(await json(res)).toEqual({
      success: true,
      error: null,
      data: {
        canCreateAccount: true,
        accounts: [
          {
            id: A2,
            name: 'Zeta',
            status: 'suspended',
            role: 'owner',
            canCreateProject: false,
            canOpenDemo: false,
            projects: [],
          },
          {
            id: A1,
            name: 'Alfa',
            status: 'active',
            role: null,
            canCreateProject: false,
            canOpenDemo: false,
            projects: [
              {
                id: P2,
                name: 'Proje',
                code: null,
                timezone: 'UTC',
                status: 'archived',
                setupPending: false,
                createdAt: '2026-12-21T10:00:00.000Z',
                isDemo: false,
                demoReady: false,
              },
            ],
          },
        ],
        deletedProjects: [
          {
            id: P3,
            accountId: A1,
            accountName: 'Alfa',
            name: 'Silinen',
            code: null,
            timezone: 'UTC',
            restoreUntil: '2026-12-21T10:00:00.000Z',
            canRestore: false,
          },
        ],
        closedAccounts: [{ id: P3, name: 'Kapanan', reopenUntil: '2026-12-21T10:00:00.000Z' }],
      },
    })
    expect(rec.calls).toEqual([
      'canCreateAccount',
      'myAccounts',
      'myProjects',
      'myDeletedProjects',
      'myClosedAccounts',
    ])
  })

  it.each([true, false])(
    'says whether the person can create an account as the database answers it: %s',
    async (answer) => {
      const asked: Buffer[] = []
      const { app } = appWith({
        canCreateAccount: (hash) => {
          asked.push(hash)
          return Promise.resolve(answer)
        },
        myAccounts: () => Promise.resolve([]),
        myProjects: () => Promise.resolve([]),
        myDeletedProjects: () => Promise.resolve([]),
        myClosedAccounts: () => Promise.resolve([]),
      })
      const res = await call(app, '/api/projects', { cookie: COOKIE })
      expect(await json(res)).toMatchObject({ data: { canCreateAccount: answer, accounts: [] } })
      expect(asked).toEqual([createHash('sha256').update(Buffer.from(TOKEN, 'base64url')).digest()])
    },
  )

  it('a status or role outside the documented sets is a 500, never passed on', async () => {
    const { createPgProjectStore } = await import('./project-store.ts')
    const rows = (status: string, role: string | null): { query: () => Promise<unknown> } => ({
      query: () =>
        Promise.resolve({ rows: [{ account_id: A1, name: 'A', status, account_role: role }] }),
    })
    for (const [status, role] of [
      ['frozen', 'owner'],
      ['active', 'admin'],
    ] as const) {
      const store = createPgProjectStore(rows(status, role) as never)
      const { app } = appWith({
        canCreateAccount: () => Promise.resolve(true),
        myAccounts: store.myAccounts,
        myProjects: () => Promise.resolve([]),
        myDeletedProjects: () => Promise.resolve([]),
        myClosedAccounts: () => Promise.resolve([]),
      })
      const res = await call(app, '/api/projects', { cookie: COOKIE })
      expect(res.status).toBe(500)
      expect(await json(res)).toEqual(failure('internal_error'))
    }
  })

  it('an owner of an active account may create projects', async () => {
    const { app } = appWith({
      canCreateAccount: () => Promise.resolve(false),
      myAccounts: () => Promise.resolve([{ id: A1, name: 'A', status: 'active', role: 'owner' }]),
      myProjects: () => Promise.resolve([]),
      myDeletedProjects: () => Promise.resolve([]),
      myClosedAccounts: () => Promise.resolve([]),
    })
    const body = (await json(await call(app, '/api/projects', { cookie: COOKIE }))) as {
      data: { accounts: { canCreateProject: boolean }[] }
    }
    expect(body.data.accounts[0]?.canCreateProject).toBe(true)
  })
})

describe('POST /api/accounts', () => {
  const stored = { id: A1, name: 'Kayıtlı Ad', status: 'active' as const, createdAt: AT }

  it('creates (201), passes the lower-case id and trimmed name, logs ids only', async () => {
    const log = captureLogger()
    const { app, rec } = appWith(
      { createAccount: () => Promise.resolve({ outcome: 'created', account: stored }) },
      { logger: log.logger },
    )
    const res = await call(app, '/api/accounts', { body: accountBody, cookie: COOKIE })
    expect(res.status).toBe(201)
    expect(await json(res)).toEqual({
      success: true,
      error: null,
      data: {
        account: {
          id: A1,
          name: 'Kayıtlı Ad',
          status: 'active',
          role: 'owner',
          canCreateProject: true,
          canOpenDemo: false,
          projects: [],
        },
      },
    })
    expect(rec.accounts).toEqual([
      { tokenHash: expect.any(Buffer) as Buffer, id: A1, name: 'Örnek Firma' },
    ])
    const lines = log.lines.map((line) => JSON.parse(line) as Record<string, unknown>)
    expect(lines).toEqual([
      expect.objectContaining({ message: 'account created', userId: USER.userId, accountId: A1 }),
    ])
    expect(Object.keys(lines[0] ?? {}).toSorted()).toEqual(
      ['accountId', 'level', 'message', 'time', 'userId'].toSorted(),
    )
    expect(log.text()).not.toContain('Örnek')
    expect(log.text()).not.toContain('Kayıtlı')
  })

  it('a replay answers 200 with the stored row', async () => {
    const { app } = appWith({
      createAccount: () =>
        Promise.resolve({ outcome: 'replayed', account: { ...stored, status: 'suspended' } }),
    })
    const res = await call(app, '/api/accounts', { body: accountBody, cookie: COOKIE })
    expect(res.status).toBe(200)
    expect(await json(res)).toMatchObject({
      data: { account: { name: 'Kayıtlı Ad', status: 'suspended', canCreateProject: false } },
    })
  })

  it.each([
    ['conflict', 409],
    ['limit_reached', 409],
    ['not_authenticated', 401],
  ] as const)('%s answers %i', async (outcome, status) => {
    const { app } = appWith({ createAccount: () => Promise.resolve({ outcome }) })
    const res = await call(app, '/api/accounts', { body: accountBody, cookie: COOKIE })
    expect(res.status).toBe(status)
    expect(await json(res)).toEqual(failure(outcome))
  })

  it('refuses a malformed body before calling the store', async () => {
    const { app, rec } = appWith()
    const bad = await call(app, '/api/accounts', { body: '{"id":', cookie: COOKIE })
    expect(bad.status).toBe(400)
    expect(await json(bad)).toEqual(failure('invalid_request'))
    const invalid = await call(app, '/api/accounts', {
      body: { id: 'x', name: 'a'.repeat(121) },
      cookie: COOKIE,
    })
    expect(invalid.status).toBe(400)
    expect(await json(invalid)).toEqual(
      failure('validation_failed', {
        fields: [
          { field: 'id', rule: 'invalid' },
          { field: 'name', rule: 'too_long' },
        ],
      }),
    )
    expect(rec.calls).toEqual([])
  })

  it.each([
    ['id', { field: 'id', rule: 'invalid' }],
    ['name', { field: 'name', rule: 'required' }],
  ])('a body without the %s key answers 400 without a store call', async (key, problem) => {
    const { app, rec } = appWith()
    const body = Object.fromEntries(Object.entries(accountBody).filter(([k]) => k !== key))
    const res = await call(app, '/api/accounts', { body, cookie: COOKIE })
    expect(res.status).toBe(400)
    expect(await json(res)).toEqual(failure('validation_failed', { fields: [problem] }))
    expect(rec.calls).toEqual([])
  })
})

/** A pg error as the driver raises it, with a message that must never be echoed. */
const pgError = (code: string, message: string): Error =>
  Object.assign(new Error(message), { code, routine: 'exec_stmt_raise' })

describe('POST /api/accounts/:accountId/projects', () => {
  const stored = {
    id: P1,
    accountId: A1,
    name: 'Kayıtlı Proje',
    code: 'FG-01',
    timezone: 'Europe/Istanbul',
    status: 'active' as const,
    createdAt: AT,
  }

  it('creates (201) with the normalised code and logs ids only', async () => {
    const log = captureLogger()
    const { app, rec } = appWith(
      { createProject: () => Promise.resolve({ outcome: 'created', project: stored }) },
      { logger: log.logger },
    )
    const res = await call(app, `/api/accounts/${A1.toUpperCase()}/projects`, {
      body: projectBody,
      cookie: COOKIE,
    })
    expect(res.status).toBe(201)
    expect(await json(res)).toEqual({
      success: true,
      error: null,
      data: {
        project: {
          id: P1,
          accountId: A1,
          name: 'Kayıtlı Proje',
          code: 'FG-01',
          timezone: 'Europe/Istanbul',
          status: 'active',
          setupPending: true,
          createdAt: '2026-12-21T10:00:00.000Z',
        },
      },
    })
    expect(rec.projects).toEqual([
      {
        tokenHash: expect.any(Buffer) as Buffer,
        id: P1,
        accountId: A1,
        name: 'Proje Bir',
        code: 'FG-01',
        timezone: 'Europe/Istanbul',
      },
    ])
    expect(log.lines.map((line) => JSON.parse(line) as unknown)).toEqual([
      expect.objectContaining({ message: 'project created', userId: USER.userId, projectId: P1 }),
    ])
    expect(log.text()).not.toContain(A1)
  })

  it.each([
    ['replayed', 200, undefined],
    ['forbidden', 403, 'forbidden'],
    ['not_found', 404, 'not_found'],
    ['code_taken', 409, 'code_taken'],
    ['conflict', 409, 'conflict'],
    ['limit_reached', 409, 'limit_reached'],
    ['not_authenticated', 401, 'not_authenticated'],
  ] as const)('%s answers %i', async (outcome, status, code) => {
    const { app } = appWith({
      createProject: () =>
        Promise.resolve(
          outcome === 'replayed' ? { outcome, project: stored } : { outcome: outcome },
        ),
      myProjects: () =>
        Promise.resolve([{ ...stored, hasDefinition: false, isDemo: false, demoReady: false }]),
    })
    const res = await call(app, `/api/accounts/${A1}/projects`, {
      body: projectBody,
      cookie: COOKIE,
    })
    expect(res.status).toBe(status)
    if (code !== undefined) expect(await json(res)).toEqual(failure(code))
  })

  it('trash_full answers 409 with the time after which there is room', async () => {
    const { app } = appWith({
      createProject: () => Promise.resolve({ outcome: 'trash_full', retryAfterSeconds: 7200 }),
    })
    const path = `/api/accounts/${A1}/projects`
    const res = await call(app, path, { body: projectBody, cookie: COOKIE })
    expect([res.status, res.headers.get('retry-after')]).toEqual([409, '7200'])
    expect(await json(res)).toEqual(failure('trash_full', { retryAfterSeconds: 7200 }))
  })

  it('a repeated creation of a project that is not visible any more answers 404', async () => {
    const { app } = appWith({
      createProject: () => Promise.resolve({ outcome: 'replayed', project: stored }),
      myProjects: () => Promise.resolve([]),
      myDeletedProjects: () => Promise.resolve([]),
      myClosedAccounts: () => Promise.resolve([]),
    })
    const res = await call(app, `/api/accounts/${A1}/projects`, {
      body: projectBody,
      cookie: COOKIE,
    })
    expect(res.status).toBe(404)
    expect(await json(res)).toEqual(failure('not_found'))
  })

  it('a body without the code key is accepted and passes code null', async () => {
    const { app, rec } = appWith({
      createProject: () => Promise.resolve({ outcome: 'created', project: stored }),
    })
    const res = await call(app, `/api/accounts/${A1}/projects`, {
      body: '{"id":"' + P1 + '","name":"x","timezone":"UTC"}',
      cookie: COOKIE,
    })
    expect(res.status).toBe(201)
    expect(rec.projects).toEqual([
      expect.objectContaining({ id: P1, name: 'x', code: null, timezone: 'UTC' }),
    ])
  })

  it.each([
    ['id', { field: 'id', rule: 'invalid' }],
    ['name', { field: 'name', rule: 'required' }],
    ['timezone', { field: 'timezone', rule: 'required' }],
  ])('a body without the %s key answers 400 without a store call', async (key, problem) => {
    const { app, rec } = appWith()
    const body = Object.fromEntries(Object.entries(projectBody).filter(([k]) => k !== key))
    const res = await call(app, `/api/accounts/${A1}/projects`, { body, cookie: COOKIE })
    expect(res.status).toBe(400)
    expect(await json(res)).toEqual(failure('validation_failed', { fields: [problem] }))
    expect(rec.calls).toEqual([])
  })

  it('passes the canonical name of a legacy time zone to the store', async () => {
    const { app, rec } = appWith({
      createProject: () => Promise.resolve({ outcome: 'created', project: stored }),
    })
    await call(app, `/api/accounts/${A1}/projects`, {
      body: { ...projectBody, timezone: 'Asia/Calcutta' },
      cookie: COOKIE,
    })
    expect(rec.projects.map((p) => p.timezone)).toEqual(['Asia/Kolkata'])
  })

  it.each(MALFORMED)('a malformed account id %s answers 404 without a store call', async (id) => {
    const { app, rec } = appWith()
    const res = await call(app, `/api/accounts/${id}/projects`, {
      body: projectBody,
      cookie: COOKIE,
    })
    expect(res.status).toBe(404)
    expect(await json(res)).toEqual(failure('not_found'))
    expect(rec.calls).toEqual([])
  })

  it.each([
    ['p_timezone', 'timezone', 'invalid'],
    ['p_code', 'code', 'invalid'],
    ['p_name', 'name', 'invalid_characters'],
    ['p_project_id', 'id', 'invalid'],
  ])(
    'QK010 naming %s is a field error on %s (%s), never echoing the message',
    async (arg, field, rule) => {
      const log = captureLogger()
      const { app } = appWith(
        { createProject: () => Promise.reject(pgError('QK010', `app: invalid argument ${arg}`)) },
        { logger: log.logger },
      )
      const res = await call(app, `/api/accounts/${A1}/projects`, {
        body: projectBody,
        cookie: COOKIE,
      })
      expect(res.status).toBe(400)
      const text = await res.text()
      expect(JSON.parse(text)).toEqual(failure('validation_failed', { fields: [{ field, rule }] }))
      expect(text).not.toContain('app:')
      expect(log.text()).not.toContain('invalid argument')
    },
  )

  it('an unmapped QK010 answers 400 invalid_request', async () => {
    for (const message of ['app: invalid argument p_account_id', 'app: something else']) {
      const { app } = appWith({ createProject: () => Promise.reject(pgError('QK010', message)) })
      const res = await call(app, `/api/accounts/${A1}/projects`, {
        body: projectBody,
        cookie: COOKIE,
      })
      expect(res.status).toBe(400)
      expect(await json(res)).toEqual(failure('invalid_request'))
    }
  })

  it('QK012 answers 500 internal_error, logged by sqlstate and routine only', async () => {
    const log = captureLogger()
    const { app } = appWith(
      {
        createProject: () =>
          Promise.reject(pgError('QK012', 'app: app_project_create requires read committed')),
      },
      { logger: log.logger },
    )
    const res = await call(app, `/api/accounts/${A1}/projects`, {
      body: projectBody,
      cookie: COOKIE,
    })
    expect(res.status).toBe(500)
    expect(await json(res)).toEqual(failure('internal_error'))
    expect(log.text()).toContain('"sqlstate":"QK012"')
    expect(log.text()).not.toContain('read committed')
  })

  // The database decides the letter-or-digit rule; on a newer Unicode version Node may accept a
  // name the database refuses (decision 0010, "Bilinen sınırlar").
  it('an account name the database refuses (QK010 p_name) is a field error, never echoed', async () => {
    const log = captureLogger()
    const { app } = appWith(
      { createAccount: () => Promise.reject(pgError('QK010', 'app: invalid argument p_name')) },
      { logger: log.logger },
    )
    const res = await call(app, '/api/accounts', { body: accountBody, cookie: COOKIE })
    expect(res.status).toBe(400)
    const text = await res.text()
    expect(JSON.parse(text)).toEqual(
      failure('validation_failed', { fields: [{ field: 'name', rule: 'invalid_characters' }] }),
    )
    expect(text).not.toContain('app:')
    expect(log.text()).not.toContain('invalid argument')
    expect(log.text()).not.toContain('Örnek Firma')
  })

  it('a lost connection answers 503', async () => {
    const { app } = appWith({
      createAccount: () => Promise.reject(Object.assign(new Error('x'), { code: 'ECONNREFUSED' })),
    })
    const res = await call(app, '/api/accounts', { body: accountBody, cookie: COOKIE })
    expect(res.status).toBe(503)
    expect(await json(res)).toEqual(failure('service_busy'))
  })
})

describe('GET /api/projects/:projectId', () => {
  it('opens a read scope with the lower-case id after the account list; no access is 404', async () => {
    const { app, rec } = appWith({ myAccounts: () => Promise.resolve([]) })
    const res = await call(app, `/api/projects/${P1.toUpperCase()}`, { cookie: COOKIE })
    expect(res.status).toBe(404)
    expect(await json(res)).toEqual(failure('not_found'))
    expect(rec.calls).toEqual(['myAccounts', 'runScope'])
    expect(rec.scopes).toEqual([
      { tokenHash: expect.any(Buffer) as Buffer, userId: USER.userId, projectId: P1, mode: 'read' },
    ])
  })

  it.each(MALFORMED)('a malformed id %s answers the same 404 without any call', async (id) => {
    const { app, rec } = appWith({ myAccounts: () => Promise.resolve([]) })
    const malformed = await call(app, `/api/projects/${id}`, { cookie: COOKIE })
    const unknown = await call(app, `/api/projects/${P2}`, { cookie: COOKIE })
    expect(malformed.status).toBe(404)
    expect(await malformed.text()).toBe(await unknown.text())
    expect([...malformed.headers.entries()]).toEqual([...unknown.headers.entries()])
    expect(rec.calls).toEqual(['myAccounts', 'runScope'])
  })
})

describe('guards and headers on the new routes', () => {
  const routes = [
    ['GET', '/api/projects', undefined],
    ['POST', '/api/accounts', accountBody],
    ['POST', `/api/accounts/${A1}/projects`, projectBody],
    ['POST', `/api/accounts/${A1}/projects/${P1}/delete`, { name: 'Proje Bir' }],
    ['POST', `/api/accounts/${A1}/projects/${P1}/restore`, {}],
    ['POST', `/api/accounts/${A1}/close`, { name: 'Alfa' }],
    ['POST', `/api/accounts/${A1}/reopen`, {}],
    ['GET', `/api/projects/${P1}`, undefined],
    ['POST', `/api/projects/${P1}/install`, installBody],
    ['POST', `/api/projects/${P1}/install/template`, { id: P1, templateId: P1 }],
    ['POST', `/api/projects/${P1}/install/revert`, revertBody],
    ['GET', '/api/packages', undefined],
  ] as const

  it.each(routes)(
    '%s %s carries no-store, nosniff and Referrer-Policy',
    async (method, path, body) => {
      const { app } = appWith({
        myAccounts: () => Promise.resolve([]),
        myProjects: () => Promise.resolve([]),
        myDeletedProjects: () => Promise.resolve([]),
        myClosedAccounts: () => Promise.resolve([]),
        createAccount: () => Promise.resolve({ outcome: 'conflict' }),
        createProject: () => Promise.resolve({ outcome: 'conflict' }),
        deleteProject: () => Promise.resolve({ outcome: 'forbidden' }),
        restoreProject: () => Promise.resolve({ outcome: 'forbidden' }),
        closeAccount: () => Promise.resolve({ outcome: 'forbidden' }),
        reopenAccount: () => Promise.resolve({ outcome: 'forbidden' }),
      })
      const res = await call(app, path, {
        method,
        ...(body === undefined ? {} : { body }),
        cookie: COOKIE,
      })
      expect(res.headers.get('cache-control')).toBe('no-store')
      expect(res.headers.get('x-content-type-options')).toBe('nosniff')
      expect(res.headers.get('referrer-policy')).toBe('same-origin')
    },
  )

  it.each(routes.filter(([method]) => method === 'POST'))(
    '%s %s: 403 without Origin, 413 above 8 KiB, 415 for another type; no store call',
    async (_method, path, body) => {
      const { app, rec } = appWith()
      const noOrigin = await call(app, path, { body, cookie: COOKIE, noOrigin: true })
      expect(noOrigin.status).toBe(403)
      expect(await json(noOrigin)).toEqual(failure('origin_rejected'))
      const big = await call(app, path, {
        body: { ...body, pad: 'x'.repeat(9000) },
        cookie: COOKIE,
      })
      expect(big.status).toBe(413)
      const text = await call(app, path, {
        body: JSON.stringify(body),
        cookie: COOKIE,
        headers: { 'content-type': 'text/plain' },
      })
      expect(text.status).toBe(415)
      expect(rec.calls).toEqual([])
    },
  )
})

describe('projectRoute', () => {
  const deps = {
    sessions: signedIn,
    cookie: { name: 'qk_session', secure: false } as const,
    runScope: (() => Promise.resolve(null)) as ScopeRunner,
    changes: createChangeSlots(),
    reader: testReader(),
  }

  it('refuses a write route without validation and a path not starting with /', () => {
    const app = new Hono<AuthEnv>()
    expect(() => {
      projectRoute(app, deps, {
        method: 'post',
        path: '/x',
        mode: 'write',
        access: { kind: 'account_owner' },
        handler: () => Promise.reject(new Error('never')),
      })
    }).toThrow('validate')
    expect(() => {
      projectRoute(app, deps, {
        method: 'get',
        path: 'x',
        mode: 'read',
        access: { kind: 'project' },
        handler: () => Promise.reject(new Error('never')),
      })
    }).toThrow('path')
  })

  it('validates the body before the scope: invalid JSON and field errors never open it', async () => {
    const scopes: ScopeRequest[] = []
    const app = new Hono<AuthEnv>()
    projectRoute(
      app,
      { ...deps, runScope: (request) => (scopes.push(request), Promise.resolve(null)) },
      {
        method: 'post',
        path: '/notes',
        mode: 'write',
        access: { kind: 'account_owner' },
        validate: (body) =>
          typeof body['text'] === 'string'
            ? { ok: true, value: body['text'] }
            : { ok: false, fields: [{ field: 'text', rule: 'required' }] },
        handler: () => Promise.reject(new Error('never')),
      },
    )
    const path = `${PROJECT_ROUTE_PREFIX.replace(':projectId', P1)}/notes`
    const bad = await call(app, path, { body: '[1]', cookie: COOKIE })
    expect(bad.status).toBe(400)
    const invalid = await call(app, path, { body: {}, cookie: COOKIE })
    expect(await json(invalid)).toEqual(
      failure('validation_failed', { fields: [{ field: 'text', rule: 'required' }] }),
    )
    expect(scopes).toEqual([])
    const valid = await call(app, path, { body: { text: 'a' }, cookie: COOKIE })
    expect(valid.status).toBe(404)
    expect(scopes.map((s) => s.mode)).toEqual(['write'])
  })

  it('answers a handler reply, success or error', async () => {
    const app = new Hono<AuthEnv>()
    const scope = {
      userId: USER.userId,
      accountId: A1,
      projectId: P1,
      accountRole: null,
      isMember: true,
      roleKeys: [],
      partyId: null,
      projectStatus: 'active',
      hasDefinition: false,
      definitionVersionId: null,
    } as const
    const runScope: ScopeRunner = async (_request, fn) => ({
      value: await fn({} as never, scope),
    })
    projectRoute(
      app,
      { ...deps, runScope },
      {
        method: 'get',
        path: '/ok',
        mode: 'read',
        access: { kind: 'project' },
        handler: (_tx, s) =>
          Promise.resolve({ ok: true, status: 200, data: { project: s.projectId } }),
      },
    )
    projectRoute(
      app,
      { ...deps, runScope },
      {
        method: 'get',
        path: '/no',
        mode: 'read',
        access: { kind: 'project' },
        handler: () =>
          Promise.resolve({ ok: false, status: 409, code: 'conflict', details: { n: 1 } }),
      },
    )
    const base = PROJECT_ROUTE_PREFIX.replace(':projectId', P1)
    const good = await call(app, `${base}/ok`, { cookie: COOKIE })
    expect(await json(good)).toEqual({ success: true, data: { project: P1 }, error: null })
    const no = await call(app, `${base}/no`, { cookie: COOKIE })
    expect(no.status).toBe(409)
    expect(await json(no)).toEqual(failure('conflict', { n: 1 }))
  })
})

describe('route table', () => {
  /** Routes under /api/projects/:projectId whose handler projectRoute did not register. */
  const unscoped = (app: Hono): string[] =>
    app.routes
      .filter(
        (r) =>
          r.method !== 'ALL' &&
          (r.path === PROJECT_ROUTE_PREFIX || r.path.startsWith(`${PROJECT_ROUTE_PREFIX}/`)),
      )
      .filter((r) => !isProjectRouteHandler(r.handler))
      .map((r) => `${r.method} ${r.path}`)

  it('every route under /api/projects/:projectId was registered with projectRoute', () => {
    const app = testApp()
    const inside = app.routes.filter((r) => r.path.startsWith(PROJECT_ROUTE_PREFIX))
    expect(inside.length).toBeGreaterThan(0)
    const names = inside.map((r) => `${r.method} ${r.path}`)
    expect(names).toContain(`GET ${PROJECT_ROUTE_PREFIX}`)
    expect(names).toContain(`POST ${PROJECT_ROUTE_PREFIX}/install`)
    expect(names).toContain(`POST ${PROJECT_ROUTE_PREFIX}/install/revert`)
    expect(unscoped(app)).toEqual([])
  })

  it('the check catches a route registered any other way', () => {
    const app = testApp()
    app.get(`${PROJECT_ROUTE_PREFIX}/raw`, (c) => c.text('unscoped'))
    expect(unscoped(app)).toEqual([`GET ${PROJECT_ROUTE_PREFIX}/raw`])
  })
})
