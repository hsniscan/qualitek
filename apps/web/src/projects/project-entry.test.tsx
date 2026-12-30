import { describe, expect, it, vi } from 'vitest'
import { projectPath } from '../routing/routing.ts'
import { messages } from '../messages.ts'
import {
  account,
  INSTALL_1,
  installedAnswer,
  pendingAnswer,
  PROJECT_1,
  projectSummary,
} from '../test/fixtures.ts'
import {
  alertText,
  button,
  click,
  fail,
  form,
  gate,
  goBack,
  heading,
  link,
  networkDown,
  ok,
  setupDom,
  submit,
} from '../test/harness.tsx'
import {
  at,
  go,
  HOME,
  menuLink,
  openShell,
  PROJECT,
  SETTINGS,
  TWO_LINES,
  withMenu,
} from '../shell/test-support.ts'

// Where a project opens once the program has a screen for one type of view (decision 0017, section 2).
// The list of those types is empty today, so one is made up.
vi.mock('../modules/ready-views.ts', () => ({ hasScreen: (type: string) => type === 'hologram' }))

const getContainer = setupDom()
const openTab = (): string | undefined =>
  getContainer().querySelector('.tabs [aria-current]')?.textContent

describe('a project', () => {
  it('opens with the first module of the menu that has a screen, at its tab that has one', async () => {
    await openShell(withMenu(TWO_LINES), { path: projectPath(PROJECT_1) })
    expect(window.location.pathname).toBe(at('m/floors'))
    expect(heading()).toBe('Katlar')
    expect(openTab()).toBe('Kat planı')
  })

  it('opens with a later one when the first has none', async () => {
    const modules = TWO_LINES.modules.filter(({ id }) => id !== 'floors')
    await openShell(withMenu({ ...TWO_LINES, modules }), { path: projectPath(PROJECT_1) })
    expect(window.location.pathname).toBe(at('m/piers'))
    // The line of work is that of the module, though it is not the first one.
    expect(button('İş kolu: Köprü')).toBeTruthy()
  })

  it('opens with its settings when no module has a screen', async () => {
    await openShell(installedAnswer(), { path: projectPath(PROJECT_1) })
    expect(window.location.pathname).toBe(SETTINGS)
  })

  it('is one step for the back button and for the focus', async () => {
    const accounts = [account({ projects: [projectSummary()] })]
    await openShell(withMenu(TWO_LINES), {
      path: '/',
      routes: {
        [HOME]: ok({ canCreateAccount: false, closedAccounts: [], deletedProjects: [], accounts }),
      },
    })
    await click(link(projectSummary().name) ?? button('none'))
    expect(window.location.pathname).toBe(at('m/floors'))
    expect(document.activeElement?.textContent).toBe('Katlar')
    await goBack()
    expect(window.location.pathname).toBe('/')
  })
})

describe('installing the packages', () => {
  const tr = messages.tr
  const INSTALL = `POST /api/projects/${PROJECT_1}/install`
  const REVERT = `POST /api/projects/${PROJECT_1}/install/revert`
  const START = projectPath(PROJECT_1)
  const installed = ok({ install: { id: INSTALL_1 }, project: { id: PROJECT_1 } }, 201)
  const reverted = ok({ project: { id: PROJECT_1 } }, 201)
  const main = (): string => getContainer().querySelector('main')?.textContent ?? ''

  // The first module has a screen here, and the person is brought to what they did all the same.
  it('leads to the settings, which say it once', async () => {
    const api = await openShell(pendingAnswer(), { path: START, routes: { [INSTALL]: installed } })
    api.routes.set(PROJECT, ok(withMenu(TWO_LINES)))
    await submit(form())
    expect(window.location.pathname).toBe(SETTINGS)
    expect(main()).toContain(tr.settings_installed)

    await click(menuLink('Katlar'))
    await click(menuLink(tr.settings_heading))
    expect(main()).not.toContain(tr.settings_installed)
    expect(document.activeElement?.textContent).toBe(tr.settings_heading)
  })

  it('does so too when the answer was lost and the installation was there after all', async () => {
    const api = await openShell(pendingAnswer(), {
      path: START,
      routes: { [INSTALL]: networkDown },
    })
    api.routes.set(PROJECT, () => {
      const { id } = api.calledWith(INSTALL)[0]?.body as { id: string }
      const answer = withMenu(TWO_LINES)
      return ok({ ...answer, install: { ...answer.install, id } })(undefined)
    })
    await submit(form())
    expect(window.location.pathname).toBe(SETTINGS)
    expect(main()).toContain(tr.settings_installed)
    expect(alertText()).toBe('')
  })

  it('is not told later to somebody who went to another page meanwhile', async () => {
    const held = gate()
    const api = await openShell(pendingAnswer(), {
      path: START,
      routes: { [INSTALL]: held.handler },
    })
    await submit(form())
    await go(SETTINGS)
    api.routes.set(PROJECT, ok(withMenu(TWO_LINES)))
    await held.release(installed)
    // The page shows it by itself: the packages, and the modules in the menu.
    expect(main()).toContain(tr.packages_installed_heading)
    expect(menuLink('Katlar')).toBeTruthy()
    expect(main()).not.toContain(tr.settings_installed)
  })

  it('ends what the page said about the one before', async () => {
    const api = await openShell(withMenu(TWO_LINES), {
      path: SETTINGS,
      routes: { [REVERT]: reverted, [INSTALL]: fail(429, 'rate_limited') },
    })
    api.routes.set(PROJECT, ok(pendingAnswer()))
    await click(button(tr.revert_open))
    const confirm = getContainer().querySelector<HTMLButtonElement>('dialog .button-primary')
    if (confirm === null) throw new Error('no question')
    await click(confirm)
    expect(window.location.pathname).toBe(START)
    expect(main()).toContain(tr.start_reverted)

    await submit(form())
    expect(alertText()).toBe(tr.error_rate_limited)
    expect(main()).not.toContain(tr.start_reverted)
  })
})
