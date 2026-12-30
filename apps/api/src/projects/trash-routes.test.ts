// The HTTP layer of deleting a project and opening it again, with a scripted store. The same against
// a real database is in trash.db.test.ts.
import { describe, expect, it } from 'vitest'
import {
  call,
  captureLogger,
  scriptedProjectStore,
  scriptedStore,
  someUser,
  testApp,
} from '../test-support/fakes.ts'
import {
  DELETE_FAILURES,
  RESTORE_FAILURES,
  type ProjectDeleteArgs,
  type ProjectStore,
  type ProjectTrashArgs,
} from './project-store.ts'

const COOKIE = `qk_session=${'A'.repeat(43)}`
const USER = someUser()
const ACCOUNT = '0190a000-0000-7000-8000-0000000000a1'
const PROJECT = '0190a000-0000-7000-8000-0000000000b1'
const UNTIL = new Date('2027-01-22T11:05:00.000Z')
const NAME = 'Gizli Proje Adı'

function appWith(over: Partial<ProjectStore> = {}): {
  app: ReturnType<typeof testApp>
  lines: () => readonly unknown[]
} {
  const log = captureLogger()
  const app = testApp({
    store: scriptedStore({ sessionUser: () => Promise.resolve(USER) }),
    logger: log.logger,
    projects: { store: scriptedProjectStore(over) },
  })
  return { app, lines: () => log.lines.map((text) => JSON.parse(text) as unknown) }
}

const at = (what: string, account = ACCOUNT, project = PROJECT): string =>
  `/api/accounts/${account}/projects/${project}/${what}`
const ids = { userId: USER.userId, accountId: ACCOUNT, projectId: PROJECT }

describe('deleting', () => {
  it('passes the ids in lower case and the name as written, answers the time and logs ids only', async () => {
    const asked: ProjectDeleteArgs[] = []
    const { app, lines } = appWith({
      deleteProject: (args) => {
        asked.push(args)
        return Promise.resolve({ outcome: 'deleted', restoreUntil: UNTIL, changed: true })
      },
    })
    const res = await call(app, at('delete', ACCOUNT.toUpperCase(), PROJECT.toUpperCase()), {
      body: { name: `  ${NAME} ` },
      cookie: COOKIE,
    })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      success: true,
      data: { restoreUntil: '2027-01-22T11:05:00.000Z' },
      error: null,
    })
    expect(asked).toEqual([
      {
        tokenHash: expect.any(Buffer) as Buffer,
        accountId: ACCOUNT,
        projectId: PROJECT,
        name: `  ${NAME} `,
      },
    ])
    expect(lines()).toEqual([expect.objectContaining({ message: 'project deleted', ...ids })])
    expect(JSON.stringify(lines())).not.toContain('Gizli')
  })

  const ANSWERS = {
    not_authenticated: [401, 'not_authenticated'],
    not_found: [404, 'not_found'],
    forbidden: [403, 'forbidden'],
    account_inactive: [409, 'account_inactive'],
    name_mismatch: [409, 'name_mismatch'],
    demo_project: [409, 'demo_project'],
  } as const
  it.each(DELETE_FAILURES)('%s', async (outcome) => {
    const { app, lines } = appWith({ deleteProject: () => Promise.resolve({ outcome }) })
    const res = await call(app, at('delete'), { body: { name: NAME }, cookie: COOKIE })
    const [status, code] = ANSWERS[outcome]
    expect(res.status).toBe(status)
    expect(await res.json()).toEqual({ success: false, data: null, error: { code } })
    expect(lines()).toEqual([])
  })

  it.each([
    ['no name', {}],
    ['a name that is no text', { name: 5 }],
    ['NUL', { name: 'a\u0000b' }],
    ['half a character', { name: 'a\uD800' }],
    ['a name longer than any', { name: 'a'.repeat(1001) }],
  ])('%s: 400, the store is not asked', async (_what, body) => {
    const res = await call(appWith().app, at('delete'), { body, cookie: COOKIE })
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ error: { code: 'invalid_request' } })
  })
})

describe('opening again', () => {
  it('answers whether the code stayed behind and logs ids only', async () => {
    const asked: ProjectTrashArgs[] = []
    const { app, lines } = appWith({
      restoreProject: (args) => {
        asked.push(args)
        return Promise.resolve({ outcome: 'restored', codeDropped: true, changed: true })
      },
    })
    const res = await call(app, at('restore'), { body: {}, cookie: COOKIE })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ success: true, data: { codeDropped: true }, error: null })
    expect(asked).toEqual([
      { tokenHash: expect.any(Buffer) as Buffer, accountId: ACCOUNT, projectId: PROJECT },
    ])
    expect(lines()).toEqual([expect.objectContaining({ message: 'project restored', ...ids })])
  })

  const ANSWERS = {
    not_authenticated: [401, 'not_authenticated'],
    not_found: [404, 'not_found'],
    forbidden: [403, 'forbidden'],
    account_inactive: [409, 'account_inactive'],
    expired: [409, 'project_restore_expired'],
    limit_reached: [409, 'limit_reached'],
  } as const
  it.each(RESTORE_FAILURES)('%s', async (outcome) => {
    const { app, lines } = appWith({ restoreProject: () => Promise.resolve({ outcome }) })
    const res = await call(app, at('restore'), { body: {}, cookie: COOKIE })
    const [status, code] = ANSWERS[outcome]
    expect(res.status).toBe(status)
    expect(await res.json()).toEqual({ success: false, data: null, error: { code } })
    expect(lines()).toEqual([])
  })
})

describe('both', () => {
  it.each(['delete', 'restore'])('%s: a malformed id is a plain 404', async (what) => {
    for (const path of [at(what, 'firma'), at(what, ACCOUNT, 'proje')]) {
      const res = await call(appWith().app, path, { body: { name: NAME }, cookie: COOKIE })
      expect(res.status).toBe(404)
      expect(await res.json()).toEqual({ success: false, data: null, error: { code: 'not_found' } })
    }
  })
})
