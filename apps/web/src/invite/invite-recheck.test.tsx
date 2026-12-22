import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { messages } from '../messages.ts'
import {
  alertText,
  button,
  click,
  fail,
  flush,
  focusedAlertText,
  gate,
  hang,
  heading,
  input,
  link,
  mountApp,
  networkDown,
  ok,
  setupDom,
  type,
  user,
} from '../test/harness.tsx'
import {
  ACCEPT,
  follow,
  memberApi,
  open,
  openLink,
  PREVIEW,
  setupInviteLink,
  signIn,
  storedKey,
  userB,
  visitorApi,
} from '../test/invite-support.ts'
import { INVITE_TOKEN } from '../test/people-fixtures.ts'

// A moment without network while the link opens (from a phone, for the first time): the person is
// not told that they cannot register, and "try again" brings everything back without a reload.

const ME = 'GET /api/auth/me'
const OPTIONS = 'GET /api/auth/options'
const NOBODY = fail(401, 'not_authenticated')
const tr = messages.tr
const getContainer = setupDom()
setupInviteLink()

const text = (): string => getContainer().textContent
const status = (): Element | null => getContainer().querySelector('[role="status"]')
const facts = (): number => getContainer().querySelectorAll('.invite-facts > div').length

function expectWaysIn(): void {
  expect(text()).toContain(tr.invite_page_sign_in_hint)
  expect(text()).not.toContain(tr.invite_page_registration_disabled)
  expect(link(tr.register_heading)?.getAttribute('href')).toBe('/register?next=%2Finvite')
}

describe('options that cannot be read', () => {
  it('do not say that registration is closed', async () => {
    await openLink(visitorApi({ [OPTIONS]: fail(500, 'internal_error') }))
    expect(alertText()).toBe('')
    expectWaysIn()
  })

  it('leave the link to registration on the sign-in page, and the form behind it', async () => {
    await mountApp(visitorApi({ [OPTIONS]: networkDown }), { path: '/login' })
    await follow(tr.login_register_link)
    expect(heading()).toBe(tr.register_heading)
    expect(text()).not.toContain(tr.register_disabled)
    expect(button(tr.register_submit)).toBeTruthy()
  })

  it('are not read as open where the server said closed', async () => {
    await openLink(visitorApi({ [OPTIONS]: ok({ registrationEnabled: false }) }))
    expect(text()).toContain(tr.invite_page_registration_disabled)
  })
})

describe('everything fails, then the network is back', () => {
  it('one press brings a visitor the invitation, the ways in, and no old warning', async () => {
    const api = visitorApi({ [ME]: networkDown, [OPTIONS]: networkDown, [PREVIEW]: networkDown })
    await openLink(api)
    expect(alertText()).toBe(tr.error_network_error)
    expect(storedKey()).toBe(INVITE_TOKEN)

    api.routes.set(ME, NOBODY)
    api.routes.set(OPTIONS, ok({ registrationEnabled: true }))
    api.routes.set(PREVIEW, open())
    await click(button(tr.retry))
    expect(alertText()).toBe('')
    expect(text()).not.toContain(tr.error_network_error)
    expect(facts()).toBe(6)
    expect(document.activeElement).toBe(status())
    expectWaysIn()
    expect(() => button(tr.retry)).toThrow()
  })

  it('also learns that registration is closed', async () => {
    const api = visitorApi({ [ME]: networkDown, [OPTIONS]: networkDown, [PREVIEW]: networkDown })
    await openLink(api)
    api.routes.set(ME, NOBODY)
    api.routes.set(OPTIONS, ok({ registrationEnabled: false }))
    api.routes.set(PREVIEW, open())
    await click(button(tr.retry))
    expect(text()).toContain(tr.invite_page_registration_disabled)
  })

  it('finds the session of a person who was signed in all along', async () => {
    const api = visitorApi({ [ME]: networkDown, [PREVIEW]: networkDown })
    await openLink(api)
    api.routes.set(ME, ok({ user }))
    api.routes.set(PREVIEW, open())
    await click(button(tr.retry))
    expect(button(tr.invite_page_accept)).toBeTruthy()
    expect(text()).toContain(user.email)
    expect(document.activeElement?.tagName).toBe('H1')
  })
})

