// Looking at and accepting an invitation through HTTP (decision 0013 §5, §6, §12), with the real
// store on a fake query function: every outcome, the key's three forms, and the throttle.
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { addressKey } from '../auth/client-address.ts'
import { TEST_SECRET, call, type Call } from '../test-support/fakes.ts'
import { failure } from '../test-support/installs.ts'
import {
  COOKIE,
  INVITATION,
  LATER,
  peopleFixture,
  previewRowOf,
  PROJECT,
  TOKEN,
  USER,
  type FixtureOptions,
  type PeopleFixture,
} from '../test-support/people.ts'
import { inviteKeyHash, inviteLink, newInviteKey } from './invite-key.ts'
import { createPgPeopleStore, type Queryable } from './people-store.ts'

const PREVIEW = '/api/invitations/preview'
const ACCEPT = '/api/invitations/accept'
const PEER = '203.0.113.77'
const sha256 = (bytes: Buffer): Buffer => createHash('sha256').update(bytes).digest()
/** Bytes 0..31: a key whose spelling is not all one letter. */
const RAW = Buffer.from(Array.from({ length: 32 }, (_v, i) => i * 7))
const KEY = RAW.toString('base64url')
const MALFORMED: readonly unknown[] = [
  undefined,
  null,
  '',
  7,
  [KEY],
  { key: KEY },
  KEY.slice(1),
  `${KEY}A`,
  `${KEY}=`,
  ` ${KEY.slice(1)}`,
  `${KEY.slice(0, -1)}+`,
  // Another spelling of the same 32 bytes.
  `${KEY.slice(0, -1)}${String.fromCharCode(KEY.charCodeAt(42) + 1)}`,
]

interface Fake {
  readonly calls: { readonly text: string; readonly values: readonly unknown[] }[]
}

function fixture(rows: readonly object[], options: FixtureOptions = {}): PeopleFixture & Fake {
  const calls: { text: string; values: readonly unknown[] }[] = []
  const query = ((text: string, values: readonly unknown[]) => {
    calls.push({ text, values })
    return Promise.resolve({ rows })
  }) as unknown as Queryable['query']
  return { ...peopleFixture({ ...options, people: createPgPeopleStore({ query }) }), calls }
}

const post = (
  f: PeopleFixture,
  path: string,
  body: object = { token: KEY },
  over: Call = {},
): Promise<Response> => call(f.app, path, { body, peer: PEER, ...over })
const accept = (f: PeopleFixture, body: object = { token: KEY }): Promise<Response> =>
  post(f, ACCEPT, body, { cookie: COOKIE })
const closed = (outcome: string, over: object = {}): object => ({
  ...Object.fromEntries(Object.keys(previewRowOf()).map((column) => [column, null])),
  outcome,
  ...over,
})

describe('the key', () => {
  it('is 32 random bytes; the table gets sha256(sha256(bytes)), the functions sha256(bytes)', () => {
    const key = newInviteKey()
    expect(key.value).toMatch(/^[A-Za-z0-9_-]{43}$/)
    const h1 = inviteKeyHash(key.value)
    expect(h1).toEqual(sha256(Buffer.from(key.value, 'base64url')))
    expect(key.tokenHash).toEqual(sha256(h1 ?? Buffer.alloc(0)))
    expect(key.tokenHash).not.toEqual(h1)
    expect(newInviteKey().value).not.toBe(key.value)
  })

  it('is in the link only after #', () => {
    const key = newInviteKey()
    const url = new URL(inviteLink('https://site.example.test', key))
    expect(url.href).toBe(`https://site.example.test/invite#${key.value}`)
    expect([url.pathname, url.search, url.hash]).toEqual(['/invite', '', `#${key.value}`])
  })

  it('every other spelling is refused', () => {
    expect(MALFORMED.map(inviteKeyHash)).toEqual(MALFORMED.map(() => null))
    expect(inviteKeyHash(KEY)).toEqual(sha256(RAW))
  })
})

