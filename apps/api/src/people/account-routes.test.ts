// The people of a company account through HTTP with a scripted store (decision 0013 §8, §12), and the
// store's rows and statements with a fake query function.
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { call } from '../test-support/fakes.ts'
import { failure } from '../test-support/installs.ts'
import {
  ACCOUNT,
  AT,
  COOKIE,
  EVENT,
  eventRowOf,
  OTHER,
  PARTY,
  peopleFixture,
  personRowOf,
  PROJECT,
  TOKEN,
  USER,
  type FixtureOptions,
  type PeopleFixture,
} from '../test-support/people.ts'
import { createPgPeopleStore, type Queryable } from './people-store.ts'

const SESSION_HASH = createHash('sha256').update(Buffer.from(TOKEN, 'base64url')).digest()
const at = (path: string, account = ACCOUNT): string => `/api/accounts/${account}${path}`

interface Fake extends Queryable {
  readonly calls: { readonly text: string; readonly values: readonly unknown[] }[]
}

/** The pool: the first row set whose function the statement names. */
function fakeDb(rowsOf: Readonly<Record<string, readonly object[]>>): Fake {
  const calls: { text: string; values: readonly unknown[] }[] = []
  const query = ((text: string, values: readonly unknown[]) => {
    calls.push({ text, values })
    const found = Object.entries(rowsOf).find(([fn]) => text.includes(`public.${fn}(`))
    if (found === undefined) return Promise.reject(new Error(`unexpected statement: ${text}`))
    return Promise.resolve({ rows: found[1] })
  }) as unknown as Queryable['query']
  return { query, calls }
}

const LISTS = { app_account_people: [personRowOf()], app_account_events: [eventRowOf()] }

function fixture(
  rows: Readonly<Record<string, readonly object[]>> = LISTS,
  options: FixtureOptions = {},
): PeopleFixture & { readonly db: Fake } {
  const db = fakeDb(rows)
  return { ...peopleFixture({ ...options, people: createPgPeopleStore(db) }), db }
}

describe('GET /api/accounts/:accountId/people', () => {
  const get = (f: PeopleFixture, account = ACCOUNT): Promise<Response> =>
    call(f.app, at('/people', account), { cookie: COOKIE })

  it('gives an owner the people and the events, each with every field', async () => {
    const f = fixture()
    const res = await get(f)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      success: true,
      error: null,
      data: {
        people: [
          {
            userId: USER.userId,
            displayName: USER.displayName,
            email: USER.email,
            isOwner: true,
            active: true,
            personRemoved: false,
            openInvitations: 2,
            projects: [
              {
                id: PROJECT,
                name: 'Proje Bir',
                active: true,
                party: { id: PARTY, name: 'Örnek Taşeron', kind: 'subcontractor' },
                roles: [{ key: 'sample_role', label: { tr: 'Örnek rol', en: 'Sample role' } }],
                deleted: false,
                soleManager: true,
              },
            ],
          },
        ],
        events: [
          {
            id: EVENT,
            action: 'owner_added',
            createdAt: AT.toISOString(),
            actorName: USER.displayName,
            personName: 'Deneme Kişi',
          },
        ],
      },
    })
    expect(f.db.calls.map((c) => c.values)).toEqual([
      [SESSION_HASH, ACCOUNT],
      [SESSION_HASH, ACCOUNT],
    ])
  })

  it('a person without a party, or with a role the definition no longer has, is still listed', async () => {
    const [project] = personRowOf()['projects'] as readonly object[]
    const f = fixture({
      ...LISTS,
      app_account_people: [
        personRowOf({
          projects: [{ ...project, party: null, roles: [{ key: 'old_role', label: null }] }],
        }),
        personRowOf({ projects: [] }),
      ],
    })
    expect(await (await get(f)).json()).toMatchObject({
      data: {
        people: [
          { projects: [{ party: null, roles: [{ key: 'old_role', label: {} }] }] },
          { projects: [] },
        ],
      },
    })
  })

  it.each([
    ['project_manager', 403, 'forbidden'],
    ['member', 403, 'forbidden'],
    [null, 404, 'not_found'],
  ] as const)('role %s: %i without asking for the list', async (role, status, code) => {
    const f = fixture(LISTS, { role })
    const res = await get(f)
    expect(res.status).toBe(status)
    expect(await res.json()).toEqual(failure(code))
    expect(f.db.calls).toEqual([])
  })

  it('an account the person is not in and a malformed id answer the same 404', async () => {
    const f = fixture()
    const unknown = await get(f, OTHER)
    const malformed = await get(f, 'firma')
    expect([unknown.status, malformed.status]).toEqual([404, 404])
    expect(await unknown.text()).toBe(await malformed.text())
    expect(f.db.calls).toEqual([])
  })

  it('an ownership that ended between the two calls is 404, not an empty page', async () => {
    const f = fixture({ ...LISTS, app_account_people: [] })
    expect((await get(f)).status).toBe(404)
  })

  it('without a session: 401', async () => {
    const f = fixture(LISTS, { signedIn: false })
    expect((await get(f)).status).toBe(401)
    expect(f.db.calls).toEqual([])
  })

  it.each<[string, object]>([
    [
      'a count given as text',
      { ...LISTS, app_account_people: [personRowOf({ open_invitations: '2' })] },
    ],
    [
      'a project without its flag',
      { ...LISTS, app_account_people: [personRowOf({ projects: [{}] })] },
    ],
    ['an unknown action', { ...LISTS, app_account_events: [eventRowOf({ action: 'renamed' })] }],
  ])('%s is 500, logged without the row', async (_name, rows) => {
    const f = fixture(rows as Record<string, readonly object[]>)
    const res = await get(f)
    expect(res.status).toBe(500)
    expect(f.lines().at(-1)).toMatchObject({ level: 'error', error: 'DatabaseContractError' })
    expect(f.log()).not.toContain('example.test')
    expect(f.log()).not.toContain('renamed')
  })
})

