// What happens to those who had a role that is taken away (decision 0014 §13, the cleaning table):
// active and inactive members, invitations of every state, the operations that are left, and that
// nobody gets the role back when the change is taken back. Whom a manager may not move and the
// numbers told beforehand: role-change-members.test.ts.
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { User } from './helpers/accounts.ts'
import { beginScope } from './helpers/install.ts'
import { invitationAccept, registered, sent } from './helpers/invitations.ts'
import { addSecondOwner } from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import {
  ROLES,
  installedFirm,
  invite,
  memberOf,
  membershipOperations,
  newParty,
  plainRole,
  projectRoles,
} from './helpers/people.ts'
import type { InvitationFields } from './helpers/people.ts'
import {
  closeInvitation,
  inviteUser,
  memberRow,
  sibling,
  snapshot,
  withdrawn,
} from './helpers/people-members.ts'
import {
  activate,
  activated,
  changeRoles,
  currentDefinition,
  definitionLock,
  refusedChange,
  removeRole,
  undoChange,
  without,
  writeChange,
} from './helpers/role-change.ts'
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

const rolesOf = async (at: Firm, user: User): Promise<readonly string[]> =>
  (await memberRow(owner, at.projectId, user)).role_keys

/** What an operation says was done to a member or an invitation, and by whom. */
interface Logged {
  readonly ref: string
  readonly by: string
  readonly detail: Readonly<Record<string, unknown>>
}
const ordered = (rows: readonly Logged[]): readonly Logged[] =>
  rows.toSorted((a, b) => (a.ref < b.ref ? -1 : 1))
const logged = async (at: Firm): Promise<readonly Logged[]> =>
  ordered(
    (await membershipOperations(owner, at.projectId))
      .filter((o) => o.detail['action'] !== 'party_added')
      .map((o) => ({ ref: o.source_ref, by: o.actor_id, detail: o.detail })),
  )

