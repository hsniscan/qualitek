// The two lists of people (decision 0013 §9, §13, §14): the members of a project and the people of a
// company account. What each row says, who gets one, that can_change is the answer of
// app_member_touchable, and how long both take with 500 members and 200 parties. The functions run
// as the application role; the owner only prepares and reads.
import { randomBytes, randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  addAccountMember,
  addProjectMember,
  newUserWithSession,
  setAccountStatus,
  setProjectMemberActive,
  setProjectStatus,
} from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import { key32 } from './helpers/auth.ts'
import { addSecondOwner, endAccountMember, newFirm } from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import {
  ROLES,
  emailOf,
  installedFirm,
  invite,
  memberOf,
  newParty,
  plainRole,
} from './helpers/people.ts'
import {
  accountPeople,
  closeInvitation,
  inviteUser,
  memberRow,
  personRemove,
  projectMembers,
  sibling,
  writeEvent,
} from './helpers/people-members.ts'
import type { AccountPerson, PersonProject, ProjectMember } from './helpers/people-members.ts'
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

const nameOf = async (user: User): Promise<string> => {
  const r = await owner.query<{ name: string }>(
    'select display_name as name from app_user where id = $1',
    [user.id],
  )
  return r.rows[0]?.name ?? ''
}

const rename = (user: User, name: string): Promise<unknown> =>
  owner.query('update app_user set display_name = $2 where id = $1', [user.id, name])

