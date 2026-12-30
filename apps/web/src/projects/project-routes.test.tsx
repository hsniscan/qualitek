import { describe, expect, it } from 'vitest'
import { messages } from '../messages.ts'
import {
  ACCOUNT_A,
  PROJECT_1,
  UNKNOWN_ID,
  account,
  installedAnswer,
  projectDetail,
  projectSummary,
} from '../test/fixtures.ts'
import {
  click,
  fail,
  fakeApi,
  form,
  goBack,
  heading,
  input,
  link,
  menuProject,
  mountApp,
  ok,
  submit,
  type,
  setupDom,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'

const tr = messages.tr
const getContainer = setupDom()

const signedIn = (extra: Readonly<Record<string, Handler>> = {}): FakeApi =>
  fakeApi({
    'GET /api/auth/me': ok({ user }),
    'GET /api/projects': ok({
      canCreateAccount: true,
      closedAccounts: [],
      deletedProjects: [],
      accounts: [account({ projects: [projectSummary()] })],
    }),
    [`GET /api/projects/${PROJECT_1}`]: ok(installedAnswer()),
    ...extra,
  })

describe('signed-in routes', () => {
  it.each([
    ['/', tr.projects_heading],
    ['/accounts/new', tr.account_create],
    [`/accounts/${ACCOUNT_A}/projects/new`, tr.project_new],
    [`/projects/${PROJECT_1}/settings`, tr.settings_heading],
    [`/projects/${PROJECT_1}/m/tiles`, 'Kiremitler'],
    [`/projects/${PROJECT_1}/m/tiles/tile_board`, 'Kiremitler'],
  ])('%s renders its page and keeps the address', async (path, expected) => {
    await mountApp(signedIn(), { path })

    expect(heading()).toBe(expected)
    expect(window.location.pathname).toBe(path)
  })

  it('sends an unknown path home', async () => {
    await mountApp(signedIn(), { path: '/accounts' })

    expect(window.location.pathname).toBe('/')
    expect(heading()).toBe(tr.projects_heading)
  })

  it('shows not-found for a malformed project id without calling the API', async () => {
    const api = signedIn()
    await mountApp(api, { path: '/projects/12345' })

    expect(getContainer().textContent).toContain(tr.project_not_found)
    expect(api.calls.filter((call) => call.key.startsWith('GET /api/projects'))).toHaveLength(0)
    expect(link(tr.back_to_projects)?.getAttribute('href')).toBe('/')
  })

  it('shows the blocked state for a malformed account id without calling the API', async () => {
    const api = signedIn()
    await mountApp(api, { path: '/accounts/xyz/projects/new' })

    expect(getContainer().textContent).toContain(tr.project_create_blocked)
    expect(form()).toBeNull()
    expect(api.calls.filter((call) => call.key.startsWith('GET /api/projects'))).toHaveLength(0)
  })

  it('moves between the list and a project with links and the back button', async () => {
    await mountApp(signedIn(), { path: '/' })

    const projectLink = link(projectSummary().name)
    if (projectLink === undefined) throw new Error('no project link')
    expect(projectLink.getAttribute('href')).toBe(`/projects/${PROJECT_1}`)
    await click(projectLink)
    expect(window.location.pathname).toBe(`/projects/${PROJECT_1}/settings`)
    expect(menuProject()).toBe(projectDetail().name)

    // One step, though the address moved on by itself in between.
    await goBack()
    expect(window.location.pathname).toBe('/')
    expect(heading()).toBe(tr.projects_heading)
  })
})

describe('signed-out deep links', () => {
  it('goes to /login with next and lands on the deep link after sign-in', async () => {
    const api = fakeApi({
      'POST /api/auth/login': ok({ user }),
      [`GET /api/projects/${PROJECT_1}`]: ok(installedAnswer()),
    })
    await mountApp(api, { path: `/projects/${PROJECT_1}` })

    expect(window.location.pathname).toBe('/login')
    expect(new URLSearchParams(window.location.search).get('next')).toBe(`/projects/${PROJECT_1}`)

    type(input(tr.email_label), user.email)
    type(input(tr.password_label), 'correct horse battery')
    await submit(form())

    expect(window.location.pathname).toBe(`/projects/${PROJECT_1}/settings`)
    expect(menuProject()).toBe(projectDetail().name)
  })

  it('keeps next when moving from login to register', async () => {
    await mountApp(fakeApi(), { path: `/login?next=${encodeURIComponent('/accounts/new')}` })

    const registerLink = link(tr.login_register_link)
    expect(registerLink?.getAttribute('href')).toBe(
      `/register?next=${encodeURIComponent('/accounts/new')}`,
    )
  })

  it.each(['//evil.example', 'https://evil.example', '/\\evil', 'javascript:alert(1)', ''])(
    'falls back to / when next is %j',
    async (next) => {
      const api = fakeApi({ 'POST /api/auth/login': ok({ user }) })
      await mountApp(api, { path: `/login?next=${encodeURIComponent(next)}` })

      type(input(tr.email_label), user.email)
      type(input(tr.password_label), 'correct horse battery')
      await submit(form())

      expect(window.location.pathname).toBe('/')
      expect(window.location.search).toBe('')
      expect(window.location.host).toBe('localhost:3000')
    },
  )

  it('returns to login with next when a project answers 401', async () => {
    const api = fakeApi({
      'GET /api/auth/me': ok({ user }),
      [`GET /api/projects/${UNKNOWN_ID}`]: fail(401, 'not_authenticated'),
    })
    await mountApp(api, { path: `/projects/${UNKNOWN_ID}` })

    expect(window.location.pathname).toBe('/login')
    expect(new URLSearchParams(window.location.search).get('next')).toBe(`/projects/${UNKNOWN_ID}`)
    expect(heading()).toBe(tr.login_heading)
  })
})