describe('POST /api/invitations/preview', () => {
  it('shows an open invitation without a session; only h1 and the address key go to the database', async () => {
    const f = fixture([previewRowOf()], { signedIn: false })
    const res = await post(f, PREVIEW)
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(await res.json()).toEqual({
      success: true,
      error: null,
      data: {
        state: 'open',
        invitation: {
          accountName: 'Örnek Firma',
          projectName: 'Proje Bir',
          roleLabels: [{ tr: 'Örnek rol', en: 'Sample role' }],
          partyName: 'Örnek Taşeron',
          maskedEmail: 'd•••@e•••',
          expiresAt: LATER.toISOString(),
          timezone: 'Europe/Istanbul',
        },
      },
    })
    expect(f.calls).toHaveLength(1)
    expect(f.calls[0]?.text).toMatch(/^select .* from public\.app_invitation_preview\(\$1, \$2\)$/)
    expect(f.calls[0]?.values).toEqual([sha256(RAW), addressKey(TEST_SECRET, PEER)])
  })

  it.each(['expired', 'revoked', 'used', 'unavailable', 'project_archived', 'not_found'])(
    '%s is 200 with the state and nothing of the invitation',
    async (state) => {
      const f = fixture([closed(state, { account_name: 'Örnek Firma' })])
      const res = await post(f, PREVIEW)
      expect(res.status).toBe(200)
      expect(((await res.json()) as { data: unknown }).data).toEqual({ state, invitation: null })
    },
  )

  it('leaves out a role that has no label any more; the list may end up empty', async () => {
    const other = { tr: 'Öteki rol', en: 'Other role' }
    for (const [sent, shown] of [
      [[null, other], [other]],
      [[null], []],
      [[], []],
    ]) {
      const f = fixture([previewRowOf({ role_labels: sent })])
      const res = await post(f, PREVIEW)
      expect(res.status).toBe(200)
      expect(await res.json()).toMatchObject({
        data: { state: 'open', invitation: { roleLabels: shown } },
      })
    }
  })

  it('a malformed key answers as an unknown one, without the database', async () => {
    const f = fixture([closed('not_found')])
    const unknown = await (await post(f, PREVIEW)).text()
    expect(f.calls).toHaveLength(1)
    for (const token of MALFORMED) {
      const res = await post(f, PREVIEW, { token })
      expect(res.status).toBe(200)
      expect(await res.text()).toBe(unknown)
    }
    expect(f.calls).toHaveLength(1)
  })

  it.each([
    [42, 42],
    [0.2, 1],
    [0, 1],
  ])('throttled with %d seconds: 429 and Retry-After %i', async (seconds, sent) => {
    const f = fixture([closed('throttled', { retry_after_seconds: seconds })])
    const res = await post(f, PREVIEW)
    expect(res.status).toBe(429)
    expect(res.headers.get('retry-after')).toBe(String(sent))
    expect(await res.json()).toEqual(failure('too_many_attempts', { retryAfterSeconds: sent }))
  })

  it.each<[string, readonly object[], string]>([
    [
      'a full address in place of the mask',
      [previewRowOf({ masked_email: 'davetli@example.test' })],
      'a malformed masked_email',
    ],
    [
      'a half masked address',
      [previewRowOf({ masked_email: 'd•••@example.test' })],
      'a malformed masked_email',
    ],
    [
      'role labels that are not a list',
      [previewRowOf({ role_labels: { tr: 'davetli@example.test' } })],
      'a malformed role_labels',
    ],
    ['an invitation without a zone', [previewRowOf({ timezone: null })], 'a malformed timezone'],
    ['an unknown outcome', [closed('davetli@example.test')], 'an unknown outcome'],
    ['throttled without a wait', [closed('throttled')], 'a malformed retry_after_seconds'],
    ['no row', [], '0 rows'],
  ])(
    '%s is 500; the log says where, neither it nor the answer quotes it',
    async (_n, rows, what) => {
      const f = fixture(rows)
      const res = await post(f, PREVIEW)
      expect(res.status).toBe(500)
      expect(await res.json()).toEqual(failure('internal_error'))
      expect(f.lines()).toEqual([
        expect.objectContaining({
          level: 'error',
          route: PREVIEW,
          error: 'DatabaseContractError',
          function: 'app_invitation_preview',
          returned: what,
        }),
      ])
      expect(f.log()).not.toContain('example.test')
    },
  )
})