describe('app_project_members', () => {
  const list = (caller: User, at: Firm): Promise<readonly ProjectMember[]> =>
    projectMembers(app, caller.token, at.projectId)

  it('one row per membership, active or not, with what is stored; by name', async () => {
    const at = await installedFirm(app)
    const partyId = await newParty(app, at, 'client')
    const [left, second] = [
      await memberOf(app, owner, at, { roles: ['viewer', 'client_qc'], partyId, active: false }),
      await memberOf(app, owner, at, { roles: ['no_such_role'] }),
    ]
    await rename(at.boss, 'Cemile Örnek')
    await rename(left, 'Bora Örnek')
    await rename(second, 'Ada Örnek')
    // Nobody of another project and nobody who only is in the account.
    await memberOf(app, owner, await sibling(app, at), { roles: ['viewer'] })
    await addAccountMember(owner, at.accountId, (await newUserWithSession(app)).id, 'member')
    const row = async (user: User, over: object): Promise<object> => {
      const { id, activated_at, role_keys } = await memberRow(owner, at.projectId, user)
      return {
        member_id: id,
        user_id: user.id,
        display_name: await nameOf(user),
        email: await emailOf(owner, user),
        role_keys,
        party_id: null,
        active: true,
        is_account_owner: false,
        person_removed: false,
        activated_at,
        can_change: true,
        ...over,
      }
    }
    expect(await list(at.boss, at)).toEqual([
      await row(second, { role_keys: ['no_such_role'] }),
      await row(left, { party_id: partyId, active: false, role_keys: ['viewer', 'client_qc'] }),
      await row(at.boss, { is_account_owner: true }),
    ])
  })

  it('is_account_owner and person_removed follow the account, not the project', async () => {
    const at = await installedFirm(app)
    const [former, gone, back] = [
      await addSecondOwner(app, owner, at.accountId),
      await memberOf(app, owner, at, { roles: ['viewer'] }),
      await memberOf(app, owner, at, { roles: ['viewer'] }),
    ]
    await addProjectMember(owner, at.projectId, former.id, ['viewer'])
    await endAccountMember(owner, at.accountId, former.id)
    await personRemove(app, at.boss.token, at.accountId, gone.id)
    await writeEvent(owner, at, back, 'person_removed')
    await writeEvent(owner, at, back, 'person_restored')
    const elsewhere = await installedFirm(app)
    await writeEvent(owner, elsewhere, former, 'person_removed')
    await addAccountMember(owner, elsewhere.accountId, former.id, 'owner')
    const found = new Map((await list(at.boss, at)).map((m) => [m.user_id, m]))
    for (const [user, active, isOwner, isRemoved] of [
      [at.boss, true, true, false],
      [former, true, false, false],
      [gone, false, false, true],
      [back, true, false, false],
    ] as const) {
      expect(found.get(user.id)).toMatchObject({
        active,
        is_account_owner: isOwner,
        person_removed: isRemoved,
      })
    }
  })

  it('nobody without a level gets a row, nor anybody in an account that is not active', async () => {
    const at = await installedFirm(app)
    const other = await installedFirm(app)
    const manager = await memberOf(app, owner, at, { roles: ['lead'] })
    const without = [
      await memberOf(app, owner, at, { roles: ['editor', 'viewer'] }),
      await memberOf(app, owner, at, { roles: ['lead'], active: false }),
      await newUserWithSession(app),
      other.boss,
    ]
    expect(await list(manager, at)).toHaveLength(4)
    for (const user of without) expect(await list(user, at)).toEqual([])
    expect(await projectMembers(app, key32(), at.projectId)).toEqual([])
    expect(await projectMembers(app, at.boss.token, randomUUID())).toEqual([])
    await setProjectStatus(owner, at.projectId, 'archived')
    expect(await list(manager, at)).toHaveLength(4)
    await setAccountStatus(owner, at.accountId, 'suspended')
    for (const user of [at.boss, manager]) expect(await list(user, at)).toEqual([])
  })

  it('before an installation: the owner sees the members and may change them', async () => {
    const at = await newFirm(app)
    await memberOf(app, owner, at)
    expect((await list(at.boss, at)).map((m) => m.can_change)).toEqual([true, true])
  })

  it('can_change is what app_member_touchable says, for every row and both levels', async () => {
    const roles = { ...ROLES, spender: plainRole({ ai_spend: true }) }
    const at = await installedFirm(app, roles)
    const other = await installedFirm(app)
    const party = await newParty(app, at, 'client')
    const foreign = await newParty(app, other, 'client')
    const manager = await memberOf(app, owner, at, { roles: ['lead'] })
    const expected: [User, boolean][] = [
      [at.boss, false],
      [manager, false],
    ]
    const add = (user: User, may: boolean): void => {
      expected.push([user, may])
    }
    interface Offer {
      readonly roles: readonly string[]
      readonly expiresIn?: string
      readonly close?: 'accepted' | 'revoked'
      readonly there?: boolean
    }
    for (const active of [true, false]) {
      for (const held of [[], ['viewer'], ['sub_qc', 'client_qc'], ['no_such_role']]) {
        add(await memberOf(app, owner, at, { roles: held, active }), true)
      }
      for (const held of ['boss', 'lead', 'editor', 'spender']) {
        add(await memberOf(app, owner, at, { roles: ['viewer', held], active }), false)
      }
      const second = await addSecondOwner(app, owner, at.accountId)
      await addProjectMember(owner, at.projectId, second.id, ['viewer'])
      await setProjectMemberActive(owner, at.projectId, second.id, active)
      add(second, false)
      const former = await addSecondOwner(app, owner, at.accountId)
      await addProjectMember(owner, at.projectId, former.id, ['viewer'])
      await endAccountMember(owner, at.accountId, former.id)
      add(former, true)
      const offered = async (o: Offer): Promise<User> => {
        const user = await memberOf(app, owner, at, { roles: ['viewer'], active })
        const id = await inviteUser(owner, o.there === true ? other : at, user, {
          roles: o.roles,
          partyId: o.there === true ? foreign : party,
          ...(o.expiresIn === undefined ? {} : { expiresIn: o.expiresIn }),
        })
        if (o.close !== undefined) await closeInvitation(owner, id, o.close)
        return user
      }
      add(await offered({ roles: ['viewer', 'lead'] }), false)
      add(await offered({ roles: ['spender'] }), false)
      add(await offered({ roles: ['client_qc'] }), true)
      add(await offered({ roles: ['lead'], expiresIn: '-1 second' }), true)
      add(await offered({ roles: ['lead'], close: 'accepted' }), true)
      add(await offered({ roles: ['lead'], close: 'revoked' }), true)
      add(await offered({ roles: ['lead'], there: true }), true)
    }
    // Taken out of the company account: the list says so in its own column.
    const gone = await memberOf(app, owner, at, { roles: ['viewer'], active: false })
    await writeEvent(owner, at, gone, 'person_removed')
    add(gone, true)

    for (const [caller, level] of [
      [at.boss, 'owner'],
      [manager, 'manager'],
    ] as const) {
      const rows = await list(caller, at)
      expect(rows).toHaveLength(expected.length)
      const asked = await owner.query<{ user_id: string; may: boolean }>(
        `select user_id, app_member_touchable(p_actor => $1, p_level => $2,
                  p_project_id => project_id, p_user => user_id) = 'ok' as may
           from project_member where project_id = $3`,
        [caller.id, level, at.projectId],
      )
      const shown = Object.fromEntries(rows.map((m) => [m.user_id, m.can_change]))
      expect(shown).toEqual(Object.fromEntries(asked.rows.map((r) => [r.user_id, r.may])))
      expect(shown).toEqual(
        Object.fromEntries(expected.map(([user, may]) => [user.id, level === 'owner' || may])),
      )
    }
  })
})

