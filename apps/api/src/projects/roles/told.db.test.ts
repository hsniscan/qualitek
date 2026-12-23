// What the page is told before anybody presses anything (decision 0014 §13, §15), on a real database:
// who can take a change back, before it is made and afterwards; which role is the only one that
// manages the others; whose invitations count; and that the id tried for a new role is told to nobody.
import { createKysely, runInProjectScope } from '@qualitek/db/query'
import type { Hono } from 'hono'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { RoleChange, RoleDetails } from '../../../../web/src/api/roles-client.ts'
import { createDbHarness, type DbHarness } from '../../test-support/db-harness.ts'
import {
  dataOf,
  inviteTo,
  newMember,
  newParty,
  peopledProject,
  personOf,
  type Person,
  type Place,
} from '../../test-support/people-db.ts'
import { asOwner } from '../../test-support/projects.ts'
import {
  agreed,
  agreedRevert,
  asking,
  changed,
  CREATE,
  definitionPackages,
  effectOf,
  grantsChange,
  names,
  refusalOf,
  takenBack,
  writtenRows,
} from '../../test-support/role-projects.ts'
import { tamperedPool } from '../../test-support/waiting.ts'
import { OVERVIEW_LIMIT } from './overviews.ts'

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
const chiefOf = async (place: Place): Promise<Person> =>
  newMember(app, harness().db, place, {
    roleKeys: ['chief'],
    partyId: await newParty(place, 'main_contractor'),
  })
const rolesOf = async ({ page }: Person, { projectId }: Place): Promise<readonly RoleDetails[]> =>
  (await dataOf(page.projectRoles(projectId))).roles

