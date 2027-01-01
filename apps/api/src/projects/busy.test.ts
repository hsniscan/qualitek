// Which requests need a slot for a change, and what a request is told when its turn or its slot did
// not come (decision 0018). Every route that writes is in the table by hand, beside the route table
// of access/route-table.test.ts: a new one fails here until somebody says what it locks. For one
// more route inside a project that is one line, in test-support/project-bodies.ts.
import { ProjectBusyError } from '@qualitek/db/query'
import type { Hono } from 'hono'
import { describe, expect, it } from 'vitest'
import { call, captureLogger, scriptedStore, testApp } from '../test-support/fakes.ts'
import { gateFixture } from '../test-support/gate-fixture.ts'
import { failure } from '../test-support/installs.ts'
import {
  ACCOUNT,
  COOKIE,
  OTHER,
  PARTY,
  peopleFixture,
  PROJECT,
  TOKEN,
  USER,
  WRITES,
} from '../test-support/people.ts'
import { PROJECT_BODIES } from '../test-support/project-bodies.ts'
import { SAMPLE_TYPE, SAMPLE_VIEW } from '../test-support/sample-definition.ts'
import { ChangesBusyError, type ChangeOf, type ChangeSlots } from './change-slots.ts'
import { projectRoute, registeredRoute, replyOk } from './project-route.ts'

/** The key of the slot a request asks for, always for the person of the session; and a good body. */
interface Row {
  readonly key: string
  readonly body: object
}

const target = { userId: OTHER }
const onAccount = (body: object): Row => ({ key: ACCOUNT, body })
const byPerson = (body: object): Row => ({ key: USER.userId, body })

const LOCKING: Readonly<Record<string, Row>> = {
  ...Object.fromEntries(
    Object.entries(PROJECT_BODIES).map(([path, body]) => [
      `/api/projects/:projectId${path}`,
      { key: PROJECT, body },
    ]),
  ),
  '/api/accounts/:accountId/owners/add': onAccount(target),
  '/api/accounts/:accountId/owners/remove': onAccount(target),
  '/api/accounts/:accountId/people/remove': onAccount(target),
  '/api/accounts/:accountId/projects': onAccount({
    ...{ id: PARTY, name: 'Yeni Proje', code: null, timezone: 'UTC' },
  }),
  '/api/accounts/:accountId/projects/:projectId/delete': onAccount({ name: 'Proje' }),
  '/api/accounts/:accountId/projects/:projectId/restore': onAccount({}),
  '/api/accounts/:accountId/templates/:templateId/rename': onAccount({ name: 'Düzen' }),
  '/api/accounts/:accountId/templates/:templateId/remove': onAccount({}),
  '/api/accounts/:accountId/close': onAccount({ name: 'Firma' }),
  '/api/accounts/:accountId/reopen': onAccount({}),
  '/api/accounts/:accountId/demo/:projectId/delete': onAccount({}),
  '/api/accounts': byPerson({ id: PARTY, name: 'Yeni Firma' }),
  '/api/invitations/accept': byPerson({ token: TOKEN }),
}

/**
 * These write too, but no account or project row: nobody waits for them or keeps them waiting. Those that write records
 * share the turn of the project and wait for it without a connection (decision 0018 §2).
 */
const OTHERS = [
  '/api/projects/:projectId/records/:type/create',
  '/api/projects/:projectId/records/:type/batch',
  '/api/projects/:projectId/records/:type/texts/bind',
  '/api/projects/:projectId/records/:type/proposals/accept',
  '/api/projects/:projectId/records/:type/proposals/reject',
  '/api/projects/:projectId/records/:type/proposals/withdraw',
  '/api/projects/:projectId/views/:viewId/arrangement',
  '/api/projects/:projectId/records/:type/:id/update',
  '/api/projects/:projectId/records/:type/:id/doubt',
  '/api/projects/:projectId/records/:type/:id/delete',
  '/api/projects/:projectId/records/:type/:id/restore',
  '/api/projects/:projectId/operations/:operationId/revert',
  '/api/projects/:projectId/fills/:table/apply',
  '/api/projects/:projectId/imports/:runId',
  '/api/projects/:projectId/records/:type/import/mappings/:mappingId',
  '/api/projects/:projectId/imports/:runId/stop',
  '/api/projects/:projectId/imports/:runId/chunks/:part',
  '/api/projects/:projectId/imports/:runId/undo/check',
  '/api/projects/:projectId/imports/:runId/undo',
  // It locks both, in a place of its own: one demo project at a time, one connection (decision 0026 §5).
  '/api/accounts/:accountId/demo',
  '/api/auth/register',
  '/api/auth/login',
  '/api/auth/logout',
  '/api/invitations/preview',
]

