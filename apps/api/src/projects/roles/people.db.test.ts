// The people of a role that changes or goes away (decision 0014 §13), on a real database and through
// the page's own client: whom the effect counts and names, that nobody is moved whom the person was
// not shown, that taking a removal back gives nobody the role again, and that a change which fails
// half-way leaves nothing.
import { randomUUID } from 'node:crypto'
import { createKysely, runInProjectScope } from '@qualitek/db/query'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { RoleChange, RoleChangeInput } from '../../../../web/src/api/roles-client.ts'
import { createDbHarness, type DbHarness } from '../../test-support/db-harness.ts'
import { captureLogger } from '../../test-support/fakes.ts'
import { joinAccount, joinProject, projectRows } from '../../test-support/installs.ts'
import {
  dataOf,
  emailOf,
  invited,
  inviteTo,
  memberIdOf,
  newMember,
  newParty,
  peopledProject,
  personOf,
  query,
  type Person,
  type Place,
} from '../../test-support/people-db.ts'
import { asOwner, registerUser } from '../../test-support/projects.ts'
import {
  agreed,
  agreedRevert,
  asking,
  changed,
  codeOf,
  CREATE,
  definitionPackages,
  effectOf,
  grantsChange,
  names,
  refusalOf,
  rolesOf,
  takenBack,
  writtenRows,
  type Effect,
} from '../../test-support/role-projects.ts'
import { tamperedPool } from '../../test-support/waiting.ts'

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
let app: Hono

beforeAll(async () => {
  h = await createDbHarness()
  app = harness().app({ packages: definitionPackages() }).app
})
afterAll(async () => {
  await h?.close()
})

const newPlace = (): Promise<Place> => peopledProject(app)
const rowsOf = ({ projectId }: Place): Promise<string> => writtenRows(harness().db, projectId)
const parties = new WeakMap<Place, Promise<string>>()
/** The party of everybody who is not given another one: a role is never moved to somebody without. */
const homeParty = (place: Place): Promise<string> => {
  const party = parties.get(place) ?? newParty(place, 'main_contractor')
  parties.set(place, party)
  return party
}
const member = async (
  place: Place,
  roleKeys: readonly string[],
  partyId?: string | null,
): Promise<Person> =>
  newMember(app, harness().db, place, {
    roleKeys,
    partyId: partyId === undefined ? await homeParty(place) : partyId,
  })
const gone = async (place: Place, { user }: Person): Promise<void> => {
  await dataOf(place.page.deactivateMember(place.projectId, await memberIdOf(place, user)))
}
const REMOVE: RoleChange = { kind: 'remove', role: 'helper' }
const MOVE: RoleChange = { kind: 'remove', role: 'helper', move_to: 'clerk' }
/** What the change would do, and the request that agrees to it. */
async function shownTo(
  { page, projectId }: Place,
  change: RoleChange,
): Promise<{ readonly shown: Effect; readonly agreement: RoleChangeInput }> {
  const input = await asking(page, projectId, change)
  const shown = effectOf(await dataOf(page.changeRole(projectId, input)))
  return { shown, agreement: { ...input, confirmed: shown.seen } }
}

/** A role with everybody who can have it: active alone, active with the target, inactive, invited. */
async function crowded(): Promise<{
  readonly place: Place
  readonly alone: Person
  readonly both: Person
  readonly former: Person
  readonly open: string
  readonly expired: string
}> {
  const place = await newPlace()
  const party = await newParty(place)
  const alone = await member(place, ['helper'], party)
  const both = await member(place, ['clerk', 'helper'])
  const former = await member(place, ['helper', 'viewer'])
  await gone(place, former)
  const open = (await inviteTo(place, party, { roleKeys: ['helper'] })).id
  const expired = (await inviteTo(place, party, { roleKeys: ['helper', 'viewer'] })).id
  await inviteTo(place, party, { roleKeys: ['viewer'] })
  await asOwner(harness().db, [
    [`update invitation set expires_at = now() - interval '1 day' where id = $1`, [expired]],
  ])
  return { place, alone, both, former, open, expired }
}

