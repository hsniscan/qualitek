// Whom a removal of a role may move, and what is said about it beforehand (decision 0014 §13, §14):
// a manager moves nobody whom app_member_touchable protects and withdraws no invitation an owner
// made to a role with power; app_role_removal tells the same members, invitations and obstacle as
// app_definition_activate then finds; and 500 members move in less than a second.
import { randomBytes } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  addProjectMember,
  newUserWithSession,
  setAccountStatus,
  setProjectMemberActive,
} from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import { beginScope } from './helpers/install.ts'
import { addSecondOwner, endAccountMember, newFirm } from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import { ROLES, installedFirm, invite, memberOf, newParty, plainRole } from './helpers/people.ts'
import {
  closeInvitation,
  inviteUser,
  memberId,
  memberRow,
  sibling,
  snapshot,
  withdrawn,
  writeEvent,
} from './helpers/people-members.ts'
import {
  activate,
  activated,
  currentRoles,
  definitionLock,
  refusedChange,
  removeRole,
  roleRemoval,
  without,
  writeChange,
} from './helpers/role-change.ts'
import type { Changed, Removal } from './helpers/role-change.ts'
import { createScratchDatabase, deleteBehindGuard, teardown } from '../src/testing/scratch.ts'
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

const DEPUTY = plainRole({ definition: 'edit', manage_users: true })
const ALL_ROLES = { ...ROLES, deputy: DEPUTY, spender: plainRole({ ai_spend: true }) }

interface Scene {
  readonly at: Firm
  readonly party: string
  readonly manager: User
}

async function scene(roles: Readonly<Record<string, unknown>> = ALL_ROLES): Promise<Scene> {
  const at = await installedFirm(app, roles)
  const party = await newParty(app, at, 'client')
  return { at, party, manager: await memberOf(app, owner, at, { roles: ['deputy'] }) }
}

const asked = (by: User, at: Firm, role: string, moveTo: string | null): Promise<Removal> =>
  roleRemoval(app, by.token, at.projectId, role, moveTo)
const removed = (by: User, at: Firm, role: string, moveTo: string | null): Promise<Changed> =>
  removeRole(app, owner, by, at, role, moveTo)