/** Says what slots were asked for and lets nobody in. */
function refusing(): { readonly asked: ChangeOf[]; readonly changes: ChangeSlots } {
  const asked: ChangeOf[] = []
  const run: ChangeSlots['run'] = (of) => {
    asked.push(of)
    return Promise.reject(new ChangesBusyError('refused by the test'))
  }
  return { asked, changes: { run } }
}

const addressOf = (path: string): string =>
  path
    .replace(':projectId', PROJECT)
    .replace(':accountId', ACCOUNT)
    .replace(':templateId', PARTY)
    .replace(':runId', PARTY)
    .replace(':viewId', SAMPLE_VIEW)
    .replace(':type', SAMPLE_TYPE)

describe('a slot for a change', () => {
  // A route that asks for records is a POST that reads: its filter does not belong in an address.
  const writing = (app: Hono): readonly string[] => [
    ...new Set(
      app.routes
        .filter(
          ({ method, handler }) =>
            !['GET', 'ALL'].includes(method) && registeredRoute(handler)?.mode !== 'read',
        )
        .map(({ path }) => path),
    ),
  ]

  it('every writing route is in the table', () => {
    const listed = [...Object.keys(LOCKING), ...OTHERS]
    expect(writing(peopleFixture().app).toSorted()).toEqual(listed.toSorted())
  })

  it.each(Object.entries(LOCKING))(
    'POST %s asks for one before the database does anything; without one 503',
    async (path, { key, body }) => {
      const { asked, changes } = refusing()
      const f = peopleFixture({ changes })
      const res = await call(f.app, addressOf(path), { body, cookie: COOKIE })
      expect(asked).toEqual([{ key, person: USER.userId }])
      expect([res.status, res.headers.get('retry-after')]).toEqual([503, '1'])
      expect(await res.json()).toEqual(failure('service_busy'))
      expect(f.modes).toEqual([])
      expect(f.lines()).toEqual([
        expect.objectContaining({ level: 'warn', message: 'changes busy', status: 503 }),
      ])
    },
  )

  it('reading asks for none', async () => {
    const { asked, changes } = refusing()
    const f = peopleFixture({ changes })
    for (const path of ['/people', '']) {
      await call(f.app, `/api/projects/${PROJECT}${path}`, { cookie: COOKIE })
    }
    expect(f.modes).toEqual(['read', 'read'])
    expect(asked).toEqual([])
  })

  it('nor does writing a record: its scope waits without a connection', async () => {
    const { asked, changes } = refusing()
    const f = gateFixture(
      (app, deps) => {
        projectRoute(app, deps, {
          method: 'post',
          path: '/test/records',
          mode: 'write',
          access: { kind: 'record', action: 'create', type: () => SAMPLE_TYPE },
          validate: () => ({ ok: true, value: undefined }),
          handler: () => Promise.resolve(replyOk(null, 201)),
        })
      },
      { changes },
    )
    expect((await f.send('/test/records', { body: {} })).status).toBe(201)
    expect(f.scopes).toEqual([expect.objectContaining({ mode: 'write', projectLock: 'share' })])
    expect(asked).toEqual([])
  })

  it('nor does what a person arranges on their own screen: it does not wait for the project', async () => {
    const { asked, changes } = refusing()
    const f = gateFixture(
      (app, deps) => {
        projectRoute(app, deps, {
          method: 'post',
          path: '/test/own',
          mode: 'write',
          access: { kind: 'view', view: () => SAMPLE_VIEW },
          validate: () => ({ ok: true, value: undefined }),
          handler: () => Promise.resolve(replyOk(null)),
        })
      },
      { changes },
    )
    expect((await f.send('/test/own', { body: {} })).status).toBe(200)
    expect(f.scopes).toHaveLength(1)
    expect(f.scopes[0]).not.toHaveProperty('projectLock')
    expect(asked).toEqual([])
  })
})

describe('a turn that did not come', () => {
  it.each<[string, Error, object]>([
    ['in time', new ProjectBusyError(), { message: 'project busy' }],
    [
      'because the server was closing',
      new Error('Cannot use a pool after calling end on the pool'),
      { message: 'database unreachable', kind: 'pg_pool_ended' },
    ],
  ])('%s: 503 with Retry-After, and the log names the route only', async (_why, error, line) => {
    const log = captureLogger()
    const app = testApp({
      store: scriptedStore({ sessionUser: () => Promise.resolve(USER) }),
      logger: log.logger,
      projects: { runScope: () => Promise.reject(error) },
    })
    const { path, body } = WRITES.addParty
    const res = await call(app, `/api/projects/${PROJECT}${path}`, { body, cookie: COOKIE })
    expect([res.status, res.headers.get('retry-after')]).toEqual([503, '1'])
    expect(await res.json()).toEqual(failure('service_busy'))
    expect(log.lines.map((text) => JSON.parse(text) as unknown)).toEqual([
      {
        time: expect.any(String) as unknown,
        level: 'warn',
        route: `/api/projects/:projectId${path}`,
        status: 503,
        ...line,
      },
    ])
  })
})
