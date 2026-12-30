import { describe, expect, it } from 'vitest'
import { messages } from '../messages.ts'
import {
  accountPath,
  accountPeoplePath,
  newProjectPath,
  PATHS,
  projectPath,
  projectPeoplePath,
  projectRolesPath,
  modulePath,
  projectSettingsPath,
} from '../routing/routing.ts'
import {
  ACCOUNT_A,
  PROJECT_1,
  UNKNOWN_ID,
  account,
  installedAnswer,
  projectSummary,
} from '../test/fixtures.ts'
import {
  alertText,
  button,
  click,
  fakeApi,
  gate,
  hang,
  link,
  mountApp,
  networkDown,
  ok,
  setupDom,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'
import { accountPeople } from '../test/people-fixtures.ts'

const tr = messages.tr
const getContainer = setupDom()

async function open(path: string, signOut: Handler = hang, name?: string): Promise<FakeApi> {
  const me = name === undefined ? user : { ...user, displayName: name }
  const api = fakeApi({
    'GET /api/auth/me': ok({ user: me }),
    'GET /api/projects': ok({
      canCreateAccount: true,
      closedAccounts: [],
      deletedProjects: [],
      accounts: [account({ projects: [projectSummary()] })],
    }),
    [`GET /api/projects/${PROJECT_1}`]: ok(installedAnswer()),
    [`GET /api/accounts/${ACCOUNT_A}/people`]: ok(accountPeople()),
    'POST /api/auth/logout': signOut,
  })
  await mountApp(api, { path })
  return api
}

const has = (selector: string): boolean => getContainer().querySelector(selector) !== null

describe('which pages have the menu', () => {
  it.each([
    PATHS.home,
    PATHS.accountNew,
    PATHS.invite,
    accountPath(ACCOUNT_A),
    accountPeoplePath(ACCOUNT_A),
    newProjectPath(ACCOUNT_A),
    '/accounts/xyz',
    '/accounts/xyz/people',
    '/accounts/xyz/projects/new',
    '/projects/xyz',
    '/projects/xyz/people',
    // Not known here: the server says that it is not there.
    projectPath(UNKNOWN_ID),
    projectSettingsPath(UNKNOWN_ID),
  ])('%s has the strip and none', async (path) => {
    await open(path)
    expect(has('.strip')).toBe(true)
    expect(has('nav')).toBe(false)
    expect(getContainer().querySelectorAll('header, main')).toHaveLength(2)
  })

  it.each([
    projectPath(PROJECT_1),
    projectPeoplePath(PROJECT_1),
    projectRolesPath(PROJECT_1),
    projectSettingsPath(PROJECT_1),
    modulePath(PROJECT_1, 'tiles'),
  ])('%s has the menu and no strip', async (path) => {
    await open(path)
    expect(has('.strip')).toBe(false)
    expect(has('nav.menu')).toBe(true)
  })
})

describe('the strip', () => {
  it('has the product name, the person and sign-out, in this order, and hides the drawings', async () => {
    await open(accountPath(ACCOUNT_A))
    const strip = getContainer().querySelector('header')
    expect([...(strip?.querySelectorAll('a, button') ?? [])].map((one) => one.textContent)).toEqual(
      [tr.app_title, tr.sign_out],
    )
    const person = strip?.querySelector('[role="group"]')
    expect(person?.getAttribute('aria-label')).toBe(tr.account_label)
    expect(person?.querySelector('.strip-name')?.textContent).toBe(user.displayName)
    for (const drawing of ['.brand-mark', '.avatar']) {
      expect(strip?.querySelector(drawing)?.getAttribute('aria-hidden')).toBe('true')
    }
  })

  it('has a long name and the email in full behind the name', async () => {
    const long = 'A'.repeat(100)
    await open('/', hang, long)
    expect(getContainer().querySelector('.strip-name')?.textContent).toBe(long)
    expect(getContainer().querySelector('.strip-person')?.getAttribute('title')).toBe(
      `${long}, ${user.email}`,
    )
  })

  it('leads to "Projelerim" without loading the page', async () => {
    const api = await open(accountPath(ACCOUNT_A))
    const brand = link(tr.app_title)
    if (brand === undefined) throw new Error('no product name')
    await click(brand)
    expect(window.location.pathname).toBe('/')
    expect(document.activeElement?.textContent).toBe(tr.projects_heading)
    expect(api.calledWith('GET /api/projects')).toHaveLength(1)
  })
})

describe('sign-out from the strip', () => {
  it('locks the button while it runs, and says what went wrong first in the page', async () => {
    const held = gate()
    const api = await open('/', held.handler)
    await click(button(tr.sign_out))
    expect(button(tr.sign_out_pending).disabled).toBe(true)
    await click(button(tr.sign_out_pending))
    expect(api.calledWith('POST /api/auth/logout')).toHaveLength(1)

    await held.release(networkDown)
    expect(button(tr.sign_out).disabled).toBe(false)
    expect(getContainer().querySelector('.selection-page > :first-child')?.textContent).toBe(
      tr.error_network_error,
    )

    // It is about this page: it does not follow the person to the next one.
    const next = link(tr.company_account_label)
    if (next === undefined) throw new Error('no next page')
    await click(next)
    expect(alertText()).toBe('')
  })
})
