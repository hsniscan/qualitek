import { describe, expect, it } from 'vitest'
import { format, messages, type Locale } from '../messages.ts'
import { projectSettingsPath } from '../routing/routing.ts'
import {
  ACCOUNT_A,
  CATALOG,
  INSTALL_1,
  PROJECT_1,
  account,
  installedAnswer,
  pendingAnswer,
  projectDetail,
  projectSummary,
} from '../test/fixtures.ts'
import {
  alertText,
  button,
  click,
  describedBy,
  fail,
  fakeApi,
  focusedAlertText,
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

// "Hazır paketler" in the new project form, and the two requests behind one button
// (decision 0012, sections 2 and 9).

const tr = messages.tr
const en = messages.en
const getContainer = setupDom()
const PATH = `/accounts/${ACCOUNT_A}/projects/new`
const CREATE = `POST /api/accounts/${ACCOUNT_A}/projects`
const INSTALL = `POST /api/projects/${PROJECT_1}/install`
const PROJECT = `GET /api/projects/${PROJECT_1}`
const PACKAGES = 'GET /api/packages'

interface InstallBody {
  readonly id: string
  readonly packages: readonly string[]
}

const installed: Handler = (body) =>
  ok({ install: { id: (body as InstallBody).id }, project: { id: PROJECT_1 } }, 201)(body)

async function openForm(
  routes: Readonly<Record<string, Handler>> = {},
  locale: Locale = 'tr',
): Promise<FakeApi> {
  const api = fakeApi({
    'GET /api/auth/me': ok({ user: { ...user, locale } }),
    'GET /api/projects': ok({
      canCreateAccount: true,
      closedAccounts: [],
      deletedProjects: [],
      accounts: [account()],
    }),
    [CREATE]: ok({ project: projectDetail({ setupPending: true }) }, 201),
    [INSTALL]: installed,
    [PROJECT]: ok(installedAnswer()),
    ...routes,
  })
  await mountApp(api, { path: PATH })
  return api
}

/** Every installation asked for, whichever project it names. */
const installs = (api: FakeApi): readonly InstallBody[] =>
  api.calls.filter((call) => call.key.endsWith('/install')).map((call) => call.body as InstallBody)

const checked = (): readonly string[] =>
  [...getContainer().querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
    .filter((box) => box.checked)
    .map((box) => box.labels?.[0]?.textContent.trim() ?? '')

async function createProject(): Promise<void> {
  type(input(tr.project_name_label), 'Kuzey')
  await submit(form())
}

describe('choosing packages for a new project', () => {
  it('starts with every package selected and shows version and requirements', async () => {
    await openForm()

    expect(getContainer().querySelector('fieldset legend')?.textContent).toBe(tr.packages_heading)
    expect(checked()).toEqual(['Zemin', 'Duvar', 'Çatı'])
    expect(describedBy(input('Zemin'))).toContain('Sürüm 1.0.0')
    expect(describedBy(input('Zemin'))).not.toContain('Gerektirir')
    expect(describedBy(input('Duvar'))).toContain('Sürüm 1.2.0')
    expect(describedBy(input('Duvar'))).toContain('Gerektirir: Zemin')
  })

  it('keeps a needed package selected, says why, and leaves it in reach of the keyboard', async () => {
    await openForm()

    const base = input('Zemin')
    await click(base)
    expect(base.checked).toBe(true)
    // Çatı names only Duvar; Zemin is needed through it.
    expect(describedBy(base)).toContain('Kaldırılamaz; şunun için gerekli: Duvar, Çatı.')
    expect(base.getAttribute('aria-disabled')).toBe('true')
    expect(base.disabled).toBe(false)

    const roof = input('Çatı')
    expect(roof.getAttribute('aria-disabled')).toBe('false')
    expect(describedBy(roof)).not.toContain('Kaldırılamaz')
  })

  it('frees a package once nothing needs it, and brings requirements back', async () => {
    await openForm()

    await click(input('Çatı'))
    expect(checked()).toEqual(['Zemin', 'Duvar'])
    await click(input('Duvar'))
    await click(input('Zemin'))
    expect(checked()).toEqual([])

    await click(input('Çatı'))
    expect(checked()).toEqual(['Zemin', 'Duvar', 'Çatı'])
  })

  it('shows the labels and the reason in English', async () => {
    await openForm({}, 'en')

    expect(checked()).toEqual(['Ground', 'Walls', 'Roof'])
    expect(describedBy(input('Walls'))).toContain('Requires: Ground')
    expect(describedBy(input('Walls'))).toContain('Cannot be removed; needed for: Roof.')
  })

  it('needs at least one package, and sends nothing without', async () => {
    const api = await openForm()
    await click(input('Çatı'))
    await click(input('Duvar'))
    await click(input('Zemin'))

    await createProject()

    expect(api.calledWith(CREATE)).toHaveLength(0)
    expect(describedBy(input('Zemin'))).toContain(tr.field_packages_required)
    expect(input('Zemin').getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(input('Zemin'))

    await click(input('Zemin'))
    expect(getContainer().textContent).not.toContain(tr.field_packages_required)
  })

  it('waits for the package list, without holding up the other fields', async () => {
    const held = gate()
    const api = await openForm({ [PACKAGES]: held.handler })

    expect(input(tr.project_name_label)).toBeTruthy()
    expect(button(tr.project_create_submit).disabled).toBe(true)
    await createProject()
    expect(api.calledWith(CREATE)).toHaveLength(0)

    await held.release(ok({ packages: CATALOG }))
    expect(button(tr.project_create_submit).disabled).toBe(false)
    expect(input(tr.project_name_label).value).toBe('Kuzey')
  })

  it('offers a retry when the package list cannot be loaded', async () => {
    const api = await openForm({ [PACKAGES]: networkDown })

    expect(alertText()).toBe(tr.error_network_error)
    expect(button(tr.project_create_submit).disabled).toBe(true)

    api.routes.set(PACKAGES, ok({ packages: CATALOG }))
    await click(button(tr.retry))
    expect(checked()).toEqual(['Zemin', 'Duvar', 'Çatı'])
    expect(alertText()).toBe('')
  })
})

describe('creating the project and installing its packages', () => {
  it('sends the project first, then the packages in catalogue order, and opens the project', async () => {
    const project = gate()
    const install = gate()
    const api = await openForm({ [CREATE]: project.handler, [INSTALL]: install.handler })
    await click(input('Çatı'))

    await createProject()
    expect(button(tr.project_create_pending).disabled).toBe(true)
    expect(installs(api)).toHaveLength(0)

    await project.release(ok({ project: projectDetail({ setupPending: true }) }, 201))
    expect(button(tr.install_pending).disabled).toBe(true)
    expect(window.location.pathname).toBe(PATH)
    const [body] = installs(api)
    expect(body?.packages).toEqual(['base', 'walls'])
    expect(body?.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(body?.id).not.toBe((api.calledWith(CREATE)[0]?.body as { id: string }).id)

    await install.release(installed)
    expect(window.location.pathname).toBe(projectSettingsPath(PROJECT_1))
    expect(getContainer().textContent).toContain(tr.settings_installed)
    expect(document.activeElement?.textContent).toBe(tr.packages_installed_heading)
    expect(getContainer().textContent).not.toContain(tr.project_setup_pending)
    expect(alertText()).toBe('')
    expect(installs(api)).toHaveLength(1)
  })

  it('does not install anything when the project was not created', async () => {
    const api = await openForm({ [CREATE]: fail(409, 'limit_reached') })

    await createProject()

    expect(installs(api)).toHaveLength(0)
    expect(alertText()).toBe(tr.project_limit_reached)
    expect(button(tr.project_create_submit).disabled).toBe(false)
  })

  it('goes on to the project when only the installation failed, and retries the same one', async () => {
    const api = await openForm({ [INSTALL]: networkDown, [PROJECT]: ok(pendingAnswer()) })
    const steps = window.history.length
    await click(input('Çatı'))

    await createProject()

    expect(window.location.pathname).toBe(`/projects/${PROJECT_1}`)
    expect(heading()).toBe(projectDetail().name)
    expect(alertText()).toBe(`${tr.install_failed_after_create}${tr.error_network_error}`)
    expect(focusedAlertText()).toBe(alertText())
    // The choice made in the form is still there.
    expect(checked()).toEqual(['Zemin', 'Duvar'])
    // The form is no step to come back to: sent again, it would open a second project.
    expect(window.history.length).toBe(steps)

    api.routes.set(INSTALL, installed)
    api.routes.set(PROJECT, ok(installedAnswer()))
    await click(button(tr.install_submit))

    const [first, second] = installs(api)
    expect(second).toEqual(first)
    expect(alertText()).toBe('')
    expect(getContainer().textContent).toContain(tr.packages_installed_heading)
  })

  it('says nothing went wrong when the lost request had reached the server', async () => {
    const api = await openForm({ [INSTALL]: networkDown })
    api.routes.set(PROJECT, () =>
      Promise.resolve(ok(installedAnswer({ id: installs(api)[0]?.id ?? '' }))(undefined)),
    )

    await createProject()

    expect(getContainer().textContent).toContain(tr.settings_installed)
    expect(document.activeElement?.textContent).toBe(tr.packages_installed_heading)
    expect(alertText()).toBe('')
  })

  it('still reports the failure when someone else installed the packages', async () => {
    await openForm({
      [INSTALL]: fail(409, 'already_installed'),
      [PROJECT]: ok(installedAnswer({ id: INSTALL_1 })),
    })

    await createProject()

    expect(alertText()).toBe(tr.error_already_installed)
    expect(getContainer().textContent).toContain(tr.packages_installed_heading)
  })

  it.each(['tr', 'en'] as const)('lists every reason of a refusal in %s', async (locale) => {
    const m = messages[locale]
    await openForm(
      {
        [INSTALL]: fail(422, 'install_rejected', {
          problems: [
            { code: 'requirement_missing', package: 'roof', requires: 'walls' },
            { code: 'no_admin_role' },
          ],
        }),
        [PROJECT]: ok(pendingAnswer()),
      },
      locale,
    )

    type(input(m.project_name_label), 'Kuzey')
    await submit(form())

    const names = locale === 'tr' ? ['Çatı', 'Duvar'] : ['Roof', 'Walls']
    expect(alertText()).toBe(
      [
        m.install_failed_after_create,
        format(locale, 'install_requirement_missing', {
          package: names[0] ?? '',
          requires: names[1] ?? '',
        }),
        m.install_no_admin_role,
      ].join(''),
    )
  })

  it('does not bring an old failure back on a later visit', async () => {
    await openForm({
      [INSTALL]: networkDown,
      [PROJECT]: ok(pendingAnswer()),
      'GET /api/projects': ok({
        canCreateAccount: true,
        closedAccounts: [],
        deletedProjects: [],
        accounts: [account({ projects: [projectSummary()] })],
      }),
    })
    await createProject()
    expect(alertText()).not.toBe('')

    const home = link(tr.app_title)
    if (home === undefined) throw new Error('no way back')
    await click(home)
    const row = link(projectSummary().name)
    if (row === undefined) throw new Error('no project link')
    await click(row)

    expect(getContainer().textContent).toContain(tr.project_setup_pending)
    expect(alertText()).toBe('')
    expect(checked()).toEqual(['Zemin', 'Duvar', 'Çatı'])
  })

  it('refreshes the list for someone who left while the packages were being installed', async () => {
    const install = gate()
    const api = await openForm({ [INSTALL]: install.handler })
    await createProject()

    const cancel = link(tr.cancel)
    if (cancel === undefined) throw new Error('no cancel link')
    await click(cancel)
    expect(getContainer().textContent).toContain(tr.account_projects_empty)

    api.routes.set(
      'GET /api/projects',
      ok({
        canCreateAccount: true,
        closedAccounts: [],
        deletedProjects: [],
        accounts: [account({ projects: [projectSummary()] })],
      }),
    )
    await install.release(installed)
    expect(link(projectSummary().name)).toBeDefined()
    expect(window.location.pathname).toBe('/')
  })

  it('has the English words for a failed installation', () => {
    expect(en.install_failed_after_create).toBe(
      'The project was created, but its packages were not installed.',
    )
  })
})
