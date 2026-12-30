import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { messages } from '../messages.ts'
import { projectPath, projectPeoplePath, projectRolesPath } from '../routing/routing.ts'
import {
  account,
  installedAnswer,
  memberAccess,
  MENU,
  pendingAnswer,
  PROJECT_1,
  projectSummary,
} from '../test/fixtures.ts'
import {
  alertText,
  button,
  click,
  fail,
  flush,
  gate,
  heading,
  link,
  menuProject,
  networkDown,
  ok,
  setupDom,
  type FakeApi,
} from '../test/harness.tsx'
import { member, projectPeople } from '../test/people-fixtures.ts'
import { projectRoles } from '../test/roles-fixtures.ts'
import {
  at,
  comeBackToTheTab,
  go,
  HOME,
  menuLines,
  openShell,
  PROJECT,
  SETTINGS,
} from '../shell/test-support.ts'

// One record of the project for the menu and every page, and when it is read again (decision 0017,
// section 6). Nothing of it is a protection: that is the server's.

const tr = messages.tr
const getContainer = setupDom()
const PEOPLE = `GET /api/projects/${PROJECT_1}/people`
const ROLES = `GET /api/projects/${PROJECT_1}/roles`
const routes = { [PEOPLE]: ok(projectPeople()), [ROLES]: ok(projectRoles()) }
const count = (api: FakeApi, key = PROJECT): number => api.calledWith(key).length
const closedMenu = {
  ...installedAnswer(),
  menu: { ...MENU, modules: MENU.modules.slice(1) },
}

describe('the record of the project', () => {
  it('is read once for the menu and all its pages', async () => {
    const api = await openShell(installedAnswer(), { path: projectPeoplePath(PROJECT_1), routes })
    for (const path of [projectRolesPath(PROJECT_1), SETTINGS, at('m/tiles')]) await go(path)
    expect(count(api)).toBe(1)
    expect([count(api, PEOPLE), count(api, ROLES)]).toEqual([1, 1])
  })

  it.each([
    ['people', projectPeoplePath(PROJECT_1), PEOPLE],
    ['roles', projectRolesPath(PROJECT_1), ROLES],
  ])('is read beside the %s, not before them', async (_name, path, key) => {
    const held = gate()
    const api = await openShell(held.handler, { path, routes })
    expect(count(api, key)).toBe(1)
    const title = getContainer().querySelector('h1')
    expect(title).not.toBeNull()
    await held.release(ok(installedAnswer()))
    // The heading keeps its place, and with it the focus; nothing is asked for twice.
    expect(getContainer().querySelector('h1')).toBe(title)
    expect(getContainer().querySelector('[aria-busy="true"]')).toBeNull()
    expect(count(api, key)).toBe(1)
  })
})