describe('members', () => {
  it('active ones move and keep the rest, inactive ones only lose the role, others stay', async () => {
    const at = await installedFirm(app, { ...ROLES, crew: plainRole(), A_first: plainRole() })
    const partyId = await newParty(app, at, 'client')
    const member = (roles: string[], active = true): Promise<User> =>
      memberOf(app, owner, at, { roles, partyId, active })
    const [only, both, more, old, gone, goneToo, other] = [
      await member(['viewer']),
      await member(['client_qc', 'viewer']),
      await member(['crew', 'viewer']),
      // A role an earlier definition had: it stays what it was and stops nothing.
      await member(['no_such_role', 'viewer']),
      await member(['crew', 'viewer'], false),
      await member(['viewer'], false),
      await member(['crew']),
    ]
    const before = await memberRow(owner, at.projectId, only)
    const answer = await removeRole(app, owner, at.boss, at, 'viewer', 'client_qc')
    expect(answer).toMatchObject(activated(4, 2, 0))
    // In byte order, the form every other function stores.
    expect(await rolesOf(at, only)).toEqual(['client_qc'])
    expect(await rolesOf(at, both)).toEqual(['client_qc'])
    expect(await rolesOf(at, more)).toEqual(['client_qc', 'crew'])
    expect(await rolesOf(at, old)).toEqual(['client_qc', 'no_such_role'])
    expect(await rolesOf(at, gone)).toEqual(['crew'])
    expect(await rolesOf(at, goneToo)).toEqual([])
    expect(await rolesOf(at, other)).toEqual(['crew'])
    // Nothing but the roles: the membership did not begin anew and nobody became active.
    expect(await memberRow(owner, at.projectId, only)).toEqual({
      ...before,
      role_keys: ['client_qc'],
    })
    expect((await memberRow(owner, at.projectId, gone)).active).toBe(false)
  })

  it('every member changed leaves one operation of its own kind, with what it was before', async () => {
    const at = await installedFirm(app)
    const party_id = await newParty(app, at, 'client')
    const active = await memberOf(app, owner, at, { roles: ['viewer'], partyId: party_id })
    const gone = await memberOf(app, owner, at, {
      roles: ['client_qc', 'viewer'],
      partyId: party_id,
      active: false,
    })
    await removeRole(app, owner, at.boss, at, 'viewer', 'client_qc')
    const ref = async (user: User): Promise<string> =>
      `project_member:${(await memberRow(owner, at.projectId, user)).id}`
    const by = at.boss.id
    const moved: Logged = {
      ref: await ref(active),
      by,
      detail: {
        action: 'member_role_moved',
        before: { role_keys: ['viewer'], party_id, active: true },
        after: { role_keys: ['client_qc'], party_id, active: true },
      },
    }
    const cleared: Logged = {
      ref: await ref(gone),
      by,
      detail: {
        action: 'member_role_cleared',
        before: { role_keys: ['client_qc', 'viewer'], party_id, active: false },
        after: { role_keys: ['client_qc'], party_id, active: false },
      },
    }
    expect(await logged(at)).toEqual(ordered([moved, cleared]))
  })

  it('role_in_use: an active member and no role to move to; inactive ones do not stop it', async () => {
    const at = await installedFirm(app)
    const partyId = await newParty(app, at, 'client')
    const gone = await memberOf(app, owner, at, { roles: ['viewer'], partyId, active: false })
    const active = await memberOf(app, owner, at, { roles: ['client_qc'], partyId })
    expect(await removeRole(app, owner, at.boss, at, 'client_qc')).toMatchObject(
      refusedChange('role_in_use'),
    )
    expect(await rolesOf(at, active)).toEqual(['client_qc'])
    expect(await removeRole(app, owner, at.boss, at, 'viewer')).toMatchObject(activated(0, 1, 0))
    expect(await rolesOf(at, gone)).toEqual([])
  })

  it.each([
    ['party_mismatch: a role for another kind of party', 'main_qc', 'party_mismatch'],
    ['role_unknown: a role that is not there', 'no_such_role', 'role_unknown'],
    ['role_unknown: the role that is taken away', 'viewer', 'role_unknown'],
    ['role_unknown: an empty name', '', 'role_unknown'],
  ])('%s; nobody moves, not even who could', async (_label, moveTo, outcome) => {
    const at = await installedFirm(app)
    const client = await newParty(app, at, 'client')
    const main = await newParty(app, at, 'main_contractor')
    await memberOf(app, owner, at, { roles: ['viewer'], partyId: main })
    await memberOf(app, owner, at, { roles: ['viewer'], partyId: client })
    const before = await snapshot(owner, at.accountId)
    expect(await removeRole(app, owner, at.boss, at, 'viewer', moveTo)).toMatchObject(
      refusedChange(outcome),
    )
    expect(await snapshot(owner, at.accountId)).toEqual(before)
  })

  it('party_required: a member without a party who owns nothing, or an owner for a side', async () => {
    const at = await installedFirm(app, { ...ROLES, crew: plainRole() })
    const move = (role: string, to: string): Promise<object> =>
      removeRole(app, owner, at.boss, at, role, to)
    // Not only owners can be without one: who gave the ownership up keeps the membership.
    const former = await memberOf(app, owner, at, { roles: ['viewer'] })
    expect(await move('viewer', 'crew')).toMatchObject(refusedChange('party_required'))
    await owner.query('update project_member set party_id = $1 where user_id = $2', [
      await newParty(app, at, 'main_contractor'),
      former.id,
    ])
    expect(await move('viewer', 'crew')).toMatchObject(activated(1))
    // An owner of the account may be without one, unless the role is another side's (karar 45).
    const second = await addSecondOwner(app, owner, at.accountId)
    await owner.query(
      `insert into project_member (account_id, project_id, user_id, role_keys, created_by)
       values ($1, $2, $3, '{lead}', $3)`,
      [at.accountId, at.projectId, second.id],
    )
    expect(await move('lead', 'client_qc')).toMatchObject(refusedChange('party_required'))
    expect(await move('lead', 'main_qc')).toMatchObject(activated(1))
  })

  it('the roles are kept in byte order, whatever the language of the database sorts first', async () => {
    const at = await installedFirm(app, { ...ROLES, a_role: plainRole(), Z_role: plainRole() })
    const partyId = await newParty(app, at, 'client')
    const user = await memberOf(app, owner, at, { roles: ['Z_role', 'a_role', 'viewer'], partyId })
    await removeRole(app, owner, at.boss, at, 'viewer', 'client_qc')
    expect(await rolesOf(at, user)).toEqual(['Z_role', 'a_role', 'client_qc'])
  })

  it('a member with ten roles moves too', async () => {
    const ten = Array.from({ length: 10 }, (_, i) => `r${String(i)}`)
    const extra = Object.fromEntries([...ten, 'target'].map((key) => [key, plainRole()]))
    const at = await installedFirm(app, { ...ROLES, ...extra })
    const partyId = await newParty(app, at, 'client')
    const user = await memberOf(app, owner, at, { roles: ten, partyId })
    expect(await removeRole(app, owner, at.boss, at, 'r3', 'target')).toMatchObject(activated(1))
    expect(await rolesOf(at, user)).toEqual([...ten.filter((key) => key !== 'r3'), 'target'])
  })
})

