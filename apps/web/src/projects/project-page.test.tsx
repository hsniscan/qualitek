import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { messages, type Locale } from '../messages.ts'
import { PERF } from '../perf.ts'
import { projectPath, projectSettingsPath } from '../routing/routing.ts'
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
  flush,
  gate,
  heading,
  link,
  menuProject,
  mountApp,
  networkDown,
  ok,
  setupDom,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'

// The two pages about the project itself: its settings, and the page a project without packages
// opens with (decision 0017, section 2).

const tr = messages.tr
const en = messages.en
const getContainer = setupDom()
const KEY = `GET /api/projects/${PROJECT_1}`
const SETTINGS = projectSettingsPath(PROJECT_1)

async function openProject(
  answer: Handler,
  { path, locale = 'tr' }: { readonly path?: string; readonly locale?: Locale } = {},
): Promise<FakeApi> {
  const api = fakeApi({ 'GET /api/auth/me': ok({ user: { ...user, locale } }), [KEY]: answer })
  await mountApp(api, { path: path ?? projectPath(PROJECT_1) })
  return api
}

const text = (): string => getContainer().textContent
const detail = (term: string): string | undefined =>
  [...getContainer().querySelectorAll('dt')].find((dt) => dt.textContent === term)
    ?.nextElementSibling?.textContent ?? undefined

describe('project settings', () => {
  it('show the project with its company account, code, time zone and status', async () => {
    await openProject(ok(installedAnswer()), { path: SETTINGS })

    expect(heading()).toBe(tr.settings_heading)
    expect(document.title).toBe(`${tr.settings_heading} – ${tr.app_title}`)
    expect(detail(tr.project_name_label)).toBe(projectDetail().name)
    expect(detail(tr.company_account_label)).toBe('Örnek Yapı')
    expect(detail(tr.project_code_label)).toBe('DS-01')
    expect(detail(tr.project_timezone_label)).toBe('Europe/Istanbul')
    expect(detail(tr.project_status_label)).toBe(tr.project_status_active)
    expect(text()).not.toContain(tr.project_setup_pending)
    // Nobody was brought here by an installation.
    expect(text()).not.toContain(tr.settings_installed)
  })

  it('say that there is no code, and the archived status, in English too', async () => {
    await openProject(ok(installedAnswer({}, { code: null, status: 'archived' })), {
      path: SETTINGS,
      locale: 'en',
    })

    expect(detail(en.project_code_label)).toBe(en.not_specified)
    expect(en.not_specified).toBe('Not specified')
    expect(getContainer().querySelector('main')?.textContent).not.toMatch(/[—–]/)
    expect(detail(en.project_status_label)).toBe(en.project_status_archived)
  })

  it('put the undo button after the count it uses, in the document as on screen', async () => {
    await openProject(ok(installedAnswer()), { path: SETTINGS })

    const footer = getContainer().querySelector('.card-footer')
    expect([...(footer?.children ?? [])].map((element) => element.textContent)).toEqual([
      'Kalan kurulum hakkı: 4',
      tr.revert_open,
    ])
  })

  it.each([
    ['its owner to the packages', pendingAnswer(), true],
    ['nobody else', { ...pendingAnswer(), access: memberAccess }, false],
  ])('stay open without packages, and lead %s', async (_who, answer, leads) => {
    const api = await openProject(ok(answer), { path: SETTINGS })

    expect(window.location.pathname).toBe(SETTINGS)
    expect(detail(tr.company_account_label)).toBe('Örnek Yapı')
    expect(link(tr.install_submit)?.getAttribute('href')).toBe(
      leads ? projectPath(PROJECT_1) : undefined,
    )
    expect(text().includes(tr.project_setup_waiting)).toBe(!leads)
    // The packages are chosen in one place.
    expect(api.calledWith('GET /api/packages')).toHaveLength(0)
  })
})

describe('a project without packages', () => {
  it('is named, with its status, over the packages', async () => {
    await openProject(ok(pendingAnswer()))

    expect(heading()).toBe(projectDetail().name)
    expect(window.location.pathname).toBe(projectPath(PROJECT_1))
    const place = getContainer().querySelector('h1')?.nextElementSibling
    expect(place?.textContent.trim()).toBe(`${tr.project_status_label} ${tr.project_status_active}`)
    expect(place?.querySelector('.tag')?.textContent).toBe(tr.project_status_active)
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
    const title = notice?.querySelector('h2')
    expect(notice?.getAttribute('aria-labelledby')).toBe(title?.id)
  })

  it.each(['m/tiles', 'm/tiles/tile_board', 'roles'])(
    'leads from /%s to where the packages are chosen',
    async (rest) => {
      const api = await openProject(ok(pendingAnswer()), {
        path: `${projectPath(PROJECT_1)}/${rest}`,
      })
      expect(window.location.pathname).toBe(projectPath(PROJECT_1))
      expect(heading()).toBe(projectDetail().name)
      expect(api.calledWith(KEY).length).toBeGreaterThan(0)
    },
  )
})

