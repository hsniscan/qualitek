// The people of a company account on a real scratch database, as the application role, read through
// the page's own client (decision 0013 §8, §12), with acceptance lines 3 and 4 of İş 3: somebody
// taken out of the account enters none of its projects, their projects elsewhere stay and no row is
// deleted; the last owner cannot be taken out in any way.
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ApiResult } from '../../../web/src/api/contract.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import { call, captureLogger } from '../test-support/fakes.ts'
import { installed, joinAccount, joinProject } from '../test-support/installs.ts'
import {
  dataOf,
  emailOf,
  invited,
  inviteTo,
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
import { asOwner, listProjects, newProject, registerUser } from '../test-support/projects.ts'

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

const refusal = (code: string): unknown =>
  expect.objectContaining({ ok: false, error: expect.objectContaining({ code }) as unknown })

/** Asks, expects that refusal, and that no row of the account's people changed. */
async function refused(
  place: Place,
  ask: () => Promise<ApiResult<unknown>>,
  code: string,
): Promise<void> {
  const before = await peopleRows(harness().db, place.accountId)
  expect(await ask()).toEqual(refusal(code))
  expect(await peopleRows(harness().db, place.accountId)).toEqual(before)
}

/** Another active owner of the account. */
async function colleagueOf(place: Place): Promise<Person> {
  const person = personOf(app, await registerUser(app))
  await joinAccount(harness().db, place.accountId, person.user, 'owner')
  return person
}

const activeOwners = async (accountId: string): Promise<readonly string[]> =>
  (
    await query<{ user_id: string }>(
      harness().db,
      `select user_id from account_member
        where account_id = $1 and account_role = 'owner' and active order by user_id`,
      [accountId],
    )
  ).map((row) => row.user_id)

describe('GET /api/accounts/:accountId/people', () => {
  it('shows an owner everybody with their projects, and what the owners did', async () => {
    const place = await peopledProject(app)
    const party = await newParty(place, 'subcontractor', 'Örnek Taşeron')
    const worker = await newMember(app, harness().db, place, {
      roleKeys: ['sample_worker'],
      partyId: party,
    })
    await invited(harness().db, place, party, { by: worker.user })
    await dataOf(place.page.addOwner(place.accountId, worker.user.id))
    const { people, events } = await dataOf(place.page.accountPeople(place.accountId))
    expect(people).toHaveLength(2)
    expect(people.find((p) => p.userId === worker.user.id)).toMatchObject({
      email: await emailOf(harness().db, worker.user),
      isOwner: true,
      active: true,
      personRemoved: false,
      openInvitations: 1,
      projects: [
        {
          id: place.projectId,
          active: true,
          party: { id: party, name: 'Örnek Taşeron', kind: 'subcontractor' },
          roles: [{ key: 'sample_worker', label: { tr: 'Örnek rol', en: 'Sample role' } }],
          deleted: false,
          soleManager: false,
        },
      ],
    })
    expect(people.find((p) => p.userId === place.user.id)?.projects).toMatchObject([
      { party: null, soleManager: true },
    ])
    expect(events).toMatchObject([{ action: 'owner_added' }])
  })

  it('is refused to a member who is not an owner; nobody else finds the account', async () => {
    const place = await peopledProject(app)
    const party = await newParty(place)
    const worker = await newMember(app, harness().db, place, {
      roleKeys: ['sample_worker'],
      partyId: party,
    })
    const clerk = personOf(app, await registerUser(app))
    await joinAccount(harness().db, place.accountId, clerk.user, 'member')
    const stranger = await peopledProject(app)
    const cases: readonly (readonly [Person['page'], string])[] = [
      [clerk.page, 'forbidden'],
      [worker.page, 'not_found'],
      [stranger.page, 'not_found'],
    ]
    for (const [page, code] of cases) {
      const { accountId } = place
      const { id } = worker.user
      await refused(place, () => page.accountPeople(accountId), code)
      await refused(place, () => page.addOwner(accountId, id), code)
      await refused(place, () => page.removeOwner(accountId, place.user.id), code)
      await refused(place, () => page.removePerson(accountId, id), code)
    }
    expect((await call(app, `/api/accounts/${place.accountId}/people`)).status).toBe(401)
  })
})

describe('owners', () => {
  it('a member of a project becomes one, and stops being one without leaving the project', async () => {
    const place = await peopledProject(app)
    const party = await newParty(place)
    const second = await newProject(app, place.user, place.accountId, 'İkinci Proje')
    const worker = await newMember(app, harness().db, place, {
      roleKeys: ['sample_worker'],
      partyId: party,
    })
    expect(await worker.page.project(second)).toEqual(refusal('not_found'))
    await dataOf(place.page.addOwner(place.accountId, worker.user.id))
    expect(await worker.page.project(second)).toMatchObject({
      ok: true,
      data: { access: { accountRole: 'owner', isMember: false, peopleLevel: 'owner' } },
    })
    await dataOf(place.page.removeOwner(place.accountId, worker.user.id))
    expect(await worker.page.project(second)).toEqual(refusal('not_found'))
    expect(await worker.page.project(place.projectId)).toMatchObject({
      ok: true,
      data: { access: { accountRole: null, isMember: true, peopleLevel: null } },
    })
    const { events } = await dataOf(place.page.accountPeople(place.accountId))
    expect(events.map((e) => e.action)).toEqual(['owner_removed', 'owner_added'])
  })

  it('nobody unknown to the account becomes one, nor somebody taken out of it, nor while it is suspended', async () => {
    const place = await peopledProject(app)
    const party = await newParty(place)
    const membership = { roleKeys: ['sample_worker'], partyId: party }
    const gone = await newMember(app, harness().db, place, membership)
    const worker = await newMember(app, harness().db, place, membership)
    const stranger = await registerUser(app)
    const add = (userId: string) => () => place.page.addOwner(place.accountId, userId)
    await dataOf(place.page.removePerson(place.accountId, gone.user.id))
    for (const userId of [stranger.id, gone.user.id, randomUUID()]) {
      await refused(place, add(userId), 'person_not_found')
    }
    await refused(
      place,
      () => place.page.removeOwner(place.accountId, worker.user.id),
      'person_not_found',
    )
    await asOwner(harness().db, [
      ["update account set status = 'suspended' where id = $1", [place.accountId]],
    ])
    await refused(place, add(worker.user.id), 'account_inactive')
    // What only takes access away still works.
    expect(await place.page.removePerson(place.accountId, worker.user.id)).toEqual({
      ok: true,
      data: { projects: 1, invitations: 0 },
    })
  })
})

describe('acceptance 3: somebody taken out of the company account', () => {
  it('enters none of its projects, keeps those elsewhere, and no row is deleted', async () => {
    const { db } = harness()
    const place = await peopledProject(app)
    const party = await newParty(place)
    const worker = await newMember(app, db, place, { roleKeys: ['sample_worker'], partyId: party })
    // A second project of the account, archived, and a project of another account.
    const archived = {
      ...place,
      projectId: await newProject(app, place.user, place.accountId, 'Arşivli Proje'),
    }
    await installed(app, archived, ['base'])
    await joinProject(db, archived, worker.user, { roleKeys: ['sample_viewer'] })
    const archivedParty = await newParty(archived)
    await asOwner(db, [
      ["update project set status = 'archived' where id = $1", [archived.projectId]],
    ])
    const elsewhere = await peopledProject(app)
    await joinProject(db, elsewhere, worker.user, { roleKeys: ['sample_lead'] })
    // Made to them, by them, both at once, and one that has nothing to do with them.
    const email = await emailOf(db, worker.user)
    await invited(db, place, party, { email: email.toUpperCase() })
    await invited(db, place, party, { by: worker.user })
    await invited(db, archived, archivedParty, { email, by: worker.user })
    const { id: unrelated } = await inviteTo(place, party)
    const elsewhereParty = await newParty(elsewhere)
    const kept = await invited(db, elsewhere, elsewhereParty, { by: worker.user })

    const listed = await dataOf(place.page.accountPeople(place.accountId))
    const before = await peopleRows(db, place.accountId)
    const otherBefore = await peopleRows(db, elsewhere.accountId)
    const removed = await dataOf(place.page.removePerson(place.accountId, worker.user.id))
    expect(removed).toEqual({ projects: 2, invitations: 3 })
    // What the confirmation said beforehand is what happened.
    const said = listed.people.find((p) => p.userId === worker.user.id)
    expect(said?.openInvitations).toBe(removed.invitations)
    expect(said?.projects.filter((p) => p.active)).toHaveLength(removed.projects)

    for (const projectId of [place.projectId, archived.projectId]) {
      expect(await worker.page.project(projectId)).toEqual(refusal('not_found'))
      expect(await worker.page.projectPeople(projectId)).toEqual(refusal('not_found'))
    }
    expect((await listProjects(app, worker.user)).map((a) => a.id)).toEqual([elsewhere.accountId])
    expect(await worker.page.project(elsewhere.projectId)).toMatchObject({
      ok: true,
      data: { access: { peopleLevel: 'manager' } },
    })
    expect(await peopleRows(db, elsewhere.accountId)).toEqual(otherBefore)

    const after = await peopleRows(db, place.accountId)
    for (const [table, rows] of Object.entries(before)) {
      expect(after[table]?.length, table).toBeGreaterThanOrEqual(rows.length)
    }
    const open = await query<{ id: string }>(
      db,
      'select id from invitation where revoked_at is null and account_id = any ($1) order by id',
      [[place.accountId, elsewhere.accountId]],
    )
    expect(open.map((row) => row.id).toSorted()).toEqual([unrelated, kept].toSorted())
    // Still listed, marked, with nothing left to end.
    const { people, events } = await dataOf(place.page.accountPeople(place.accountId))
    expect(people.find((p) => p.userId === worker.user.id)).toMatchObject({
      active: false,
      personRemoved: true,
      openInvitations: 0,
    })
    expect(events[0]?.action).toBe('person_removed')
    expect(await place.page.removePerson(place.accountId, worker.user.id)).toEqual({
      ok: true,
      data: { projects: 0, invitations: 0 },
    })
  })
})

describe('acceptance 4: the last owner stays', () => {
  it('cannot be taken out of the ownership or the account, by themselves or after another left', async () => {
    const place = await peopledProject(app)
    const { accountId, user, page } = place
    await refused(place, () => page.removeOwner(accountId, user.id), 'last_owner')
    await refused(place, () => page.removePerson(accountId, user.id), 'last_owner')
    // A second owner makes it possible; then that one is the last.
    const colleague = await colleagueOf(place)
    expect(await colleague.page.removeOwner(accountId, user.id)).toMatchObject({ ok: true })
    await refused(place, () => page.removeOwner(accountId, colleague.user.id), 'not_found')
    for (const act of ['removeOwner', 'removePerson'] as const) {
      const ask = (): Promise<ApiResult<unknown>> =>
        colleague.page[act](accountId, colleague.user.id)
      await refused(place, ask, 'last_owner')
    }
    expect(await activeOwners(accountId)).toEqual([colleague.user.id])
  })

  it.each(['removeOwner', 'removePerson'] as const)(
    '%s by two owners at once, of each other or of themselves, leaves one',
    async (act) => {
      for (const target of ['each other', 'themselves']) {
        const place = await peopledProject(app)
        const colleague = await colleagueOf(place)
        const first = { page: place.page, id: place.user.id }
        const second = { page: colleague.page, id: colleague.user.id }
        const other = target === 'each other'
        const answers = await Promise.all([
          first.page[act](place.accountId, other ? second.id : first.id),
          second.page[act](place.accountId, other ? first.id : second.id),
        ])
        const codes = answers.map((a) => (a.ok ? 'ok' : a.error.code)).toSorted()
        // The second waits for the first, then is no owner any more, or the last one.
        expect(codes, target).toEqual(other ? ['not_found', 'ok'] : ['last_owner', 'ok'])
        expect(await activeOwners(place.accountId), target).toHaveLength(1)
      }
    },
  )
})

it('none of this logged an address or an unexpected error', () => {
  expect(log.text()).toContain('person removed from account')
  expect(log.text()).not.toContain('example.test')
  expect(log.text()).not.toContain('"level":"error"')
})
