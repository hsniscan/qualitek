import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { messages } from '../messages.ts'
import { ACCOUNT_A, account } from '../test/fixtures.ts'
import {
  alertText,
  focusedAlertText,
  click,
  fail,
  fakeApi,
  form,
  gate,
  heading,
  input,
  link,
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

const tr = messages.tr
const getContainer = setupDom()
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

async function openForm(answer: Handler): Promise<FakeApi> {
  const api = fakeApi({ 'GET /api/auth/me': ok({ user }), 'POST /api/accounts': answer })
  await mountApp(api, { path: '/accounts/new' })
  return api
}

const bodies = (api: ReturnType<typeof fakeApi>): { id?: string; name?: string }[] =>
  api.calledWith('POST /api/accounts').map((call) => call.body as { id?: string; name?: string })

describe('create company account page', () => {
  it('has a labelled name field, a submit button and a cancel link home', async () => {
    await openForm(ok({ account: account() }))

    expect(heading()).toBe(tr.account_create)
    const name = input(tr.account_name_label)
    expect(name.getAttribute('autocomplete')).toBe('organization')
    expect(form()?.querySelector('button[type="submit"]')?.textContent).toBe(tr.account_create)
    expect(link(tr.cancel)?.getAttribute('href')).toBe('/')
  })

  it('checks the name locally before sending', async () => {
    const api = await openForm(ok({ account: account() }))

    type(input(tr.account_name_label), '   ')
    await submit(form())

    expect(api.calledWith('POST /api/accounts')).toHaveLength(0)
    expect(input(tr.account_name_label).getAttribute('aria-invalid')).toBe('true')
    expect(getContainer().textContent).toContain(tr.field_name_required)
    expect(document.activeElement).toBe(input(tr.account_name_label))

    type(input(tr.account_name_label), 'x'.repeat(121))
    await submit(form())
    expect(getContainer().textContent).toContain(tr.field_name_too_long)
  })

  it('creates the account with a client id and shows it at home', async () => {
    const api = await openForm(ok({ account: account() }, 201))
    api.routes.set('GET /api/projects', ok({ accounts: [account()] }))

    type(input(tr.account_name_label), 'Örnek Yapı')
    await submit(form())

    const [body] = bodies(api)
    expect(body?.name).toBe('Örnek Yapı')
    expect(body?.id).toMatch(UUID)
    expect(window.location.pathname).toBe('/')
    expect(heading()).toBe(tr.projects_heading)
    expect(getContainer().querySelector(`section[data-account="${ACCOUNT_A}"]`)).not.toBeNull()
  })

  it('reuses the same id after a failure, so a retry cannot create a second account', async () => {
    const api = await openForm(networkDown)

    type(input(tr.account_name_label), 'Örnek Yapı')
    await submit(form())
    expect(alertText()).toBe(tr.error_network_error)
    expect(focusedAlertText()).toBe(alertText())

    api.routes.set('POST /api/accounts', ok({ account: account() }))
    await submit(form())

    const [first, second] = bodies(api)
    expect(first?.id).toMatch(UUID)
    expect(second?.id).toBe(first?.id)
  })

  it('sends one request on a double click', async () => {
    const held = gate()
    const api = await openForm(held.handler)
    type(input(tr.account_name_label), 'Örnek Yapı')

    act(() => {
      form()?.requestSubmit()
      form()?.requestSubmit()
    })
    await held.release(ok({ account: account() }))

    expect(bodies(api)).toHaveLength(1)
  })

  it('uses a new id when the form is opened again', async () => {
    const api = await openForm(networkDown)
    type(input(tr.account_name_label), 'A')
    await submit(form())
    const cancel = link(tr.cancel)
    if (cancel === undefined) throw new Error('no cancel link')
    await click(cancel)
    const again = link(tr.account_create)
    if (again === undefined) throw new Error('no create link')
    await click(again)
    type(input(tr.account_name_label), 'A')
    await submit(form())

    const [first, second] = bodies(api)
    expect(second?.id).toMatch(UUID)
    expect(second?.id).not.toBe(first?.id)
  })

  it.each([
    ['limit_reached', 409, tr.account_limit_reached],
    ['conflict', 409, tr.error_conflict],
    ['service_busy', 503, tr.error_service_busy],
  ] as const)('shows %s in the alert and focuses it', async (code, status, text) => {
    await openForm(fail(status, code))

    type(input(tr.account_name_label), 'Örnek Yapı')
    await submit(form())

    expect(alertText()).toBe(text)
    expect(focusedAlertText()).toBe(alertText())
    expect(window.location.pathname).toBe('/accounts/new')
  })

  it.each(['required', 'too_long', 'invalid_characters'] as const)(
    'shows the server rule name/%s under the field',
    async (rule) => {
      await openForm(fail(400, 'validation_failed', { fields: [{ field: 'name', rule }] }))

      type(input(tr.account_name_label), 'Örnek')
      await submit(form())

      const name = input(tr.account_name_label)
      expect(name.getAttribute('aria-invalid')).toBe('true')
      const described = name.getAttribute('aria-describedby') ?? ''
      expect(document.getElementById(described.split(' ').at(-1) ?? '')?.textContent).toBe(
        tr[`field_name_${rule}`],
      )
      expect(document.activeElement).toBe(name)
    },
  )

  it('explains an invalid id in the alert, since the id has no field on screen', async () => {
    await openForm(fail(400, 'validation_failed', { fields: [{ field: 'id', rule: 'invalid' }] }))

    type(input(tr.account_name_label), 'Örnek')
    await submit(form())

    expect(alertText()).toBe(tr.field_id_invalid)
  })
})
