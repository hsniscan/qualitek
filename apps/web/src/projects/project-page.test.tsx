import { describe, expect, it } from 'vitest'
import { messages } from '../messages.ts'
import { PERF } from '../perf.ts'
import { PROJECT_1, access, projectDetail } from '../test/fixtures.ts'
import {
  alertText,
  button,
  click,
  fail,
  fakeApi,
  gate,
  heading,
  link,
  mountApp,
  networkDown,
  ok,
  setupDom,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'

const tr = messages.tr
const en = messages.en
const getContainer = setupDom()
const KEY = `GET /api/projects/${PROJECT_1}`

async function openProject(answer: Handler): Promise<FakeApi> {
  const api = fakeApi({ 'GET /api/auth/me': ok({ user }), [KEY]: answer })
  await mountApp(api, { path: `/projects/${PROJECT_1}` })
  return api
}

const detail = (term: string): string | undefined =>
  [...getContainer().querySelectorAll('dt')].find((dt) => dt.textContent === term)
    ?.nextElementSibling?.textContent ?? undefined

describe('project page', () => {
  it('shows the project with its company account, code, time zone and status', async () => {
    await openProject(ok({ project: projectDetail(), access }))

    expect(heading()).toBe(projectDetail().name)
    expect(detail(tr.company_account_label)).toBe('Örnek Yapı')
    expect(detail(tr.project_code_label)).toBe('DS-01')
    expect(detail(tr.project_timezone_label)).toBe('Europe/Istanbul')
    expect(detail(tr.project_status_label)).toBe(tr.project_status_active)
    expect(getContainer().textContent).not.toContain(tr.project_setup_pending)
    expect(link(tr.back_to_projects)?.getAttribute('href')).toBe('/')
  })

  it('offers the way back above the heading too, also while loading', async () => {
    const held = gate()
    const api = fakeApi({ 'GET /api/auth/me': ok({ user }), [KEY]: held.handler })
    await mountApp(api, { path: `/projects/${PROJECT_1}` })

    const before = (): HTMLAnchorElement | undefined => {
      const h1 = getContainer().querySelector('h1')
      return [...getContainer().querySelectorAll<HTMLAnchorElement>('.back-link a')].find(
        (a) =>
          h1 === null || (a.compareDocumentPosition(h1) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
      )
    }
    expect(before()?.textContent).toBe(tr.back_to_projects)
    await held.release(ok({ project: projectDetail(), access }))

    expect(heading()).toBe(projectDetail().name)
    expect(before()?.getAttribute('href')).toBe('/')
    expect(getContainer().querySelectorAll('.back-link a')).toHaveLength(2)
  })

  it('shows a dash when there is no code and the archived status, in English too', async () => {
    const api = fakeApi({
      'GET /api/auth/me': ok({ user: { ...user, locale: 'en' } }),
      [KEY]: ok({ project: projectDetail({ code: null, status: 'archived' }), access }),
    })
    await mountApp(api, { path: `/projects/${PROJECT_1}` })

    expect(detail(en.project_code_label)).toContain(en.code_missing)
    expect(detail(en.project_status_label)).toBe(en.project_status_archived)
    expect(link(en.back_to_projects)?.getAttribute('href')).toBe('/')
  })

  it('shows the setup-pending notice without any action', async () => {
    await openProject(ok({ project: projectDetail({ setupPending: true }), access }))

    const notice = getContainer().querySelector('.notice')
    expect(notice?.textContent).toContain(tr.project_setup_pending)
    expect(notice?.textContent).toContain(tr.project_setup_pending_help)
    expect(notice?.querySelector('button')).toBeNull()
  })

  it('reserves the page while loading', async () => {
    const held = gate()
    const api = fakeApi({ 'GET /api/auth/me': ok({ user }), [KEY]: held.handler })
    await mountApp(api, { path: `/projects/${PROJECT_1}` })

    expect(getContainer().querySelector('[aria-busy="true"]')).not.toBeNull()
    await held.release(ok({ project: projectDetail(), access }))
    expect(heading()).toBe(projectDetail().name)
  })

  it('says it cannot tell a missing project from one without access on 404', async () => {
    await openProject(fail(404, 'not_found'))

    expect(heading()).toBe(tr.project_not_found)
    expect(link(tr.back_to_projects)?.getAttribute('href')).toBe('/')
  })

  it('shows other failures with a retry', async () => {
    const api = await openProject(networkDown)

    expect(alertText()).toContain(tr.error_network_error)
    api.routes.set(KEY, ok({ project: projectDetail(), access }))
    await click(button(tr.retry))
    expect(heading()).toBe(projectDetail().name)
  })

  it('treats an unexpected answer as unknown_error', async () => {
    await openProject(ok({ project: { id: PROJECT_1 }, access }))

    expect(alertText()).toContain(tr.error_unknown_error)
  })

  it('marks qk:project:loaded when the project is on screen', async () => {
    performance.clearMarks(PERF.projectLoaded)
    await openProject(ok({ project: projectDetail(), access }))

    expect(performance.getEntriesByName(PERF.projectLoaded)).toHaveLength(1)
  })
})
