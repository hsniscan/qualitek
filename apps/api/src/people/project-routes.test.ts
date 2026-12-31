// The people of a project through HTTP on a scripted database: every outcome of every function and
// its answer (decision 0013 §9, §12), what is read and written, and what rolls back. The flows on
// the real functions are in the *.db.test.ts files of this folder.
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { TEST_ORIGIN, call } from '../test-support/fakes.ts'
import { failure } from '../test-support/installs.ts'
import {
  answering,
  AT,
  COOKIE,
  INVITATION,
  INVITED,
  inProject,
  invitationRowOf,
  LATER,
  MEMBER,
  memberRowOf,
  PARTY,
  partyRowOf,
  peopleFixture,
  PROJECT,
  roleRowOf,
  send,
  TOKEN,
  USER,
  WRITES,
  type WriteRoute,
} from '../test-support/people.ts'

const SESSION_HASH = createHash('sha256').update(Buffer.from(TOKEN, 'base64url')).digest()

const party = { id: PARTY, name: 'Örnek Taşeron', kind: 'subcontractor' }
const member = {
  id: MEMBER,
  userId: USER.userId,
  displayName: USER.displayName,
  email: USER.email,
  roleKeys: ['sample_role'],
  partyId: PARTY,
  active: true,
  isAccountOwner: true,
  personRemoved: false,
  activatedAt: AT.toISOString(),
  canChange: true,
}
const invitation = {
  id: INVITATION,
  email: INVITED,
  roleKeys: ['sample_role'],
  partyId: PARTY,
  state: 'open',
  createdAt: AT.toISOString(),
  expiresAt: LATER.toISOString(),
  canChange: true,
}

const dataOf = async (res: Response): Promise<unknown> =>
  ((await res.json()) as { data: unknown }).data
const fieldFailure = (field: string, rule: string): unknown =>
  failure('validation_failed', { fields: [{ field, rule }] })