describe('removing a role somebody has', () => {
  it('names the members who need another role, and changes nothing without one', async () => {
    const { place, alone, both } = await crowded()
    const { shown, agreement } = await shownTo(place, REMOVE)
    expect(shown.people).toEqual({ active: 2, inactive: 1, invitations: 2 })
    const ids = [await memberIdOf(place, alone.user), await memberIdOf(place, both.user)]
    expect(shown.problem?.code).toBe('role_in_use')
    expect(shown.problem?.people.map(({ id }) => id).toSorted()).toEqual(ids.toSorted())
    expect(shown.problem?.people.map(({ name }) => name)).toEqual(['Deneme Kişi', 'Deneme Kişi'])
    const rows = await rowsOf(place)
    const error = await refusalOf(place.page.changeRole(place.projectId, agreement))
    expect(error).toMatchObject({
      code: 'role_in_use',
      roleRefusal: { people: shown.problem?.people },
    })
    expect(await rowsOf(place)).toBe(rows)
  })

  it('moves the active, clears the inactive, withdraws the invitations; taking it back gives nobody the role', async () => {
    const { place, alone, both, former, open, expired } = await crowded()
    const { page, projectId } = place
    const { shown, agreement } = await shownTo(place, MOVE)
    expect(shown).toMatchObject({
      people: { active: 2, inactive: 1, invitations: 2 },
      problem: null,
    })
    const { change } = (await dataOf(page.changeRole(projectId, agreement))) as {
      change: { id: string }
    }
    expect(change).toMatchObject({ role: 'helper', moved: 2, cleared: 1, revoked: 2 })
    const now = async (): Promise<unknown> => [
      await rolesOf(harness().db, place, alone),
      await rolesOf(harness().db, place, both),
      await rolesOf(harness().db, place, former),
      await query(
        harness().db,
        `select count(*)::int as n from invitation
          where project_id = $1 and 'helper' = any (role_keys) and revoked_at is null`,
        [projectId],
      ),
    ]
    const without = [['clerk'], ['clerk'], ['viewer'], [{ n: 0 }]]
    expect(await now()).toEqual(without)

    // Whose rows it changed is in the change itself.
    const { patches } = await projectRows(harness().db, projectId)
    const ids = [alone, both, former].map(({ user }) => memberIdOf(place, user))
    expect(patches[1]?.impact).toMatchObject({
      ...{ moved: 2, cleared: 1, revoked: 2 },
      members: (await Promise.all(ids)).toSorted(),
      invitations: [open, expired].toSorted(),
    })

    // The role comes back, its people do not; and one made anew under the name is another role.
    await takenBack(page, projectId, change.id)
    expect(await now()).toEqual(without)
    const { roles } = await dataOf(page.projectRoles(projectId))
    expect(roles.find(({ id }) => id === 'helper')?.people).toEqual({
      ...{ active: 0, inactive: 0, invitations: 0 },
    })
    await changed(page, projectId, REMOVE)
    const again = await changed(page, projectId, { ...CREATE, label: names('helper') })
    expect(again.role).not.toBe('helper')
    expect(await now()).toEqual(without)
    const rolesNow = (await dataOf(page.projectRoles(projectId))).roles
    expect(rolesNow.find(({ id }) => id === again.role)?.people?.active).toBe(0)
  })

  it('other grants and another name reach the same people, and move nobody', async () => {
    const { place, former } = await crowded()
    const changes: readonly RoleChange[] = [
      grantsChange('helper', { definition: 'view' }),
      { kind: 'rename', role: 'helper', label: names('Hand') },
    ]
    for (const change of changes) {
      const { shown, agreement } = await shownTo(place, change)
      expect(shown.people).toEqual({ active: 2, inactive: 1, invitations: 2 })
      expect(await dataOf(place.page.changeRole(place.projectId, agreement))).toMatchObject({
        change: { moved: 0, cleared: 0, revoked: 0 },
      })
    }
    expect(await rolesOf(harness().db, place, former)).toEqual(['helper', 'viewer'])
  })

  it('counts an invitation to the address of somebody who moves as well', async () => {
    const place = await newPlace()
    const party = await newParty(place)
    const person = await member(place, ['helper'])
    const email = await emailOf(harness().db, person.user)
    await invited(harness().db, place, party, { email, roleKeys: ['viewer'] })
    const { shown, agreement } = await shownTo(place, MOVE)
    expect(shown.people).toEqual({ active: 1, inactive: 0, invitations: 1 })
    expect(await dataOf(place.page.changeRole(place.projectId, agreement))).toMatchObject({
      change: { moved: 1, cleared: 0, revoked: 1 },
    })
  })
})

