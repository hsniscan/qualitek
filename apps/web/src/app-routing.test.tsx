import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { messages } from './messages.ts'
import {
  alertText,
  button,
  click,
  fail,
  fakeApi,
  flush,
  goBack,
  heading,
  hang,
  link,
  mountApp,
  networkDown,
  ok,
  setupDom,
  user,
} from './test/harness.tsx'

const tr = messages.tr
const en = messages.en
const getContainer = setupDom()

describe('start and routing', () => {
  it('shows the login page when not signed in and moves the address to /login', async () => {
    await mountApp(fakeApi(), { path: '/' })

    expect(heading()).toBe(tr.login_heading)
    expect(window.location.pathname).toBe('/login')
  })

  it('shows home with the name, and the email behind it, when /me answers a user', async () => {
    await mountApp(fakeApi({ 'GET /api/auth/me': ok({ user }) }), { path: '/' })

    expect(getContainer().textContent).toContain(user.displayName)
    expect(getContainer().querySelector('.strip-person')?.getAttribute('title')).toBe(
      `${user.displayName}, ${user.email}`,
    )
    expect(button(tr.sign_out)).toBeTruthy()
    expect(getContainer().querySelector('[data-service="database"]')).not.toBeNull()
  })

  it('sends a signed-in visitor of /login to /', async () => {
    await mountApp(fakeApi({ 'GET /api/auth/me': ok({ user }) }), { path: '/login' })

    expect(window.location.pathname).toBe('/')
  })

  it.each(['/.//evil.example', '/%2e%2e//evil', '/..//evil'])(
    'sends a signed-in visitor with the crafted next %j home, not to another host',
    async (next) => {
      const origin = window.location.origin
      await mountApp(fakeApi({ 'GET /api/auth/me': ok({ user }) }), {
        path: `/login?next=${encodeURIComponent(next)}`,
      })

      expect(window.location.origin).toBe(origin)
      expect(window.location.pathname).toBe('/')
      expect(heading()).toBe(tr.projects_heading)
    },
  )

  it.each([
    ['signed out', fail(401, 'not_authenticated'), '/login'],
    ['signed in', ok({ user }), '/'],
  ])('sends an unknown path to the right page when %s', async (_name, me, expected) => {
    await mountApp(fakeApi({ 'GET /api/auth/me': me }), { path: '/no/such/page' })

    expect(window.location.pathname).toBe(expected)
  })

  it('reserves the card while the session is loading and marks it busy', async () => {
    await mountApp(fakeApi({ 'GET /api/auth/me': hang }), { path: '/' })

    const card = getContainer().querySelector('[aria-busy="true"]')
    expect(card).not.toBeNull()
    expect(getContainer().querySelector('form')).toBeNull()
  })

  it('shows the network message on the login page when /me cannot reach the server', async () => {
    await mountApp(fakeApi({ 'GET /api/auth/me': networkDown }))

    expect(heading()).toBe(tr.login_heading)
    expect(alertText()).toBe(tr.error_network_error)
  })

  it('moves between login and register with links and the back button', async () => {
    await mountApp(fakeApi(), { path: '/login' })

    const registerLink = link(tr.login_register_link)
    expect(registerLink?.getAttribute('href')).toBe('/register')
    if (registerLink === undefined) throw new Error('no register link')
    await click(registerLink)
    expect(window.location.pathname).toBe('/register')
    expect(heading()).toBe(tr.register_heading)

    await goBack()
    expect(window.location.pathname).toBe('/login')
    expect(heading()).toBe(tr.login_heading)
  })

  it('hides the register link and blocks the form when registration is disabled', async () => {
    const api = fakeApi({ 'GET /api/auth/options': ok({ registrationEnabled: false }) })
    await mountApp(api, { path: '/login' })
    expect(link(tr.login_register_link)).toBeUndefined()

    await mountApp(api, { path: '/register' })
    expect(getContainer().querySelector('form')).toBeNull()
    expect(getContainer().textContent).toContain(tr.register_disabled)
    expect(link(tr.register_login_link)).toBeDefined()
  })
})

describe('language', () => {
  it('follows the browser before sign-in and sets <html lang>', async () => {
    await mountApp(fakeApi(), { languages: ['en-GB'] })

    expect(heading()).toBe(en.login_heading)
    expect(document.documentElement.lang).toBe('en')
  })

  it('switches language on the auth pages', async () => {
    await mountApp(fakeApi(), { languages: ['tr-TR'] })
    expect(document.documentElement.lang).toBe('tr')

    await click(button(tr.locale_name_en))

    expect(heading()).toBe(en.login_heading)
    expect(document.documentElement.lang).toBe('en')
    expect(button(en.locale_name_en).getAttribute('aria-pressed')).toBe('true')
  })

  it("uses the user's locale after sign-in", async () => {
    await mountApp(fakeApi({ 'GET /api/auth/me': ok({ user: { ...user, locale: 'en' } }) }), {
      languages: ['tr-TR'],
    })

    expect(document.documentElement.lang).toBe('en')
    expect(button(en.sign_out)).toBeTruthy()
  })
})

describe('session end', () => {
  it('signs out and returns to login', async () => {
    const api = fakeApi({
      'GET /api/auth/me': ok({ user }),
      'POST /api/auth/logout': ok(null),
    })
    await mountApp(api)

    await click(button(tr.sign_out))

    expect(api.calledWith('POST /api/auth/logout')).toHaveLength(1)
    expect(window.location.pathname).toBe('/login')
    expect(heading()).toBe(tr.login_heading)
  })

  it('stays signed in and says so when sign-out cannot reach the server', async () => {
    await mountApp(
      fakeApi({ 'GET /api/auth/me': ok({ user }), 'POST /api/auth/logout': networkDown }),
    )

    await click(button(tr.sign_out))

    expect(window.location.pathname).toBe('/')
    expect(alertText()).toBe(tr.error_network_error)
  })

  it('returns to login with a notice when a later call answers 401', async () => {
    const api = fakeApi({ 'GET /api/auth/me': ok({ user }) })
    await mountApp(api)
    expect(window.location.pathname).toBe('/')

    api.routes.set('GET /api/auth/me', fail(401, 'not_authenticated'))
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await flush()

    expect(window.location.pathname).toBe('/login')
    expect(alertText()).toBe(tr.error_not_authenticated)
  })
})