describe('GET /api/projects/:projectId/people', () => {
  const get = (f: ReturnType<typeof peopleFixture>): Promise<Response> =>
    call(f.app, inProject('/people'), { cookie: COOKIE })

  it('answers the level and the four lists, in a read scope, parties read last', async () => {
    const f = peopleFixture()
    const res = await get(f)
    expect(res.status).toBe(200)
    expect(await dataOf(res)).toEqual({
      level: 'owner',
      members: [member],
      invitations: [invitation],
      parties: [party],
      roles: [
        {
          key: 'sample_role',
          label: { tr: 'Örnek rol', en: 'Sample role' },
          partyKind: 'any',
          needsParty: false,
          seesAll: true,
          restricted: false,
          assignable: true,
          admin: false,
        },
      ],
    })
    expect(f.modes).toEqual(['read'])
    expect(f.statements.at(-1)).toBe(
      'select id, name, kind from party where project_id = $1::uuid and closed_at is null order by name, id',
    )
    const mine = [SESSION_HASH, PROJECT]
    expect(f.parameters).toEqual([mine, mine, mine, mine, [PROJECT]])
  })

  it('answers every row of every list, in the order of the database', async () => {
    const second = '0190a000-0000-7000-8000-0000000000aa'
    const f = peopleFixture({
      answers: [
        { when: /app_project_members/, rows: [memberRowOf({ member_id: second }), memberRowOf()] },
        {
          when: /app_project_invitations/,
          rows: [invitationRowOf({ invitation_id: second }), invitationRowOf()],
        },
        { when: /app_project_roles/, rows: [roleRowOf({ role_key: 'z_role' }), roleRowOf()] },
        { when: /from party/, rows: [partyRowOf({ id: second }), partyRowOf()] },
      ],
    })
    expect(await dataOf(await get(f))).toMatchObject({
      members: [{ id: second }, { id: MEMBER }],
      invitations: [{ id: second }, { id: INVITATION }],
      roles: [{ key: 'z_role' }, { key: 'sample_role' }],
      parties: [{ id: second }, { id: PARTY }],
    })
  })

  it('keeps the fields that may be empty, as null', async () => {
    const f = peopleFixture({
      answers: [
        { when: /app_project_members/, rows: [memberRowOf({ party_id: null })] },
        {
          when: /app_project_invitations/,
          rows: [invitationRowOf({ email: null, state: 'revoked', can_change: false })],
        },
      ],
    })
    expect(await dataOf(await get(f))).toMatchObject({
      members: [{ partyId: null }],
      invitations: [{ email: null, state: 'revoked', canChange: false }],
    })
  })

  it.each([
    ['an empty level', [{ level: null }]],
    ['no row', []],
  ])('%s is 403 and no list is read', async (_name, rows) => {
    const f = peopleFixture({ answers: [{ when: /app_project_people_level/, rows }] })
    const res = await get(f)
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual(failure('forbidden'))
    expect(f.statements).toHaveLength(1)
  })

  it.each<[string, RegExp, object, string, string]>([
    [
      'an unknown level',
      /app_project_people_level/,
      { level: 'admin' },
      'app_project_people_level',
      'level',
    ],
    [
      'a member without a time',
      /app_project_members/,
      memberRowOf({ activated_at: null }),
      'app_project_members',
      'activated_at',
    ],
    [
      'a member with a missing column',
      /app_project_members/,
      { member_id: MEMBER },
      'app_project_members',
      'user_id',
    ],
    [
      'an address where an id belongs',
      /app_project_members/,
      memberRowOf({ party_id: INVITED }),
      'app_project_members',
      'party_id',
    ],
    [
      'an unknown state',
      /app_project_invitations/,
      invitationRowOf({ state: INVITED }),
      'app_project_invitations',
      'state',
    ],
    [
      'a role with an unknown party kind',
      /app_project_roles/,
      roleRowOf({ party_kind: null }),
      'app_project_roles',
      'party_kind',
    ],
    [
      'a label with an address in place of a text',
      /app_project_roles/,
      roleRowOf({ label: { [INVITED]: 7 } }),
      'app_project_roles',
      'label',
    ],
    ['an unknown party kind', /from party/, partyRowOf({ kind: 'friend' }), 'party', 'kind'],
  ])(
    '%s is 500; the log says which function and column, never the row',
    async (_name, when, row, fn, column) => {
      const f = peopleFixture({ answers: [{ when, rows: [row] }] })
      const res = await get(f)
      expect(res.status).toBe(500)
      expect(await res.json()).toEqual(failure('internal_error'))
      expect(f.lines()).toEqual([
        expect.objectContaining({
          level: 'error',
          error: 'DatabaseContractError',
          function: fn,
          returned: `a malformed ${column}`,
        }),
      ])
      expect(f.log()).not.toContain('example.test')
    },
  )
})

/** What a successful write answers, sends to its function after the session and project, and reads. */
interface Success {
  readonly name: string
  readonly route: WriteRoute
  readonly outcome: string
  readonly status: number
  readonly data: unknown
  readonly sent: readonly unknown[]
  /** The end of the one statement that reads the row back, and all its parameters. */
  readonly readBack?: readonly [string, readonly unknown[]]
}

const partyBack = [
  ' from party where project_id = $1::uuid and id = $2::uuid',
  [PROJECT, PARTY],
] as const
const memberBack = (column: string, id: string): readonly [string, readonly unknown[]] => [
  ` from public.app_project_members($1, $2::uuid) where ${column} = $3::uuid`,
  [SESSION_HASH, PROJECT, id],
]
const invitationBack = [
  ' from public.app_project_invitations($1, $2::uuid) where invitation_id = $3::uuid',
  [SESSION_HASH, PROJECT, INVITATION],
] as const
const PARTY_VALUES = [PARTY, 'Örnek Taşeron', 'subcontractor']
const INVITE_VALUES = [
  INVITATION,
  INVITED,
  ['sample_role', 'second_role'],
  PARTY,
  expect.any(Buffer) as unknown,
]
const twoRoles = { roleKeys: ['sample_role', 'second_role'] }

