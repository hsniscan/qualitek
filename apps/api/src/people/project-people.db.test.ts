// The people of a project on a real scratch database, as the application role, read through the
// page's own client (decision 0013 §12): every function has a success and its refusals, an answer
// after a write is what the list then says, and a refusal leaves nothing behind. The rules
// themselves are tested one by one in db/tests/people-*.test.ts.
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ApiResult } from '../../../web/src/api/contract.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import { call, captureLogger } from '../test-support/fakes.ts'
import { joinAccount } from '../test-support/installs.ts'
import {
  dataOf,
  emailOf,
  invited,
  inviteTo,
  memberIdOf,
  newMember,
  newParty,
  peoplePackages,
  peopleRows,
  peopledProject,
  personOf,
  query,
  type Person,
  type Place,
} from '../test-support/people-db.ts'
import { asOwner, newProject, registerUser } from '../test-support/projects.ts'

let h: DbHarness | undefined
let app: Hono
const log = captureLogger()
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: peoplePackages(), logger: log.logger }).app
})
afterAll(async () => {
  await h?.close()
})

const refusal = (code: string, fields: readonly object[] = []): unknown =>
  expect.objectContaining({
    ok: false,
    error: expect.objectContaining({ code, fields }) as unknown,
  })
const field = (name: string, rule: string): unknown =>
  refusal('validation_failed', [{ field: name, rule }])

/** Asks, expects that refusal, and that no row of the account's people changed. */
async function refused(
  place: Place,
  ask: () => Promise<ApiResult<unknown>>,
  expected: unknown,
): Promise<void> {
  const before = await peopleRows(harness().db, place.accountId)
  expect(await ask()).toEqual(expected)
  expect(await peopleRows(harness().db, place.accountId)).toEqual(before)
}

/** The membership operations of the project, oldest first. */
const operations = (
  place: Place,
): Promise<readonly { source_ref: string; actor_id: string; detail: { action: string } }[]> =>
  query(
    harness().db,
    `select source_ref, actor_id, detail from operation
      where project_id = $1 and kind = 'membership' order by id`,
    [place.projectId],
  )

/** A project with a manager and a worker of one subcontractor. */
async function crew(): Promise<{
  readonly place: Place
  readonly party: string
  readonly manager: Person
  readonly worker: Person
}> {
  const place = await peopledProject(app)
  const party = await newParty(place)
  const { db } = harness()
  const manager = await newMember(app, db, place, { roleKeys: ['sample_lead'], partyId: party })
  const worker = await newMember(app, db, place, { roleKeys: ['sample_worker'], partyId: party })
  return { place, party, manager, worker }
}

describe('GET .../people', () => {
  it('shows an owner everybody, the parties, the invitations and what each role is', async () => {
    const { place, party, manager, worker } = await crew()
    const { id: invitation } = await inviteTo(place, party, { email: 'yeni@example.test' })
    const people = await dataOf(place.page.projectPeople(place.projectId))
    expect(people.level).toBe('owner')
    const byUser = new Map(people.members.map((m) => [m.userId, m]))
    expect(byUser.size).toBe(3)
    expect(byUser.get(place.user.id)).toMatchObject({
      roleKeys: ['sample_admin'],
      partyId: null,
      active: true,
      isAccountOwner: true,
      personRemoved: false,
      canChange: true,
    })
    expect(byUser.get(worker.user.id)).toMatchObject({
      email: await emailOf(harness().db, worker.user),
      roleKeys: ['sample_worker'],
      partyId: party,
      isAccountOwner: false,
    })
    expect(byUser.get(manager.user.id)?.activatedAt).toMatch(/^\d{4}-\d\d-\d\dT.*Z$/)
    expect(people.parties.map((p) => p.id)).toEqual([party])
    expect(people.invitations).toMatchObject([
      { id: invitation, email: 'yeni@example.test', partyId: party, state: 'open' },
    ])
    const flags = people.roles.map((r) => [
      ...[r.key, r.partyKind],
      ...[r.needsParty, r.seesAll, r.restricted],
    ])
    expect(flags).toEqual([
      ['sample_admin', 'any', false, true, true],
      ['sample_client', 'client', true, true, false],
      ['sample_lead', 'any', false, true, true],
      ['sample_viewer', 'any', false, true, false],
      ['sample_worker', 'subcontractor', true, false, false],
    ])
    expect(people.roles.every((r) => r.assignable)).toBe(true)
  })

  it('a manager sees the same list with less to change; the level is on the project page too', async () => {
    const { place, manager, worker } = await crew()
    const people = await dataOf(manager.page.projectPeople(place.projectId))
    expect(people.level).toBe('manager')
    const changeable = people.members.filter((m) => m.canChange).map((m) => m.userId)
    expect(changeable).toEqual([worker.user.id])
    expect(people.roles.filter((r) => r.assignable).map((r) => r.key)).toEqual([
      'sample_client',
      'sample_viewer',
      'sample_worker',
    ])
    const levels = await Promise.all(
      [place.page, manager.page, worker.page].map(
        async (page) => (await dataOf(page.project(place.projectId))).access.peopleLevel,
      ),
    )
    expect(levels).toEqual(['owner', 'manager', null])
  })

  it('a member without a level is refused, others do not find the project', async () => {
    const { place, worker } = await crew()
    const stranger = await peopledProject(app)
    expect(await worker.page.projectPeople(place.projectId)).toEqual(refusal('forbidden'))
    expect(await stranger.page.projectPeople(place.projectId)).toEqual(refusal('not_found'))
    expect((await call(app, `/api/projects/${place.projectId}/people`)).status).toBe(401)
  })

  it('gives only the project’s own rows', async () => {
    const { place, party } = await crew()
    const other = await newProject(app, place.user, place.accountId, 'Öteki Proje')
    const people = await dataOf(place.page.projectPeople(other))
    expect(people).toMatchObject({ level: 'owner', parties: [], invitations: [], roles: [] })
    expect(people.members.map((m) => m.userId)).toEqual([place.user.id])
    // A party of one project cannot be changed, or read back, through the other.
    await refused(
      place,
      () => place.page.updateParty(other, { partyId: party, name: 'Yeni Ad', kind: 'client' }),
      refusal('not_found'),
    )
  })
})

