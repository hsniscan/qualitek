// Who may manage the people of a project (decision 0013 §1, §3): the level of a person, whom a
// manager may not touch, and who counts as taken out of the company account. The helpers are
// private: the tests run them as the owner. Roles are in people-roles.test.ts.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  addAccountMember,
  addProjectMember,
  newProject,
  newUserWithSession,
  setAccountStatus,
} from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import { install } from './helpers/install.ts'
import { endAccountMember, newFirm } from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import {
  ROLES,
  emailOf,
  installedFirm,
  invite,
  memberOf,
  newParty,
  partyAdd,
  peopleLevel,
  plainRole,
  projectRoles,
} from './helpers/people.ts'
import type { PartyKind, RoleFields } from './helpers/people.ts'
import { createScratchDatabase, teardown, withClient } from '../src/testing/scratch.ts'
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

async function one<T>(sql: string, values: readonly unknown[]): Promise<T> {
  const r = await owner.query<{ v: T }>(`select ${sql} as v`, [...values])
  const row = r.rows[0]
  if (r.rows.length !== 1 || row === undefined) throw new Error(`not one row: ${sql}`)
  return row.v
}

/** Makes this the current definition's roles (as JSON text), in a new version. */
const setRoles = (at: Firm, roles: string): Promise<unknown> =>
  owner.query(
    `with v as (
       insert into definition_version (account_id, project_id, version_no, schema_version,
                                       document, source, created_by)
       select $2, $1, max(version_no) + 1, '1', jsonb_build_object('roles', $3::jsonb), 'screen', $4
         from definition_version where project_id = $1 returning id)
     update project set current_definition_id = v.id from v where project.id = $1`,
    [at.projectId, at.accountId, roles, at.boss.id],
  )

