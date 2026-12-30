// The HTTP layer of closing a company account and opening it again, with a scripted store. The same
// against a real database is in account-close.db.test.ts.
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
  CLOSE_FAILURES,
  REOPEN_FAILURES,
  type AccountCloseArgs,
  type ProjectStore,
} from './project-store.ts'

const COOKIE = `qk_session=${'A'.repeat(43)}`
const USER = someUser()
const ACCOUNT = '0190a000-0000-7000-8000-0000000000a1'
const UNTIL = new Date('2027-01-22T11:05:00.000Z')
const ids = { userId: USER.userId, accountId: ACCOUNT }
const at = (what: string, account = ACCOUNT): string => `/api/accounts/${account}/${what}`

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
const send = (
  app: ReturnType<typeof testApp>,
  path: string,
  body: unknown = {},
): Promise<Response> => Promise.resolve(call(app, path, { body, cookie: COOKIE }))

const COMMON = {
  not_authenticated: [401, 'not_authenticated'],
  not_found: [404, 'not_found'],
  forbidden: [403, 'forbidden'],
  account_inactive: [409, 'account_inactive'],
} as const

describe('closing', () => {
  it('passes the name as written, answers the time, and logs ids only', async () => {
    const asked: AccountCloseArgs[] = []
    const { app, lines } = appWith({
      closeAccount: (args) => {
        asked.push(args)
        return Promise.resolve({ outcome: 'closed', reopenUntil: UNTIL, changed: true })
      },
    })
    const res = await send(app, at('close', ACCOUNT.toUpperCase()), { name: '  Gizli Firma ' })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ data: { reopenUntil: '2027-01-22T11:05:00.000Z' } })
    expect(asked).toEqual([
      { tokenHash: expect.any(Buffer) as Buffer, accountId: ACCOUNT, name: '  Gizli Firma ' },
    ])
    expect(lines()).toEqual([expect.objectContaining({ message: 'account closed', ...ids })])
    expect(JSON.stringify(lines())).not.toContain('Gizli')
  })

  it('logs nothing the second time', async () => {
    const { app, lines } = appWith({
      closeAccount: () =>
        Promise.resolve({ outcome: 'closed', reopenUntil: UNTIL, changed: false }),
    })
    expect((await send(app, at('close'), { name: 'Firma' })).status).toBe(200)
    expect(lines()).toEqual([])
  })

  const ANSWERS = {
    ...COMMON,
    projects_left: [409, 'account_projects_left'],
    name_mismatch: [409, 'name_mismatch'],
  } as const
  it.each(CLOSE_FAILURES)('%s', async (outcome) => {
    const { app, lines } = appWith({ closeAccount: () => Promise.resolve({ outcome }) })
    const res = await send(app, at('close'), { name: 'Firma' })
    const [status, code] = ANSWERS[outcome]
    expect(res.status).toBe(status)
    expect(await res.json()).toMatchObject({ success: false, error: { code } })
    expect(JSON.stringify(lines())).not.toContain('account closed')
  })

  it.each([[{}], [{ name: 1 }], [{ name: 'a\u0000' }], [{ name: 'a'.repeat(1001) }], ['x']])(
    'a body without a usable name never reaches the store: %j',
    async (body) => {
      const res = await send(appWith().app, at('close'), body)
      expect(res.status).toBe(400)
      expect(await res.json()).toMatchObject({ error: { code: 'invalid_request' } })
    },
  )
})

describe('opening again', () => {
  it.each([true, false])('200 and nothing else; logged when it changed: %s', async (changed) => {
    const { app, lines } = appWith({
      reopenAccount: () => Promise.resolve({ outcome: 'reopened', changed }),
    })
    const res = await send(app, at('reopen'))
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ success: true, data: {} })
    expect(lines()).toEqual(
      changed ? [expect.objectContaining({ message: 'account reopened', ...ids })] : [],
    )
  })

  const ANSWERS = {
    ...COMMON,
    expired: [409, 'account_reopen_expired'],
    limit_reached: [409, 'account_reopen_limit'],
    creator_limit_reached: [409, 'account_reopen_creator_limit'],
  } as const
  it.each(REOPEN_FAILURES)('%s', async (outcome) => {
    const { app } = appWith({ reopenAccount: () => Promise.resolve({ outcome }) })
    const res = await send(app, at('reopen'))
    const [status, code] = ANSWERS[outcome]
    expect(res.status).toBe(status)
    expect(await res.json()).toMatchObject({ success: false, error: { code } })
  })
})

it('an id that is none is not_found, and nothing is asked', async () => {
  for (const what of ['close', 'reopen']) {
    expect((await send(appWith().app, at(what, 'x'), { name: 'Firma' })).status).toBe(404)
  }
})

it('a new account while five are closed: closed_accounts_full', async () => {
  const { app } = appWith({ createAccount: () => Promise.resolve({ outcome: 'closed_full' }) })
  const res = await send(app, '/api/accounts', { id: ACCOUNT, name: 'Yeni Firma' })
  expect(res.status).toBe(409)
  expect(await res.json()).toMatchObject({ error: { code: 'closed_accounts_full' } })
})