describe('whom a manager may move is what app_member_touchable says', () => {
  it('for every kind of person, one role each, asked and done; an owner moves everybody', async () => {
    const people = [
      'plain',
      'power',
      'editor',
      'spender',
      'owner',
      'former',
      'self',
      'dead',
    ] as const
    const offers = ['lead', 'spends', 'client', 'expired', 'accepted', 'revoked', 'there'] as const
    const keys = [...people, ...offers].map((name) => `r_${name}`)
    const { at, party, manager } = await scene({
      ...ALL_ROLES,
      ...Object.fromEntries(keys.map((key) => [key, plainRole()])),
    })
    const other = await sibling(app, at)
    const foreign = await newParty(app, other, 'client')
    const holder = new Map<string, User>()
    const add = async (name: string, extra: string[] = []): Promise<User> => {
      const roles = [`r_${name}`, ...extra]
      const user = await memberOf(app, owner, at, { roles, partyId: party })
      holder.set(`r_${name}`, user)
      return user
    }
    await add('plain')
    await add('power', ['lead'])
    await add('editor', ['editor'])
    await add('spender', ['spender'])
    await add('dead', ['no_such_role'])
    for (const name of ['owner', 'former']) {
      const user = await addSecondOwner(app, owner, at.accountId)
      await addProjectMember(owner, at.projectId, user.id, [`r_${name}`])
      await owner.query('update project_member set party_id = $1 where user_id = $2', [
        party,
        user.id,
      ])
      holder.set(`r_${name}`, user)
      if (name === 'former') await endAccountMember(owner, at.accountId, user.id)
    }
    await owner.query(
      `update project_member set role_keys = '{deputy,r_self}', party_id = $2 where user_id = $1`,
      [manager.id, party],
    )
    holder.set('r_self', manager)
    const offer = async (
      name: (typeof offers)[number],
      roles: string[],
      over: object = {},
      close?: 'accepted' | 'revoked',
    ): Promise<void> => {
      const user = await add(name)
      const place = name === 'there' ? other : at
      const partyId = name === 'there' ? foreign : party
      const id = await inviteUser(owner, place, user, { roles, partyId, ...over })
      if (close !== undefined) await closeInvitation(owner, id, close)
    }
    await offer('lead', ['client_qc', 'lead'])
    await offer('spends', ['spender'])
    await offer('client', ['client_qc'])
    await offer('expired', ['lead'], { expiresIn: '-1 second' })
    await offer('accepted', ['lead'], {}, 'accepted')
    await offer('revoked', ['lead'], {}, 'revoked')
    await offer('there', ['lead'])

    const touchable = async (user: User, by: User, level: string): Promise<string> => {
      const r = await owner.query<{ v: string }>(
        `select app_member_touchable(p_actor => $1, p_level => $2, p_project_id => $3,
                                     p_user => $4) as v`,
        [by.id, level, at.projectId, user.id],
      )
      return r.rows[0]?.v ?? ''
    }
    const found: Record<string, string> = {}
    expect([...holder.keys()].toSorted()).toEqual(keys.toSorted())
    for (const [key, user] of holder) {
      for (const [by, level] of [
        [manager, 'manager'],
        [at.boss, 'owner'],
      ] as const) {
        const answer = await touchable(user, by, level)
        const told = await asked(by, at, key, 'client_qc')
        expect(told, `${key}, ${level}`).toMatchObject({
          outcome: 'ok',
          problem: answer === 'ok' ? null : answer,
          moved: 1,
        })
        if (level === 'manager') found[key] = answer
        // The one who stands in the way is named; for the caller's own role the role itself does.
        const named =
          answer === 'ok' || key === 'r_self' ? [] : [await memberId(owner, at.projectId, user)]
        expect(told.blocked_members, `${key}, ${level}`).toEqual(named)
        if (answer === 'ok') continue
        const before = await snapshot(owner, at.accountId)
        expect((await removed(by, at, key, 'client_qc')).outcome, key).toBe(answer)
        expect(await snapshot(owner, at.accountId)).toEqual(before)
      }
    }
    expect(found).toEqual({
      r_plain: 'ok',
      r_dead: 'ok',
      r_former: 'ok',
      r_client: 'ok',
      r_expired: 'ok',
      r_accepted: 'ok',
      r_revoked: 'ok',
      r_there: 'ok',
      r_power: 'forbidden',
      r_editor: 'forbidden',
      r_spender: 'forbidden',
      r_owner: 'forbidden',
      r_self: 'forbidden',
      r_lead: 'role_not_allowed',
      r_spends: 'role_not_allowed',
    })
    for (const key of keys.filter((k) => found[k] === 'ok')) {
      expect((await removed(manager, at, key, 'client_qc')).outcome, key).toBe('activated')
    }
    for (const key of keys.filter((k) => found[k] !== 'ok')) {
      expect((await removed(at.boss, at, key, 'client_qc')).outcome, key).toBe('activated')
    }
  })

  it('one such member among others stops it all; the others are not moved', async () => {
    const { at, party, manager } = await scene()
    const plain = await memberOf(app, owner, at, { roles: ['viewer'], partyId: party })
    const [one, two] = [
      await memberOf(app, owner, at, { roles: ['lead', 'viewer'], partyId: party }),
      await memberOf(app, owner, at, { roles: ['spender', 'viewer'], partyId: party }),
    ]
    const told = await asked(manager, at, 'viewer', 'client_qc')
    expect(told).toMatchObject({ problem: 'forbidden', moved: 3 })
    expect(told.blocked_members).toEqual(
      [
        await memberId(owner, at.projectId, one),
        await memberId(owner, at.projectId, two),
      ].toSorted(),
    )
    expect(await removed(manager, at, 'viewer', 'client_qc')).toMatchObject(
      refusedChange('forbidden'),
    )
    expect((await memberRow(owner, at.projectId, plain)).role_keys).toEqual(['viewer'])
  })

  it('two reasons in one list: who is named is in the way for the reason that is given', async () => {
    const ids = async (at: Firm, ...users: User[]): Promise<string[]> => {
      const found: string[] = []
      for (const user of users) found.push(await memberId(owner, at.projectId, user))
      return found.toSorted()
    }
    // The first one by id gives the reason, and ids grow with time: both orders.
    for (const offeredFirst of [true, false]) {
      const { at, party, manager } = await scene()
      const powerful = (): Promise<User> =>
        memberOf(app, owner, at, { roles: ['lead', 'viewer'], partyId: party })
      const offered = async (roles: string[]): Promise<User> => {
        const user = await memberOf(app, owner, at, { roles, partyId: party })
        await inviteUser(owner, at, user, { roles: ['lead'], partyId: party })
        return user
      }
      const early = offeredFirst ? await offered(['viewer']) : await powerful()
      const late = offeredFirst ? await powerful() : await offered(['viewer'])
      // Power weighs more than an offer, as app_member_touchable says it.
      const both = await offered(['spender', 'viewer'])
      const told = await asked(manager, at, 'viewer', 'client_qc')
      expect([told.problem, told.blocked_members]).toEqual(
        offeredFirst
          ? ['role_not_allowed', await ids(at, early)]
          : ['forbidden', await ids(at, early, both)],
      )
      expect((await removed(manager, at, 'viewer', 'client_qc')).outcome).toBe(told.problem)
      await deleteBehindGuard(owner, 'project_member', 'id = any($1::uuid[])', [
        await ids(at, early),
      ])
      const next = await asked(manager, at, 'viewer', 'client_qc')
      expect([next.problem, next.blocked_members]).toEqual(
        offeredFirst
          ? ['forbidden', await ids(at, late, both)]
          : ['role_not_allowed', await ids(at, late)],
      )
    }
  })

  it('of several obstacles the one named first in the rule is told, whoever has it', async () => {
    const { at, party, manager } = await scene()
    const main = await newParty(app, at, 'main_contractor')
    // By id the other way round than by rule.
    const mismatch = await memberOf(app, owner, at, { roles: ['viewer'], partyId: main })
    const power = await memberOf(app, owner, at, { roles: ['lead', 'viewer'], partyId: party })
    const gone = await memberOf(app, owner, at, { roles: ['viewer'], partyId: party })
    await writeEvent(owner, at, gone, 'person_removed')
    const expected = async (problem: string, user: User): Promise<void> => {
      const told = await asked(manager, at, 'viewer', 'client_qc')
      const id = await memberId(owner, at.projectId, user)
      expect([told.problem, told.blocked_members]).toEqual([problem, [id]])
      expect((await removed(manager, at, 'viewer', 'client_qc')).outcome).toBe(problem)
    }
    await expected('person_removed', gone)
    await writeEvent(owner, at, gone, 'person_restored')
    await expected('forbidden', power)
    await owner.query(`update project_member set role_keys = '{viewer}' where user_id = $1`, [
      power.id,
    ])
    await expected('party_mismatch', mismatch)
  })

  it('inactive members are only cleared, whoever they are', async () => {
    const { at, manager } = await scene()
    const gone = [
      await memberOf(app, owner, at, { roles: ['lead', 'viewer'], active: false }),
      await addSecondOwner(app, owner, at.accountId),
    ]
    await addProjectMember(owner, at.projectId, gone[1]?.id ?? '', ['viewer'])
    await setProjectMemberActive(owner, at.projectId, gone[1]?.id ?? '', false)
    expect(await removed(manager, at, 'viewer', null)).toMatchObject(activated(0, 2, 0))
  })

  it('somebody an owner took out of the company: a manager does not take them back', async () => {
    const { at, party, manager } = await scene()
    // Active all the same, which no function makes.
    const person = await memberOf(app, owner, at, { roles: ['viewer'], partyId: party })
    await writeEvent(owner, at, person, 'person_removed')
    const id = await memberId(owner, at.projectId, person)
    expect(await asked(manager, at, 'viewer', 'client_qc')).toMatchObject({
      problem: 'person_removed',
      blocked_members: [id],
    })
    expect(await removed(manager, at, 'viewer', 'client_qc')).toMatchObject(
      refusedChange('person_removed'),
    )
    expect(await removed(at.boss, at, 'viewer', 'client_qc')).toMatchObject(activated(1))
  })

  it('a manager gives no role with power by moving somebody to it', async () => {
    const { at, party, manager } = await scene()
    await memberOf(app, owner, at, { roles: ['viewer'], partyId: party })
    for (const target of ['lead', 'editor', 'spender', 'deputy', 'boss']) {
      expect((await asked(manager, at, 'viewer', target)).problem, target).toBe('role_not_allowed')
      expect(await removed(manager, at, 'viewer', target), target).toMatchObject(
        refusedChange('role_not_allowed'),
      )
    }
    expect(await removed(at.boss, at, 'viewer', 'lead')).toMatchObject(activated(1))
  })
})

