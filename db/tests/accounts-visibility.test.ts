// Who sees which account and project (decision 0011 §1, §5): the İş 3 acceptance criterion as
// reworded in 0011, the visibility rule, app_project_access and the session helper. The functions
// are called as the application role; what 3b has no function for (a second member, a status
// change) is done by the owner, as the decision says the tests do.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  addAccountMember,
  addProjectMember,
  extraSession,
  myAccounts,
  myProjectIds,
  myProjects,
  newAccount,
  newProject,
  newUserWithSession,
  projectAccess,
  setAccountStatus,
  setProjectMemberActive,
  setProjectStatus,
} from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import { INVALID_ARGUMENT, codeOf, key32, sessionUser } from './helpers/auth.ts'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let u1: User
let u2: User
let u3: User
let a1: string
let a2: string
let p1: string
let p2: string
let p3: string

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  u1 = await newUserWithSession(app)
  u2 = await newUserWithSession(app)
  u3 = await newUserWithSession(app)
  a1 = await newAccount(app, u1, 'Birinci Firma')
  p1 = await newProject(app, u1, a1, { name: 'Proje Bir', code: 'P1' })
  p2 = await newProject(app, u1, a1, { name: 'Proje İki', code: 'P2' })
  a2 = await newAccount(app, u2, 'İkinci Firma')
  p3 = await newProject(app, u2, a2, { name: 'Proje Üç' })
})

afterAll(() => teardown([app, owner], db))

const sorted = (...ids: string[]): string[] => ids.toSorted()
const accountsOf = async (user: User): Promise<Record<string, string | null>> =>
  Object.fromEntries((await myAccounts(app, user.token)).map((a) => [a.account_id, a.account_role]))

describe('acceptance (İş 3, first criterion as reworded in 0011)', () => {
  it('two users, two accounts, three projects: each sees only their own', async () => {
    expect(await myProjectIds(app, u1.token)).toEqual(sorted(p1, p2))
    expect(await myProjectIds(app, u2.token)).toEqual([p3])
    expect(await myAccounts(app, u1.token)).toEqual([
      { account_id: a1, name: 'Birinci Firma', status: 'active', account_role: 'owner' },
    ])
    expect(await myAccounts(app, u2.token)).toEqual([
      { account_id: a2, name: 'İkinci Firma', status: 'active', account_role: 'owner' },
    ])
    expect(await myProjects(app, u3.token)).toEqual([])
    expect(await myAccounts(app, u3.token)).toEqual([])
  })

  it('the project list carries the documented columns, ordered by name', async () => {
    const list = await myProjects(app, u1.token)
    expect(list.map((p) => p.name)).toEqual(['Proje Bir', 'Proje İki'])
    expect(list[0]).toEqual({
      project_id: p1,
      account_id: a1,
      name: 'Proje Bir',
      code: 'P1',
      timezone: 'Europe/Istanbul',
      status: 'active',
      has_definition: false,
      created_at: expect.any(Date) as Date,
      is_demo: false,
      demo_ready: false,
    })
  })

  it('no row for an invalid, unknown, revoked or expired session; QK010 for a bad token', async () => {
    expect(await myProjects(app, key32())).toEqual([])
    expect(await myAccounts(app, key32())).toEqual([])
    const revoked = await extraSession(owner, u1.id, { revoked: true })
    const expired = await extraSession(owner, u1.id, { expiresIn: '-1 second' })
    for (const token of [revoked, expired]) {
      expect(await myProjects(app, token)).toEqual([])
      expect(await myAccounts(app, token)).toEqual([])
    }
    for (const fn of ['app_my_projects', 'app_my_accounts']) {
      expect(await codeOf(app, `select * from ${fn}($1)`, [key32().subarray(0, 31)])).toBe(
        INVALID_ARGUMENT,
      )
      expect(await codeOf(app, `select * from ${fn}($1)`, [null])).toBe(INVALID_ARGUMENT)
    }
  })
})

