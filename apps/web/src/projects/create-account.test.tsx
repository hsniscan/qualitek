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
    api.routes.set(
      'GET /api/projects',
      ok({
        canCreateAccount: true,
        closedAccounts: [],
        deletedProjects: [],
        accounts: [account()],
      }),
    )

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

  describe('when the person can create no account', () => {
    const LIST = 'GET /api/projects'
    const NEW = 'POST /api/accounts'
    const open = async (list: Handler, answer: Handler = networkDown): Promise<FakeApi> => {
      const api = fakeApi({ 'GET /api/auth/me': ok({ user }), [LIST]: list, [NEW]: answer })
      await mountApp(api, { path: '/accounts/new' })
      return api
    }
    const none = (accounts: readonly unknown[]): Handler =>
      ok({ canCreateAccount: false, closedAccounts: [], deletedProjects: [], accounts })
    const fill = async (): Promise<void> => {
      type(input(tr.account_name_label), 'Örnek Yapı')
      await submit(form())
    }

    it.each([
      ['who has theirs', [account()]],
      ['who was taken out of theirs', []],
      ['who was taken out of theirs and is in another', [account({ role: 'member' })]],
    ])('shows the reason instead of the form to somebody %s', async (_who, accounts) => {
      const api = await open(none(accounts))

      expect(heading()).toBe(tr.account_create)
      expect(form()).toBeNull()
      expect(getContainer().textContent).toContain(tr.account_limit_title)
      expect(getContainer().textContent).toContain(tr.account_limit_reached)
      expect(link(tr.back_to_projects)?.getAttribute('href')).toBe('/')
      expect(api.calledWith(LIST)).toHaveLength(1)
    })

    it('shows neither before the answer is there', async () => {
      const held = gate()
      await open(held.handler)

      expect(heading()).toBe(tr.account_create)
      expect(form()).toBeNull()
      expect(getContainer().querySelector('.form-placeholder[aria-busy="true"]')).not.toBeNull()
      await held.release(
        ok({ canCreateAccount: true, closedAccounts: [], deletedProjects: [], accounts: [] }),
      )
      expect(form()).not.toBeNull()
    })

    it('opens the form when the list cannot be read, and the server decides', async () => {
      const api = await open(networkDown, fail(409, 'limit_reached'))

      await fill()
      expect(alertText()).toBe(tr.account_limit_reached)
      expect(api.calledWith(LIST)).toHaveLength(1)
    })

    it('does not ask again what the home page already knows', async () => {
      const api = fakeApi({
        'GET /api/auth/me': ok({ user }),
        [LIST]: ok({
          canCreateAccount: true,
          closedAccounts: [],
          deletedProjects: [],
          accounts: [],
        }),
      })
      await mountApp(api, { path: '/' })
      const create = link(tr.account_create)
      if (create === undefined) throw new Error('no create link')
      await click(create)

      expect(form()).not.toBeNull()
      expect(api.calledWith(LIST)).toHaveLength(1)
    })

    it.each([
      ['no answer came', networkDown],
      ['an answer nobody can read came', () => new Response('<html>', { status: 200 })],
    ] as const)(
      'keeps the form when %s although the account was made, and finds it with the same id',
      async (_what, lost) => {
        const api = await open(
          ok({ canCreateAccount: true, closedAccounts: [], deletedProjects: [], accounts: [] }),
          lost,
        )
        // The account exists now: asked again, the list would close the form.
        api.routes.set(LIST, none([account()]))
        await fill()

        expect(alertText()).not.toBe('')
        expect(input(tr.account_name_label).value).toBe('Örnek Yapı')
        expect(api.calledWith(LIST)).toHaveLength(1)

        api.routes.set(NEW, ok({ account: account() }))
        await submit(form())
        const [first, second] = bodies(api)
        expect(second).toEqual(first)
        expect(window.location.pathname).toBe('/')
        expect(getContainer().querySelector(`[data-account="${ACCOUNT_A}"]`)).not.toBeNull()
      },
    )

    it.each([
      ['a lost answer', networkDown],
      ['a refusal at the limit', fail(409, 'limit_reached')],
    ])('reads the list again at home after %s', async (_what, answer) => {
      const api = await open(
        ok({ canCreateAccount: true, closedAccounts: [], deletedProjects: [], accounts: [] }),
        answer,
      )
      await fill()
      api.routes.set(LIST, none([account()]))
      const cancel = link(tr.cancel)
      if (cancel === undefined) throw new Error('no cancel link')
      await click(cancel)

      expect(api.calledWith(LIST)).toHaveLength(2)
      expect(getContainer().querySelector(`[data-account="${ACCOUNT_A}"]`)).not.toBeNull()
      expect(link(tr.account_create)).toBeUndefined()
    })

    it('reads the list again for somebody who left before the account was made', async () => {
      const held = gate()
      const api = await open(
        ok({ canCreateAccount: true, closedAccounts: [], deletedProjects: [], accounts: [] }),
        held.handler,
      )
      await fill()
      const cancel = link(tr.cancel)
      if (cancel === undefined) throw new Error('no cancel link')
      await click(cancel)
      expect(getContainer().textContent).toContain(tr.welcome_heading)

      api.routes.set(LIST, none([account()]))
      await held.release(ok({ account: account() }))
      expect(window.location.pathname).toBe('/')
      expect(getContainer().querySelector(`[data-account="${ACCOUNT_A}"]`)).not.toBeNull()
    })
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