describe('what the person was not shown is not done', () => {
  /** Each happens while the window is open. */
  const MEANWHILE: readonly (readonly [
    string,
    (place: Place, there: Person) => Promise<unknown>,
  ])[] = [
    ['somebody more has the role', (place) => member(place, ['helper'])],
    [
      'one is out and another one in: the number is the same',
      async (place, there) => {
        await asOwner(harness().db, [
          [`update project_member set role_keys = '{viewer}' where user_id = $1`, [there.user.id]],
        ])
        await member(place, ['helper'])
      },
    ],
    [
      'an active member is inactive: the ids are the same',
      (_place, there) =>
        asOwner(harness().db, [
          [`update project_member set active = false where user_id = $1`, [there.user.id]],
        ]),
    ],
    [
      'one invitation is withdrawn and another one sent',
      async (place) => {
        const party = await newParty(place)
        await inviteTo(place, party, { roleKeys: ['helper'] })
      },
    ],
  ]

  it.each(MEANWHILE)(
    '%s: state_changed, for a removal and for new grants',
    async (_name, happen) => {
      for (const change of [MOVE, grantsChange('helper', { definition: 'view' })]) {
        const place = await newPlace()
        const there = await member(place, ['helper'])
        const { agreement } = await shownTo(place, change)
        await happen(place, there)
        const rows = await rowsOf(place)
        expect(await codeOf(place.page.changeRole(place.projectId, agreement))).toBe(
          'state_changed',
        )
        expect(await rowsOf(place)).toBe(rows)
        // Asked again, the person sees it, and may agree.
        expect(await codeOf(agreed(place.page, place.projectId, change))).toBe('ok')
      }
    },
  )

  it('an agreement to something else is none, and other people do not disturb', async () => {
    const place = await newPlace()
    await member(place, ['helper'])
    const { agreement } = await shownTo(place, MOVE)
    const made = { ...agreement, confirmed: 'a'.repeat(64) }
    expect(await codeOf(place.page.changeRole(place.projectId, made))).toBe('state_changed')
    for (const confirmed of ['', 'yes', 'A'.repeat(64), `${'a'.repeat(64)}\n`]) {
      const wrong = { ...agreement, confirmed }
      expect(await codeOf(place.page.changeRole(place.projectId, wrong))).toBe('validation_failed')
    }
    await member(place, ['viewer'])
    expect(await codeOf(place.page.changeRole(place.projectId, agreement))).toBe('ok')
  })
})

