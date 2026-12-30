import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { messages } from '../messages.ts'
import { navigate, projectPath, projectSettingsPath } from '../routing/routing.ts'
import {
  ACCOUNT_A,
  ACCOUNT_B,
  PROJECT_1,
  access,
  installState,
  MENU,
  account,
  projectDetail,
  projectSummary,
} from '../test/fixtures.ts'
import {
  alertText,
  button,
  click,
  fail,
  fakeApi,
  flush,
  form,
  gate,
  heading,
  input,
  link,
  menuProject,
  mountApp,
  networkDown,
  ok,
  setupDom,
  submit,
  type,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'

// Two people in one browser tab: nothing loaded for the first may reach the second.

const tr = messages.tr
const getContainer = setupDom()

const userB = {
  id: '0b7c2f7e-1a7b-4d0e-9a51-6a1d1f3c2b20',
  email: 'ikinci@ornek.test',
  displayName: 'İkinci Kullanıcı',
  locale: 'tr',
} as const

const projectOfA = projectSummary({ id: PROJECT_1, name: 'Birinci Kişinin Sahası' })
const listOfA = {
  canCreateAccount: true,
  closedAccounts: [],
  deletedProjects: [],
  accounts: [account({ id: ACCOUNT_A, name: 'Birinci Firma', projects: [projectOfA] })],
}
const listOfB = {
  canCreateAccount: true,
  closedAccounts: [],
  deletedProjects: [],
  accounts: [account({ id: ACCOUNT_B, name: 'İkinci Firma', projects: [] })],
}

const text = (): string => getContainer().textContent

async function go(path: string): Promise<void> {
  act(() => {
    navigate(path)
  })
  await flush()
}

function expectNothingOfA(): void {
  expect(text()).not.toContain(user.displayName)
  expect(text()).not.toContain('Birinci Firma')
  expect(text()).not.toContain(projectOfA.name)
}

describe('another person signs in while this tab is open', () => {
  it('switches to the new person when the tab-return check answers someone else', async () => {
    const api = fakeApi({ 'GET /api/auth/me': ok({ user }), 'GET /api/projects': ok(listOfA) })
    await mountApp(api, { path: '/' })
    expect(text()).toContain(user.displayName)
    expect(text()).toContain('Birinci Firma')

    api.routes.set('GET /api/auth/me', ok({ user: userB }))
    api.routes.set('GET /api/projects', ok(listOfB))
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await flush()

    expect(text()).toContain(userB.displayName)
    expect(text()).toContain('İkinci Firma')
    expectNothingOfA()
    // The first person's, the same once more on the way back to the tab, and the second person's.
    expect(api.calledWith('GET /api/projects')).toHaveLength(3)
  })

  it('keeps the loaded list when the check answers the same person', async () => {
    const api = fakeApi({ 'GET /api/auth/me': ok({ user }), 'GET /api/projects': ok(listOfA) })
    await mountApp(api, { path: '/' })

    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await flush()

    expect(text()).toContain('Birinci Firma')
    // Read again without a sign (decision 0017, section 6).
    expect(api.calledWith('GET /api/projects')).toHaveLength(2)
  })
})

describe('one person signs out and another signs in, in the same tab', () => {
  it('never shows the second person the first one’s list or project page', async () => {
    const api = fakeApi({
      'GET /api/auth/me': ok({ user }),
      'GET /api/projects': ok(listOfA),
      [`GET /api/projects/${PROJECT_1}`]: ok({
        project: projectDetail({ name: projectOfA.name }),
        access,
        install: installState(),
        menu: MENU,
      }),
      'POST /api/auth/logout': ok(null),
      'POST /api/auth/login': ok({ user: userB }),
    })
    await mountApp(api, { path: '/' })
    expect(text()).toContain('Birinci Firma')
    await go(projectPath(PROJECT_1))
    expect(menuProject()).toBe(projectOfA.name)
    await go('/')

    await click(button(tr.sign_out))
    expect(heading()).toBe(tr.login_heading)

    api.routes.set('GET /api/projects', ok(listOfB))
    api.routes.set(`GET /api/projects/${PROJECT_1}`, fail(404, 'not_found'))
    type(input(tr.email_label), userB.email)
    type(input(tr.password_label), 'uzun-bir-deneme-parolasi')
    await submit(form())

    expect(window.location.pathname).toBe('/')
    expect(text()).toContain(userB.displayName)
    expect(text()).toContain('İkinci Firma')
    expectNothingOfA()
    expect(api.calledWith('GET /api/projects')).toHaveLength(2)

    await go(projectPath(PROJECT_1))
    expect(heading()).toBe(tr.project_label)
    expect(alertText()).toBe(tr.project_not_found)
    expectNothingOfA()
  })
})

describe('where the next person at this computer lands', () => {
  const PLACE = projectSettingsPath(PROJECT_1)
  const projectOf = ok({
    project: projectDetail({ name: projectOfA.name }),
    access,
    install: installState(),
    menu: MENU,
  })
  const open = async (logout: Handler): Promise<FakeApi> => {
    const api = fakeApi({
      'GET /api/auth/me': ok({ user }),
      'GET /api/projects': ok(listOfA),
      [`GET /api/projects/${PROJECT_1}`]: projectOf,
      'POST /api/auth/logout': logout,
      'POST /api/auth/login': ok({ user: userB }),
    })
    await mountApp(api, { path: PLACE })
    expect(menuProject()).toBe(projectOfA.name)
    return api
  }
  const address = (): string => `${window.location.pathname}${window.location.search}`
  const signInAsB = async (api: FakeApi): Promise<void> => {
    api.routes.set('GET /api/projects', ok(listOfB))
    api.routes.set(`GET /api/projects/${PROJECT_1}`, fail(404, 'not_found'))
    type(input(tr.email_label), userB.email)
    type(input(tr.password_label), 'uzun-bir-deneme-parolasi')
    await submit(form())
  }
  const endSession = async (api: FakeApi): Promise<void> => {
    api.routes.set('GET /api/auth/me', fail(401, 'not_authenticated'))
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await flush()
  }

  it('is home after someone signed out: not on the page of the one before', async () => {
    const api = await open(ok(null))
    await click(button(tr.sign_out))
    expect(address()).toBe('/login')

    await signInAsB(api)
    expect(address()).toBe('/')
    expect(text()).toContain('İkinci Firma')
    expect(alertText()).toBe('')
  })

  it('is not on an older page either, by way of the back button', async () => {
    await open(ok(null))
    await go('/')
    await click(button(tr.sign_out))
    await go(PLACE)
    expect(address()).toBe('/login')
  })

  it('is not carried to the register page', async () => {
    await open(ok(null))
    await click(button(tr.sign_out))
    expect(link(tr.login_register_link)?.getAttribute('href')).toBe('/register')
  })

  it('is home when the session turns out to be over while signing out', async () => {
    await open(fail(401, 'not_authenticated'))
    await click(button(tr.sign_out))
    expect(address()).toBe('/login')
    expect(alertText()).toBe('')
  })

  it('is home when another request says it first', async () => {
    const held = gate()
    const api = await open(held.handler)
    await click(button(tr.sign_out))
    await endSession(api)
    expect(address()).toBe('/login')
    await held.release(ok(null))
    expect(address()).toBe('/login')
  })

  it('is the same page when the session ended by itself', async () => {
    const api = await open(ok(null))
    await endSession(api)
    expect(address()).toBe(`/login?next=${encodeURIComponent(PLACE)}`)
    expect(alertText()).toBe(tr.error_not_authenticated)
  })

  it('is the same page when signing out had failed before that', async () => {
    const api = await open(networkDown)
    await click(button(tr.sign_out))
    expect(menuProject()).toBe(projectOfA.name)
    await endSession(api)
    expect(address()).toBe(`/login?next=${encodeURIComponent(PLACE)}`)
  })

  it('is remembered again for whoever signs in next', async () => {
    const api = await open(ok(null))
    await click(button(tr.sign_out))
    await signInAsB(api)
    await go('/accounts/new')
    await endSession(api)
    expect(address()).toBe(`/login?next=${encodeURIComponent('/accounts/new')}`)
  })
})
