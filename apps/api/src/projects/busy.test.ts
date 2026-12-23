// Which requests need a slot for a change, and what a request is told when its turn or its slot did
// not come (decision 0018). Every route that writes is in the table by hand, beside the route table
// of access/route-table.test.ts: a new one fails here until somebody says what it locks. For one
// more route inside a project that is one line: its path and `inProject` with a body it accepts.
import { ProjectBusyError } from '@qualitek/db/query'
import type { Hono } from 'hono'
import { describe, expect, it } from 'vitest'
import { call, captureLogger, scriptedStore, testApp } from '../test-support/fakes.ts'
import { gateFixture } from '../test-support/gate-fixture.ts'
import { failure } from '../test-support/installs.ts'
import {
  ACCOUNT,
  COOKIE,
  INVITATION,
  OTHER,
  PARTY,
  peopleFixture,
  PROJECT,
  TOKEN,
  USER,
  WRITES,
} from '../test-support/people.ts'
import { SAMPLE_TYPE } from '../test-support/sample-definition.ts'
import { ChangesBusyError, type ChangeOf, type ChangeSlots } from './change-slots.ts'
import { projectRoute, replyOk } from './project-route.ts'

/** The key of the slot a request asks for, always for the person of the session; and a good body. */
interface Row {
  readonly key: string
  readonly body: object
}

const target = { userId: OTHER }
const inProject = (body: object): Row => ({ key: PROJECT, body })
const onAccount = (body: object): Row => ({ key: ACCOUNT, body })
const byPerson = (body: object): Row => ({ key: USER.userId, body })

const LOCKING: Readonly<Record<string, Row>> = {
  ...Object.fromEntries(
    Object.values(WRITES).map(({ path, body }) => [
      `/api/projects/:projectId${path}`,
      inProject(body),
    ]),
  ),
  '/api/projects/:projectId/install': inProject({ id: INVITATION, packages: ['base'] }),
  '/api/projects/:projectId/install/revert': inProject({ id: INVITATION, installId: PARTY }),
  // Asking for the effect and confirming it are the same route: both need a slot.
  '/api/projects/:projectId/roles/change': inProject({
    ...{ id: INVITATION, baseVersionId: PARTY, confirmed: null },
    change: { kind: 'rename', role: 'clerk', label: { tr: 'Masa', en: 'Desk' } },
  }),
  '/api/projects/:projectId/roles/revert': inProject({
    ...{ id: INVITATION, patchId: PARTY, confirmed: null },
  }),
  '/api/accounts/:accountId/owners/add': onAccount(target),
  '/api/accounts/:accountId/owners/remove': onAccount(target),
  '/api/accounts/:accountId/people/remove': onAccount(target),
  '/api/accounts/:accountId/projects': onAccount({
    ...{ id: PARTY, name: 'Yeni Proje', code: null, timezone: 'UTC' },
  }),
  '/api/accounts': byPerson({ id: PARTY, name: 'Yeni Firma' }),
  '/api/invitations/accept': byPerson({ token: TOKEN }),
}

/** These write too, but no account or project row: nobody waits for them or keeps them waiting. */
const OTHERS = [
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
  path.replace(':projectId', PROJECT).replace(':accountId', ACCOUNT)

describe('a slot for a change', () => {
  const writing = (app: Hono): readonly string[] => [
    ...new Set(
      app.routes.filter(({ method }) => !['GET', 'ALL'].includes(method)).map(({ path }) => path),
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