describe('an invitation to a role with power that names an ordinary role beside it', () => {
  it('a manager does not withdraw it by taking the ordinary role away', async () => {
    const { at, party, manager } = await scene()
    const offered = { email: 'x@example.test', roles: ['lead', 'viewer'], partyId: party }
    const id = await invite(owner, at, offered)
    expect(await asked(manager, at, 'viewer', null)).toMatchObject({
      problem: 'role_not_allowed',
      blocked_members: [],
      revoked: 1,
      invitations: [id],
    })
    expect(await removed(manager, at, 'viewer', null)).toMatchObject(
      refusedChange('role_not_allowed'),
    )
    expect(await withdrawn(owner, id)).toEqual([false])
    expect(await removed(at.boss, at, 'viewer', null)).toMatchObject(activated(0, 0, 1))
  })

  it('once it has expired it protects nothing', async () => {
    const { at, party, manager } = await scene()
    const offered = { roles: ['lead', 'viewer'], partyId: party, expiresIn: '-1 second' }
    const id = await invite(owner, at, { email: 'x@example.test', ...offered })
    expect((await asked(manager, at, 'viewer', null)).problem).toBeNull()
    expect(await removed(manager, at, 'viewer', null)).toMatchObject(activated(0, 0, 1))
    expect(await withdrawn(owner, id)).toEqual([true])
  })
})