const SUCCESSES: readonly Success[] = [
  {
    name: 'a new party',
    route: WRITES.addParty,
    outcome: 'created',
    status: 201,
    data: { party },
    sent: PARTY_VALUES,
    readBack: partyBack,
  },
  {
    name: 'the same party again',
    route: WRITES.addParty,
    outcome: 'replayed',
    status: 200,
    data: { party },
    sent: PARTY_VALUES,
    readBack: partyBack,
  },
  {
    name: 'a changed party',
    route: WRITES.updateParty,
    outcome: 'updated',
    status: 200,
    data: { party },
    sent: PARTY_VALUES,
    readBack: partyBack,
  },
  {
    name: 'a new invitation',
    route: { ...WRITES.invite, body: { ...WRITES.invite.body, ...twoRoles } },
    outcome: 'created',
    status: 201,
    data: { invitation, link: expect.any(String) as unknown, replaced: false },
    sent: INVITE_VALUES,
    readBack: invitationBack,
  },
  {
    name: 'the same invitation again',
    route: { ...WRITES.invite, body: { ...WRITES.invite.body, ...twoRoles } },
    outcome: 'replayed',
    status: 200,
    data: { invitation, link: null, replaced: false },
    sent: INVITE_VALUES,
    readBack: invitationBack,
  },
  {
    name: 'a withdrawn invitation',
    route: WRITES.revoke,
    outcome: 'revoked',
    status: 200,
    data: null,
    sent: [INVITATION],
  },
  {
    name: 'a changed member',
    route: { ...WRITES.updateMember, body: { ...WRITES.updateMember.body, ...twoRoles } },
    outcome: 'updated',
    status: 200,
    data: { member },
    sent: [MEMBER, ['sample_role', 'second_role'], PARTY, true],
    readBack: memberBack('member_id', MEMBER),
  },
  {
    name: 'a member active again, without a party',
    route: {
      ...WRITES.updateMember,
      body: { ...WRITES.updateMember.body, partyId: null, expectActive: false },
    },
    outcome: 'updated',
    status: 200,
    data: { member },
    sent: [MEMBER, ['sample_role'], null, false],
    readBack: memberBack('member_id', MEMBER),
  },
  {
    name: 'a deactivated member',
    route: WRITES.deactivate,
    outcome: 'deactivated',
    status: 200,
    data: null,
    sent: [MEMBER],
  },
  {
    name: 'an owner who took a role',
    route: { ...WRITES.join, body: { ...WRITES.join.body, ...twoRoles } },
    outcome: 'joined',
    status: 200,
    data: { member },
    sent: [['sample_role', 'second_role'], PARTY],
    readBack: memberBack('user_id', USER.userId),
  },
]