describe('app_account_people', () => {
  const list = (caller: User, at: Firm): Promise<readonly AccountPerson[]> =>
    accountPeople(app, caller.token, at.accountId)
  const find = async (at: Firm, user: User): Promise<AccountPerson | undefined> =>
    (await list(at.boss, at)).find((p) => p.user_id === user.id)
  const project = async (
    at: Firm,
    user: User,
    projectId: string,
  ): Promise<PersonProject | undefined> =>
    (await find(at, user))?.projects.find((p) => p.id === projectId)

  it('somebody who is only in an archived project is listed with it', async () => {
    const at = await installedFirm(app)
    const person = await memberOf(app, owner, at, { roles: ['viewer'] })
    await setProjectStatus(owner, at.projectId, 'archived')
    const found = (await accountPeople(app, at.boss.token, at.accountId)).find(
      (p) => p.user_id === person.id,
    )
    expect(found).toMatchObject({ active: true, projects: [{ id: at.projectId, active: true }] })
  })

  it('owners and the members of every project, once each, ended ones too; by name', async () => {
    const at = await installedFirm(app)
    const second = await sibling(app, at, 'Aşama İki')
    const partyId = await newParty(app, at, 'subcontractor')
    const person = await memberOf(app, owner, at, { roles: ['viewer', 'sub_qc'], partyId })
    await addProjectMember(owner, second.projectId, person.id, ['no_such_role', 'viewer'])
    await setProjectMemberActive(owner, second.projectId, person.id, false)
    const onlyOwner = await addSecondOwner(app, owner, at.accountId)
    const former = await addSecondOwner(app, owner, at.accountId)
    await endAccountMember(owner, at.accountId, former.id)
    const left = await memberOf(app, owner, second, { active: false })
    const clerk = await newUserWithSession(app)
    await addAccountMember(owner, at.accountId, clerk.id, 'member')
    await memberOf(app, owner, await installedFirm(app))
    const people = [person, at.boss, onlyOwner, former, left, clerk]
    for (const [i, user] of people.entries()) await rename(user, `Kişi ${String(i)}`)

    const rows = await list(at.boss, at)
    expect(rows.map((p) => p.user_id)).toEqual(people.map((p) => p.id))
    const party = await owner.query<object>('select id, name, kind from party where id = $1', [
      partyId,
    ])
    const label = ROLES.viewer['label']
    expect(rows[0]).toEqual({
      user_id: person.id,
      display_name: 'Kişi 0',
      email: await emailOf(owner, person),
      is_owner: false,
      active: true,
      person_removed: false,
      open_invitations: 0,
      projects: [
        {
          id: second.projectId,
          name: 'Aşama İki',
          active: false,
          deleted: false,
          party: null,
          roles: [
            { key: 'no_such_role', label: null },
            { key: 'viewer', label },
          ],
          sole_manager: false,
        },
        {
          id: at.projectId,
          name: 'Örnek Proje',
          active: true,
          deleted: false,
          party: party.rows[0],
          roles: [
            { key: 'viewer', label },
            { key: 'sub_qc', label },
          ],
          sole_manager: false,
        },
      ],
    })
    expect(rows.slice(1).map((p) => [p.is_owner, p.active, p.projects.length])).toEqual([
      [true, true, 2],
      [true, true, 0],
      [false, false, 0],
      [false, false, 1],
      [false, false, 0],
    ])
    // Exactly the people a removal accepts.
    await owner.query('begin')
    for (const { user_id: id } of rows.filter((p) => p.user_id !== at.boss.id)) {
      const r = await personRemove(owner, at.boss.token, at.accountId, id)
      expect(r.outcome).toBe('removed')
    }
    await owner.query('rollback')
  })

  it('person_removed until an owner takes the person back', async () => {
    const at = await installedFirm(app)
    const person = await memberOf(app, owner, at, { roles: ['viewer'] })
    await personRemove(app, at.boss.token, at.accountId, person.id)
    expect(await find(at, person)).toMatchObject({ person_removed: true, active: false })
    await writeEvent(owner, at, person, 'person_restored')
    expect(await find(at, person)).toMatchObject({ person_removed: false, active: false })
  })

  // With roles that have some power but are no administrator's: role-change-criteria.test.ts.
  it('sole_manager: no other active member of the project has an administrator role', async () => {
    const at = await installedFirm(app)
    const second = await sibling(app, at)
    const sole = (user: User, projectId = at.projectId): Promise<boolean | undefined> =>
      project(at, user, projectId).then((p) => p?.sole_manager)
    expect(await sole(at.boss)).toBe(true)
    const other = await memberOf(app, owner, at, { roles: ['viewer', 'boss'], active: false })
    const plain = await memberOf(app, owner, at, { roles: ['viewer', 'no_such_role'] })
    expect([await sole(at.boss), await sole(other), await sole(plain)]).toEqual([
      true,
      false,
      false,
    ])
    await setProjectMemberActive(owner, at.projectId, other.id, true)
    expect([await sole(at.boss), await sole(other)]).toEqual([false, false])
    // The other project has only the one who installed it.
    expect(await sole(at.boss, second.projectId)).toBe(true)
    await setProjectMemberActive(owner, at.projectId, at.boss.id, false)
    expect([await sole(at.boss), await sole(other)]).toEqual([false, true])
  })

  it('open_invitations: to and by the person, in this account, each once, unclosed ones', async () => {
    const at = await installedFirm(app)
    const second = await sibling(app, at)
    const elsewhere = await installedFirm(app)
    const partyId = await newParty(app, at, 'client')
    const [near, far] = [
      await newParty(app, second, 'client'),
      await newParty(app, elsewhere, 'client'),
    ]
    const person = await memberOf(app, owner, at)
    const to = { roles: ['client_qc'], partyId }
    // To themselves by themselves: one invitation.
    await inviteUser(owner, at, person, { ...to, by: person.id, expiresIn: '-1 day' })
    await inviteUser(owner, second, person, { ...to, partyId: near })
    await invite(owner, second, { email: 'a@example.test', partyId: near, by: person.id })
    // None of these.
    await inviteUser(owner, elsewhere, person, { ...to, partyId: far })
    await invite(owner, elsewhere, { email: 'b@example.test', partyId: far, by: person.id })
    await invite(owner, at, { email: 'c@example.test', partyId })
    for (const how of ['accepted', 'revoked', 'hidden'] as const) {
      const email = `${how}@example.test`
      const by = person.id
      const id = await invite(owner, at, { email, partyId, by, expiresIn: '-1 day' })
      await closeInvitation(owner, id, how)
    }
    expect((await find(at, person))?.open_invitations).toBe(3)
    // The two others of this account were sent by the owner.
    expect((await find(at, at.boss))?.open_invitations).toBe(2)
    const r = await personRemove(app, at.boss.token, at.accountId, person.id)
    expect(r.invitations).toBe(3)
    expect((await find(at, person))?.open_invitations).toBe(0)
  })

  it('only for an active owner, whatever the state of the account', async () => {
    const at = await installedFirm(app)
    const manager = await memberOf(app, owner, at, { roles: ['lead'] })
    const former = await addSecondOwner(app, owner, at.accountId)
    await endAccountMember(owner, at.accountId, former.id)
    const clerk = await newUserWithSession(app)
    await addAccountMember(owner, at.accountId, clerk.id, 'project_manager')
    const other = await newFirm(app)
    for (const user of [manager, former, clerk, other.boss]) {
      expect(await list(user, at)).toEqual([])
    }
    expect(await accountPeople(app, key32(), at.accountId)).toEqual([])
    expect(await accountPeople(app, at.boss.token, randomUUID())).toEqual([])
    const shown = await list(at.boss, at)
    expect(shown).toHaveLength(4)
    for (const status of ['suspended', 'closed'] as const) {
      await setAccountStatus(owner, at.accountId, status)
      expect(await list(at.boss, at)).toEqual(shown)
    }
  })

  it('a project without a definition: roles without labels, nobody manages', async () => {
    const at = await newFirm(app)
    const person = await memberOf(app, owner, at, { roles: ['viewer'] })
    expect(await project(at, person, at.projectId)).toMatchObject({
      roles: [{ key: 'viewer', label: null }],
      sole_manager: false,
    })
    expect(await project(at, at.boss, at.projectId)).toMatchObject({ roles: [], party: null })
  })
})