describe('app_role_removal: the same as app_definition_activate then does', () => {
  it('members and invitations by id, and the three numbers', async () => {
    const { at, party, manager } = await scene()
    const member = (roles: string[], active = true): Promise<User> =>
      memberOf(app, owner, at, { roles, partyId: party, active })
    const holders = [
      [await member(['viewer']), true],
      [await member(['client_qc', 'viewer']), true],
      [await member(['viewer'], false), false],
    ] as const
    const other = await member(['client_qc'])
    const [first, , gone] = holders.map(([user]) => user)
    if (first === undefined || gone === undefined) throw new Error('no holders')
    const to = { roles: ['client_qc'], partyId: party }
    const goes = [
      await invite(owner, at, { email: 'a@example.test', partyId: party }),
      await invite(owner, at, { email: 'b@example.test', partyId: party, expiresIn: '-1 day' }),
      await inviteUser(owner, at, first, to),
    ]
    const stays = [
      await inviteUser(owner, at, gone, to),
      await inviteUser(owner, at, other, to),
      await invite(owner, at, { email: 'c@example.test', ...to }),
    ]
    const hidden = { email: 'd@example.test', partyId: party, expiresIn: '-1 day' }
    await closeInvitation(owner, await invite(owner, at, hidden), 'hidden')
    const closed = { email: 'e@example.test', partyId: party }
    await closeInvitation(owner, await invite(owner, at, closed), 'revoked')

    const members: { id: string; active: boolean }[] = []
    for (const [user, active] of holders) {
      members.push({ id: await memberId(owner, at.projectId, user), active })
    }
    for (const by of [manager, at.boss]) {
      expect(await asked(by, at, 'viewer', 'client_qc')).toEqual({
        outcome: 'ok',
        problem: null,
        blocked_members: [],
        moved: 2,
        cleared: 1,
        revoked: 3,
        members: members.toSorted((a, b) => (a.id < b.id ? -1 : 1)),
        invitations: goes.toSorted(),
      })
    }
    expect(await removed(manager, at, 'viewer', 'client_qc')).toMatchObject(activated(2, 1, 3))
    expect(await withdrawn(owner, ...goes, ...stays)).toEqual([
      ...goes.map(() => true),
      ...stays.map(() => false),
    ])
  })

  it('the obstacle, for each kind, is the one the activation gives; those in the way are named', async () => {
    const { at, party, manager } = await scene()
    const main = await newParty(app, at, 'main_contractor')
    const people = {
      client: await memberOf(app, owner, at, { roles: ['viewer'], partyId: party }),
      main: await memberOf(app, owner, at, { roles: ['viewer'], partyId: main }),
      none: await memberOf(app, owner, at, { roles: ['sub_qc'] }),
    }
    const id = (user: User): Promise<string> => memberId(owner, at.projectId, user)
    const both = [await id(people.client), await id(people.main)].toSorted()
    for (const [role, moveTo, problem, blocked] of [
      ['viewer', null, 'role_in_use', both],
      ['viewer', 'viewer', 'role_unknown', both],
      ['viewer', 'no_such_role', 'role_unknown', both],
      ['viewer', 'client_qc', 'party_mismatch', [await id(people.main)]],
      ['viewer', 'main_qc', 'party_mismatch', [await id(people.client)]],
      ['sub_qc', 'viewer', 'party_required', [await id(people.none)]],
      ['client_qc', null, null, []],
      ['client_qc', 'no_such_role', null, []],
    ] as const) {
      for (const by of [manager, at.boss]) {
        const label = `${role} to ${String(moveTo)}`
        const told = await asked(by, at, role, moveTo)
        expect([told.problem, told.blocked_members], label).toEqual([problem, blocked])
        const before = await snapshot(owner, at.accountId)
        await beginScope(app, at)
        await definitionLock(app, by.token, at.projectId)
        const roles = without(await currentRoles(app, at.projectId), role)
        const { patchId } = await writeChange(app, by, at, roles)
        const done = await activate(app, by.token, at.projectId, patchId, moveTo)
        await app.query('rollback')
        expect(done.outcome, label).toBe(problem ?? 'activated')
        expect(await snapshot(owner, at.accountId)).toEqual(before)
      }
    }
  })

  it('role_unknown for a role that is not there; refused to those who may not change roles', async () => {
    const { at, party } = await scene()
    const empty: Omit<Removal, 'outcome'> = {
      problem: null,
      blocked_members: null,
      moved: null,
      cleared: null,
      revoked: null,
      members: null,
      invitations: null,
    }
    for (const role of ['no_such_role', '', 'Viewer']) {
      expect(await asked(at.boss, at, role, null)).toEqual({ outcome: 'role_unknown', ...empty })
    }
    const fresh = await newFirm(app)
    expect((await asked(fresh.boss, fresh, 'viewer', null)).outcome).toBe('role_unknown')
    const people = await memberOf(app, owner, at, { roles: ['lead'], partyId: party })
    const plain = await memberOf(app, owner, at, { roles: ['viewer'], partyId: party })
    for (const [user, outcome] of [
      // Who manages people but not the definition learns nothing here either.
      [people, 'forbidden'],
      [plain, 'forbidden'],
      [await newUserWithSession(app), 'not_found'],
      [fresh.boss, 'not_found'],
    ] as const) {
      // Whether there is such a role is not told either.
      for (const role of ['viewer', 'no_such_role']) {
        expect(await asked(user, at, role, null), role).toEqual({ outcome, ...empty })
      }
    }
    await setAccountStatus(owner, at.accountId, 'suspended')
    expect(await asked(at.boss, at, 'viewer', null)).toEqual({ outcome: 'not_found', ...empty })
  })
})

