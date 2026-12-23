// The menu on the project page (decision 0017 §6) with the repository's own packages on a real
// database: what each side gets, that nothing in the whole answer names what is closed to it, and
// that it follows the roles and the installation. What each of the eleven roles gets is written down
// in libs/engine/tests/ready-roles-menu.test.ts.
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ProjectView } from '../../../web/src/api/projects-client.ts'
import type { PackagesDeps } from '../app.ts'
import { loadCatalog } from '../packages/catalog.ts'
import { packagesDeps } from '../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import { call } from '../test-support/fakes.ts'
import { installed, ownedProject, reverted } from '../test-support/installs.ts'
import {
  dataOf,
  memberIdOf,
  newMember,
  newParty,
  personOf,
  type Person,
  type Place,
} from '../test-support/people-db.ts'
import { asOwner } from '../test-support/projects.ts'

const ALL = ['core', 'welding', 'piping']

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
let real: PackagesDeps
let app: Hono
let place: Place
/** Everything there is, as the owner of the account sees it. */
let whole: NonNullable<ProjectView['menu']>

const menuOf = async (
  { page }: Pick<Person, 'page'>,
  { projectId }: Pick<Place, 'projectId'> = place,
): Promise<NonNullable<ProjectView['menu']>> => {
  const { menu } = await dataOf(page.project(projectId))
  if (menu === undefined) throw new Error('no menu')
  return menu
}
const placeWith = async (packages: readonly string[]): Promise<Place & { install: string }> => {
  const own = await ownedProject(app)
  const install = await installed(app, own, packages)
  return { ...own, install, page: personOf(app, own.user).page }
}

beforeAll(async () => {
  h = await createDbHarness()
  real = packagesDeps(loadCatalog())
  app = h.app({ packages: real }).app
  place = await placeWith(ALL)
  whole = await menuOf(place)
})
afterAll(async () => {
  await h?.close()
})

describe('the menu of an installed project', () => {
  it('has fourteen modules for the owner, in their order', () => {
    expect(whole.disciplines.map(({ id }) => id)).toEqual(['piping'])
    expect(whole.modules.map(({ id }) => id)).toEqual([
      ...['reporting', 'weld_log', 'inspections', 'isometrics', 'ndt', 'test_packages', 'punch'],
      ...['site_3d', 'ncr', 'welding_resources', 'wpqt', 'tasks', 'site_data', 'analysis'],
    ])
    expect(whole.modules.flatMap(({ views }) => views)).toHaveLength(50)
  })

  it.each([
    ['ndt_contractor', 'third_party', 4, 8],
    ['subcon_quality', 'subcontractor', 9, 32],
    ['qc_inspector', 'main_contractor', 11, 44],
  ] as const)('%s: the whole answer names nothing closed', async (role, kind, modules, views) => {
    const party = await newParty(place, kind)
    const { user, page } = await newMember(app, harness().db, place, {
      roleKeys: [role],
      partyId: party,
    })
    const { menu, access } = await dataOf(page.project(place.projectId))
    const open = menu?.modules ?? []
    const tabs = new Set(open.flatMap((m) => m.views.map(({ id }) => id)))
    expect([open.length, tabs.size]).toEqual([modules, views])
    expect(open.map(({ id }) => id).sort()).toEqual(access.permissions?.modules)

    const res = await call(app, `/api/projects/${place.projectId}`, { cookie: user.cookie })
    const text = await res.text()
    const closed = whole.modules.filter(({ id }) => !open.some((m) => m.id === id))
    expect(closed).toHaveLength(whole.modules.length - modules)
    for (const { id, label } of closed) {
      expect(text).not.toContain(`"${id}"`)
      // "NDT" is a word in other names too, so a name is looked for whole
      for (const name of Object.values(label)) expect(text).not.toContain(`"${name}"`)
    }
    for (const { id, description } of whole.modules.flatMap((m) => m.views)) {
      const said = Object.values(description ?? {})
      expect(said, id).toHaveLength(2)
      for (const words of [JSON.stringify(id), ...said])
        expect(text.includes(words), words).toBe(tabs.has(id))
    }
  })

  it('follows the role from the next request on, and stays in an archived project', async () => {
    const own = await placeWith(ALL)
    const person = await newMember(app, harness().db, own, { roleKeys: [] })
    expect(await menuOf(person, own)).toEqual({ disciplines: [], modules: [] })
    await dataOf(
      own.page.updateMember(own.projectId, {
        memberId: await memberIdOf(own, person.user),
        roleKeys: ['read_only'],
        partyId: await newParty(own, 'client'),
        expectActive: true,
      }),
    )
    const shown = await menuOf(person, own)
    expect(shown.modules).toHaveLength(14)
    await asOwner(harness().db, [
      [`update project set status = 'archived' where id = $1`, [own.projectId]],
    ])
    expect(await menuOf(person, own)).toEqual(shown)
  })

  it('without a line of work has only shared modules; without packages there is none', async () => {
    const own = await placeWith(['core', 'welding'])
    const { disciplines, modules } = await menuOf(own, own)
    expect(disciplines).toEqual([])
    expect(modules.map(({ id, discipline }) => [id, discipline])).toEqual([
      ['ncr', null],
      ['welding_resources', null],
      ['wpqt', null],
      ['tasks', null],
      ['site_data', null],
      ['analysis', null],
    ])
    await reverted(app, own, own.install)
    const after = await dataOf(own.page.project(own.projectId))
    expect(after.project.setupPending).toBe(true)
    expect('menu' in after).toBe(false)
  })
})