describe('while the project is read, and when it cannot be', () => {
  it('reserves the page, and keeps the ways out in the menu', async () => {
    const held = gate()
    await openProject(held.handler)

    expect(getContainer().querySelector('main [aria-busy="true"]')).not.toBeNull()
    expect(getContainer().querySelector('nav [aria-busy="true"]')).not.toBeNull()
    for (const name of [tr.app_title, tr.menu_all_projects]) {
      expect(link(name)?.getAttribute('href'), name).toBe('/')
    }
    expect(button(tr.sign_out)).toBeTruthy()
    // What the person may open is not known yet.
    expect(link(tr.settings_heading)).toBeUndefined()

    await held.release(ok(installedAnswer()))
    expect(menuProject()).toBe(projectDetail().name)
    expect(link(tr.settings_heading)).toBeDefined()
  })

  it('says it cannot tell a missing project from one without access on 404', async () => {
    await openProject(fail(404, 'not_found'))

    expect(heading()).toBe(tr.project_label)
    expect(document.title).toBe(`${tr.project_label} – ${tr.app_title}`)
    expect(alertText()).toBe(tr.project_not_found)
    expect(link(tr.back_to_projects)?.getAttribute('href')).toBe('/')
    expect(getContainer().querySelector('nav')).toBeNull()
  })

  it.each([projectPath(PROJECT_1), SETTINGS, `${projectPath(PROJECT_1)}/m/tiles`])(
    'shows other failures with a retry, inside the shell, at %s',
    async (path) => {
      const api = await openProject(networkDown, { path })

      expect(alertText()).toContain(tr.error_network_error)
      expect(link(tr.menu_all_projects)?.getAttribute('href')).toBe('/')
      expect(getContainer().querySelector('nav [aria-busy="true"]')).toBeNull()
      api.routes.set(KEY, ok(installedAnswer()))
      await click(button(tr.retry))
      expect(menuProject()).toBe(projectDetail().name)
      expect(alertText()).toBe('')
    },
  )

  it('leads the focus on to the page that comes after a retry, also when that fails first', async () => {
    const api = await openProject(networkDown, { path: SETTINGS })
    const retry = async (): Promise<void> => {
      button(tr.retry).focus()
      await click(button(tr.retry))
    }
    await retry()
    expect(document.activeElement).toBe(getContainer().querySelector('h1'))
    expect(heading()).toBe(tr.project_label)
    api.routes.set(KEY, ok(installedAnswer()))
    await retry()
    expect(heading()).toBe(tr.settings_heading)
    expect(document.activeElement).toBe(getContainer().querySelector('h1'))
  })

  it.each(['m/tiles', 'people', 'roles', 'settings'])(
    'is called the same in the tab and on the page at /%s',
    async (rest) => {
      const held = gate()
      const api = await openProject(held.handler, { path: `${projectPath(PROJECT_1)}/${rest}` })
      // Before it is read nobody knows whether the section is there.
      expect(document.title).not.toContain(tr.module_label)
      await held.release(networkDown)
      expect(heading()).toBe(tr.project_label)
      expect(document.title).toBe(`${tr.project_label} – ${tr.app_title}`)
      api.routes.set(KEY, ok(installedAnswer()))
      await click(button(tr.retry))
      expect(document.title).toBe(`${heading()} – ${tr.app_title}`)
      expect(heading()).not.toBe(tr.project_label)
    },
  )

  it('treats an unexpected answer as unknown_error', async () => {
    await openProject(ok({ project: { id: PROJECT_1 }, access }))

    expect(alertText()).toContain(tr.error_unknown_error)
  })

  it('marks qk:project:loaded once, when the project is on screen', async () => {
    performance.clearMarks(PERF.projectLoaded)
    await openProject(ok(installedAnswer()))
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await flush()

    expect(performance.getEntriesByName(PERF.projectLoaded)).toHaveLength(1)
  })
})