describe('an agreement is to one change', () => {
  it('another role to move to is another change: nobody gets a role that was not shown', async () => {
    const place = await newPlace()
    const person = await member(place, ['helper'])
    const { agreement } = await shownTo(place, { ...MOVE, move_to: 'viewer' })
    const rows = await rowsOf(place)
    const other = { ...agreement, change: { ...MOVE, move_to: 'root' } as RoleChange }
    expect(await codeOf(place.page.changeRole(place.projectId, other))).toBe('state_changed')
    expect(await rowsOf(place)).toBe(rows)
    expect(await codeOf(place.page.changeRole(place.projectId, agreement))).toBe('ok')
    expect(await rolesOf(harness().db, place, person)).toEqual(['viewer'])
  })

  it('of a role nobody has as well, whose people are always the same: none', async () => {
    const place = await newPlace()
    const { page, projectId } = place
    const { agreement } = await shownTo(place, {
      ...{ kind: 'rename', role: 'linker', label: names('Harmless') },
    })
    const rows = await rowsOf(place)
    const power: RoleChange = { ...CREATE, grants: { ...CREATE.grants, manage_users: true } }
    for (const change of [power, grantsChange('linker', { ai_spend: true })]) {
      expect(await codeOf(page.changeRole(projectId, { ...agreement, change }))).toBe(
        'state_changed',
      )
    }
    expect(await rowsOf(place)).toBe(rows)
    // The parts of the change in another order are the same change.
    const turned = Object.fromEntries(Object.entries(agreement.change).toReversed()) as RoleChange
    expect(await codeOf(page.changeRole(projectId, { ...agreement, change: turned }))).toBe('ok')
  })

  it('on another definition it is shown again', async () => {
    const place = await newPlace()
    const { page, projectId } = place
    const change: RoleChange = { kind: 'rename', role: 'linker', label: names('Harmless') }
    const { agreement } = await shownTo(place, change)
    await changed(page, projectId, grantsChange('linker', { ai_spend: true }))
    const { baseVersionId } = await asking(page, projectId, change)
    expect(await codeOf(page.changeRole(projectId, { ...agreement, baseVersionId }))).toBe(
      'state_changed',
    )
  })

  it('to taking one change back is none to taking back another, nor to a change', async () => {
    const place = await newPlace()
    const { page, projectId } = place
    const shownBack = async (patchId: string): Promise<string> => {
      const input = { id: randomUUID(), patchId, confirmed: null }
      return effectOf(await dataOf(page.revertRoleChange(projectId, input))).seen
    }
    const first = await changed(page, projectId, CREATE)
    const seen = await shownBack(first.id)
    await takenBack(page, projectId, first.id)
    const second = await changed(page, projectId, CREATE)
    const undo = { id: randomUUID(), patchId: second.id }
    expect(await codeOf(page.revertRoleChange(projectId, { ...undo, confirmed: seen }))).toBe(
      'state_changed',
    )
    const mine = await shownBack(second.id)
    const input = await asking(page, projectId, { kind: 'remove', role: second.role })
    expect(await codeOf(page.changeRole(projectId, { ...input, confirmed: mine }))).toBe(
      'state_changed',
    )
    expect(await codeOf(page.revertRoleChange(projectId, { ...undo, confirmed: mine }))).toBe('ok')
  })
})

describe('taking back a new role that people have by now', () => {
  it('waits until its active members are moved; the inactive and the invited lose it', async () => {
    const place = await newPlace()
    const { page, projectId } = place
    const party = await newParty(place)
    const { id, role } = await changed(page, projectId, CREATE)
    const active = await member(place, [role])
    const former = await member(place, [role, 'viewer'])
    await gone(place, former)
    await inviteTo(place, party, { roleKeys: [role] })
    const undo = { id: randomUUID(), patchId: id, confirmed: null }
    const shown = effectOf(await dataOf(page.revertRoleChange(projectId, undo)))
    expect(shown).toMatchObject({
      effect: { change: 'removed', role },
      people: { active: 1, inactive: 1, invitations: 1 },
      problem: { code: 'role_in_use', people: [{ name: 'Deneme Kişi' }] },
    })
    expect(await codeOf(agreedRevert(page, projectId, id))).toBe('role_in_use')
    const memberId = await memberIdOf(place, active.user)
    const choice = { roleKeys: ['viewer'], partyId: party, expectActive: true }
    await dataOf(page.updateMember(projectId, { memberId, ...choice }))
    expect(await takenBack(page, projectId, id)).toMatchObject({ moved: 0, cleared: 1, revoked: 1 })
    expect(await rolesOf(harness().db, place, former)).toEqual(['viewer'])
  })
})