describe('what a write sends and answers when it succeeds', () => {
  it.each(SUCCESSES)('$name', async ({ route, outcome, status, data, sent, readBack }) => {
    const f = peopleFixture({ answers: [answering(route.fn, outcome)] })
    const res = await send(f, route)
    expect(res.status).toBe(status)
    expect(await dataOf(res)).toEqual(data)
    expect(f.modes).toEqual(['write'])
    expect(f.rollbacks()).toBe(0)
    expect(f.parameters).toEqual([
      [SESSION_HASH, PROJECT, ...sent],
      ...(readBack === undefined ? [] : [readBack[1]]),
    ])
    // The placeholders in the order of the parameters, whatever is cast to what.
    const [call = '', back] = f.statements
    const args = call.slice(call.indexOf(`public.${route.fn}(`)).match(/\$\d+/g)
    expect(args).toEqual(['$1', '$2', ...sent.map((_v, i) => `$${String(i + 3)}`)])
    if (readBack !== undefined) expect(back?.endsWith(readBack[0]), back).toBe(true)
    expect(f.lines()).toEqual([
      expect.objectContaining({ level: 'info', userId: USER.userId, projectId: PROJECT }),
    ])
  })

  it.each(SUCCESSES)(
    '$name: a commit that fails is 500, and no log line says it is done',
    async (s) => {
      const f = peopleFixture({
        answers: [answering(s.route.fn, s.outcome)],
        commitFails: true,
      })
      const res = await send(f, s.route)
      expect(res.status).toBe(500)
      expect(await res.text()).not.toContain('/invite#')
      expect(f.lines().map((line) => line['level'])).toEqual(['error'])
    },
  )

  it('passes the values on as they were read: trimmed name, lower-case ids, roles in order', async () => {
    const f = peopleFixture({ answers: [answering('app_party_add', 'created')] })
    await send(f, WRITES.addParty, { id: PARTY.toUpperCase(), name: '  Örnek Taşeron ' })
    expect(f.parameters[0]?.slice(2)).toEqual([PARTY, 'Örnek Taşeron', 'subcontractor'])
    const g = peopleFixture({ answers: [answering('app_project_member_set', 'updated')] })
    await send(g, WRITES.updateMember, { roleKeys: ['b_role', 'a_role'], partyId: null })
    expect(g.parameters[0]?.slice(2)).toEqual([MEMBER, ['b_role', 'a_role'], null, true])
    // The member is read back by the membership's id; an owner who joins, by the user's.
    expect(g.parameters[1]?.at(-1)).toBe(MEMBER)
    const h = peopleFixture({ answers: [answering('app_project_join', 'joined')] })
    await send(h, WRITES.join)
    expect(h.parameters[1]?.at(-1)).toBe(USER.userId)
  })

  it('a row that cannot be read back is 500 and rolls back', async () => {
    const f = peopleFixture({
      answers: [
        answering('app_project_member_set', 'updated'),
        { when: /app_project_members/, rows: [] },
      ],
    })
    expect((await send(f, WRITES.updateMember)).status).toBe(500)
    expect(f.rollbacks()).toBe(1)
    expect(f.log()).not.toContain('member updated')
  })
})

describe('the invitation link', () => {
  const hashOf = (f: ReturnType<typeof peopleFixture>): unknown => f.parameters[0]?.at(-1)

  it.each([false, true])('is in the first answer only (replaced: %s)', async (replaced) => {
    const f = peopleFixture({
      answers: [answering('app_invitation_create', 'created', { replaced })],
    })
    const res = await send(f, WRITES.invite)
    expect(res.status).toBe(201)
    const data = (await dataOf(res)) as { link: string }
    expect(data).toEqual({ invitation, link: expect.any(String) as string, replaced })
    const [origin, key = ''] = data.link.split('/invite#')
    expect(origin).toBe(TEST_ORIGIN)
    expect(key).toMatch(/^[A-Za-z0-9_-]{43}$/)
    // The database gets sha256(sha256(key bytes)): neither the key nor h1.
    const h1 = createHash('sha256').update(Buffer.from(key, 'base64url')).digest()
    expect(hashOf(f)).toEqual(createHash('sha256').update(h1).digest())
    expect(f.parameters.flat()).not.toContainEqual(h1)
  })

  it('a repeated request: 200, no link, nothing replaced', async () => {
    const f = peopleFixture({
      answers: [answering('app_invitation_create', 'replayed', { replaced: true })],
    })
    const res = await send(f, WRITES.invite)
    expect(res.status).toBe(200)
    expect(await dataOf(res)).toEqual({ invitation, link: null, replaced: false })
  })

  it('every invitation has a key of its own', async () => {
    const hashes = await Promise.all(
      [1, 2].map(async () => {
        const f = peopleFixture({ answers: [answering('app_invitation_create', 'created')] })
        await send(f, WRITES.invite)
        return (hashOf(f) as Buffer).toString('hex')
      }),
    )
    expect(new Set(hashes).size).toBe(2)
  })

  it('an answer without the replaced flag is 500 and rolls back, so no invitation is lost', async () => {
    const f = peopleFixture({
      answers: [answering('app_invitation_create', 'created', { replaced: null })],
    })
    const res = await send(f, WRITES.invite)
    expect(res.status).toBe(500)
    expect(await res.text()).not.toContain('/invite#')
    expect(f.rollbacks()).toBe(1)
  })
})