describe('POST /api/invitations/accept', () => {
  const row = (outcome: string, over: object = {}): object => ({
    outcome,
    project_id: null,
    invitation_id: null,
    retry_after_seconds: null,
    ...over,
  })

  it.each([
    ['accepted', 201],
    ['replayed', 200],
  ])('%s is %i with the project', async (outcome, status) => {
    const f = fixture([row(outcome, { project_id: PROJECT, invitation_id: INVITATION })])
    const res = await accept(f)
    expect(res.status).toBe(status)
    expect(await res.json()).toEqual({
      success: true,
      data: { projectId: PROJECT },
      error: null,
    })
    expect(f.calls).toHaveLength(1)
    expect(f.calls[0]?.values).toEqual([
      sha256(Buffer.from(TOKEN, 'base64url')),
      sha256(RAW),
      addressKey(TEST_SECRET, PEER),
    ])
    expect(f.lines()).toEqual([
      expect.objectContaining({
        level: 'info',
        message: `invitation ${outcome}`,
        userId: USER.userId,
        projectId: PROJECT,
        invitationId: INVITATION,
      }),
    ])
  })

  it.each([
    ['not_authenticated', 401, 'not_authenticated'],
    ['not_found', 404, 'not_found'],
    ['email_mismatch', 403, 'invitation_email_mismatch'],
    ['used', 409, 'invitation_used'],
    ['revoked', 409, 'invitation_revoked'],
    ['expired', 409, 'invitation_expired'],
    ['outdated', 409, 'invitation_outdated'],
    ['unavailable', 409, 'invitation_unavailable'],
    ['project_archived', 409, 'project_archived'],
  ])('%s is %i %s, without the project', async (outcome, status, code) => {
    const f = fixture([row(outcome, { project_id: PROJECT, invitation_id: INVITATION })])
    const res = await accept(f)
    expect(res.status).toBe(status)
    expect(await res.json()).toEqual(failure(code))
    expect(f.lines()).toEqual([
      expect.objectContaining({
        level: outcome === 'email_mismatch' ? 'warn' : 'info',
        userId: USER.userId,
        invitationId: INVITATION,
        outcome,
      }),
    ])
  })

  it('already_member says which project, when the database does', async () => {
    const known = await accept(fixture([row('already_member', { project_id: PROJECT })]))
    expect(known.status).toBe(409)
    expect(await known.json()).toEqual(failure('already_member', { projectId: PROJECT }))
    const unknown = await accept(fixture([row('already_member')]))
    expect(await unknown.json()).toEqual(failure('already_member'))
  })

  it('throttled is 429 with Retry-After', async () => {
    const res = await accept(fixture([row('throttled', { retry_after_seconds: 61.5 })]))
    expect(res.status).toBe(429)
    expect(res.headers.get('retry-after')).toBe('62')
    expect(await res.json()).toEqual(failure('too_many_attempts', { retryAfterSeconds: 62 }))
  })

  it('a malformed key answers as an unknown one, without the database', async () => {
    const f = fixture([row('not_found')])
    const unknown = await (await accept(f)).text()
    for (const token of MALFORMED) {
      const res = await accept(f, { token })
      expect(res.status).toBe(404)
      expect(await res.text()).toBe(unknown)
    }
    expect(f.calls).toHaveLength(1)
  })

  it('without a session: 401 before the key is looked at', async () => {
    const f = fixture([], { signedIn: false })
    for (const token of [KEY, 'x']) {
      const res = await accept(f, { token })
      expect(res.status).toBe(401)
      expect(await res.json()).toEqual(failure('not_authenticated'))
    }
    expect(f.calls).toEqual([])
  })

  it.each<[string, readonly object[]]>([
    ['an unknown outcome', [row('open')]],
    ['accepted without a project', [row('accepted')]],
    ['throttled without a wait', [row('throttled')]],
    ['two rows', [row('not_found'), row('not_found')]],
  ])('%s is 500', async (_name, rows) => {
    const f = fixture(rows)
    expect((await accept(f)).status).toBe(500)
    expect(f.lines().at(-1)).toMatchObject({ level: 'error', error: 'DatabaseContractError' })
  })
})

describe('both', () => {
  it.each([PREVIEW, ACCEPT])(
    '%s goes through the request guards and takes only POST',
    async (path) => {
      const f = fixture([])
      const body = { token: KEY }
      const cookie = COOKIE
      const answers = [
        await call(f.app, path, { body, cookie, noOrigin: true }),
        await call(f.app, path, { body, cookie, headers: { origin: 'http://e.test' } }),
        await call(f.app, path, { body, cookie, noHost: true }),
        await call(f.app, path, { body: { ...body, pad: 'x'.repeat(9000) }, cookie }),
        await call(f.app, path, { body, cookie, headers: { 'content-type': 'text/plain' } }),
        await call(f.app, path, { body: '[1]', cookie }),
        await call(f.app, `${path}?token=${KEY}`, { cookie }),
      ]
      expect(answers.map((r) => r.status)).toEqual([403, 403, 403, 413, 415, 400, 404])
      expect(f.calls).toEqual([])
      expect(f.log()).not.toContain(KEY)
    },
  )
})