describe('visibility (decision 0011 §1)', () => {
  it('a project member of another account sees that project and its account with no role', async () => {
    await addProjectMember(owner, p1, u2.id)
    expect(await myProjectIds(app, u2.token)).toEqual(sorted(p1, p3))
    expect(await accountsOf(u2)).toEqual({ [a1]: null, [a2]: 'owner' })
    // Ordered by name: Birinci Firma before İkinci Firma.
    expect((await myAccounts(app, u2.token)).map((a) => a.account_id)).toEqual([a1, a2])

    await setProjectMemberActive(owner, p1, u2.id, false)
    expect(await myProjectIds(app, u2.token)).toEqual([p3])
    expect(await accountsOf(u2)).toEqual({ [a2]: 'owner' })
  })

  it('the account owner keeps every project of the account without a project membership', async () => {
    await setProjectMemberActive(owner, p2, u1.id, false)
    try {
      expect(await myProjectIds(app, u1.token)).toEqual(sorted(p1, p2))
      expect(await projectAccess(app, u1.token, p2)).toEqual([
        expect.objectContaining({ account_role: 'owner', is_member: false, role_keys: [] }),
      ])
    } finally {
      await setProjectMemberActive(owner, p2, u1.id, true)
    }
  })

  it('project_manager and member give no account-wide visibility, but list the account', async () => {
    await addAccountMember(owner, a1, u3.id, 'project_manager')
    expect(await myProjects(app, u3.token)).toEqual([])
    expect(await accountsOf(u3)).toEqual({ [a1]: 'project_manager' })
    expect(await projectAccess(app, u3.token, p1)).toEqual([])

    const u4 = await newUserWithSession(app)
    await addAccountMember(owner, a1, u4.id, 'member')
    expect(await myProjects(app, u4.token)).toEqual([])
    expect(await accountsOf(u4)).toEqual({ [a1]: 'member' })
  })

  it('an archived project stays listed and enterable', async () => {
    await setProjectStatus(owner, p2, 'archived')
    try {
      const list = await myProjects(app, u1.token)
      expect(list.find((p) => p.project_id === p2)?.status).toBe('archived')
      expect(await projectAccess(app, u1.token, p2)).toEqual([
        expect.objectContaining({ project_status: 'archived' }),
      ])
    } finally {
      await setProjectStatus(owner, p2, 'active')
    }
  })

  it('a suspended or closed account hides its projects from everyone; only a suspended one stays listed', async () => {
    await addProjectMember(owner, p1, u2.id)
    for (const status of ['suspended', 'closed'] as const) {
      await setAccountStatus(owner, a1, status)
      try {
        expect(await myProjectIds(app, u1.token)).toEqual([])
        expect(await myProjectIds(app, u2.token)).toEqual([p3])
        for (const [user, project] of [
          [u1, p1],
          [u1, p2],
          [u2, p1],
        ] as const) {
          expect(await projectAccess(app, user.token, project)).toEqual([])
        }
        const isListed = status === 'suspended'
        expect(await myAccounts(app, u1.token)).toEqual(
          isListed
            ? [{ account_id: a1, name: 'Birinci Firma', status, account_role: 'owner' }]
            : [],
        )
        expect(await accountsOf(u3)).toEqual(isListed ? { [a1]: 'project_manager' } : {})
        // A project-only member has no account membership: the account is not listed for them.
        expect(await accountsOf(u2)).toEqual({ [a2]: 'owner' })
      } finally {
        await setAccountStatus(owner, a1, 'active')
      }
    }
    expect(await myProjectIds(app, u1.token)).toEqual(sorted(p1, p2))
    await setProjectMemberActive(owner, p1, u2.id, false)
  })
})

