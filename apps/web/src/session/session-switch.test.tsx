import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { messages } from '../messages.ts'
import { navigate, projectPath } from '../routing/routing.ts'
import {
  ACCOUNT_A,
  ACCOUNT_B,
  PROJECT_1,
  access,
  installState,
  account,
  projectDetail,
  projectSummary,
} from '../test/fixtures.ts'
import {
  button,
  click,
  fail,
  fakeApi,
  flush,
  form,
  heading,
  input,
  mountApp,
  ok,
  setupDom,
  submit,
  type,
  user,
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
  accounts: [account({ id: ACCOUNT_A, name: 'Birinci Firma', projects: [projectOfA] })],
}
const listOfB = { accounts: [account({ id: ACCOUNT_B, name: 'İkinci Firma', projects: [] })] }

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
    expect(api.calledWith('GET /api/projects')).toHaveLength(2)
  })

  it('keeps the loaded list when the check answers the same person', async () => {
    const api = fakeApi({ 'GET /api/auth/me': ok({ user }), 'GET /api/projects': ok(listOfA) })
    await mountApp(api, { path: '/' })

    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await flush()

    expect(text()).toContain('Birinci Firma')
    expect(api.calledWith('GET /api/projects')).toHaveLength(1)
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
      }),
      'POST /api/auth/logout': ok(null),
      'POST /api/auth/login': ok({ user: userB }),
    })
    await mountApp(api, { path: '/' })
    expect(text()).toContain('Birinci Firma')
    await go(projectPath(PROJECT_1))
    expect(heading()).toBe(projectOfA.name)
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
    expect(heading()).toBe(tr.project_not_found)
    expectNothingOfA()
  })
})