describe('what stands in the way of moving somebody', () => {
  it('a manager moves no owner of the account and nobody with power; the owner does', async () => {
    const place = await newPlace()
    const owner = await registerUser(app, 'İkinci Sahip')
    await joinAccount(harness().db, place.accountId, owner, 'owner')
    await joinProject(harness().db, place, owner, { roleKeys: ['helper'] })
    const boss = await registerUser(app, 'Yönetici Kişi')
    await joinProject(harness().db, place, boss, {
      roleKeys: ['boss', 'helper'],
      partyId: await homeParty(place),
    })
    await member(place, ['helper'])
    const chief = await member(place, ['chief'])
    const input = await asking(chief.page, place.projectId, MOVE)
    const shown = effectOf(await dataOf(chief.page.changeRole(place.projectId, input)))
    expect(shown.people.active).toBe(3)
    expect(shown.problem?.code).toBe('forbidden')
    expect(shown.problem?.people.map(({ name }) => name).toSorted()).toEqual([
      'Yönetici Kişi',
      'İkinci Sahip',
    ])
    const rows = await rowsOf(place)
    const agreement = { ...input, confirmed: shown.seen }
    const error = await refusalOf(chief.page.changeRole(place.projectId, agreement))
    expect(error).toMatchObject({
      code: 'forbidden',
      roleRefusal: { people: shown.problem?.people },
    })
    expect(await rowsOf(place)).toBe(rows)
    expect(await codeOf(agreed(place.page, place.projectId, MOVE))).toBe('ok')
    expect(await rolesOf(harness().db, place, personOf(app, owner))).toEqual(['clerk'])
  })

  it('a manager does not withdraw the offer of an owner by removing a role that stands beside it', async () => {
    const place = await newPlace()
    const party = await newParty(place, 'main_contractor')
    const chief = await member(place, ['chief'])
    const { id } = await inviteTo(place, party, { roleKeys: ['chief', 'helper'] })
    const input = await asking(chief.page, place.projectId, REMOVE)
    const shown = effectOf(await dataOf(chief.page.changeRole(place.projectId, input)))
    expect(shown.problem).toEqual({ code: 'role_not_allowed', people: [] })
    const rows = await rowsOf(place)
    expect(await codeOf(agreed(chief.page, place.projectId, REMOVE))).toBe('role_not_allowed')
    expect(await rowsOf(place)).toBe(rows)
    // Expired it protects nothing.
    await asOwner(harness().db, [
      [`update invitation set expires_at = now() - interval '1 day' where id = $1`, [id]],
    ])
    expect(await codeOf(agreed(chief.page, place.projectId, REMOVE))).toBe('ok')
  })

  it('the role to move to must go with the party of everybody', async () => {
    const place = await newPlace()
    const lab = await newParty(place, 'third_party')
    const without = await member(place, ['helper'], null)
    const toSub: RoleChange = { ...MOVE, move_to: 'sub' }
    const first = await refusalOf(agreed(place.page, place.projectId, toSub))
    expect(first).toMatchObject({
      code: 'party_required',
      roleRefusal: { people: [{ id: await memberIdOf(place, without.user) }] },
    })
    await gone(place, without)
    await member(place, ['helper'], lab)
    expect(await codeOf(agreed(place.page, place.projectId, toSub))).toBe('party_mismatch')
  })

  it('a member who manages the roles stays, when there was one', async () => {
    const place = await newPlace()
    const { page, projectId, user } = place
    // The owner manages the roles without a role; the last member who does so is another one.
    const memberId = await memberIdOf(place, user)
    const choice = { roleKeys: ['viewer'], partyId: null, expectActive: true }
    await dataOf(page.updateMember(projectId, { memberId, ...choice }))
    await member(place, ['chief'])
    const rows = await rowsOf(place)
    const less = grantsChange('chief', { manage_users: false })
    expect(await codeOf(agreed(page, projectId, less))).toBe('no_definition_editor')
    expect(await rowsOf(place)).toBe(rows)
  })
})