const CHANGES = [
  ['/owners/add', 'app_account_owner_add', 'added', null],
  ['/owners/remove', 'app_account_owner_remove', 'removed', null],
  ['/people/remove', 'app_account_person_remove', 'removed', { projects: 3, invitations: 1 }],
] as const

const post = (
  f: PeopleFixture,
  path: string,
  body: unknown = { userId: OTHER },
): Promise<Response> => call(f.app, at(path), { body, cookie: COOKIE })

describe('changing the people of an account', () => {
  it.each(CHANGES)('POST %s succeeds with 200', async (path, fn, outcome, data) => {
    const f = fixture({ [fn]: [{ outcome, projects: 3, invitations: 1 }] })
    const res = await post(f, path, { userId: OTHER.toUpperCase() })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ success: true, data, error: null })
    // One statement of its own, with the session's hash, never the caller's user id.
    expect(f.db.calls).toHaveLength(1)
    expect(f.db.calls[0]?.values).toEqual([SESSION_HASH, ACCOUNT, OTHER])
    expect(f.lines().at(-1)).toMatchObject({
      level: 'info',
      userId: USER.userId,
      accountId: ACCOUNT,
      targetUserId: OTHER,
    })
  })

  const COMMON = { not_authenticated: 401, forbidden: 403, not_found: 404, person_not_found: 404 }
  const cases = [
    ['/owners/add', 'app_account_owner_add', { ...COMMON, account_inactive: 409 }],
    ['/owners/remove', 'app_account_owner_remove', { ...COMMON, last_owner: 409 }],
    ['/people/remove', 'app_account_person_remove', { ...COMMON, last_owner: 409 }],
  ] as const
  it.each(
    cases.flatMap(([path, fn, outcomes]) =>
      Object.entries(outcomes).map(([outcome, status]) => [path, outcome, status, fn] as const),
    ),
  )('POST %s: %s is %i', async (path, outcome, status, fn) => {
    const f = fixture({ [fn]: [{ outcome, projects: null, invitations: null }] })
    const res = await post(f, path)
    expect(res.status).toBe(status)
    expect(await res.json()).toEqual(failure(outcome))
    expect(f.lines()).toEqual([])
  })

  it.each(CHANGES)('POST %s: an unknown outcome or a missing row is 500', async (path, fn) => {
    for (const rows of [[{ outcome: 'gone' }], [{ outcome: 'throttled' }], []]) {
      const f = fixture({ [fn]: rows })
      expect((await post(f, path)).status).toBe(500)
      expect(f.lines().at(-1)).toMatchObject({ error: 'DatabaseContractError' })
    }
  })

  it('a removal without its two numbers is 500', async () => {
    const f = fixture({
      app_account_person_remove: [{ outcome: 'removed', projects: 1, invitations: null }],
    })
    expect((await post(f, '/people/remove')).status).toBe(500)
  })

  it.each(CHANGES)(
    'POST %s: bad person id 400, bad account id 404, no session 401, guards; no store call',
    async (path) => {
      const f = fixture({})
      const bad = await post(f, path, { userId: 'x' })
      expect(bad.status).toBe(400)
      expect(await bad.json()).toEqual(
        failure('validation_failed', { fields: [{ field: 'id', rule: 'invalid' }] }),
      )
      const body = { userId: OTHER }
      const answers = [
        await post(f, path, '[1]'),
        await call(f.app, at(path, 'firma'), { body, cookie: COOKIE }),
        await call(f.app, at(path), { body, cookie: COOKIE, noOrigin: true }),
        await call(f.app, at(path), { body, cookie: COOKIE, headers: { origin: 'http://e.test' } }),
        await call(f.app, at(path), { body: { ...body, pad: 'x'.repeat(9000) }, cookie: COOKIE }),
        await call(f.app, at(path), {
          body,
          cookie: COOKIE,
          headers: { 'content-type': 'text/plain' },
        }),
        await call(f.app, at(path), { cookie: COOKIE }),
      ]
      expect(answers.map((r) => r.status)).toEqual([400, 404, 403, 403, 413, 415, 404])
      const signedOut = fixture({}, { signedIn: false })
      expect((await post(signedOut, path)).status).toBe(401)
      expect([...f.db.calls, ...signedOut.db.calls]).toEqual([])
    },
  )
})