describe('invitations', () => {
  it('unclosed ones with the role are withdrawn, expired ones too; every other one stays', async () => {
    const at = await installedFirm(app)
    const elsewhere = await sibling(app, at)
    const partyId = await newParty(app, at, 'client')
    let count = 0
    const open = (over: Partial<InvitationFields> = {}, place = at): Promise<string> => {
      count += 1
      return invite(owner, place, { email: `d${String(count)}@example.test`, partyId, ...over })
    }
    const past = { expiresIn: '-1 day' }
    const goes = new Map([
      [await open(), ['viewer']],
      [await open({ roles: ['client_qc', 'viewer'] }), ['client_qc', 'viewer']],
      [await open(past), ['viewer']],
      // With a role that gives power: an owner withdraws it.
      [await open({ roles: ['lead', 'viewer'] }), ['lead', 'viewer']],
    ])
    const [hidden, accepted, revoked] = [await open(past), await open(), await open()]
    await closeInvitation(owner, hidden, 'hidden')
    await closeInvitation(owner, accepted, 'accepted')
    const other = await open({ roles: ['client_qc'] })
    const there = await open({ partyId: await newParty(app, elsewhere, 'client') }, elsewhere)
    await closeInvitation(owner, revoked, 'revoked')
    const stays = [hidden, accepted, other, there]
    const rows = 'select * from invitation where id = any($1::uuid[]) order by id'
    const before = (await owner.query<object>(rows, [[...stays, revoked]])).rows

    const answer = await removeRole(app, owner, at.boss, at, 'viewer')
    expect(answer).toMatchObject(activated(0, 0, 4))
    expect(await withdrawn(owner, ...goes.keys())).toEqual([true, true, true, true])
    // The hidden one still has the role's id; the row is frozen and nobody can accept it.
    expect((await owner.query<object>(rows, [[...stays, revoked]])).rows).toEqual(before)
    const rowOf = ([id, role_keys]: [string, string[]]): Logged => ({
      ref: `invitation:${id}`,
      by: at.boss.id,
      detail: {
        action: 'invitation_revoked',
        before: { role_keys, party_id: partyId },
        after: null,
      },
    })
    expect(await logged(at)).toEqual(ordered([...goes].map(rowOf)))
  })

  it('the one to the address of a member who moves goes too and is counted once', async () => {
    const at = await installedFirm(app)
    const partyId = await newParty(app, at, 'client')
    const member = async (roles: string[], active = true): Promise<User> =>
      memberOf(app, owner, at, { roles, partyId, active })
    const [moves, movesToo, leaves, stays] = [
      await member(['viewer']),
      await member(['viewer']),
      await member(['viewer'], false),
      await member(['client_qc']),
    ]
    const ids = [
      await inviteUser(owner, at, moves, { roles: ['client_qc'], partyId }),
      await inviteUser(owner, at, movesToo, { roles: ['viewer'], partyId }),
      // Only members who move are written by app_member_activate.
      await inviteUser(owner, at, leaves, { roles: ['client_qc'], partyId }),
      await inviteUser(owner, at, stays, { roles: ['client_qc'], partyId }),
    ]
    const answer = await removeRole(app, owner, at.boss, at, 'viewer', 'client_qc')
    expect(answer).toMatchObject(activated(2, 1, 2))
    expect(await withdrawn(owner, ...ids)).toEqual([true, true, false, false])
  })
})