describe('the level of a person (app_people_level)', () => {
  const levelIn = (at: Firm, user: User): Promise<string | null> =>
    peopleLevel(app, user.token, at.projectId)

  it.each<[string, RoleFields, string | null]>([
    ['manages users and sees all', plainRole({ manage_users: true }), 'manager'],
    ['has manage_users "true"', plainRole({ manage_users: 'true' }), null],
    ['has manage_users 1', plainRole({ manage_users: 1 }), null],
    ['has manage_users null', plainRole({ manage_users: null }), null],
    ['has no manage_users', plainRole({ manage_users: undefined }), null],
    ['sees only its own party', plainRole({ manage_users: true, party_scope: 'own' }), null],
    ['has no party_scope', plainRole({ manage_users: true, party_scope: undefined }), null],
    ['edits the definition only', plainRole({ definition: 'edit', ai_spend: true }), null],
  ])('a role that %s: %s', async (_label, role, expected) => {
    const at = await installedFirm(app, { tried: role, viewer: ROLES.viewer })
    const user = await memberOf(app, owner, at, { roles: ['viewer', 'tried'] })
    expect(await levelIn(at, user)).toBe(expected)
  })

  it('two roles do not add up: one of them must have both fields', async () => {
    const at = await installedFirm(app, {
      half: plainRole({ manage_users: true, party_scope: 'own' }),
      other: plainRole(),
    })
    const user = await memberOf(app, owner, at, { roles: ['half', 'other'] })
    expect(await levelIn(at, user)).toBeNull()
  })

  describe('a role that needs a party gives nothing to a member without one', () => {
    const manage = (party_kind: unknown): RoleFields =>
      plainRole({ manage_users: true, party_kind })

    it.each<[string, RoleFields, PartyKind, string | null]>([
      ['the client', manage('client'), 'client', null],
      ['a subcontractor', manage('subcontractor'), 'subcontractor', null],
      ['a third party', manage('third_party'), 'third_party', null],
      ['the main contractor', manage('main_contractor'), 'main_contractor', 'manager'],
      ['any party', manage('any'), 'client', 'manager'],
      ['no kind, which means any', manage(undefined), 'client', 'manager'],
    ])('one for %s', async (_label, role, kind, alone) => {
      const at = await installedFirm(app, { tried: role, viewer: ROLES.viewer })
      const roles = ['viewer', 'tried']
      expect(await levelIn(at, await memberOf(app, owner, at, { roles }))).toBe(alone)
      const partyId = await newParty(app, at, kind)
      expect(await levelIn(at, await memberOf(app, owner, at, { roles, partyId }))).toBe('manager')
    })

    it.each([['joint_venture'], [null]])(
      'nor does one for a kind nobody knows: %s',
      async (kind) => {
        const at = await installedFirm(app, { tried: manage(kind) })
        expect(await levelIn(at, await memberOf(app, owner, at, { roles: ['tried'] }))).toBeNull()
      },
    )

    it('another role of the same person still gives what it gives', async () => {
      const at = await installedFirm(app, { ...ROLES, client_lead: manage('client') })
      const user = await memberOf(app, owner, at, { roles: ['client_lead', 'lead'] })
      expect(await levelIn(at, user)).toBe('manager')
    })

    it('a row from before the rule: no list, no change, until an owner writes the party', async () => {
      const at = await installedFirm(app, { ...ROLES, client_lead: manage('client') })
      // Taken as an owner, who may be without a party; the ownership ended and the row stayed.
      const user = await memberOf(app, owner, at, { roles: ['client_lead'] })
      await addAccountMember(owner, at.accountId, user.id, 'owner')
      expect(await levelIn(at, user)).toBe('owner')
      await endAccountMember(owner, at.accountId, user.id)
      expect(await levelIn(at, user)).toBeNull()
      expect(await projectRoles(app, user.token, at.projectId)).toEqual([])
      expect(await partyAdd(app, user.token, at.projectId)).toBe('forbidden')
      // It stays a management role: a manager does not touch who has it.
      const manager = await memberOf(app, owner, at, { roles: ['lead'] })
      expect(
        await one('app_member_touchable($1, $2, $3, $4)', [
          manager.id,
          'manager',
          at.projectId,
          user.id,
        ]),
      ).toBe('forbidden')
      await owner.query(
        'update project_member set party_id = $3 where project_id = $1 and user_id = $2',
        [at.projectId, user.id, await newParty(app, at, 'client')],
      )
      expect(await levelIn(at, user)).toBe('manager')
      expect(await partyAdd(app, user.token, at.projectId)).toBe('created')
    })
  })

  it('owners: active ones only, before the installation too, member or not', async () => {
    const at = await newFirm(app)
    expect(await levelIn(at, at.boss)).toBe('owner')
    const second = await newUserWithSession(app)
    await addAccountMember(owner, at.accountId, second.id, 'owner')
    expect(await levelIn(at, second)).toBe('owner')
    await endAccountMember(owner, at.accountId, second.id)
    expect(await levelIn(at, second)).toBeNull()
    const clerk = await newUserWithSession(app)
    await addAccountMember(owner, at.accountId, clerk.id, 'project_manager')
    expect(await levelIn(at, clerk)).toBeNull()
  })

  it('managers: active members of this project whose role is in the current definition', async () => {
    const at = await installedFirm(app)
    const other = await installedFirm(app)
    const sibling = { ...at, projectId: await newProject(app, at.boss, at.accountId) }
    await install(app, at.boss, sibling, { roles: ROLES })
    const manager = await memberOf(app, owner, at, { roles: ['lead'] })
    const left = await memberOf(app, owner, at, { roles: ['lead'], active: false })
    const gone = await memberOf(app, owner, at, { roles: ['no_such_role'] })
    expect(await levelIn(at, manager)).toBe('manager')
    expect(await levelIn(other, manager)).toBeNull()
    expect(await levelIn(sibling, manager)).toBeNull()
    expect(await levelIn(at, left)).toBeNull()
    expect(await levelIn(at, gone)).toBeNull()
    // The older version that has the role does not count.
    await setRoles(at, JSON.stringify({ viewer: ROLES.viewer }))
    expect(await levelIn(at, manager)).toBeNull()
  })

  it('nobody in an account that is not active; everybody again once it is', async () => {
    const at = await installedFirm(app)
    const manager = await memberOf(app, owner, at, { roles: ['lead'] })
    for (const status of ['suspended', 'closed'] as const) {
      await setAccountStatus(owner, at.accountId, status)
      expect(await levelIn(at, at.boss)).toBeNull()
      expect(await levelIn(at, manager)).toBeNull()
    }
    await setAccountStatus(owner, at.accountId, 'active')
    expect(await levelIn(at, manager)).toBe('manager')
  })

  it('a definition with broken roles makes nobody a manager and breaks nothing', async () => {
    const at = await installedFirm(app)
    const manager = await memberOf(app, owner, at, { roles: ['lead'] })
    for (const roles of ['null', '[]', '"lead"', '{"lead": null}', '{"lead": "x"}']) {
      await setRoles(at, roles)
      expect(await levelIn(at, manager), roles).toBeNull()
      expect(await levelIn(at, at.boss), roles).toBe('owner')
    }
  })
})