describe('parties', () => {
  it('adds one, says the same again, and changes its name and unused kind', async () => {
    const place = await peopledProject(app)
    const id = randomUUID()
    const input = { id, name: '  Örnek Taşeron ', kind: 'subcontractor' } as const
    const party = { id, name: 'Örnek Taşeron', kind: 'subcontractor' }
    const post = (): Promise<Response> =>
      call(app, `/api/projects/${place.projectId}/parties`, {
        body: input,
        cookie: place.user.cookie,
      })
    const first = await post()
    const again = await post()
    expect([first.status, again.status]).toEqual([201, 200])
    expect(await first.json()).toMatchObject({ data: { party } })
    expect(await again.json()).toMatchObject({ data: { party } })
    expect(
      await place.page.updateParty(place.projectId, {
        partyId: id,
        name: 'Öteki Ad',
        kind: 'client',
      }),
    ).toEqual({ ok: true, data: { id, name: 'Öteki Ad', kind: 'client' } })
    const { parties } = await dataOf(place.page.projectPeople(place.projectId))
    expect(parties).toEqual([{ id, name: 'Öteki Ad', kind: 'client' }])
    expect((await operations(place)).map((o) => [o.source_ref, o.detail.action])).toEqual([
      [`party:${id}`, 'party_added'],
      [`party:${id}`, 'party_changed'],
    ])
  })

  it('refuses a clash, a taken name, a used kind, and whoever may not', async () => {
    const { place, party, manager, worker } = await crew()
    const [{ name } = { name: '' }] = (await dataOf(place.page.projectPeople(place.projectId)))
      .parties
    const add = (page: Person['page'], over: object): Promise<ApiResult<unknown>> =>
      page.addParty(place.projectId, {
        id: randomUUID(),
        name: 'Yeni Taraf',
        kind: 'client',
        ...over,
      })
    await refused(place, () => add(place.page, { id: party }), refusal('conflict'))
    await refused(place, () => add(place.page, { name }), refusal('party_name_taken'))
    await refused(place, () => add(worker.page, {}), refusal('forbidden'))
    await refused(
      place,
      () => manager.page.updateParty(place.projectId, { partyId: party, name, kind: 'client' }),
      refusal('party_in_use'),
    )
    expect(await add(manager.page, {})).toMatchObject({ ok: true })
  })

  it('needs an installed project that is not archived', async () => {
    const place = await peopledProject(app)
    const empty = await newProject(app, place.user, place.accountId, 'Boş Proje')
    const input = { id: randomUUID(), name: 'Yeni Taraf', kind: 'client' } as const
    await refused(place, () => place.page.addParty(empty, input), refusal('setup_pending'))
    await asOwner(harness().db, [
      ["update project set status = 'archived' where id = $1", [place.projectId]],
    ])
    await refused(
      place,
      () => place.page.addParty(place.projectId, input),
      refusal('project_archived'),
    )
  })
})