/** Decision 0013 §12, written out again: outcome → status, body. */
const COMMON: Readonly<Record<string, readonly [number, unknown]>> = {
  not_authenticated: [401, failure('not_authenticated')],
  not_found: [404, failure('not_found')],
  forbidden: [403, failure('forbidden')],
}
const ROLE_CHECK: Readonly<Record<string, readonly [number, unknown]>> = {
  role_unknown: [400, fieldFailure('roleKeys', 'role_unknown')],
  role_not_allowed: [403, failure('role_not_allowed')],
  party_required: [400, fieldFailure('partyId', 'party_required')],
  party_unknown: [400, fieldFailure('partyId', 'party_unknown')],
  party_mismatch: [400, fieldFailure('partyId', 'party_mismatch')],
}
const conflicts = (...codes: string[]): Record<string, readonly [number, unknown]> =>
  Object.fromEntries(codes.map((code) => [code, [409, failure(code)]]))
const PERSON_REMOVED = { person_removed: [403, failure('person_removed')] } as const
const NAME_TAKEN = { name_taken: [409, failure('party_name_taken')] } as const

const REFUSALS: readonly (readonly [
  WriteRoute,
  Readonly<Record<string, readonly [number, unknown]>>,
])[] = [
  [
    WRITES.addParty,
    {
      ...COMMON,
      ...NAME_TAKEN,
      ...conflicts('conflict', 'limit_reached', 'setup_pending', 'project_archived'),
    },
  ],
  [
    WRITES.updateParty,
    { ...COMMON, ...NAME_TAKEN, ...conflicts('party_in_use', 'project_archived') },
  ],
  [
    WRITES.invite,
    {
      ...COMMON,
      ...ROLE_CHECK,
      ...PERSON_REMOVED,
      demo_project: [409, failure('demo_project')],
      ...conflicts(
        'conflict',
        'already_member',
        'limit_reached',
        'setup_pending',
        'project_archived',
      ),
    },
  ],
  [
    WRITES.revoke,
    {
      ...COMMON,
      closed: [409, failure('invitation_closed')],
      role_not_allowed: [403, failure('role_not_allowed')],
    },
  ],
  [
    WRITES.updateMember,
    {
      ...COMMON,
      ...ROLE_CHECK,
      ...PERSON_REMOVED,
      ...conflicts('project_archived', 'setup_pending', 'state_changed'),
    },
  ],
  [WRITES.deactivate, { ...COMMON, role_not_allowed: [403, failure('role_not_allowed')] }],
  [
    WRITES.join,
    {
      ...COMMON,
      ...ROLE_CHECK,
      ...conflicts('already_member', 'project_archived', 'setup_pending'),
    },
  ],
]