describe('whom a manager may not touch (app_member_touchable)', () => {
  let at: Firm
  let manager: User
  let client: string

  beforeAll(async () => {
    at = await installedFirm(app)
    manager = await memberOf(app, owner, at, { roles: ['lead'] })
    client = await newParty(app, at, 'client')
  })

  const touch = (
    user: Pick<User, 'id'>,
    level: string | null = 'manager',
    actor: User = manager,
  ): Promise<string> =>
    one('app_member_touchable($1, $2, $3, $4)', [actor.id, level, at.projectId, user.id])

  it('an owner may touch everybody, themselves included; without a level nobody', async () => {
    const plain = await memberOf(app, owner, at, { roles: ['viewer'] })
    for (const user of [at.boss, manager, plain]) {
      expect(await touch(user, 'owner', at.boss)).toBe('ok')
      for (const level of [null, '', 'member']) expect(await touch(user, level)).toBe('forbidden')
    }
  })

  it('forbidden in a project that does not exist, for every level; so for swapped ids too', async () => {
    const plain = await memberOf(app, owner, at, { roles: ['viewer'] })
    for (const level of ['owner', 'manager']) {
      for (const [projectId, userId] of [
        [randomUUID(), plain.id],
        [plain.id, at.projectId],
      ]) {
        const answer = await one('app_member_touchable($1, $2, $3, $4)', [
          manager.id,
          level,
          projectId,
          userId,
        ])
        expect(answer, level).toBe('forbidden')
      }
    }
  })

  it('ordinary members, active or not, with or without roles', async () => {
    for (const active of [true, false]) {
      for (const roles of [[], ['viewer'], ['viewer', 'sub_qc'], ['no_such_role']]) {
        const user = await memberOf(app, owner, at, { roles, active })
        expect(await touch(user), `${roles.join()} ${String(active)}`).toBe('ok')
      }
    }
  })

  it('not themselves', async () => {
    expect(await touch(manager)).toBe('forbidden')
    // Also when nothing else about them would forbid it.
    const plain = await memberOf(app, owner, at, { roles: ['viewer'] })
    expect(await touch(plain, 'manager', plain)).toBe('forbidden')
  })

  it.each([true, false])('nobody with a restricted role, active or not (%s)', async (active) => {
    for (const role of ['boss', 'lead', 'editor']) {
      const user = await memberOf(app, owner, at, { roles: ['viewer', role], active })
      expect(await touch(user), role).toBe('forbidden')
    }
  })

  it('no active owner of the account, whatever their role here; a former one yes', async () => {
    const colleague = await memberOf(app, owner, at, { roles: ['viewer'] })
    await addAccountMember(owner, at.accountId, colleague.id, 'owner')
    expect(await touch(colleague)).toBe('forbidden')
    await endAccountMember(owner, at.accountId, colleague.id)
    expect(await touch(colleague)).toBe('ok')
    // The owner of another account is anybody here.
    const other = await newFirm(app)
    await addProjectMember(owner, at.projectId, other.boss.id, ['viewer'])
    expect(await touch(other.boss)).toBe('ok')
  })

  it('a restricted role in another project does not count', async () => {
    const elsewhere = await installedFirm(app)
    const user = await memberOf(app, owner, elsewhere, { roles: ['lead'] })
    await addProjectMember(owner, at.projectId, user.id, ['viewer'])
    expect(await touch(user)).toBe('ok')
  })

  describe('role_not_allowed while a restricted role is offered to them', () => {
    interface Offer {
      readonly expiresIn?: string
      readonly at?: Firm
      readonly partyId?: string
    }

    /** A former member with an invitation to their address, written in other letters. */
    async function offered(
      roles: readonly string[],
      over: Offer = {},
    ): Promise<{ user: User; id: string }> {
      const user = await memberOf(app, owner, at, { roles: ['viewer'], active: false })
      const id = await invite(owner, over.at ?? at, {
        email: (await emailOf(owner, user)).toUpperCase(),
        roles,
        partyId: over.partyId ?? client,
        ...(over.expiresIn === undefined ? {} : { expiresIn: over.expiresIn }),
      })
      return { user, id }
    }

    it('by a usable invitation of this project, until it is withdrawn', async () => {
      const { user, id } = await offered(['viewer', 'lead'])
      expect(await touch(user)).toBe('role_not_allowed')
      expect(await touch(user, 'owner', at.boss)).toBe('ok')
      await owner.query(
        'update invitation set revoked_at = now(), revoked_by = created_by where id = $1',
        [id],
      )
      expect(await touch(user)).toBe('ok')
    })

    it('not by an accepted, an expired or an ordinary one, nor by another project', async () => {
      const used = await offered(['lead'])
      await owner.query(
        'update invitation set accepted_at = now(), accepted_by = $2 where id = $1',
        [used.id, used.user.id],
      )
      expect(await touch(used.user)).toBe('ok')
      expect(await touch((await offered(['lead'], { expiresIn: '-1 second' })).user)).toBe('ok')
      expect(await touch((await offered(['viewer', 'sub_qc'])).user)).toBe('ok')
      const other = await installedFirm(app)
      const partyId = await newParty(app, other, 'client')
      expect(await touch((await offered(['lead'], { at: other, partyId })).user)).toBe('ok')
    })
  })
})