describe('who can take a change back', () => {
  /** `mine`: a manager can take it back as well; otherwise only the owner of the account can. */
  const CHANGES: readonly (readonly [string, RoleChange, boolean])[] = [
    // It is in the steps of a flow, and the manager is not: he could not put it there.
    ['a role that is gone', { kind: 'remove', role: 'helper' }, false],
    ['a role out of a list', grantsChange('clerk', {}, { doc: ['title'] }), false],
    ['another name', { kind: 'rename', role: 'helper', label: names('Hand') }, true],
    ['a new role', { kind: 'copy', from: 'viewer', label: names('Copy') }, true],
  ]

  it.each(CHANGES)('%s: a manager hears it before and after', async (_name, change, mine) => {
    const place = await newPlace()
    const { page, projectId } = place
    const chief = await chiefOf(place)
    const input = await asking(chief.page, projectId, change)
    const shown = effectOf(await dataOf(chief.page.changeRole(projectId, input)))
    expect(shown.ownerOnlyUndo).toBe(!mine)
    // The owner is told of himself, for the same change.
    expect(effectOf(await dataOf(page.changeRole(projectId, input))).ownerOnlyUndo).toBe(false)
    await dataOf(chief.page.changeRole(projectId, { ...input, confirmed: shown.seen }))

    const last = async (who: Person): Promise<unknown> =>
      (await dataOf(who.page.projectRoles(projectId))).lastChange
    expect(await last(chief)).toMatchObject({ canRevert: mine, ownerOnlyUndo: !mine })
    expect(await last(place)).toMatchObject({ canRevert: true, ownerOnlyUndo: false })

    // And so it is: the manager hears no before he is asked to agree to anything.
    const rows = await writtenRows(harness().db, projectId)
    const undo = { id: randomUUID(), patchId: input.id, confirmed: null }
    const answer = await chief.page.revertRoleChange(projectId, undo)
    if (mine) {
      expect(answer).toMatchObject({ ok: true, data: { result: 'effect', ownerOnlyUndo: false } })
    } else {
      expect(answer).toMatchObject({
        ok: false,
        error: { code: 'role_escalation', roleRefusal: { reason: 'missing_rights' } },
      })
      expect((await refusalOf(agreedRevert(chief.page, projectId, input.id))).code).toBe(
        'role_escalation',
      )
    }
    expect(await writtenRows(harness().db, projectId)).toBe(rows)
    await takenBack(page, projectId, input.id)
    // Taking back is not taken back, by nobody.
    for (const who of [chief, place]) {
      expect(await last(who)).toMatchObject({ canRevert: false, ownerOnlyUndo: false })
    }
  })

  it('a change of the owner is his to take back when it was about a role with power', async () => {
    const place = await newPlace()
    const { page, projectId } = place
    const chief = await chiefOf(place)
    await changed(page, projectId, grantsChange('root', { ai_spend: false }))
    expect((await dataOf(chief.page.projectRoles(projectId))).lastChange).toMatchObject({
      ...{ canRevert: false, ownerOnlyUndo: true },
    })
  })

  it('follows the person, not the version: the answer for one is not kept for the next', async () => {
    const place = await newPlace()
    const { page, projectId } = place
    const chief = await chiefOf(place)
    const other = await newMember(app, harness().db, place, { roleKeys: ['chief', 'helper'] })
    await changed(page, projectId, { kind: 'rename', role: 'helper', label: names('Hand') })
    for (const [who, canRevert] of [
      [chief, true],
      [other, false],
      [place, true],
      [chief, true],
    ] as const) {
      const { lastChange } = await dataOf(who.page.projectRoles(projectId))
      expect(lastChange).toMatchObject({ canRevert, ownerOnlyUndo: !canRevert })
    }
  })

  it('follows the version: the next change is another one to take back', async () => {
    const place = await newPlace()
    const { page, projectId } = place
    const chief = await chiefOf(place)
    const last = async (): Promise<unknown> =>
      (await dataOf(chief.page.projectRoles(projectId))).lastChange
    await changed(page, projectId, { kind: 'rename', role: 'helper', label: names('Hand') })
    expect(await last()).toMatchObject({ canRevert: true, ownerOnlyUndo: false })
    await changed(page, projectId, grantsChange('root', { ai_spend: false }))
    expect(await last()).toMatchObject({ canRevert: false, ownerOnlyUndo: true })
  })

  it('is not asked of taking back, even when the change could not be made again', async () => {
    const place = await newPlace()
    const { page, projectId } = place
    const chief = await chiefOf(place)
    // The manager has no export himself: he can take it away and not give it.
    const wide = grantsChange('helper', { records: { job: ['read', 'update', 'export'] } })
    const { id: patchId } = await changed(page, projectId, wide)
    const undo = { id: randomUUID(), patchId, confirmed: null }
    const shown = effectOf(await dataOf(chief.page.revertRoleChange(projectId, undo)))
    expect(shown.ownerOnlyUndo).toBe(false)
  })

  it('is nobody in an archived project, and not told to who only reads', async () => {
    const place = await newPlace()
    const { page, projectId } = place
    const chief = await chiefOf(place)
    await changed(page, projectId, grantsChange('helper', { definition: 'view' }))
    const reader = await newMember(app, harness().db, place, { roleKeys: ['helper'] })
    const none = { canRevert: false, ownerOnlyUndo: false }
    expect((await dataOf(reader.page.projectRoles(projectId))).lastChange).toMatchObject(none)
    await changed(page, projectId, { kind: 'remove', role: 'viewer' })
    await asOwner(harness().db, [
      ["update project set status = 'archived' where id = $1", [projectId]],
    ])
    for (const who of [chief, place]) {
      expect((await dataOf(who.page.projectRoles(projectId))).lastChange).toMatchObject(none)
    }
  })
})

describe('the only role that manages the others', () => {
  it('is none while there are two', async () => {
    const place = await newPlace()
    const only = async (): Promise<readonly string[]> =>
      (await rolesOf(place, place)).filter((role) => role.onlyAdmin).map(({ id }) => id)
    const admins = (await rolesOf(place, place)).filter((role) => role.admin).map(({ id }) => id)
    expect(admins.toSorted()).toEqual(['chief', 'root'])
    expect(await only()).toEqual([])
    await changed(place.page, place.projectId, grantsChange('root', { manage_users: false }))
    expect(await only()).toEqual(['chief'])
  })
})