describe('changing a member', () => {
  it('gives roles and a party; the answer is what the list says', async () => {
    const { place, manager, worker } = await crew()
    const party = await newParty(place)
    const memberId = await memberIdOf(place, worker.user)
    const change = {
      memberId,
      roleKeys: ['sample_worker', 'sample_viewer'],
      partyId: party,
      expectActive: true,
    }
    const member = await dataOf(manager.page.updateMember(place.projectId, change))
    expect(member).toMatchObject({
      id: memberId,
      userId: worker.user.id,
      // Stored in the order of the letters.
      roleKeys: ['sample_viewer', 'sample_worker'],
      partyId: party,
      active: true,
    })
    const { members } = await dataOf(manager.page.projectPeople(place.projectId))
    expect(members.find((m) => m.id === memberId)).toEqual(member)
    expect((await operations(place)).at(-1)).toMatchObject({
      source_ref: `project_member:${memberId}`,
      actor_id: manager.user.id,
      detail: { action: 'member_changed' },
    })
  })

  it('refuses roles and parties that do not go together, naming the field', async () => {
    const { place, party, worker } = await crew()
    const client = await newParty(place, 'client')
    const elsewhere = await newParty(await peopledProject(app))
    const memberId = await memberIdOf(place, worker.user)
    const cases: readonly (readonly [readonly string[], string | null, unknown])[] = [
      [['sample_unknown'], party, field('roleKeys', 'role_unknown')],
      [['sample_viewer'], null, field('partyId', 'party_required')],
      [['sample_viewer'], elsewhere, field('partyId', 'party_unknown')],
      [['sample_worker'], client, field('partyId', 'party_mismatch')],
    ]
    for (const [roleKeys, partyId, expected] of cases) {
      const change = { memberId, roleKeys, partyId, expectActive: true }
      await refused(place, () => place.page.updateMember(place.projectId, change), expected)
    }
    // Only an owner of the account may be without a party, and not with another side's role.
    const own = { memberId: await memberIdOf(place, place.user), partyId: null, expectActive: true }
    const sided = { ...own, roleKeys: ['sample_client', 'sample_viewer'] }
    await refused(
      place,
      () => place.page.updateMember(place.projectId, sided),
      field('partyId', 'party_required'),
    )
    expect(
      await place.page.updateMember(place.projectId, { ...sided, partyId: client }),
    ).toMatchObject({ ok: true, data: { partyId: client } })
    expect(
      await place.page.updateMember(place.projectId, { ...own, roleKeys: ['sample_viewer'] }),
    ).toMatchObject({ ok: true, data: { partyId: null, roleKeys: ['sample_viewer'] } })
  })

  it('a manager gives no restricted role and does not touch the owner or themselves', async () => {
    const { place, party, manager, worker } = await crew()
    const change = (user: Person['user'], roleKeys: readonly string[]) => async () =>
      manager.page.updateMember(place.projectId, {
        ...{
          memberId: await memberIdOf(place, user),
          roleKeys,
          partyId: party,
          expectActive: true,
        },
      })
    await refused(place, change(worker.user, ['sample_lead']), refusal('role_not_allowed'))
    await refused(place, change(place.user, ['sample_viewer']), refusal('forbidden'))
    await refused(place, change(manager.user, ['sample_viewer']), refusal('forbidden'))
  })

  it('does nothing when the member is not as the page showed them, and takes back when they are', async () => {
    const { place, party, manager, worker } = await crew()
    const memberId = await memberIdOf(place, worker.user)
    const set = (expectActive: boolean) => (): Promise<ApiResult<{ activatedAt: string }>> =>
      manager.page.updateMember(place.projectId, {
        ...{ memberId, roleKeys: ['sample_viewer'], partyId: party, expectActive },
      })
    // The form was opened while the member was active; an owner took them out before it was sent.
    await refused(place, set(false), refusal('state_changed'))
    await dataOf(place.page.deactivateMember(place.projectId, memberId))
    await refused(place, set(true), refusal('state_changed'))
    expect(await worker.page.project(place.projectId)).toEqual(refusal('not_found'))

    const before = Date.now()
    const back = await dataOf(set(false)())
    expect(Date.parse(back.activatedAt)).toBeGreaterThan(before - 60_000)
    expect(await worker.page.project(place.projectId)).toMatchObject({ ok: true })
    expect((await operations(place)).at(-1)?.detail.action).toBe('member_reactivated')
  })

  it('a member of another project, or of none, is not found', async () => {
    const { place, party } = await crew()
    const other = await crew()
    for (const memberId of [await memberIdOf(other.place, other.worker.user), randomUUID()]) {
      const change = { memberId, roleKeys: ['sample_viewer'], partyId: party, expectActive: true }
      const { projectId, page } = place
      await refused(other.place, () => page.updateMember(projectId, change), refusal('not_found'))
      await refused(
        other.place,
        () => page.deactivateMember(projectId, memberId),
        refusal('not_found'),
      )
    }
  })
})