describe('with 500 members and 200 parties', () => {
  /** The target of decision 0013 §14 is for the whole answer; the database must need less. */
  const LIMIT_MS = 200

  /** A definition as large as that of three packages, 200 parties and 500 members in all. */
  async function crowd(): Promise<{ at: Firm; manager: User }> {
    const at = await installedFirm(app)
    const filler = Array.from({ length: 1500 }, () => randomBytes(60).toString('hex'))
    await owner.query(
      `with v as (
         insert into definition_version (account_id, project_id, version_no, schema_version,
                                         document, source, created_by)
         select account_id, project_id, 2, '1', document || jsonb_build_object('filler', $2::jsonb),
                'screen', created_by
           from definition_version where project_id = $1 returning id)
       update project set current_definition_id = v.id from v where project.id = $1`,
      [at.projectId, JSON.stringify(filler)],
    )
    const manager = await memberOf(app, owner, at, { roles: ['lead'] })
    const place = [at.accountId, at.projectId, at.boss.id]
    await owner.query(
      `insert into party (account_id, project_id, key, name, kind, created_by)
       select $1, $2, 'k' || g, 'Dolgu ' || g, 'client', $3 from generate_series(1, 200) g`,
      place,
    )
    await owner.query(
      `with u as (insert into app_user (email, display_name)
                  select 'dolgu' || g || '@example.test', 'Dolgu ' || g
                    from generate_series(1, 498) g returning id)
       insert into project_member (account_id, project_id, user_id, role_keys, party_id, created_by)
       select $1, $2, u.id, '{client_qc,viewer}', p.id, $3
         from (select id, row_number() over (order by id) % 200 + 1 as n from u) as u
         join (select id, row_number() over (order by id) as n from party where project_id = $2) as p
           on p.n = u.n`,
      place,
    )
    // An invitation by each of them to somebody else.
    await owner.query(
      `insert into invitation (account_id, project_id, email, role_keys, party_id, token_hash,
                               expires_at, created_by)
       select $1, $2, 'yeni' || user_id || '@example.test', '{client_qc}', party_id,
              sha256(uuid_send(user_id)), now() + interval '1 day', user_id
         from project_member where project_id = $2 and party_id is not null`,
      place.slice(0, 2),
    )
    return { at, manager }
  }

  it('both lists stay under 200 ms (median of five), also for a manager', async () => {
    const { at, manager } = await crowd()
    const median = async (ask: () => Promise<readonly unknown[]>): Promise<number> => {
      const times: number[] = []
      for (let i = 0; i < 5; i += 1) {
        const start = performance.now()
        expect(await ask()).toHaveLength(500)
        times.push(performance.now() - start)
      }
      return times.toSorted((a, b) => a - b)[2] ?? Infinity
    }
    const took = {
      members: await median(() => projectMembers(app, at.boss.token, at.projectId)),
      membersForManager: await median(() => projectMembers(app, manager.token, at.projectId)),
      people: await median(() => accountPeople(app, at.boss.token, at.accountId)),
    }
    const slow = Object.entries(took).filter(([, ms]) => ms >= LIMIT_MS)
    expect(slow, JSON.stringify(took)).toEqual([])
    const people = await accountPeople(app, at.boss.token, at.accountId)
    expect(people.filter((p) => p.open_invitations === 1)).toHaveLength(498)
  })
})
