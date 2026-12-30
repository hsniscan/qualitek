import { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { fieldErrorKey, messages } from '../messages.ts'
import { projectSettingsPath } from '../routing/routing.ts'
import {
  ACCOUNT_A,
  ACCOUNT_B,
  INSTALL_1,
  PROJECT_1,
  account,
  installedAnswer,
  projectDetail,
} from '../test/fixtures.ts'
import {
  alertText,
  focusedAlertText,
  blur,
  choose,
  fail,
  fakeApi,
  form,
  gate,
  heading,
  input,
  link,
  menuProject,
  mountApp,
  networkDown,
  ok,
  select,
  setupDom,
  submit,
  type,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'

const tr = messages.tr
const getContainer = setupDom()
const PATH = `/accounts/${ACCOUNT_A}/projects/new`
const CREATE = `POST /api/accounts/${ACCOUNT_A}/projects`

interface Body {
  readonly id?: string
  readonly name?: string
  readonly code?: string | null
  readonly timezone?: string
}

async function openForm(answer: Handler, accounts = [account()]): Promise<FakeApi> {
  const api = fakeApi({
    'GET /api/auth/me': ok({ user }),
    'GET /api/projects': ok({
      canCreateAccount: true,
      closedAccounts: [],
      deletedProjects: [],
      accounts,
    }),
    [CREATE]: answer,
    [`POST /api/projects/${PROJECT_1}/install`]: ok(
      { install: { id: INSTALL_1 }, project: { id: PROJECT_1 } },
      201,
    ),
    [`GET /api/projects/${PROJECT_1}`]: ok(installedAnswer()),
  })
  await mountApp(api, { path: PATH })
  return api
}

const bodies = (api: ReturnType<typeof fakeApi>): Body[] =>
  api.calledWith(CREATE).map((call) => call.body as Body)

async function fillAndSubmit(name: string, code = ''): Promise<void> {
  type(input(tr.project_name_label), name)
  type(input(tr.project_code_label), code)
  await submit(form())
}

const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone

describe('new project page', () => {
  it('names the company account the project will belong to', async () => {
    await openForm(ok({ project: projectDetail() }))

    expect(heading()).toBe(tr.project_new)
    expect(getContainer().textContent).toContain(
      tr.project_new_account.replace('{name}', 'Örnek Yapı'),
    )
    expect(link(tr.cancel)?.getAttribute('href')).toBe('/')
  })

  it.each([
    ['a member', [account({ role: 'member', canCreateProject: false })]],
    ['an unknown account', [account({ id: ACCOUNT_B })]],
    ['no account at all', []],
  ])('shows the blocked state for %s', async (_name, accounts) => {
    await openForm(ok({}), accounts)

    expect(form()).toBeNull()
    expect(getContainer().textContent).toContain(tr.project_create_blocked)
    expect(link(tr.back_to_projects)?.getAttribute('href')).toBe('/')
  })

  it('upper-cases ASCII letters and trims the code when leaving the field', async () => {
    await openForm(ok({ project: projectDetail() }))

    const code = input(tr.project_code_label)
    type(code, '  fg-01i ')
    blur(code)

    expect(code.value).toBe('FG-01I')
    expect(code.getAttribute('aria-describedby')).toContain('-hint')
    expect(getContainer().textContent).toContain(tr.project_code_hint)
  })

  it.each(['-AB', 'A B', 'ÇA', 'A'.repeat(21), 'A.B'])(
    'rejects the code %j locally',
    async (value) => {
      const api = await openForm(ok({ project: projectDetail() }))

      await fillAndSubmit('Kuzey', value)

      expect(bodies(api)).toHaveLength(0)
      expect(input(tr.project_code_label).getAttribute('aria-invalid')).toBe('true')
      expect(getContainer().textContent).toContain(tr.field_code_invalid)
      expect(document.activeElement).toBe(input(tr.project_code_label))
    },
  )

  it('requires a project name', async () => {
    const api = await openForm(ok({ project: projectDetail() }))

    await fillAndSubmit('')

    expect(bodies(api)).toHaveLength(0)
    expect(document.activeElement).toBe(input(tr.project_name_label))
    expect(getContainer().textContent).toContain(tr.field_name_required)
  })

  it('preselects the browser time zone and offers UTC', async () => {
    await openForm(ok({ project: projectDetail() }))

    const zone = select(tr.project_timezone_label)
    expect(zone.value).toBe(browserZone)
    const values = [...zone.options].map((option) => option.value)
    expect(values).toContain('UTC')
    expect(values).toContain('Europe/Istanbul')
    expect(new Set(values).size).toBe(values.length)
  })

  it('falls back to a text field when the browser cannot list time zones', async () => {
    const original = Intl.supportedValuesOf
    Object.defineProperty(Intl, 'supportedValuesOf', { value: undefined, configurable: true })
    try {
      await openForm(ok({ project: projectDetail() }))
      expect(input(tr.project_timezone_label).value).toBe(browserZone)
    } finally {
      Object.defineProperty(Intl, 'supportedValuesOf', { value: original, configurable: true })
    }
  })

  it('creates the project with the chosen values and opens it', async () => {
    const api = await openForm(ok({ project: projectDetail() }, 201))

    choose(select(tr.project_timezone_label), 'UTC')
    await fillAndSubmit('Kuzey Sahası', 'ks-1')

    const [body] = bodies(api)
    expect(body).toEqual({ id: body?.id, name: 'Kuzey Sahası', code: 'KS-1', timezone: 'UTC' })
    expect(body?.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(window.location.pathname).toBe(projectSettingsPath(PROJECT_1))
    expect(menuProject()).toBe(projectDetail().name)
    // The list is marked stale, not fetched again until a page shows it.
    expect(api.calledWith('GET /api/projects')).toHaveLength(1)
  })

  it('shows the time zone the server stored when it differs from the one sent', async () => {
    const api = await openForm(ok({ project: projectDetail() }, 201))
    api.routes.set(
      `GET /api/projects/${PROJECT_1}`,
      ok(installedAnswer({}, { timezone: 'Europe/Kyiv' })),
    )

    choose(select(tr.project_timezone_label), 'UTC')
    await fillAndSubmit('Kuzey Sahası')

    expect(bodies(api)[0]?.timezone).toBe('UTC')
    const term = [...getContainer().querySelectorAll('dt')].find(
      (dt) => dt.textContent === tr.project_timezone_label,
    )
    expect(term?.nextElementSibling?.textContent).toBe('Europe/Kyiv')
  })

  it('sends a null code when the code is left empty', async () => {
    const api = await openForm(ok({ project: projectDetail() }))

    await fillAndSubmit('Kuzey', '   ')

    expect(bodies(api)[0]?.code).toBeNull()
  })

  it('reuses the id on a retry and sends one request on a double click', async () => {
    const held = gate()
    const api = await openForm(held.handler)
    type(input(tr.project_name_label), 'Kuzey')

    act(() => {
      form()?.requestSubmit()
      form()?.requestSubmit()
    })
    await held.release(networkDown)
    expect(bodies(api)).toHaveLength(1)
    expect(alertText()).toBe(tr.error_network_error)

    api.routes.set(CREATE, ok({ project: projectDetail() }))
    await submit(form())

    const [first, second] = bodies(api)
    expect(second?.id).toBe(first?.id)
  })

  it('shows code_taken under the code field and focuses it', async () => {
    await openForm(fail(409, 'code_taken'))

    await fillAndSubmit('Kuzey', 'FG-01')

    const code = input(tr.project_code_label)
    expect(code.getAttribute('aria-invalid')).toBe('true')
    const ids = (code.getAttribute('aria-describedby') ?? '').split(' ')
    expect(ids.map((id) => document.getElementById(id)?.textContent)).toContain(tr.error_code_taken)
    expect(alertText()).toBe('')
    expect(document.activeElement).toBe(code)

    type(code, 'FG-02')
    expect(code.getAttribute('aria-invalid')).toBe('false')
  })

  it.each([
    ['forbidden', 403, tr.error_forbidden],
    ['not_found', 404, tr.error_not_found],
    ['limit_reached', 409, tr.project_limit_reached],
    ['conflict', 409, tr.error_conflict],
  ] as const)('shows %s in the alert', async (code, status, text) => {
    await openForm(fail(status, code))

    await fillAndSubmit('Kuzey')

    expect(alertText()).toBe(text)
    expect(focusedAlertText()).toBe(alertText())
  })

  it.each([
    ['name', 'invalid_characters', tr.project_name_label],
    ['code', 'invalid', tr.project_code_label],
    ['timezone', 'invalid', tr.project_timezone_label],
    ['timezone', 'required', tr.project_timezone_label],
  ] as const)('shows the server rule %s/%s under its field', async (field, rule, label) => {
    await openForm(fail(400, 'validation_failed', { fields: [{ field, rule }] }))

    await fillAndSubmit('Kuzey')

    const control = getContainer().querySelector(`[data-field="${field}"]`)
    expect(control?.getAttribute('aria-invalid')).toBe('true')
    const ids = (control?.getAttribute('aria-describedby') ?? '').split(' ')
    expect(ids.map((id) => document.getElementById(id)?.textContent)).toContain(
      tr[fieldErrorKey(field, rule)],
    )
    expect(getContainer().querySelector(`label[for="${control?.id ?? ''}"]`)?.textContent).toBe(
      label,
    )
  })
})

afterEach(() => {
  expect(Intl.supportedValuesOf).toBeTypeOf('function')
})