describe('taking a member out of the project', () => {
  it('ends the access and the invitations of the project; no row goes; again is the same', async () => {
    const { place, party, manager, worker } = await crew()
    const { db } = harness()
    const email = await emailOf(db, worker.user)
    await invited(db, place, party, { email })
    await invited(db, place, party, { by: worker.user })
    const { id: untouched } = await inviteTo(place, party)
    const memberId = await memberIdOf(place, worker.user)
    const before = await peopleRows(db, place.accountId)
    for (let i = 0; i < 2; i += 1) {
      expect(await manager.page.deactivateMember(place.projectId, memberId)).toEqual({
        ok: true,
        data: null,
      })
    }
    expect(await worker.page.project(place.projectId)).toEqual(refusal('not_found'))
    const people = await dataOf(place.page.projectPeople(place.projectId))
    expect(people.members.find((m) => m.id === memberId)).toMatchObject({
      active: false,
      roleKeys: ['sample_worker'],
      partyId: party,
    })
    const open = people.invitations.filter((i) => i.state === 'open')
    expect(open.map((i) => i.id)).toEqual([untouched])
    const after = await peopleRows(db, place.accountId)
    for (const [table, rows] of Object.entries(before)) {
      expect(after[table]?.length, table).toBeGreaterThanOrEqual(rows.length)
    }
  })

  it('a manager is refused for the owner, and while an owner’s offer of a restricted role waits', async () => {
    const { place, party, manager, worker } = await crew()
    const { db } = harness()
    const out = (user: Person['user']) => async (): Promise<ApiResult<unknown>> =>
      manager.page.deactivateMember(place.projectId, await memberIdOf(place, user))
    await refused(place, out(place.user), refusal('forbidden'))
    const email = await emailOf(db, worker.user)
    await invited(db, place, party, { email, roleKeys: ['sample_lead'] })
    await refused(place, out(worker.user), refusal('role_not_allowed'))
  })
})

describe('an owner taking a role', () => {
  it('joins once; a manager cannot', async () => {
    const { place, manager } = await crew()
    const colleague = personOf(app, await registerUser(app))
    await joinAccount(harness().db, place.accountId, colleague.user, 'owner')
    const input = { roleKeys: ['sample_viewer'], partyId: null }
    const join = (person: Person) => () => person.page.joinProject(place.projectId, input)
    await refused(place, join(manager), refusal('forbidden'))
    for (const role of ['sample_worker', 'sample_client']) {
      await refused(
        place,
        () => colleague.page.joinProject(place.projectId, { ...input, roleKeys: [role] }),
        field('partyId', 'party_required'),
      )
    }
    const member = await dataOf(join(colleague)())
    expect(member).toMatchObject({
      userId: colleague.user.id,
      roleKeys: ['sample_viewer'],
      partyId: null,
      isAccountOwner: true,
    })
    const { members } = await dataOf(place.page.projectPeople(place.projectId))
    expect(members.find((m) => m.userId === colleague.user.id)).toEqual(member)
    await refused(place, join(colleague), refusal('already_member'))
  })

  it('takes the role of another side together with its party', async () => {
    const { place } = await crew()
    const colleague = personOf(app, await registerUser(app))
    await joinAccount(harness().db, place.accountId, colleague.user, 'owner')
    const partyId = await newParty(place, 'client')
    const input = { roleKeys: ['sample_client'], partyId }
    expect(await colleague.page.joinProject(place.projectId, input)).toMatchObject({
      ok: true,
      data: { ...input, isAccountOwner: true },
    })
  })
})

describe('somebody an owner took out of the company account', () => {
  it('comes back only through an owner; a manager is told why', async () => {
    const { place, party, manager, worker } = await crew()
    const memberId = await memberIdOf(place, worker.user)
    await dataOf(place.page.removePerson(place.accountId, worker.user.id))
    const back = { memberId, roleKeys: ['sample_worker'], partyId: party, expectActive: false }

    const seen = (await dataOf(manager.page.projectPeople(place.projectId))).members
    expect(seen.find((m) => m.id === memberId)).toMatchObject({
      active: false,
      personRemoved: true,
    })
    await refused(
      place,
      () => manager.page.updateMember(place.projectId, back),
      refusal('person_removed'),
    )
    const raw = await call(app, `/api/projects/${place.projectId}/members/update`, {
      body: back,
      cookie: manager.user.cookie,
    })
    expect(raw.status).toBe(403)
    expect(await worker.page.project(place.projectId)).toEqual(refusal('not_found'))

    expect(await dataOf(place.page.updateMember(place.projectId, back))).toMatchObject({
      active: true,
      personRemoved: false,
    })
    expect(await worker.page.project(place.projectId)).toMatchObject({ ok: true })
    // From here on the manager may again.
    const again = { ...back, roleKeys: ['sample_viewer'], expectActive: true }
    expect(await manager.page.updateMember(place.projectId, again)).toMatchObject({ ok: true })
  })
})

it('none of this logged an address or an unexpected error', () => {
  expect(log.text()).toContain('member updated')
  expect(log.text()).not.toContain('example.test')
  expect(log.text()).not.toContain('"level":"error"')
})