describe('app_project_access (decision 0011 §5)', () => {
  it('owner-not-member, member-not-owner and both get the right row', async () => {
    // u1 owns a1 and is a member of p1 (as creator).
    expect(await projectAccess(app, u1.token, p1)).toEqual([
      {
        account_id: a1,
        account_role: 'owner',
        is_member: true,
        role_keys: [],
        party_id: null,
        project_status: 'active',
        has_definition: false,
        current_definition_id: null,
      },
    ])
    await setProjectMemberActive(owner, p1, u1.id, false)
    try {
      expect(await projectAccess(app, u1.token, p1)).toEqual([
        expect.objectContaining({ account_role: 'owner', is_member: false, role_keys: [] }),
      ])
    } finally {
      await setProjectMemberActive(owner, p1, u1.id, true)
    }
    await addProjectMember(owner, p1, u2.id, ['sample_role'])
    try {
      expect(await projectAccess(app, u2.token, p1)).toEqual([
        {
          account_id: a1,
          account_role: null,
          is_member: true,
          role_keys: ['sample_role'],
          party_id: null,
          project_status: 'active',
          has_definition: false,
          current_definition_id: null,
        },
      ])
    } finally {
      await setProjectMemberActive(owner, p1, u2.id, false)
    }
  })

  it('the no-row cases are indistinguishable: same shape, nothing raised', async () => {
    const revoked = await extraSession(owner, u1.id, { revoked: true })
    const expired = await extraSession(owner, u1.id, { expiresIn: '-1 second' })
    const idle = await extraSession(owner, u1.id, { lastSeenAgo: '7 days 1 minute' })
    const cases: readonly [string, Buffer, string][] = [
      ["another account's project", u1.token, p3],
      ['a random id', u1.token, randomUUID()],
      ['a revoked session', revoked, p1],
      ['an expired session', expired, p1],
      ['a session idle over 7 days', idle, p1],
      ['an unknown session', key32(), p1],
    ]
    for (const [label, token, project] of cases) {
      const r = await app.query('select * from app_project_access($1, $2)', [token, project])
      expect(r.rows, label).toEqual([])
      expect(
        r.fields.map((f) => f.name),
        label,
      ).toEqual([
        'account_id',
        'account_role',
        'is_member',
        'role_keys',
        'party_id',
        'project_status',
        'has_definition',
        'current_definition_id',
      ])
    }
    // Control: the same sessions see the project while valid.
    expect(await projectAccess(app, u1.token, p1)).toHaveLength(1)
  })

  it('QK010 for a wrong-length token or a null project id', async () => {
    const sql = 'select * from app_project_access($1, $2)'
    expect(await codeOf(app, sql, [key32().subarray(0, 31), p1])).toBe(INVALID_ARGUMENT)
    expect(await codeOf(app, sql, [Buffer.concat([key32(), Buffer.from([1])]), p1])).toBe(
      INVALID_ARGUMENT,
    )
    expect(await codeOf(app, sql, [null, p1])).toBe(INVALID_ARGUMENT)
    expect(await codeOf(app, sql, [u1.token, null])).toBe(INVALID_ARGUMENT)
  })
})

describe('app_session_user_id agrees with auth_session_user (decision 0011 §5)', () => {
  const helper = async (token: Buffer): Promise<string | null> => {
    const r = await owner.query<{ u: string | null }>('select app_session_user_id($1) as u', [
      token,
    ])
    return r.rows[0]?.u ?? null
  }
  const lastSeen = async (token: Buffer): Promise<Date | undefined> => {
    const r = await owner.query<{ t: Date }>(
      'select last_seen_at as t from app_session where token_hash = $1',
      [token],
    )
    return r.rows[0]?.t
  }

  it('valid, expired, revoked, idle and unknown tokens', async () => {
    const tokens: readonly [string, Buffer, boolean][] = [
      ['valid', await extraSession(owner, u3.id), true],
      [
        'valid, seen 2 hours ago',
        await extraSession(owner, u3.id, { lastSeenAgo: '2 hours' }),
        true,
      ],
      [
        'idle just under 7 days',
        await extraSession(owner, u3.id, { lastSeenAgo: '6 days 23 hours' }),
        true,
      ],
      ['expired', await extraSession(owner, u3.id, { expiresIn: '-1 second' }), false],
      ['revoked', await extraSession(owner, u3.id, { revoked: true }), false],
      [
        'idle over 7 days',
        await extraSession(owner, u3.id, { lastSeenAgo: '7 days 1 minute' }),
        false,
      ],
      ['unknown', key32(), false],
    ]
    for (const [label, token, valid] of tokens) {
      const before = await lastSeen(token)
      // The helper first: it must not move last_seen_at (auth_session_user may).
      expect(await helper(token), label).toBe(valid ? u3.id : null)
      expect(await lastSeen(token), `${label}: last_seen_at`).toEqual(before)
      // The project functions, which use the helper, do not move it either.
      await myProjects(app, token)
      await projectAccess(app, token, p1)
      expect(await lastSeen(token), `${label}: last_seen_at after reads`).toEqual(before)
      const session = await sessionUser(app, token)
      expect(
        session.map((s) => s.user_id),
        label,
      ).toEqual(valid ? [u3.id] : [])
    }
  })
})
