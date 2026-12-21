import { describe, expect, it } from 'vitest'
import { messages } from '../messages.ts'
import {
  alertText,
  click,
  fail,
  fakeApi,
  form,
  input,
  mountApp,
  ok,
  submit,
  type,
  setupDom,
  user,
} from '../test/harness.tsx'

const tr = messages.tr
const en = messages.en
const getContainer = setupDom()

const radio = (value: string): HTMLInputElement | null =>
  getContainer().querySelector(`input[type="radio"][value="${value}"]`)

async function fillRegister(password = 'a long enough pass'): Promise<void> {
  type(input(tr.display_name_label), '  Ayşe Yılmaz ')
  type(input(tr.email_label), ' Ayse@Ornek.TEST ')
  type(input(tr.password_label), password)
  await submit(form())
}

describe('register page', () => {
  it('has the right input attributes and the password rule as a hint', async () => {
    await mountApp(fakeApi(), { path: '/register' })

    expect(input(tr.display_name_label).autocomplete).toBe('name')
    expect(input(tr.email_label).autocomplete).toBe('email')
    const password = input(tr.password_label)
    expect(password.autocomplete).toBe('new-password')
    const hintIds = (password.getAttribute('aria-describedby') ?? '').split(' ')
    expect(hintIds.map((id) => document.getElementById(id)?.textContent)).toContain(
      tr.password_hint,
    )
  })

  it('defaults the account language to the page language', async () => {
    await mountApp(fakeApi(), { path: '/register', languages: ['en-US'] })
    expect(radio('en')?.checked).toBe(true)

    await click(getContainer().querySelector<HTMLButtonElement>('button[lang="tr"]') as HTMLElement)
    expect(radio('tr')?.checked).toBe(true)
  })

  it('registers, reaches home and sends the fields as typed', async () => {
    const api = fakeApi({ 'POST /api/auth/register': ok({ user }, 201) })
    await mountApp(api, { path: '/register' })

    await fillRegister('  twelve+ chars  ')

    expect(api.calledWith('POST /api/auth/register')[0]?.body).toEqual({
      displayName: '  Ayşe Yılmaz ',
      email: 'Ayse@Ornek.TEST',
      password: '  twelve+ chars  ',
      locale: 'tr',
    })
    expect(window.location.pathname).toBe('/')
    expect(getContainer().textContent).toContain(user.displayName)
  })

  it('stops a short password locally', async () => {
    const api = fakeApi()
    await mountApp(api, { path: '/register' })

    await fillRegister('short')

    expect(api.calledWith('POST /api/auth/register')).toHaveLength(0)
    expect(document.activeElement).toBe(input(tr.password_label))
  })

  it('focuses the first field the server rejected, in form order', async () => {
    await mountApp(
      fakeApi({
        'POST /api/auth/register': fail(400, 'validation_failed', {
          fields: [
            { field: 'password', rule: 'too_short' },
            { field: 'email', rule: 'invalid_characters' },
          ],
        }),
      }),
      { path: '/register' },
    )

    await fillRegister()

    expect(document.activeElement).toBe(input(tr.email_label))
    expect(alertText()).toBe(tr.error_validation_failed)
    expect(input(tr.password_label).getAttribute('aria-invalid')).toBe('true')
  })

  it('shows the disabled message when the server refuses registration', async () => {
    await mountApp(fakeApi({ 'POST /api/auth/register': fail(403, 'registration_disabled') }), {
      path: '/register',
    })

    await fillRegister()

    expect(alertText()).toBe(tr.error_registration_disabled)
  })

  it('marks the email when it is already taken', async () => {
    await mountApp(fakeApi({ 'POST /api/auth/register': fail(409, 'email_taken') }), {
      path: '/register',
      languages: ['en'],
    })

    type(input(en.display_name_label), 'Ayşe')
    type(input(en.email_label), 'a@b')
    type(input(en.password_label), 'a long enough pass')
    await submit(form())

    expect(alertText()).toBe(en.error_email_taken)
    expect(document.activeElement).toBe(input(en.email_label))
    expect(input(en.email_label).getAttribute('aria-invalid')).toBe('true')
  })
})