describe('taking the change back brings the role back, not those who had it', () => {
  it('members, invitations and the old link', async () => {
    const at = await installedFirm(app)
    const partyId = await newParty(app, at, 'client')
    const active = await memberOf(app, owner, at, { roles: ['viewer'], partyId })
    const gone = await memberOf(app, owner, at, { roles: ['viewer'], partyId, active: false })
    const usable = await sent(owner, at, { partyId })
    const expired = await sent(owner, at, { partyId, expiresIn: '-1 day' })
    const hidden = await sent(owner, at, { partyId, expiresIn: '-1 day' })
    await closeInvitation(owner, hidden.id, 'hidden')
    const guest = await registered(app, usable.email)

    const { rows } = await removeRole(app, owner, at.boss, at, 'viewer', 'client_qc')
    expect(await undoChange(app, at.boss, at, rows)).toMatchObject(activated())
    const roles = await projectRoles(app, at.boss.token, at.projectId)
    expect(roles.map((r) => r.role_key)).toContain('viewer')

    expect(await rolesOf(at, active)).toEqual(['client_qc'])
    expect(await rolesOf(at, gone)).toEqual([])
    // Longer than it was: also the expired one would be usable had it not been withdrawn.
    await owner.query(`alter table invitation disable trigger invitation_frozen`)
    await owner.query(`update invitation set expires_at = now() + interval '1 day'`)
    await owner.query(`alter table invitation enable always trigger invitation_frozen`)
    expect(await invitationAccept(app, guest.token, usable.h1)).toMatchObject({
      outcome: 'revoked',
    })
    const late = await registered(app, expired.email)
    expect(await invitationAccept(app, late.token, expired.h1)).toMatchObject({
      outcome: 'revoked',
    })
    expect(await withdrawn(owner, hidden.id)).toEqual([false])
  })

  it('a new role taken back: refused while an active member has it, else cleaned up', async () => {
    const at = await installedFirm(app)
    const partyId = await newParty(app, at, 'client')
    const { rows } = await changeRoles(app, at.boss, at, { ...ROLES, fresh: plainRole() })
    const active = await memberOf(app, owner, at, { roles: ['fresh'], partyId })
    const gone = await memberOf(app, owner, at, {
      roles: ['fresh', 'viewer'],
      partyId,
      active: false,
    })
    const waiting = await invite(owner, at, { email: 'x@example.test', roles: ['fresh'], partyId })
    expect(await undoChange(app, at.boss, at, rows)).toMatchObject(refusedChange('role_in_use'))
    expect(await rolesOf(at, active)).toEqual(['fresh'])
    await owner.query(`update project_member set role_keys = '{viewer}' where user_id = $1`, [
      active.id,
    ])
    expect(await undoChange(app, at.boss, at, rows)).toMatchObject(activated(0, 1, 1))
    expect(await rolesOf(at, gone)).toEqual(['viewer'])
    expect(await withdrawn(owner, waiting)).toEqual([true])
  })
})

