// Who counts as somebody who can change the definition (decision 0014 §12, §13): the administrator
// role, the person who may change roles, and the two places that tell the screen about it (`admin`
// of app_project_roles, `sole_manager` of app_account_people). The helpers are private: the tests
// run them as the owner of the database.
import { readFileSync } from 'node:fs'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminRoleKeys } from '../../libs/definition/src/install/admin-roles.ts'
import { newUserWithSession, setAccountStatus, setProjectStatus } from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import { addSecondOwner, endAccountMember, newFirm } from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import {
  ROLES,
  installedFirm,
  memberOf,
  newParty,
  peopleLevel,
  plainRole,
  projectRoles,
} from './helpers/people.ts'
import {
  accountPeople,
  memberDeactivate,
  memberId,
  memberSet,
  personRemove,
} from './helpers/people-members.ts'
import { changeRoles, definitionLock } from './helpers/role-change.ts'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
})

afterAll(() => teardown([app, owner], db))

const ADMIN = { definition: 'edit', manage_users: true, party_scope: 'all' }

describe('an administrator role: app_role_is_admin and adminRoleKeys agree', () => {
  it.each<[string, unknown, boolean]>([
    ['the three fields', ADMIN, true],
    ['with more than that', { ...ADMIN, ai_spend: true, party_kind: 'client' }, true],
    ['definition "view"', { ...ADMIN, definition: 'view' }, false],
    ['definition "Edit"', { ...ADMIN, definition: 'Edit' }, false],
    ['definition ["edit"]', { ...ADMIN, definition: ['edit'] }, false],
    ['no definition', { manage_users: true, party_scope: 'all' }, false],
    ['manage_users "true"', { ...ADMIN, manage_users: 'true' }, false],
    ['manage_users 1', { ...ADMIN, manage_users: 1 }, false],
    ['manage_users null', { ...ADMIN, manage_users: null }, false],
    ['no manage_users', { definition: 'edit', party_scope: 'all' }, false],
    ['party_scope "own"', { ...ADMIN, party_scope: 'own' }, false],
    ['party_scope "assigned"', { ...ADMIN, party_scope: 'assigned' }, false],
    ['no party_scope', { definition: 'edit', manage_users: true }, false],
    ['nothing at all', {}, false],
    ['null', null, false],
    ['text', 'boss', false],
    ['a list', [ADMIN], false],
  ])('%s', async (_label, role, expected) => {
    const r = await owner.query<{ v: boolean | null; none: boolean | null }>(
      'select app_role_is_admin($1::jsonb) as v, app_role_is_admin(null) as none',
      [JSON.stringify(role)],
    )
    // Never null: a caller that forgets that would read "unknown" as "no" or as "yes".
    expect(r.rows[0]).toEqual({ v: expected, none: false })
    const document = { roles: { r: role } } as Parameters<typeof adminRoleKeys>[0]
    expect(adminRoleKeys(document)).toEqual(expected ? ['r'] : [])
  })
})

// The rows isAdminRole and isRestrictedRole read as well: three answers to one question.
it('app_role_is_admin answers every row of tools/fixtures/role_power.json as written', async () => {
  const file = new URL('../../tools/fixtures/role_power.json', import.meta.url)
  const { cases } = JSON.parse(readFileSync(file, 'utf8')) as {
    cases: readonly { id: string; role: unknown; admin: boolean }[]
  }
  expect(cases.length).toBeGreaterThan(30)
  expect(cases.filter(({ admin }) => admin).length).toBeGreaterThan(1)
  for (const { id, role, admin } of cases) {
    const r = await owner.query<{ v: boolean | null }>('select app_role_is_admin($1::jsonb) as v', [
      JSON.stringify(role),
    ])
    expect(r.rows[0]?.v, id).toBe(admin)
  }
})

describe('who may change roles (app_definition_editor)', () => {
  const isEditor = async (user: User, at: Firm): Promise<boolean | null> => {
    const r = await owner.query<{ v: boolean | null }>(
      'select app_definition_editor(p_user => $1, p_project_id => $2) as v',
      [user.id, at.projectId],
    )
    return r.rows[0]?.v ?? null
  }

  it('an owner, and an active member with an administrator role that works for them', async () => {
    const at = await installedFirm(app, {
      ...ROLES,
      second_admin: plainRole({ ...ADMIN }),
      client_admin: plainRole({ ...ADMIN, party_kind: 'client' }),
      spender: plainRole({ ai_spend: true }),
    })
    const client = await newParty(app, at, 'client')
    const elsewhere = await installedFirm(app)
    const former = await addSecondOwner(app, owner, at.accountId)
    await endAccountMember(owner, at.accountId, former.id)
    const member = (roles: string[], over: object = {}): Promise<User> =>
      memberOf(app, owner, at, { roles, ...over })
    const cases: readonly [string, User, boolean, string | null][] = [
      ['the owner', at.boss, true, 'owner'],
      [
        'an owner who is in no project',
        await addSecondOwner(app, owner, at.accountId),
        true,
        'owner',
      ],
      ['an administrator', await member(['second_admin']), true, 'manager'],
      ['with other roles too', await member(['viewer', 'boss']), true, 'manager'],
      [
        'with the party the role needs',
        await member(['client_admin'], { partyId: client }),
        true,
        'manager',
      ],
      // An old row: the role gives nothing until the party is chosen (app_role_needs_party).
      ['without the party the role needs', await member(['client_admin']), false, null],
      ['not in the project any more', await member(['boss'], { active: false }), false, null],
      ['who manages people only', await member(['lead']), false, 'manager'],
      ['who edits the definition only', await member(['editor']), false, null],
      // The fields must be in one role.
      ['the fields in two roles', await member(['lead', 'editor']), false, 'manager'],
      ['who spends only', await member(['spender']), false, null],
      ['a role nobody knows', await member(['no_such_role']), false, null],
      ['an administrator of another project', elsewhere.boss, false, null],
      ['a former owner', former, false, null],
      ['a stranger', await newUserWithSession(app), false, null],
    ]
    for (const [label, user, expected, level] of cases) {
      expect(await isEditor(user, at), label).toBe(expected)
      expect(await peopleLevel(app, user.token, at.projectId), label).toBe(level)
    }
    await setProjectStatus(owner, at.projectId, 'archived')
    expect(await isEditor(at.boss, at)).toBe(true)
    await setAccountStatus(owner, at.accountId, 'suspended')
    for (const [label, user] of cases) expect(await isEditor(user, at), label).toBe(false)
  })

  it('before an installation only the owner; a project that does not exist: nobody', async () => {
    const at = await newFirm(app)
    expect(await isEditor(at.boss, at)).toBe(true)
    expect(await isEditor(await memberOf(app, owner, at, { roles: ['boss'] }), at)).toBe(false)
    expect(await isEditor(at.boss, { ...at, projectId: at.accountId })).toBe(false)
  })
})