describe('who has a role, on the page', () => {
  it('is counted for every role, with the closed invitations left out', async () => {
    const { place } = await crowded()
    const { roles } = await dataOf(place.page.projectRoles(place.projectId))
    const people = Object.fromEntries(roles.map(({ id, people: counts }) => [id, counts]))
    expect(people['helper']).toEqual({ active: 2, inactive: 1, invitations: 2 })
    expect(people['viewer']).toEqual({ active: 0, inactive: 1, invitations: 2 })
    expect(people['clerk']).toEqual({ active: 1, inactive: 0, invitations: 0 })
    expect(people['root']).toEqual({ active: 1, inactive: 0, invitations: 0 })
    expect(people['lab']).toEqual({ active: 0, inactive: 0, invitations: 0 })
  })
})

describe('a change that fails half-way leaves nothing', () => {
  type Tamper = Parameters<typeof tamperedPool>[1]
  /** The application on a connection that lies once the person agreed. */
  function lying(change: Tamper): { readonly app: Hono; readonly log: () => string } {
    const kysely = createKysely(tamperedPool(harness().pool, change))
    const log = captureLogger()
    const made = harness().app({
      packages: definitionPackages(),
      logger: log.logger,
      projects: { runScope: (request, fn) => runInProjectScope(kysely, request, fn) },
    })
    return { app: made.app, log: log.text }
  }
  const only =
    (part: string, change: (row: Readonly<Record<string, unknown>>) => object): Tamper =>
    (text, rows) =>
      text.includes(part) ? rows.map((row) => ({ ...row, ...change(row) })) : rows
  const dies =
    (part: string): Tamper =>
    (text, rows) => {
      if (text.includes(part)) throw new Error('the connection is gone')
      return rows
    }

  it.each<[string, Tamper, string, string | null]>([
    ['after the version', dies('insert into definition_version'), 'internal_error', null],
    ['after the patch', dies('insert into definition_patch'), 'internal_error', null],
    ['after the operation', dies('insert into operation'), 'internal_error', null],
    ['after it was put in force', dies('app_definition_activate'), 'internal_error', null],
    [
      'when other numbers come back than were agreed to',
      only('app_definition_activate', ({ moved }) => ({ moved: Number(moved) + 1 })),
      'internal_error',
      'numbers_differ',
    ],
    [
      'when the database finds a fault of its own',
      only('app_definition_activate', () => ({ outcome: 'plan_mismatch' })),
      'internal_error',
      'plan_mismatch',
    ],
    [
      'when the function refuses what the server let through',
      // The server is not told that the member stands in the way.
      only('app_role_removal(', () => ({ problem: null, blocked_members: [] })),
      'role_in_use',
      null,
    ],
  ])('%s', async (name, tamper, code, reason) => {
    const place = await newPlace()
    await member(place, ['helper'])
    const { agreement } = await shownTo(place, name.includes('refuses') ? REMOVE : MOVE)
    const rows = await rowsOf(place)
    const broken = lying(tamper)
    const { page } = personOf(broken.app, place.user)
    expect(await codeOf(page.changeRole(place.projectId, agreement))).toBe(code)
    expect(await rowsOf(place)).toBe(rows)
    if (reason !== null) expect(broken.log()).toContain(`"reason":"${reason}"`)
    expect(broken.log()).not.toContain('"message":"role change"')
    if (name.includes('refuses')) return
    // The same request goes through once nothing is broken: the first one left no trace of its id.
    expect(await codeOf(place.page.changeRole(place.projectId, agreement))).toBe('ok')
  })
})