describe('who has a role', () => {
  it('an invitation whose address is hidden is closed and does not count', async () => {
    const place = await newPlace()
    const party = await newParty(place)
    const count = async (): Promise<number | undefined> =>
      (await rolesOf(place, place)).find(({ id }) => id === 'helper')?.people?.invitations
    const { id } = await inviteTo(place, party, { roleKeys: ['helper'] })
    await inviteTo(place, party, { roleKeys: ['helper'] })
    expect(await count()).toBe(2)
    await asOwner(harness().db, [
      ["update invitation set expires_at = now() - interval '40 days' where id = $1", [id]],
      ['update invitation set email = null, email_hidden_at = now() where id = $1', [id]],
    ])
    expect(await count()).toBe(1)
    const input = await asking(
      place.page,
      place.projectId,
      grantsChange('helper', { definition: 'view' }),
    )
    const { people } = effectOf(await dataOf(place.page.changeRole(place.projectId, input)))
    expect(people.invitations).toBe(1)
  })
})

describe('the id tried for a new role', () => {
  it('is in no refusal: nobody can use it, and the next request has another', async () => {
    const place = await newPlace()
    const chief = await chiefOf(place)
    const wrong = { ...CREATE.grants, hidden_fields: { job: ['no_such_field'] } }
    const cases: readonly (readonly [Person, RoleChange, string])[] = [
      [place, { ...CREATE, grants: wrong }, 'role_rejected'],
      [place, { ...CREATE, label: { tr: 'Yalnız Türkçe' } }, 'role_rejected'],
      [place, { kind: 'copy', from: 'clerk', label: { tr: 'Yalnız Türkçe' } }, 'role_rejected'],
      [chief, { ...CREATE, grants: { ...CREATE.grants, manage_users: true } }, 'role_escalation'],
      [chief, CREATE, 'role_escalation'],
    ]
    for (const [who, change, code] of cases) {
      const error = await refusalOf(agreed(who.page, place.projectId, change))
      expect(error.code).toBe(code)
      expect(JSON.stringify(error)).not.toMatch(/role_[0-9a-f]{12}/)
      if (code === 'role_escalation') expect(error.roleRefusal?.role).toBeNull()
      else {
        const places = error.roleRefusal?.rejections?.map(({ where }) => where) ?? []
        expect(places.length).toBeGreaterThan(0)
        for (const where of places) expect(where).toMatch(/^(\$\.)?roles\.<new>(\.|$)/)
      }
    }
  })
})

describe('what is worked out for a version', () => {
  it('is kept for all projects one person can open: a round of them reads each once', async () => {
    expect(OVERVIEW_LIMIT).toBe(30)
    let read = 0
    const pool = tamperedPool(harness().pool, (text, rows) => {
      if (text.includes('select document from definition_version')) read += 1
      return rows
    })
    const kysely = createKysely(pool)
    const counting = harness().app({
      packages: definitionPackages(),
      projects: { runScope: (request, fn) => runInProjectScope(kysely, request, fn) },
    }).app
    const places: Place[] = []
    while (places.length < 12) places.push(await newPlace())
    const round = async (): Promise<number> => {
      const before = read
      for (const { user, projectId } of places) {
        await dataOf(personOf(counting, user).page.projectRoles(projectId))
      }
      return read - before
    }
    expect(await round()).toBeGreaterThanOrEqual(places.length)
    expect(await round()).toBe(0)

    // The way back is worked out once as well.
    const [place] = places
    if (place === undefined) throw new Error('no place')
    const chief = await chiefOf(place)
    await changed(place.page, place.projectId, {
      kind: 'rename',
      role: 'helper',
      label: names('Hand'),
    })
    const { page } = personOf(counting, chief.user)
    const again = async (): Promise<number> => {
      const before = read
      expect((await dataOf(page.projectRoles(place.projectId))).lastChange?.canRevert).toBe(true)
      return read - before
    }
    // For the rights, for the page and the version before.
    expect([await again(), await again()]).toEqual([3, 0])
  })
})
