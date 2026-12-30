import { describe, expect, it } from 'vitest'
import { messages } from '../messages.ts'
import {
  ACCOUNT_A,
  CATALOG,
  INSTALL_1,
  INSTALL_2,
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

// Lost answers, repeats and other tabs: which request id is sent when, and what the page says
// (decision 0012, sections 3, 5 and 9). Many start in the new project form, whose failed
// installation is taken over by the project page.

const tr = messages.tr
const getContainer = setupDom()
const NEW_PROJECT = `/accounts/${ACCOUNT_A}/projects/new`
const PROJECT = `GET /api/projects/${PROJECT_1}`
const INSTALL = `POST /api/projects/${PROJECT_1}/install`
const REVERT = `POST /api/projects/${PROJECT_1}/install/revert`
const PACKAGES = 'GET /api/packages'

const done = ok({ install: { id: INSTALL_1 }, project: { id: PROJECT_1 } }, 201)
/** An answer that is no answer: the server did its work, but the page cannot read it. */
const unreadable = ok({}, 201)

const ids = (api: FakeApi, key: string): readonly string[] =>
  api.calledWith(key).map((call) => (call.body as { id: string }).id)

/** The project with the installation that the first request asked for. */
const withFirstInstall =
  (api: FakeApi): Handler =>
  (body) =>
    ok(installedAnswer({ id: ids(api, INSTALL)[0] ?? '' }))(body)

async function open(path: string, routes: Readonly<Record<string, Handler>>): Promise<FakeApi> {
  const api = fakeApi({
    'GET /api/auth/me': ok({ user }),
    'GET /api/projects': ok({
      canCreateAccount: true,
      closedAccounts: [],
      deletedProjects: [],
      accounts: [account()],
    }),
    [`POST /api/accounts/${ACCOUNT_A}/projects`]: ok(
      { project: projectDetail({ setupPending: true }) },
      201,
    ),
    [INSTALL]: done,
    [REVERT]: done,
    ...routes,
  })
  await mountApp(api, { path })
  return api
}

const openProject = (routes: Readonly<Record<string, Handler>>): Promise<FakeApi> =>
  open(`/projects/${PROJECT_1}`, routes)
const openForm = (routes: Readonly<Record<string, Handler>>): Promise<FakeApi> =>
  open(NEW_PROJECT, routes)

async function createProject(name = 'Kuzey'): Promise<void> {
  type(input(tr.project_name_label), name)
  await submit(form())
}

async function undo(): Promise<void> {
  await click(button(tr.revert_open))
  const confirm = getContainer().querySelector<HTMLButtonElement>('dialog .button-primary')
  if (confirm === null) throw new Error('no question')
  await click(confirm)
}

async function follow(name: string): Promise<void> {
  const target = link(name)
  if (target === undefined) throw new Error(`no link "${name}"`)
  await click(target)
}

const text = (): string => getContainer().textContent

describe('a failed installation taken over from the new project form', () => {
  it('does not send a finished installation’s id again after it was undone', async () => {
    const api = await openForm({ [INSTALL]: networkDown })
    api.routes.set(PROJECT, withFirstInstall(api))
    await createProject()
    expect(alertText()).toBe('')

    api.routes.set(PROJECT, ok(pendingAnswer({ remainingInstalls: 4 })))
    await undo()
    api.routes.set(INSTALL, done)
    await submit(form())

    const [first, second] = ids(api, INSTALL)
    expect(second).toBeDefined()
    expect(second).not.toBe(first)
  })

  it.each(['conflict', 'install_reverted'] as const)(
    'does not repeat an id that came back as %s',
    async (code) => {
      const api = await openForm({ [INSTALL]: fail(409, code), [PROJECT]: ok(pendingAnswer()) })
      await createProject()
      await submit(form())
      const [first, second] = ids(api, INSTALL)
      expect(second).not.toBe(first)
    },
  )

  it('reports a lost answer when the installation on the project is someone else’s', async () => {
    await openForm({
      [INSTALL]: networkDown,
      [PROJECT]: ok(installedAnswer({ id: INSTALL_2 })),
    })
    await createProject()
    expect(alertText()).toBe(tr.error_network_error)
  })

  it('reports a clear refusal even when the id matches', async () => {
    const api = await openForm({ [INSTALL]: fail(409, 'conflict') })
    api.routes.set(PROJECT, withFirstInstall(api))
    await createProject()
    expect(alertText()).toBe(tr.install_conflict)
  })

  it('does not bring the first failure back after a success and a failed reading', async () => {
    const api = await openForm({
      [INSTALL]: fail(429, 'rate_limited'),
      [PROJECT]: ok(pendingAnswer()),
    })
    await createProject()
    api.routes.set(INSTALL, done)
    api.routes.set(PROJECT, networkDown)
    await submit(form())
    expect(alertText()).toBe(tr.error_network_error)

    api.routes.set(PROJECT, ok(installedAnswer()))
    await click(button(tr.retry))
    expect(text()).toContain(tr.packages_installed_heading)
    expect(alertText()).toBe('')
  })

  it('names the packages at once, before the project page has its own list', async () => {
    const held = gate()
    const api = await openForm({
      [INSTALL]: fail(422, 'install_rejected', {
        problems: [{ code: 'requirement_missing', package: 'roof', requires: 'walls' }],
      }),
      [PROJECT]: ok(pendingAnswer()),
    })
    api.routes.set(PACKAGES, held.handler)
    await createProject()

    const before = alertText()
    expect(before).toContain('“Çatı” paketi “Duvar” paketi olmadan kurulamaz.')
    await held.release(ok({ packages: CATALOG }))
    expect(alertText()).toBe(before)
  })

  it('does not say "not found" about a project that is on screen', async () => {
    await openForm({ [INSTALL]: fail(404, 'not_found'), [PROJECT]: ok(pendingAnswer()) })
    await createProject()
    expect(heading()).toBe(projectDetail().name)
    expect(alertText()).toBe(`${tr.install_failed_after_create}${tr.error_state_changed}`)
  })
})

describe('a second new project while the first is still being installed', () => {
  it('keeps what was typed when the first one finishes', async () => {
    const held = gate()
    const api = await openForm({ [INSTALL]: held.handler })
    await createProject()
    await follow(tr.cancel)
    await follow(tr.project_new)
    type(input(tr.project_name_label), 'İkinci proje')
    const field = input(tr.project_name_label)
    field.focus()

    api.routes.set(
      'GET /api/projects',
      ok({
        canCreateAccount: true,
        closedAccounts: [],
        deletedProjects: [],
        accounts: [account({ projects: [projectSummary()] })],
      }),
    )
    await held.release(done)

    expect(input(tr.project_name_label)).toBe(field)
    expect(field.value).toBe('İkinci proje')
    expect(document.activeElement).toBe(field)
    expect(api.calledWith('GET /api/projects')).toHaveLength(2)
  })

  it('gives the form up when the account can no longer create projects', async () => {
    const held = gate()
    const api = await openForm({ [INSTALL]: held.handler })
    await createProject()
    await follow(tr.cancel)
    await follow(tr.project_new)

    api.routes.set(
      'GET /api/projects',
      ok({
        canCreateAccount: true,
        closedAccounts: [],
        deletedProjects: [],
        accounts: [account({ role: 'member', canCreateProject: false })],
      }),
    )
    await held.release(done)
    expect(form()).toBeNull()
    expect(text()).toContain(tr.project_create_blocked)
  })
})

describe('lost answers on the project page', () => {
  it('takes an unreadable answer as success when the project shows this installation', async () => {
    const api = await openProject({ [INSTALL]: unreadable, [PROJECT]: ok(pendingAnswer()) })
    api.routes.set(PROJECT, withFirstInstall(api))
    await submit(form())
    expect(alertText()).toBe('')
    expect(text()).toContain(tr.packages_installed_heading)
  })

  it('uses a new id after a lost installation that did finish and was undone', async () => {
    const api = await openProject({ [INSTALL]: networkDown, [PROJECT]: ok(pendingAnswer()) })
    api.routes.set(PROJECT, withFirstInstall(api))
    await submit(form())
    api.routes.set(PROJECT, ok(pendingAnswer()))
    await undo()
    await submit(form())

    const [first, second] = ids(api, INSTALL)
    expect(second).not.toBe(first)
  })

  it('uses a new undo id for another installation: the first undo may have gone through', async () => {
    const api = await openProject({ [REVERT]: networkDown, [PROJECT]: ok(installedAnswer()) })
    // Undone after all, and installed again in another tab.
    api.routes.set(PROJECT, ok(installedAnswer({ id: INSTALL_2 })))
    await undo()
    await undo()

    const sent = api.calledWith(REVERT).map((call) => call.body as Record<string, string>)
    expect(sent.map((body) => body.installId)).toEqual([INSTALL_1, INSTALL_2])
    expect(sent[1]?.id).not.toBe(sent[0]?.id)
  })

  it('says the installation is out of date when only the installation is not found', async () => {
    await openProject({ [REVERT]: fail(404, 'not_found'), [PROJECT]: ok(installedAnswer()) })
    await undo()
    expect(heading()).toBe(tr.settings_heading)
    expect(alertText()).toBe(tr.error_install_not_current)
  })
})