describe('only the session could not be read', () => {
  it('has its own "try again" by the warning, which stays while nothing changes', async () => {
    const api = visitorApi({ [ME]: networkDown })
    await openLink(api)
    expect(alertText()).toBe(tr.error_network_error)
    expect(facts()).toBe(6)
    await click(button(tr.retry))
    expect(focusedAlertText()).toBe(tr.error_network_error)
    expect(api.calledWith(ME)).toHaveLength(2)

    const waiting = gate()
    api.routes.set(ME, waiting.handler)
    const retry = button(tr.retry)
    act(() => {
      retry.click()
      retry.click()
    })
    await flush()
    expect(api.calledWith(ME)).toHaveLength(3)
    expect(retry.getAttribute('aria-disabled')).toBe('true')
    await waiting.release(NOBODY)
    expect(alertText()).toBe('')
    expect(() => button(tr.retry)).toThrow()
    expect(document.activeElement).toBe(status())
    expect(facts()).toBe(6)
    expect(api.calledWith(PREVIEW)).toHaveLength(1)
  })

  it('does not sign out a person who signed in before the late answer came', async () => {
    const api = visitorApi({ [ME]: networkDown })
    await openLink(api)
    const waiting = gate()
    api.routes.set(ME, waiting.handler)
    await click(button(tr.retry))
    await follow(tr.login_heading)
    await signIn(user.email)
    await waiting.release(NOBODY)
    expect(button(tr.invite_page_accept)).toBeTruthy()
  })

  it('shows the answer about the session without waiting for the options', async () => {
    const api = visitorApi({ [ME]: networkDown })
    await openLink(api)
    api.routes.set(ME, ok({ user }))
    api.routes.set(OPTIONS, hang)
    await click(button(tr.retry))
    expect(button(tr.invite_page_accept)).toBeTruthy()
  })

  it('works on the page without a link too', async () => {
    const api = visitorApi({ [ME]: networkDown })
    await mountApp(api, { path: '/invite' })
    api.routes.set(ME, NOBODY)
    await click(button(tr.retry))
    expect(alertText()).toBe('')
    expect(status()?.textContent).toBe(tr.invite_page_no_link)
    expect(document.activeElement).toBe(status())
  })
})

describe('an answer about the session from before something newer', () => {
  const LOGIN = 'POST /api/auth/login'
  const REGISTER = 'POST /api/auth/register'

  /** "Try again" was pressed, /me has not answered yet, and the person goes to a form. */
  async function askAndLeave(
    api: ReturnType<typeof visitorApi>,
    form: string,
  ): Promise<ReturnType<typeof gate>> {
    await openLink(api)
    const waiting = gate()
    api.routes.set(ME, waiting.handler)
    await click(button(tr.retry))
    await follow(form)
    return waiting
  }

  it('does not bring the first person back after the second one has signed out', async () => {
    const api = memberApi({ [ME]: networkDown, [LOGIN]: ok({ user: userB }) })
    const waiting = await askAndLeave(api, tr.login_heading)
    await signIn(userB.email)
    expect(text()).toContain(userB.displayName)
    await click(button(tr.sign_out))
    await waiting.release(ok({ user }))

    expect(text()).not.toContain(user.displayName)
    expect(text()).not.toContain(user.email)
    expect(link(tr.login_heading)).toBeTruthy()
  })

  it('does not either when the second one was found by another recheck', async () => {
    const api = memberApi({ [ME]: networkDown, [PREVIEW]: networkDown })
    await openLink(api)
    const waiting = gate()
    api.routes.set(ME, waiting.handler)
    // The page's own button first, then the one by the warning.
    api.routes.set(PREVIEW, open())
    await click(button(tr.retry))
    api.routes.set(ME, ok({ user }))
    await click(button(tr.retry))
    await click(button(tr.sign_out))
    await waiting.release(ok({ user }))
    expect(text()).not.toContain(user.displayName)
  })

  it('lets a real 401 end the new session meanwhile', async () => {
    const api = memberApi({ [ME]: networkDown, [ACCEPT]: NOBODY })
    const waiting = await askAndLeave(api, tr.login_heading)
    await signIn(user.email)
    await click(button(tr.invite_page_accept))
    expect(alertText()).toBe(tr.error_not_authenticated)
    expect(text()).not.toContain(user.displayName)
    await waiting.release(NOBODY)
    expect(alertText()).toBe(tr.error_not_authenticated)
  })

  it.each([
    [LOGIN, tr.login_heading],
    [REGISTER, tr.register_heading],
  ])('does not take the form away while %s is on its way', async (request, form) => {
    const sent = gate()
    const api = memberApi({ [ME]: networkDown, [request]: sent.handler })
    const waiting = await askAndLeave(api, form)
    if (request === REGISTER) type(input(tr.display_name_label), userB.displayName)
    await signIn(userB.email)
    await waiting.release(ok({ user }))
    expect(text()).not.toContain(user.displayName)

    await sent.release(ok({ user: userB }))
    expect(text()).toContain(userB.displayName)
    expect(text()).toContain(tr.invite_page_signed_in_as.replace('{email}', userB.email))
    expect(text()).not.toContain(user.email)
  })
})

it('lets a 401 end the session that a recheck found', async () => {
  const api = visitorApi({ [ME]: networkDown, [ACCEPT]: NOBODY })
  await openLink(api)
  api.routes.set(ME, ok({ user }))
  await click(button(tr.retry))
  await click(button(tr.invite_page_accept))
  expect(alertText()).toBe(tr.error_not_authenticated)
  expect(link(tr.login_heading)).toBeTruthy()
})

it('does not ask for the session again when it is known, nor drop why it ended', async () => {
  const api = visitorApi({ [ME]: ok({ user }), [PREVIEW]: networkDown })
  await openLink(api)
  api.routes.set(ME, NOBODY)
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await flush()
  expect(text()).toContain(tr.error_not_authenticated)
  const asked = api.calledWith(ME).length
  api.routes.set(PREVIEW, open())
  await click(button(tr.retry))
  expect(api.calledWith(ME)).toHaveLength(asked)
  expect(alertText()).toBe(tr.error_not_authenticated)
  expect(() => button(tr.retry)).toThrow()
})