describe('with 500 members, 200 parties and a definition of three packages', () => {
  // One second is what the server promises. A computer busy with other work measures itself, not the
  // query: there the limit only catches one that grew many times over.
  const LIMIT_MS = process.env.CI === undefined ? 5000 : 1000

  /** Every member has the role `viewer`; each sent an invitation to somebody else. */
  async function crowd(): Promise<Scene> {
    const { at, party, manager } = await scene()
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
    const place = [at.accountId, at.projectId, at.boss.id]
    await owner.query(
      `insert into party (account_id, project_id, key, name, kind, created_by)
       select $1, $2, 'k' || g, 'Dolgu ' || g, 'client', $3 from generate_series(1, 199) g`,
      place,
    )
    await owner.query(
      `with u as (insert into app_user (email, display_name)
                  select 'dolgu' || g || '@example.test', 'Dolgu ' || g
                    from generate_series(1, 500) g returning id)
       insert into project_member (account_id, project_id, user_id, role_keys, party_id, created_by)
       select $1, $2, u.id, '{sub_qc,viewer}', p.id, $3
         from (select id, row_number() over (order by id) % 200 + 1 as n from u) as u
         join (select id, row_number() over (order by id) as n from party where project_id = $2) as p
           on p.n = u.n`,
      place,
    )
    await owner.query(
      `insert into invitation (account_id, project_id, email, role_keys, party_id, token_hash,
                               expires_at, created_by)
       select $1, $2, 'yeni' || user_id || '@example.test', '{client_qc}', party_id,
              sha256(uuid_send(user_id)), now() + interval '1 day', user_id
         from project_member where project_id = $2 and 'viewer' = any(role_keys)`,
      place.slice(0, 2),
    )
    // sub_qc is for another kind of party: here it is a role for any, so that all of them can move.
    await owner.query(
      `alter table definition_version disable trigger user;
       update definition_version
          set document = jsonb_set(document, '{roles,sub_qc,party_kind}', '"any"')
        where project_id = '${at.projectId}' and version_no = 2;
       alter table definition_version enable trigger user`,
    )
    return { at, party, manager }
  }

  let s: Scene
  beforeAll(async () => {
    s = await crowd()
  })

  /** The removal of `viewer` as `by`, undone; the milliseconds of the two calls. */
  async function timed(client: pg.ClientBase, by: User): Promise<Readonly<Record<string, number>>> {
    const { at } = s
    await beginScope(client, at)
    try {
      await definitionLock(client, by.token, at.projectId)
      const document = await client.query<{ document: { roles: Record<string, unknown> } }>(
        `select document from definition_version where project_id = $1 and version_no = 2`,
        [at.projectId],
      )
      const before = document.rows[0]?.document ?? { roles: {} }
      const roles = without(before.roles, 'viewer')
      const { patchId } = await writeChange(client, by, at, roles, {
        document: { ...before, roles },
      })
      const start = performance.now()
      const told = await roleRemoval(client, by.token, at.projectId, 'viewer', 'client_qc')
      const middle = performance.now()
      const done = await activate(client, by.token, at.projectId, patchId, 'client_qc')
      const end = performance.now()
      expect(told).toMatchObject({ problem: null, moved: 500 })
      expect(done).toEqual(activated(500))
      return { asked: middle - start, done: end - middle }
    } finally {
      await client.query('rollback')
    }
  }

  it('both calls stay under one second (median of five), for a manager and for an owner', async () => {
    const took: Record<string, number> = {}
    for (const [name, by] of [
      ['manager', s.manager],
      ['owner', s.at.boss],
    ] as const) {
      const runs: Readonly<Record<string, number>>[] = []
      for (let i = 0; i < 5; i += 1) runs.push(await timed(app, by))
      for (const what of ['asked', 'done']) {
        const times = runs.map((r) => r[what] ?? Infinity).toSorted((a, b) => a - b)
        took[`${name}, ${what}`] = Math.round(times[2] ?? Infinity)
      }
    }
    const slow = Object.entries(took).filter(([, ms]) => ms >= LIMIT_MS)
    expect(slow, JSON.stringify(took)).toEqual([])
  })

  it('neither the touching rule nor the role check is asked once per member', async () => {
    const { at, manager } = s
    const parties = await owner.query<{ n: number }>(
      `select count(distinct party_id)::int as n from project_member
        where project_id = $1 and 'viewer' = any(role_keys)`,
      [at.projectId],
    )
    await beginScope(owner, at)
    try {
      await owner.query(`set local track_functions = 'all'`)
      const calls = async (): Promise<Readonly<Record<string, number>>> => {
        const r = await owner.query<{ name: string; calls: number }>(
          `select funcname as name, calls::int from pg_stat_xact_user_functions
            where funcname in ('app_member_touchable', 'app_role_check', 'app_member_activate')`,
        )
        return Object.fromEntries(r.rows.map((row) => [row.name, row.calls]))
      }
      await roleRemoval(owner, manager.token, at.projectId, 'viewer', 'client_qc')
      // Once for every party: all of them have the same roles and none owns the account.
      expect(await calls()).toEqual({ app_role_check: parties.rows[0]?.n })
      // Control: with every member in the way, one of them is asked about.
      await owner.query(
        `update project_member set role_keys = role_keys || '{lead}'
          where project_id = $1 and 'viewer' = any(role_keys)`,
        [at.projectId],
      )
      const told = await roleRemoval(owner, manager.token, at.projectId, 'viewer', 'client_qc')
      expect(told.problem).toBe('forbidden')
      expect(told.blocked_members).toHaveLength(500)
      expect((await calls())['app_member_touchable']).toBe(1)
    } finally {
      await owner.query('rollback')
    }
  })
})