describe('a restricted role offered to an address (app_restricted_invitation_waits)', () => {
  const waits = (at: Firm, email: string | null): Promise<boolean> =>
    one('app_restricted_invitation_waits($1, $2)', [at.projectId, email])

  it('also to an address nobody has registered, in any letters, in this project only', async () => {
    const at = await installedFirm(app)
    const elsewhere = { ...at, projectId: await newProject(app, at.boss, at.accountId) }
    await install(app, at.boss, elsewhere, { roles: ROLES })
    const partyId = await newParty(app, at, 'client')
    const email = 'Yeni.Yonetici@example.test'
    expect(await waits(at, email)).toBe(false)
    const id = await invite(owner, at, { email, roles: ['viewer', 'lead'], partyId })
    expect(await waits(at, email)).toBe(true)
    expect(await waits(at, email.toUpperCase())).toBe(true)
    expect(await waits(at, `  ${email} `)).toBe(true)
    expect(await waits(at, 'baska@example.test')).toBe(false)
    expect(await waits(at, null)).toBe(false)
    expect(await waits(elsewhere, email)).toBe(false)
    await owner.query(
      'update invitation set revoked_at = now(), revoked_by = created_by where id = $1',
      [id],
    )
    expect(await waits(at, email)).toBe(false)
  })

  it.each<[string, readonly string[], string, string | null]>([
    ['an ordinary role', ['viewer', 'sub_qc'], '7 days', null],
    ['an expired one', ['lead'], '-1 second', null],
    ['an accepted one', ['lead'], '7 days', 'accepted_at = now(), accepted_by = created_by'],
  ])('not %s', async (_label, roles, expiresIn, set) => {
    const at = await installedFirm(app)
    const partyId = await newParty(app, at, 'client')
    const email = 'davetli@example.test'
    const id = await invite(owner, at, { email, roles, partyId, expiresIn })
    if (set !== null) await owner.query(`update invitation set ${set} where id = $1`, [id])
    expect(await waits(at, email)).toBe(false)
  })
})

describe('taken out of the company account (app_person_is_removed)', () => {
  const event = (
    at: Firm,
    user: User,
    action: string,
    client: pg.ClientBase = owner,
  ): Promise<unknown> =>
    client.query(
      `insert into account_member_event (account_id, user_id, action, created_by)
       values ($1, $2, $3, $4)`,
      [at.accountId, user.id, action, at.boss.id],
    )
  const removed = (at: Firm, user: User): Promise<boolean> =>
    one('app_person_is_removed(p_user => $1, p_account => $2)', [user.id, at.accountId])

  it('the last of person_removed and person_restored decides', async () => {
    const at = await newFirm(app)
    const user = await newUserWithSession(app)
    expect(await removed(at, user)).toBe(false)
    for (const [action, expected] of [
      ['person_removed', true],
      ['person_restored', false],
      ['person_removed', true],
    ] as const) {
      await event(at, user, action)
      expect(await removed(at, user), action).toBe(expected)
    }
  })

  it('becoming or ceasing to be an owner changes nothing', async () => {
    const at = await newFirm(app)
    const user = await newUserWithSession(app)
    for (const action of ['owner_added', 'owner_removed']) {
      await event(at, user, action)
      expect(await removed(at, user), action).toBe(false)
    }
    await event(at, user, 'person_removed')
    for (const action of ['owner_removed', 'owner_added', 'owner_removed']) {
      await event(at, user, action)
      expect(await removed(at, user), action).toBe(true)
    }
  })

  it('this person in this account only', async () => {
    const [at, elsewhere] = [await newFirm(app), await newFirm(app)]
    const [user, colleague] = [await newUserWithSession(app), await newUserWithSession(app)]
    await event(at, user, 'person_removed')
    expect(await removed(elsewhere, user)).toBe(false)
    expect(await removed(at, colleague)).toBe(false)
    await event(elsewhere, user, 'person_restored')
    await event(at, colleague, 'person_restored')
    expect(await removed(at, user)).toBe(true)
  })

  it('last means written last, also when that transaction began first (seq, not created_at)', async () => {
    const at = await newFirm(app)
    const user = await newUserWithSession(app)
    await withClient(db.owner, async (early) => {
      // Began before the removal, as a transaction that waits for the account row does.
      await early.query('begin')
      await early.query('select now()')
      await event(at, user, 'person_removed')
      expect(await removed(at, user)).toBe(true)
      await event(at, user, 'person_restored', early)
      await early.query('commit')
    })
    const times = await owner.query<{ action: string }>(
      'select action from account_member_event where account_id = $1 order by created_at desc',
      [at.accountId],
    )
    expect(times.rows[0]?.action).toBe('person_removed')
    expect(await removed(at, user)).toBe(false)
  })
})