describe('what a write answers when it is refused', () => {
  const cases = REFUSALS.flatMap(([route, outcomes]) =>
    Object.entries(outcomes).map(
      ([outcome, [status, body]]) => [route.fn, outcome, status, route, body] as const,
    ),
  )
  it.each(cases)('%s: %s is %i', async (fn, outcome, status, route, body) => {
    const f = peopleFixture({ answers: [answering(fn, outcome)] })
    const res = await send(f, route)
    expect(res.status).toBe(status)
    expect(await res.json()).toEqual(body)
    // Nothing is read after a refusal, and what the function did is undone.
    expect(f.statements).toHaveLength(1)
    expect(f.rollbacks()).toBe(1)
    expect(f.lines()).toEqual([])
  })

  it.each(Object.values(WRITES).map((route) => [route.fn, route] as const))(
    '%s: a word of another function, no row and two rows are 500',
    async (fn, route) => {
      const when = new RegExp(`public\\.${fn}\\(`)
      const row = { outcome: 'throttled', replaced: null }
      for (const rows of [[row], [{ outcome: null }], [], [row, row]]) {
        const f = peopleFixture({ answers: [{ when, rows }] })
        const res = await send(f, route)
        expect(res.status).toBe(500)
        expect(await res.json()).toEqual(failure('internal_error'))
        expect(f.lines().at(-1)).toMatchObject({ level: 'error', error: 'DatabaseContractError' })
        expect(f.rollbacks()).toBe(1)
      }
    },
  )
})

describe('a value only the database refuses (QK010)', () => {
  const refusing = (fn: string, argument: string): ReturnType<typeof peopleFixture> => {
    const error = Object.assign(new Error(`app: invalid argument ${argument}`), { code: 'QK010' })
    return peopleFixture({
      answers: [
        {
          when: new RegExp(`public\\.${fn}\\(`),
          get rows(): readonly object[] {
            throw error
          },
        },
      ],
    })
  }

  it.each([
    [WRITES.invite, 'p_email', fieldFailure('email', 'invalid')],
    [WRITES.addParty, 'p_name', fieldFailure('name', 'invalid_characters')],
    [WRITES.updateParty, 'p_name', fieldFailure('name', 'invalid_characters')],
    [WRITES.invite, 'p_role_keys', failure('invalid_request')],
  ] as const)('$fn %s', async (route, argument, body) => {
    const f = refusing(route.fn, argument)
    const res = await send(f, route)
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual(body)
    expect(f.rollbacks()).toBe(1)
  })
})

describe('who and what gets in', () => {
  const all = Object.values(WRITES).map((route) => [route.path, route] as const)

  it.each(all)('POST %s without a session is 401 before anything else', async (_path, route) => {
    const f = peopleFixture({ signedIn: false })
    const res = await send(f, route)
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual(failure('not_authenticated'))
    expect(f.modes).toEqual([])
  })

  it('GET /people without a session is 401', async () => {
    const f = peopleFixture({ signedIn: false })
    expect((await call(f.app, inProject('/people'))).status).toBe(401)
    expect(f.modes).toEqual([])
  })

  it.each(all)(
    'POST %s: 400 for a body that is not an object, 403/413/415 from the guards, 404 for a bad id',
    async (path, route) => {
      const f = peopleFixture()
      const at = inProject(path)
      const { body } = route
      const cookie = COOKIE
      const answers = [
        await call(f.app, at, { body: '[1]', cookie }),
        await call(f.app, at, { body: '{"id":', cookie }),
        await call(f.app, at, { body, cookie, noOrigin: true }),
        await call(f.app, at, { body, cookie, noHost: true }),
        await call(f.app, at, { body: { ...body, pad: 'x'.repeat(9000) }, cookie }),
        await call(f.app, at, { body, cookie, headers: { 'content-type': 'text/plain' } }),
        await call(f.app, `/api/projects/proje${path}`, { body, cookie }),
      ]
      expect(answers.map((res) => res.status)).toEqual([400, 400, 403, 403, 413, 415, 404])
      expect(f.modes).toEqual([])
    },
  )

  it('no write is reachable with GET, and none of these paths takes another method', async () => {
    const f = peopleFixture()
    for (const [path] of all) {
      expect((await call(f.app, inProject(path), { cookie: COOKIE })).status).toBe(404)
    }
    const post = await call(f.app, inProject('/people'), { body: {}, cookie: COOKIE })
    expect(post.status).toBe(404)
    expect(f.modes).toEqual([])
  })
})