describe('app_project_roles says which roles are administrator roles', () => {
  it('admin is app_role_is_admin, for an owner and for a manager; not the same as restricted', async () => {
    const at = await installedFirm(app, {
      ...ROLES,
      narrow_admin: plainRole({ ...ADMIN, party_scope: 'own' }),
      client_admin: plainRole({ ...ADMIN, party_kind: 'client' }),
      odd: plainRole({ ...ADMIN, manage_users: 'true' }),
    })
    const manager = await memberOf(app, owner, at, { roles: ['lead'] })
    for (const user of [at.boss, manager]) {
      const roles = await projectRoles(app, user.token, at.projectId)
      const which = (field: 'admin' | 'restricted'): readonly string[] =>
        roles.filter((r) => r[field]).map((r) => r.role_key)
      expect(which('admin')).toEqual(['boss', 'client_admin'])
      expect(which('restricted')).toEqual([
        'boss',
        'client_admin',
        'editor',
        'lead',
        'narrow_admin',
        'odd',
      ])
      expect(roles.map((r) => typeof r.admin)).toEqual(roles.map(() => 'boolean'))
    }
  })
})

describe('sole_manager: nobody else could change the roles any more', () => {
  const sole = async (at: Firm, user: User): Promise<boolean | undefined> =>
    (await accountPeople(app, at.boss.token, at.accountId))
      .find((p) => p.user_id === user.id)
      ?.projects.find((p) => p.id === at.projectId)?.sole_manager

  it('somebody with ai_spend, people or the definition alone does not count', async () => {
    const at = await installedFirm(app, { ...ROLES, spender: plainRole({ ai_spend: true }) })
    const others = [
      await memberOf(app, owner, at, { roles: ['spender'] }),
      await memberOf(app, owner, at, { roles: ['lead', 'editor'] }),
      // With a party, as everybody who came by an invitation.
      await memberOf(app, owner, at, {
        roles: ['spender', 'lead'],
        partyId: await newParty(app, at, 'client'),
      }),
    ]
    expect(await sole(at, at.boss)).toBe(true)
    for (const user of others) expect(await sole(at, user)).toBe(false)
    const admin = await memberOf(app, owner, at, { roles: ['boss'] })
    expect([await sole(at, at.boss), await sole(at, admin)]).toEqual([false, false])
  })

  it('nor an administrator role that gives nothing without a party', async () => {
    const at = await installedFirm(app, {
      ...ROLES,
      client_admin: plainRole({ ...ADMIN, party_kind: 'client' }),
    })
    const idle = await memberOf(app, owner, at, { roles: ['client_admin'] })
    expect([await sole(at, at.boss), await sole(at, idle)]).toEqual([true, false])
    await owner.query('update project_member set party_id = $1 where user_id = $2', [
      await newParty(app, at, 'client'),
      idle.id,
    ])
    expect([await sole(at, at.boss), await sole(at, idle)]).toEqual([false, false])
  })
})

// Decision 0014 §13, second row of the table: these three do not refuse, they are warned about.
describe('the only administrator leaves: an owner of the account still changes roles', () => {
  type Leave = (at: Firm, admin: User) => Promise<string>
  const WAYS: readonly [string, Leave][] = [
    [
      'taken out of the project',
      async (at, admin) =>
        memberDeactivate(
          app,
          at.boss.token,
          at.projectId,
          await memberId(owner, at.projectId, admin),
        ),
    ],
    [
      'given another role',
      async (at, admin) =>
        memberSet(
          app,
          at.boss.token,
          at.projectId,
          await memberId(owner, at.projectId, admin),
          ['viewer'],
          await newParty(app, at, 'client'),
        ),
    ],
    [
      'taken out of the company account',
      async (at, admin) => (await personRemove(app, at.boss.token, at.accountId, admin.id)).outcome,
    ],
  ]

  it.each(WAYS)('%s', async (_label, leave) => {
    const at = await installedFirm(app)
    await owner.query(`update project_member set active = false where project_id = $1`, [
      at.projectId,
    ])
    const admin = await memberOf(app, owner, at, { roles: ['boss'] })
    expect(await leave(at, admin)).toMatch(/^(deactivated|updated|removed)$/)
    expect((await definitionLock(app, admin.token, at.projectId)).outcome).not.toBe('locked')
    const roles = { ...ROLES, viewer: plainRole({ label: { tr: 'Yeni', en: 'New' } }) }
    expect(await changeRoles(app, at.boss, at, roles)).toMatchObject({ outcome: 'activated' })
  })
})