describe('a fault in the database: the role must be gone, and what goes is what was checked', () => {
  /** Runs the removal with this in place, all in one transaction that is rolled back. */
  async function sabotaged(at: Firm, trigger: string): Promise<readonly unknown[]> {
    await beginScope(owner, at)
    try {
      await owner.query(trigger)
      expect((await definitionLock(owner, at.boss.token, at.projectId)).outcome).toBe('locked')
      const { patchId, baseId } = await writeChange(owner, at.boss, at, without(ROLES, 'viewer'))
      const before = await snapshot(owner, at.accountId)
      const answer = await activate(owner, at.boss.token, at.projectId, patchId, 'client_qc')
      // Nothing of what was done until then is left, in the same transaction.
      expect(await snapshot(owner, at.accountId)).toEqual(before)
      return [answer, (await currentDefinition(owner, at.projectId)) === baseId]
    } finally {
      await owner.query('rollback')
    }
  }
  const ORPHANED = [refusedChange('roles_orphaned'), true]
  const MISMATCH = [refusedChange('plan_mismatch'), true]

  /** Another function or trigger, later written, that undoes or skips the cleaning. */
  const keeps = (table: string, when: string, body: string): string =>
    `create function sabotage() returns trigger language plpgsql as $$ begin ${body} end $$;
     create trigger zz_sabotage before update on ${table} for each row when (${when})
       execute function sabotage()`

  /** Leaves out of the list of members who is not like this. */
  const only =
    (condition: string) =>
    (sql: string): string =>
      sql.replace('pm.project_id = p_project_id', `pm.project_id = p_project_id and ${condition}`)

  async function crowd(): Promise<Firm> {
    const at = await installedFirm(app)
    const partyId = await newParty(app, at, 'client')
    await memberOf(app, owner, at, { roles: ['viewer'], partyId })
    await memberOf(app, owner, at, { roles: ['viewer'], partyId, active: false })
    await invite(owner, at, { email: 'x@example.test', partyId })
    return at
  }

  it.each([
    ['an active member keeps it', keeps('project_member', 'old.active', 'return old;')],
    ['an inactive member keeps it', keeps('project_member', 'not old.active', 'return old;')],
    ['an invitation keeps it', keeps('invitation', 'true', 'return null;')],
  ])('roles_orphaned: %s', async (_label, trigger) => {
    expect(await sabotaged(await crowd(), trigger)).toEqual(ORPHANED)
  })

  /** One of the two lists the checks read, answering something else than what is stored. */
  const lists = async (name: string, body: string): Promise<string> => {
    const r = await owner.query<{ result: string }>(
      `select pg_get_function_result(oid) as result from pg_proc where proname = $1`,
      [name],
    )
    return `create or replace function ${name}(p_token_hash bytea, p_project_id uuid)
              returns ${r.rows[0]?.result ?? ''} language sql stable security definer
              set search_path = '' as $$ ${body} $$`
  }
  const members = (which: string): Promise<string> =>
    lists(
      'app_project_members',
      `select pm.id, pm.user_id, ''::text, ''::text, pm.role_keys, pm.party_id, ${which}, false,
              pm.activated_at, true
         from public.project_member as pm where pm.project_id = p_project_id`,
    )
  const invitations = (state: string, which: string): Promise<string> =>
    lists(
      'app_project_invitations',
      `select i.id, i.email, i.role_keys, i.party_id, ${state}, i.created_at, i.expires_at, true
         from public.invitation as i where i.project_id = p_project_id and ${which}`,
    )

  it.each([
    [
      'an active member is not in the list',
      () => members('pm.active, false').then(only('not pm.active')),
    ],
    [
      'an inactive member is not in the list',
      () => members('pm.active, false').then(only('pm.active')),
    ],
    ['an inactive member is listed as active', () => members('true, false')],
    ['no invitation is in the list', () => invitations(`'open'`, 'false')],
    ['a closed invitation is in the list', () => invitations(`'open'`, 'true')],
    [
      'a closed invitation is in the list for the open one, as many as there are',
      () => invitations(`'open'`, 'i.revoked_at is not null'),
    ],
  ] as const)('plan_mismatch: %s', async (_label, sabotage) => {
    const at = await crowd()
    const closed = { email: 'y@example.test', partyId: await newParty(app, at, 'client') }
    await closeInvitation(owner, await invite(owner, at, closed), 'revoked')
    expect(await sabotaged(at, await sabotage())).toEqual(MISMATCH)
  })

  it('control: without it the same call goes through', async () => {
    const at = await crowd()
    const answer = await removeRole(app, owner, at.boss, at, 'viewer', 'client_qc')
    expect(answer).toMatchObject(activated(1, 1, 1))
  })

  it('an old key that has nothing to do with the change stops no change', async () => {
    const at = await installedFirm(app)
    const partyId = await newParty(app, at, 'client')
    await memberOf(app, owner, at, { roles: ['long_gone'], partyId })
    await memberOf(app, owner, at, { roles: ['long_gone'], partyId, active: false })
    await invite(owner, at, { email: 'x@example.test', roles: ['long_gone'], partyId })
    expect(await removeRole(app, owner, at.boss, at, 'viewer')).toMatchObject(activated())
    const roles = { ...without(ROLES, 'viewer'), fresh: plainRole() }
    expect(await changeRoles(app, at.boss, at, roles)).toMatchObject(activated())
  })
})
