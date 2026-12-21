import { describe, expect, it } from 'vitest'
import { messages } from '../messages.ts'
import {
  alertText,
  button,
  click,
  fail,
  fakeApi,
  form,
  hang,
  heading,
  input,
  mountApp,
  networkDown,
  ok,
  submit,
  type,
  setupDom,
  user,
} from '../test/harness.tsx'

const tr = messages.tr
const getContainer = setupDom()

async function fillLogin(email: string, password: string): Promise<void> {
  type(input(tr.email_label), email)
  type(input(tr.password_label), password)
  await submit(form())
}

describe('login page', () => {
  it('has the right input attributes', async () => {
    await mountApp(fakeApi(), { path: '/login' })

    const email = input(tr.email_label)
    expect(email.type).toBe('email')
    expect(email.autocomplete).toBe('email')
    expect(email.inputMode).toBe('email')
    expect(email.getAttribute('autocapitalize')).toBe('none')
    expect(email.getAttribute('spellcheck')).toBe('false')
    expect(input(tr.password_label).autocomplete).toBe('current-password')
    expect(input(tr.password_label).type).toBe('password')
  })

  it('shows and hides the password; the button text and name follow the state', async () => {
    await mountApp(fakeApi(), { path: '/login' })

    const toggle = button(tr.password_show_label)
    expect(toggle.type).toBe('button')
    expect(toggle.textContent.trim()).toBe(tr.password_show)
    expect(toggle.getAttribute('aria-label')).toBe(tr.password_show_label)
    // The name changes with the state, so aria-pressed is not used (ARIA APG, button pattern).
    expect(toggle.hasAttribute('aria-pressed')).toBe(false)
    expect(input(tr.password_label).type).toBe('password')

    await click(toggle)
    expect(toggle.textContent.trim()).toBe(tr.password_hide)
    expect(toggle.getAttribute('aria-label')).toBe(tr.password_hide_label)
    expect(input(tr.password_label).type).toBe('text')

    await click(toggle)
    expect(toggle.textContent.trim()).toBe(tr.password_show)
    expect(toggle.getAttribute('aria-label')).toBe(tr.password_show_label)
    expect(input(tr.password_label).type).toBe('password')
  })

  it('keeps the visible toggle text inside its accessible name in both languages', () => {
    for (const table of [messages.tr, messages.en]) {
      expect(table.password_show_label.toLowerCase()).toContain(table.password_show.toLowerCase())
      expect(table.password_hide_label.toLowerCase()).toContain(table.password_hide.toLowerCase())
    }
  })

  it('signs in and reaches home with the display name', async () => {
    const api = fakeApi({ 'POST /api/auth/login': ok({ user }) })
    await mountApp(api, { path: '/login' })

    await fillLogin(user.email, 'correct horse battery')

    expect(window.location.pathname).toBe('/')
    expect(getContainer().textContent).toContain(user.displayName)
    expect(performance.getEntriesByName('qk:auth:done').length).toBeGreaterThan(0)
  })

  it('sends the email exactly as typed apart from ASCII trimming, and the password untouched', async () => {
    const api = fakeApi({ 'POST /api/auth/login': ok({ user }) })
    await mountApp(api, { path: '/login' })

    await fillLogin('  İNCİ.Yılmaz@Örnek.TEST \t', '  spaces kept  ')

    expect(api.calledWith('POST /api/auth/login')[0]?.body).toEqual({
      email: 'İNCİ.Yılmaz@Örnek.TEST',
      password: '  spaces kept  ',
    })
  })

  it('sends one request on a double submit and disables the button meanwhile', async () => {
    const api = fakeApi({ 'POST /api/auth/login': hang })
    await mountApp(api, { path: '/login' })
    type(input(tr.email_label), user.email)
    type(input(tr.password_label), 'whatever password')

    await submit(form())
    await submit(form())

    expect(api.calledWith('POST /api/auth/login')).toHaveLength(1)
    expect(button(tr.login_pending).disabled).toBe(true)
  })

  it('checks required fields locally and focuses the first invalid one', async () => {
    const api = fakeApi()
    await mountApp(api, { path: '/login' })

    await submit(form())

    expect(api.calledWith('POST /api/auth/login')).toHaveLength(0)
    const email = input(tr.email_label)
    expect(document.activeElement).toBe(email)
    expect(email.getAttribute('aria-invalid')).toBe('true')
    const describedBy = email.getAttribute('aria-describedby') ?? ''
    const errorText = describedBy
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent)
      .join(' ')
    expect(errorText).toContain(tr.field_email_required)
    expect(input(tr.password_label).getAttribute('aria-invalid')).toBe('true')
  })

  it('shows invalid credentials in the alert and stays on login', async () => {
    await mountApp(fakeApi({ 'POST /api/auth/login': fail(401, 'invalid_credentials') }), {
      path: '/login',
    })

    await fillLogin(user.email, 'wrong password')

    expect(alertText()).toBe(tr.error_invalid_credentials)
    expect(heading()).toBe(tr.login_heading)
    expect(button(tr.login_submit).disabled).toBe(false)
  })

  it.each([
    [1, '1'],
    [60, '1'],
    [61, '2'],
    [899, '15'],
  ])('shows too_many_attempts after %i seconds as %s minutes', async (seconds, minutes) => {
    await mountApp(
      fakeApi({
        'POST /api/auth/login': fail(429, 'too_many_attempts', { retryAfterSeconds: seconds }),
      }),
      { path: '/login' },
    )

    await fillLogin(user.email, 'whatever password')

    const key = minutes === '1' ? 'error_too_many_attempts_one' : 'error_too_many_attempts_other'
    expect(alertText()).toBe(tr[key].replace('{minutes}', minutes))
  })

  it('shows a retry message on a network failure', async () => {
    await mountApp(fakeApi({ 'POST /api/auth/login': networkDown }), { path: '/login' })

    await fillLogin(user.email, 'whatever password')

    expect(alertText()).toBe(tr.error_network_error)
    expect(document.activeElement?.getAttribute('role')).toBe('alert')
  })
})
