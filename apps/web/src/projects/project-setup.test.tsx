import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { format, messages, type Locale } from '../messages.ts'
import { projectPath, projectSettingsPath } from '../routing/routing.ts'
import {
  INSTALL_1,
  INSTALL_2,
  PROJECT_1,
  account,
  installedAnswer,
  memberAccess,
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
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'

// Installing packages on the project page and undoing that (decision 0012, sections 5 and 9).

const tr = messages.tr
const getContainer = setupDom()
const PROJECT = `GET /api/projects/${PROJECT_1}`
const INSTALL = `POST /api/projects/${PROJECT_1}/install`
const REVERT = `POST /api/projects/${PROJECT_1}/install/revert`
const PACKAGES = 'GET /api/packages'

interface Body {
  readonly id: string
  readonly packages?: readonly string[]
  readonly installId?: string
}

const done = ok({ install: { id: INSTALL_1 }, project: { id: PROJECT_1 } }, 201)

async function open(
  answer: Handler,
  routes: Readonly<Record<string, Handler>> = {},
  locale: Locale = 'tr',
): Promise<FakeApi> {
  const api = fakeApi({
    'GET /api/auth/me': ok({ user: { ...user, locale } }),
    [PROJECT]: answer,
    [INSTALL]: done,
    [REVERT]: done,
    ...routes,
  })
  await mountApp(api, { path: `/projects/${PROJECT_1}` })
  return api
}

const bodies = (api: FakeApi, key: string): readonly Body[] =>
  api.calledWith(key).map((call) => call.body as Body)

const text = (): string => getContainer().textContent
const textOf = (element: Element): string => element.textContent
const dialog = (): HTMLDialogElement | null => getContainer().querySelector('dialog')
const findButton = (name: string): HTMLButtonElement | undefined =>
  [...getContainer().querySelectorAll('button')].find((b) => b.textContent.trim() === name)
const focused = (): string => document.activeElement?.textContent.trim() ?? ''

/** The dialog's own button: "Kurulumu geri al" is also the button that opens it. */
function dialogButton(name: string): HTMLButtonElement {
  const found = [...(dialog()?.querySelectorAll('button') ?? [])].find(
    (b) => b.textContent.trim() === name,
  )
  if (found === undefined) throw new Error(`no dialog button "${name}"`)
  return found
}

async function undo(): Promise<void> {
  await click(button(tr.revert_open))
  await click(dialogButton(tr.revert_open))
}

describe('a project waiting for its packages', () => {
  it('gives the account owner the packages, the installations left and one button', async () => {
    await open(ok(pendingAnswer({ remainingInstalls: 3 })))

    expect(text()).toContain(tr.project_setup_pending)
    expect(text()).toContain(tr.project_setup_pending_help)
    expect(text()).toContain('Kalan kurulum hakkı: 3')
    for (const name of ['Zemin', 'Duvar', 'Çatı']) expect(input(name).checked, name).toBe(true)
    expect(button(tr.install_submit).disabled).toBe(false)
    expect(alertText()).toBe('')
  })

  it('installs, reads the project again and moves to the installed list', async () => {
    const held = gate()
    const api = await open(ok(pendingAnswer()), { [INSTALL]: held.handler })
    await click(input('Çatı'))

    await submit(form())
    expect(button(tr.install_pending).disabled).toBe(true)
    expect(bodies(api, INSTALL)[0]?.packages).toEqual(['base', 'walls'])

    api.routes.set(PROJECT, ok(installedAnswer()))
    await held.release(done)
    expect(text()).toContain('Kalan kurulum hakkı: 4')
    expect(text()).not.toContain(tr.project_setup_pending)
    // On the page for it, and said there; not in the address.
    expect(window.location.pathname).toBe(projectSettingsPath(PROJECT_1))
    expect(window.history.state).toBeNull()
    expect(heading()).toBe(tr.settings_heading)
    expect(text()).toContain(tr.settings_installed)
    expect(focused()).toBe(tr.packages_installed_heading)
  })

  it('sends one request for two quick clicks', async () => {
    const held = gate()
    const api = await open(ok(pendingAnswer()), { [INSTALL]: held.handler })
    act(() => {
      form()?.requestSubmit()
      form()?.requestSubmit()
    })
    await held.release(done)
    expect(bodies(api, INSTALL)).toHaveLength(1)
  })

  it('needs at least one package', async () => {
    const api = await open(ok(pendingAnswer()))
    for (const name of ['Çatı', 'Duvar', 'Zemin']) await click(input(name))

    await submit(form())

    expect(bodies(api, INSTALL)).toHaveLength(0)
    expect(describedBy(input('Zemin'))).toContain(tr.field_packages_required)
    expect(document.activeElement).toBe(input('Zemin'))
  })

  it('repeats the same installation after a lost connection', async () => {
    const api = await open(ok(pendingAnswer()), { [INSTALL]: networkDown })

    await submit(form())
    expect(alertText()).toBe(tr.error_network_error)
    expect(focusedAlertText()).toBe(alertText())

    api.routes.set(INSTALL, done)
    api.routes.set(PROJECT, ok(installedAnswer()))
    await submit(form())
    const [first, second] = bodies(api, INSTALL)
    expect(second).toEqual(first)
    expect(alertText()).toBe('')
  })

  it('takes a lost answer as success when the project shows this installation', async () => {
    const api = await open(ok(pendingAnswer()), { [INSTALL]: networkDown })
    api.routes.set(PROJECT, (body) =>
      ok(installedAnswer({ id: bodies(api, INSTALL)[0]?.id ?? '' }))(body),
    )

    await submit(form())

    expect(alertText()).toBe('')
    expect(focused()).toBe(tr.packages_installed_heading)
  })

  it('does not take someone else’s installation for its own', async () => {
    const api = await open(ok(pendingAnswer()), { [INSTALL]: networkDown })
    api.routes.set(PROJECT, ok(installedAnswer({ id: INSTALL_2 })))

    await submit(form())

    expect(alertText()).toBe(tr.error_network_error)
    expect(text()).toContain(tr.packages_installed_heading)
  })

  it('keeps the page when the project cannot be read after a failure', async () => {
    const api = await open(ok(pendingAnswer()), { [INSTALL]: networkDown })
    api.routes.set(PROJECT, networkDown)

    await submit(form())

    expect(heading()).toBe(projectDetail().name)
    expect(alertText()).toBe(tr.error_network_error)
    expect(button(tr.install_submit).disabled).toBe(false)
  })

  it('does not keep showing "pending" when the reading after a success fails', async () => {
    const api = await open(ok(pendingAnswer()))
    api.routes.set(PROJECT, networkDown)

    await submit(form())
    expect(text()).not.toContain(tr.project_setup_pending)
    expect(alertText()).toBe(tr.error_network_error)

    api.routes.set(PROJECT, ok(installedAnswer()))
    await click(button(tr.retry))
    expect(text()).toContain(tr.packages_installed_heading)
    expect(alertText()).toBe('')
  })

  it('shows the installed packages and says so when another tab was faster', async () => {
    const api = await open(ok(pendingAnswer()), { [INSTALL]: fail(409, 'already_installed') })
    api.routes.set(PROJECT, ok(installedAnswer({ id: INSTALL_2 })))

    await submit(form())

    expect(alertText()).toBe(tr.error_already_installed)
    expect(focusedAlertText()).toBe(alertText())
    expect(text()).toContain(tr.packages_installed_heading)
    expect(findButton(tr.install_submit)).toBeUndefined()
  })

  it.each(['conflict', 'install_reverted'] as const)(
    'starts a new installation after %s: the old id can never work',
    async (code) => {
      const api = await open(ok(pendingAnswer()), { [INSTALL]: fail(409, code) })
      await submit(form())
      await submit(form())

      const [first, second] = bodies(api, INSTALL)
      expect(second?.id).not.toBe(first?.id)
      expect(second?.packages).toEqual(first?.packages)
    },
  )

  it('names the reasons of a refusal and leaves the project alone', async () => {
    const api = await open(ok(pendingAnswer()), {
      [INSTALL]: fail(422, 'install_rejected', {
        problems: [
          {
            code: 'id_collision',
            section: 'modules',
            id: 'x',
            package: 'walls',
            installedBy: 'base',
          },
        ],
      }),
    })

    await submit(form())

    expect(alertText()).toBe(
      '“Duvar” paketi kurulamadı: “x” kimliği (modules) zaten “Zemin” paketinden geliyor.',
    )
    expect(api.calledWith(PROJECT)).toHaveLength(1)
  })

  it.each([
    ['packages', 'unknown', tr.field_packages_unknown],
    ['packages', 'duplicate', tr.field_packages_duplicate],
  ] as const)('shows the server rule %s/%s under the packages', async (field, rule, message) => {
    await open(ok(pendingAnswer()), {
      [INSTALL]: fail(400, 'validation_failed', { fields: [{ field, rule }] }),
    })
    await submit(form())
    expect(describedBy(input('Zemin'))).toContain(message)
    expect(document.activeElement).toBe(input('Zemin'))
  })

  it('shows the text of a refused id in the alert', async () => {
    await open(ok(pendingAnswer()), {
      [INSTALL]: fail(400, 'validation_failed', { fields: [{ field: 'id', rule: 'invalid' }] }),
    })
    await submit(form())
    expect(alertText()).toBe(tr.field_id_invalid)
  })

  it.each([
    ['tr', 'forbidden', 403, 'install_forbidden'],
    ['en', 'forbidden', 403, 'install_forbidden'],
    ['tr', 'rate_limited', 429, 'error_rate_limited'],
    ['en', 'member_inactive', 409, 'error_member_inactive'],
    ['tr', 'state_changed', 409, 'error_state_changed'],
    ['en', 'conflict', 409, 'install_conflict'],
  ] as const)('answers in %s to %s', async (locale, code, status, key) => {
    await open(ok(pendingAnswer()), { [INSTALL]: fail(status, code) }, locale)
    await submit(form())
    expect(alertText()).toBe(messages[locale][key])
  })

  it('moves to "not found" when the project is gone', async () => {
    const api = await open(ok(pendingAnswer()), { [INSTALL]: fail(404, 'not_found') })
    api.routes.set(PROJECT, fail(404, 'not_found'))
    await submit(form())
    expect(heading()).toBe(tr.project_label)
    expect(alertText()).toBe(tr.project_not_found)
  })

  it('offers a retry when the package list cannot be loaded', async () => {
    await open(ok(pendingAnswer()), { [PACKAGES]: fail(500, 'internal_error') })
    expect(alertText()).toBe(tr.error_internal_error)
    expect(button(tr.install_submit).disabled).toBe(true)
    expect(button(tr.retry)).toBeTruthy()
  })

  it.each([
    [
      'someone who is not the owner',
      { ...pendingAnswer(), access: memberAccess },
      'project_setup_waiting',
    ],
    ['an archived project', pendingAnswer({ status: 'archived' }), 'error_project_archived'],
    [
      'no installations left',
      pendingAnswer({ remainingInstalls: 0 }),
      'error_install_limit_reached',
    ],
  ] as const)('offers nothing to choose for %s', async (_name, answer, key) => {
    const api = await open(ok(answer))
    expect(text()).toContain(tr[key])
    expect(form()).toBeNull()
    expect(api.calledWith(PACKAGES)).toHaveLength(0)
  })
})

describe('a project with packages', () => {
  it('lists them in the server’s order, with versions, and hides the setup notice', async () => {
    const api = await open(ok(installedAnswer()))

    const rows = [...getContainer().querySelectorAll('.package-list li')].map((li) =>
      li.textContent.replace(/\s+/g, ' ').trim(),
    )
    expect(rows).toEqual(['Zemin Sürüm 1.0.0', 'Duvar Sürüm 1.2.0', 'Çatı Sürüm 2.0.1'])
    expect(text()).not.toContain(tr.project_setup_pending)
    expect(api.calledWith(PACKAGES)).toHaveLength(0)
  })

  it('shows a member the list, but neither the count nor the undo button', async () => {
    await open(ok({ ...installedAnswer(), access: memberAccess }))
    expect(text()).toContain('Zemin')
    expect(text()).not.toContain('Kalan kurulum hakkı')
    expect(findButton(tr.revert_open)).toBeUndefined()
  })

  it('has no undo button when the server says it cannot be undone', async () => {
    await open(ok(installedAnswer({ canRevert: false })))
    expect(text()).toContain('Kalan kurulum hakkı: 4')
    expect(findButton(tr.revert_open)).toBeUndefined()
    expect(text()).not.toContain(tr.error_revert_limit_reached)
  })

  it.each(['tr', 'en'] as const)('explains the last installation in %s', async (locale) => {
    await open(ok(installedAnswer({ remainingInstalls: 0, canRevert: false })), {}, locale)
    const m = messages[locale]
    expect(text()).toContain(format(locale, 'installs_left', { n: 0 }))
    expect(text()).toContain(m.error_revert_limit_reached)
    expect(findButton(m.revert_open)).toBeUndefined()
  })

  it('still lists the packages when the definition no longer comes from an installation', async () => {
    await open(ok({ ...installedAnswer(), install: null }))
    expect(text()).toContain(tr.packages_installed_heading)
    expect(findButton(tr.revert_open)).toBeUndefined()
  })
})

describe('undoing an installation', () => {
  it('asks first, says what happens, and starts on the button that changes nothing', async () => {
    const api = await open(ok(installedAnswer()))
    expect(dialog()).toBeNull()

    await click(button(tr.revert_open))

    expect(dialog()?.open).toBe(true)
    expect(dialog()?.textContent).toContain(tr.revert_confirm_title)
    expect(dialog()?.textContent).toContain(tr.revert_confirm_text)
    expect(dialog()?.textContent).toContain('bir kurulum hakkı harcar. Kalan kurulum hakkı: 4.')
    expect(document.activeElement).toBe(dialogButton(tr.cancel))
    const titleId = dialog()?.getAttribute('aria-labelledby') ?? ''
    expect(document.getElementById(titleId)?.textContent).toBe(tr.revert_confirm_title)
    expect(bodies(api, REVERT)).toHaveLength(0)
  })

  it.each(['the cancel button', 'Escape'])('changes nothing on %s', async (way) => {
    const api = await open(ok(installedAnswer()))
    const opener = button(tr.revert_open)
    opener.focus()
    await click(opener)

    if (way === 'Escape') {
      act(() => {
        dialog()?.dispatchEvent(new Event('cancel', { cancelable: true }))
      })
    } else {
      await click(dialogButton(tr.cancel))
    }

    expect(dialog()).toBeNull()
    expect(document.activeElement).toBe(opener)
    expect(bodies(api, REVERT)).toHaveLength(0)
  })

  it('can be opened again after the browser closed it by itself', async () => {
    await open(ok(installedAnswer()))
    await click(button(tr.revert_open))
    act(() => {
      dialog()?.close()
      dialog()?.dispatchEvent(new Event('close'))
    })
    expect(dialog()).toBeNull()
    await click(button(tr.revert_open))
    expect(dialog()?.open).toBe(true)
  })

  it('undoes, then offers the packages again with a new installation', async () => {
    const held = gate()
    const api = await open(ok(installedAnswer()), { [REVERT]: held.handler })
    await undo()

    expect(dialogButton(tr.revert_pending).getAttribute('aria-disabled')).toBe('true')
    // Escape waits for the running request.
    act(() => {
      dialog()?.dispatchEvent(new Event('cancel', { cancelable: true }))
    })
    expect(dialog()).not.toBeNull()
    const [body] = bodies(api, REVERT)
    expect(body?.installId).toBe(INSTALL_1)
    expect(body?.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(body?.id).not.toBe(INSTALL_1)

    api.routes.set(PROJECT, ok(pendingAnswer({ remainingInstalls: 4 })))
    await held.release(ok({ project: { id: PROJECT_1 } }, 201))
    expect(dialog()).toBeNull()
    expect(window.location.pathname).toBe(projectPath(PROJECT_1))
    expect(text()).toContain(tr.start_reverted)
    expect(focused()).toBe(tr.project_setup_pending)
    expect(text()).toContain('Kalan kurulum hakkı: 4')
    expect(alertText()).toBe('')

    api.routes.set(PROJECT, ok(installedAnswer({ id: INSTALL_2, remainingInstalls: 3 })))
    await submit(form())
    expect(text()).toContain('Kalan kurulum hakkı: 3')
    expect(bodies(api, INSTALL)).toHaveLength(1)
    expect(dialog()).toBeNull()
  })

  it('uses a new id for every installation and every undo', async () => {
    const api = await open(ok(pendingAnswer()))
    for (const id of [INSTALL_1, INSTALL_2]) {
      api.routes.set(PROJECT, ok(installedAnswer({ id })))
      await submit(form())
      api.routes.set(PROJECT, ok(pendingAnswer()))
      await undo()
    }
    const ids = [...bodies(api, INSTALL), ...bodies(api, REVERT)].map((body) => body.id)
    expect(ids).toHaveLength(4)
    expect(new Set(ids).size).toBe(4)
  })

  it('closes the question and shows why it could not be undone', async () => {
    await open(ok(installedAnswer()), { [REVERT]: fail(409, 'install_in_use') })
    await undo()

    expect(dialog()).toBeNull()
    // With what may be behind it: the button cannot know about members (decision 0013).
    expect([...getContainer().querySelectorAll('[role="alert"] > div')].map(textOf)).toEqual([
      tr.error_install_in_use,
      tr.people_revert_blocked_hint,
    ])
    expect(focusedAlertText()).toBe(alertText())
    expect(text()).toContain(tr.packages_installed_heading)
  })

  it('repeats the same undo after a lost connection', async () => {
    const api = await open(ok(installedAnswer()), { [REVERT]: networkDown })
    await undo()
    expect(alertText()).toBe(tr.error_network_error)
    await undo()

    const [first, second] = bodies(api, REVERT)
    expect(second).toEqual(first)
  })

  it('takes a lost answer as success when the project is waiting again', async () => {
    const api = await open(ok(installedAnswer()), { [REVERT]: networkDown })
    api.routes.set(PROJECT, ok(pendingAnswer()))
    await undo()

    expect(alertText()).toBe('')
    expect(focused()).toBe(tr.project_setup_pending)
  })

  it('shows the current state and says so when another tab undid it first', async () => {
    const api = await open(ok(installedAnswer()), { [REVERT]: fail(409, 'already_reverted') })
    api.routes.set(PROJECT, ok(pendingAnswer()))
    await undo()

    // Not done here: the page stays, with what there is to read, and leads to the packages.
    expect(alertText()).toBe(tr.error_already_reverted)
    expect(focusedAlertText()).toBe(alertText())
    expect(text()).toContain(tr.project_setup_pending)
    expect(link(tr.install_submit)?.getAttribute('href')).toBe(projectPath(PROJECT_1))
  })

  it('updates the list on the start page', async () => {
    const list = (setupPending: boolean): Handler =>
      ok({
        canCreateAccount: true,
        closedAccounts: [],
        deletedProjects: [],
        accounts: [account({ projects: [projectSummary({ setupPending })] })],
      })
    const api = fakeApi({
      'GET /api/auth/me': ok({ user }),
      'GET /api/projects': list(false),
      [PROJECT]: ok(installedAnswer()),
      [REVERT]: done,
    })
    await mountApp(api, { path: '/' })
    const row = link(projectSummary().name)
    if (row === undefined) throw new Error('no project link')
    await click(row)
    api.routes.set(PROJECT, ok(pendingAnswer()))
    api.routes.set('GET /api/projects', list(true))
    await undo()

    const home = link(tr.app_title)
    if (home === undefined) throw new Error('no way back')
    await click(home)
    expect(getContainer().querySelector('.project-tags')?.textContent).toBe(
      tr.project_setup_pending,
    )
  })
})
