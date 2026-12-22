import { describe, expect, it } from 'vitest'
import { messages } from '../messages.ts'
import { PERF } from '../perf.ts'
import {
  PROJECT_1,
  access,
  installedAnswer,
  memberAccess,
  pendingAnswer,
  projectDetail,
} from '../test/fixtures.ts'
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

/** The status beside the project's name: its label and what a screen reader hears before it. */
const status = (): { said: string | undefined; tag: string | undefined } => {
  const place = getContainer().querySelector('h1')?.nextElementSibling
  return {
    said: place?.textContent.trim(),
    tag: place?.querySelector('.tag')?.textContent,
  }
}

describe('project page', () => {
  it('shows the project with its company account, code, time zone and status', async () => {
    await openProject(ok(installedAnswer()))

    expect(heading()).toBe(projectDetail().name)
    expect(detail(tr.company_account_label)).toBe('Örnek Yapı')
    expect(detail(tr.project_code_label)).toBe('DS-01')
    expect(detail(tr.project_timezone_label)).toBe('Europe/Istanbul')
    expect(status()).toEqual({
      said: `${tr.project_status_label} ${tr.project_status_active}`,
      tag: tr.project_status_active,
    })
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
    await held.release(ok(installedAnswer()))

    expect(heading()).toBe(projectDetail().name)
    expect(before()?.getAttribute('href')).toBe('/')
    // One way back, not a second one at the bottom (decision 0015, T2).
    expect(getContainer().querySelectorAll('.back-link a')).toHaveLength(1)
  })

  it('says that there is no code, and the archived status, in English too', async () => {
    const api = fakeApi({
      'GET /api/auth/me': ok({ user: { ...user, locale: 'en' } }),
      [KEY]: ok(installedAnswer({}, { code: null, status: 'archived' })),
    })
    await mountApp(api, { path: `/projects/${PROJECT_1}` })

    expect(detail(en.project_code_label)).toBe(en.not_specified)
    expect(en.not_specified).toBe('Not specified')
    expect(getContainer().querySelector('main')?.textContent).not.toMatch(/[—–]/)
    expect(status().tag).toBe(en.project_status_archived)
    expect(link(en.back_to_projects)?.getAttribute('href')).toBe('/')
  })

  it('tells someone who is not the account owner whose turn it is', async () => {
    await openProject(ok({ ...pendingAnswer(), access: memberAccess }))

    const notice = getContainer().querySelector('.notice')
    expect(notice?.textContent).toContain(tr.project_setup_pending)
    expect(notice?.textContent).toContain(tr.project_setup_waiting)
    expect(notice?.querySelector('button')).toBeNull()
  })

  it('marks a waiting project with one small yellow sign, not a yellow card', async () => {
    await openProject(ok(pendingAnswer()))

    const notice = getContainer().querySelector('.notice')
    expect(notice?.className).toContain('card')
    expect(notice?.querySelectorAll('[class*="pending"]')).toHaveLength(1)
    expect(notice?.querySelector('.icon-tile-pending svg')?.getAttribute('aria-hidden')).toBe(
      'true',
    )
    const heading = notice?.querySelector('h2')
    expect(notice?.getAttribute('aria-labelledby')).toBe(heading?.id)
  })

  it('puts the undo button after the count it uses, in the document as on screen', async () => {
    await openProject(ok(installedAnswer()))

    const footer = getContainer().querySelector('.card-footer')
    expect([...(footer?.children ?? [])].map((element) => element.textContent)).toEqual([
      'Kalan kurulum hakkı: 4',
      tr.revert_open,
    ])
  })

  it('keeps the way back in place when the project cannot be read', async () => {
    await openProject(networkDown)
    const back = link(tr.back_to_projects)
    const retry = button(tr.retry)
    expect(back?.compareDocumentPosition(retry)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(getContainer().querySelectorAll('.back-link a')).toHaveLength(1)
  })

  it('reserves the page while loading', async () => {
    const held = gate()
    const api = fakeApi({ 'GET /api/auth/me': ok({ user }), [KEY]: held.handler })
    await mountApp(api, { path: `/projects/${PROJECT_1}` })

    expect(getContainer().querySelector('[aria-busy="true"]')).not.toBeNull()
    await held.release(ok(installedAnswer()))
    expect(heading()).toBe(projectDetail().name)
  })

  it('says it cannot tell a missing project from one without access on 404', async () => {
    await openProject(fail(404, 'not_found'))

    expect(heading()).toBe(tr.project_label)
    expect(document.title).toBe(`${tr.project_label} – ${tr.app_title}`)
    expect(alertText()).toBe(tr.project_not_found)
    expect(link(tr.back_to_projects)?.getAttribute('href')).toBe('/')
  })

  it('shows other failures with a retry', async () => {
    const api = await openProject(networkDown)

    expect(alertText()).toContain(tr.error_network_error)
    api.routes.set(KEY, ok(installedAnswer()))
    await click(button(tr.retry))
    expect(heading()).toBe(projectDetail().name)
  })

  it('treats an unexpected answer as unknown_error', async () => {
    await openProject(ok({ project: { id: PROJECT_1 }, access }))

    expect(alertText()).toContain(tr.error_unknown_error)
  })

  it('marks qk:project:loaded when the project is on screen', async () => {
    performance.clearMarks(PERF.projectLoaded)
    await openProject(ok(installedAnswer()))

    expect(performance.getEntriesByName(PERF.projectLoaded)).toHaveLength(1)
  })
})