describe('coming back to the tab', () => {
  it('brings the menu up to date without a sign on the page', async () => {
    const api = await openShell(installedAnswer(), { path: projectPeoplePath(PROJECT_1), routes })
    expect(menuLines()).toContain('Kiremitler')
    const held = gate()
    api.routes.set(PROJECT, held.handler)
    await comeBackToTheTab()
    expect(getContainer().querySelector('[aria-busy="true"]')).toBeNull()
    await held.release(ok(closedMenu))
    expect(menuLines()).not.toContain('Kiremitler')
    expect(menuLines()).toContain('Oluklar')
    // The page does not ask again for its own.
    expect(count(api, PEOPLE)).toBe(1)
  })

  it('closes the project for somebody who was taken out of it, and the list is read anew', async () => {
    const list = (names: readonly string[]): ReturnType<typeof ok> =>
      ok({
        canCreateAccount: false,
        closedAccounts: [],
        deletedProjects: [],
        accounts: names.length === 0 ? [] : [account({ projects: [projectSummary()] })],
      })
    const api = await openShell(installedAnswer(), {
      path: '/',
      routes: { [HOME]: list(['one']) },
    })
    await click(link(projectSummary().name) ?? button('none'))
    expect(menuProject()).toBe(projectSummary().name)
    await go(at('m/tiles'))
    api.routes.set(PROJECT, fail(404, 'not_found'))
    api.routes.set(HOME, list([]))
    await comeBackToTheTab()

    expect(getContainer().querySelector('nav')).toBeNull()
    expect(getContainer().textContent).not.toContain('Kiremitler')
    expect(heading()).toBe(tr.project_label)
    expect(document.title).toBe(`${tr.project_label} – ${tr.app_title}`)
    expect(alertText()).toBe(tr.project_not_found)
    // What had the focus went with the page.
    expect(document.activeElement).toBe(getContainer().querySelector('h1'))

    await click(link(tr.back_to_projects) ?? button('none'))
    // Before, on the way back to the tab, and because the project is gone.
    expect(count(api, HOME)).toBe(3)
    expect(link(projectSummary().name)).toBeUndefined()
  })

  it('keeps what is on screen when the server cannot be reached', async () => {
    const api = await openShell(installedAnswer(), { path: at('m/tiles') })
    api.routes.set(PROJECT, networkDown)
    await comeBackToTheTab()
    expect(heading()).toBe('Kiremitler')
    expect(alertText()).toBe('')
    expect(count(api)).toBe(2)
  })

  it('mends a page that could not be read', async () => {
    const api = await openShell(networkDown, { path: at('m/tiles') })
    expect(alertText()).toBe(tr.error_network_error)
    api.routes.set(PROJECT, ok(installedAnswer()))
    await comeBackToTheTab()
    expect(heading()).toBe('Kiremitler')
  })

  it('does not let a slow answer replace a newer one', async () => {
    const api = await openShell(installedAnswer(), { path: SETTINGS })
    const slow = gate()
    api.routes.set(PROJECT, slow.handler)
    await comeBackToTheTab()
    api.routes.set(PROJECT, ok(closedMenu))
    await comeBackToTheTab()
    expect(menuLines()).not.toContain('Kiremitler')
    await slow.release(ok(installedAnswer()))
    expect(menuLines()).not.toContain('Kiremitler')
  })

  it('leads to the packages when another tab undid the installation', async () => {
    const api = await openShell(installedAnswer(), { path: at('m/tiles') })
    api.routes.set(PROJECT, ok(pendingAnswer()))
    await comeBackToTheTab()
    expect(window.location.pathname).toBe(projectPath(PROJECT_1))
    expect(menuLines()[0]).toBe(tr.menu_setup_pending)
  })
})

describe('a refused request', () => {
  it.each([
    [403, 'forbidden'],
    [404, 'not_found'],
    [409, 'setup_pending'],
  ] as const)(
    '%d %s has the record read again, once: the page does not ask again',
    async (status, code) => {
      const api = await openShell(installedAnswer(), { path: SETTINGS })
      api.routes.set(PEOPLE, fail(status, code))
      api.routes.set(PROJECT, ok({ ...closedMenu, access: memberAccess }))
      await go(projectPeoplePath(PROJECT_1))
      await flush()
      expect(count(api, PEOPLE)).toBe(1)
      expect(count(api)).toBe(2)
      // The menu is right again.
      expect(menuLines()).not.toContain('Kiremitler')
      expect(menuLines()).not.toContain(tr.project_people_heading)
      expect(alertText()).not.toBe('')
    },
  )

  it('closes the project when that is what it meant', async () => {
    const api = await openShell(installedAnswer(), { path: SETTINGS })
    for (const key of [PROJECT, PEOPLE]) api.routes.set(key, fail(404, 'not_found'))
    await go(projectPeoplePath(PROJECT_1))
    expect(getContainer().querySelector('nav')).toBeNull()
    expect(alertText()).toBe(tr.project_not_found)
  })

  it('changes nothing for one that only came at a bad moment', async () => {
    const api = await openShell(installedAnswer(), {
      path: projectPeoplePath(PROJECT_1),
      routes: { [PEOPLE]: fail(503, 'service_busy') },
    })
    expect(count(api)).toBe(1)
  })
})

describe('something done on a page', () => {
  it('has the record read again: it may have been one’s own role', async () => {
    const own = member({ userId: 'someone-else', displayName: 'Başka Kişi' })
    const api = await openShell(installedAnswer(), {
      path: projectPeoplePath(PROJECT_1),
      routes: {
        [PEOPLE]: ok(projectPeople({ members: [own] })),
        [`POST /api/projects/${PROJECT_1}/members/deactivate`]: ok({}),
      },
    })
    api.routes.set(PROJECT, ok(closedMenu))
    await click(button(tr.people_deactivate_open))
    const confirm = getContainer().querySelector<HTMLButtonElement>('dialog .button-primary')
    if (confirm === null) throw new Error('no question')
    act(() => {
      confirm.click()
    })
    await flush()
    expect(count(api)).toBeGreaterThan(1)
    expect(menuLines()).not.toContain('Kiremitler')
  })
})
