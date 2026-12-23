import { describe, expect, it } from 'vitest'
import { messages } from '../messages.ts'
import { PERF } from '../perf.ts'
import {
  ACCOUNT_A,
  ACCOUNT_B,
  PROJECT_1,
  PROJECT_2,
  account,
  projectSummary,
} from '../test/fixtures.ts'
import {
  alertText,
  button,
  click,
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
const getContainer = setupDom()

const mountHome = (projects: Handler): { api: FakeApi; mounted: Promise<void> } => {
  const api = fakeApi({ 'GET /api/auth/me': ok({ user }), 'GET /api/projects': projects })
  return { api, mounted: mountApp(api, { path: '/' }) }
}

const sections = (): HTMLElement[] => [
  ...getContainer().querySelectorAll<HTMLElement>('section[data-account]'),
]

describe('home page: Projelerim', () => {
  it('reserves the list while loading and marks it busy', async () => {
    const held = gate()
    const { mounted } = mountHome(held.handler)
    await mounted

    expect(heading()).toBe(tr.projects_heading)
    const busy = getContainer().querySelector('.list-placeholder[aria-busy="true"]')
    expect(busy).not.toBeNull()
    expect(busy?.textContent).toContain(tr.loading)

    await held.release(ok({ accounts: [] }))
    expect(getContainer().querySelector('.list-placeholder')).toBeNull()
  })

  it('explains the empty state and offers to create a company account', async () => {
    const { mounted } = mountHome(ok({ accounts: [] }))
    await mounted

    expect(getContainer().textContent).toContain(tr.accounts_empty_title)
    expect(getContainer().textContent).toContain(tr.accounts_empty_text)
    const create = link(tr.account_create)
    expect(create?.getAttribute('href')).toBe('/accounts/new')
    expect(create?.className).toContain('button-primary')
  })

  it('shows "Yeni proje" to the owner of an account without projects', async () => {
    const { mounted } = mountHome(ok({ accounts: [account()] }))
    await mounted

    expect(getContainer().textContent).toContain(tr.account_projects_empty)
    expect(link(tr.project_new)?.getAttribute('href')).toBe(`/accounts/${ACCOUNT_A}/projects/new`)
    expect(getContainer().textContent).toContain(tr.account_role_owner)
  })

  it('does not show "Yeni proje" to a member', async () => {
    const { mounted } = mountHome(
      ok({ accounts: [account({ role: 'member', canCreateProject: false })] }),
    )
    await mounted

    expect(link(tr.project_new)).toBeUndefined()
    expect(getContainer().textContent).toContain(tr.account_role_member)
  })

  it('lists several accounts in the given order with role, status and project labels', async () => {
    const { mounted } = mountHome(
      ok({
        accounts: [
          account({
            id: ACCOUNT_B,
            name: 'Zeta İnşaat',
            role: 'project_manager',
            canCreateProject: false,
            projects: [
              projectSummary({ id: PROJECT_1, name: 'Kuzey', code: null, setupPending: true }),
              projectSummary({ id: PROJECT_2, name: 'Güney', status: 'archived' }),
            ],
          }),
          account({ name: 'Alfa Yapı', status: 'suspended', role: null, canCreateProject: false }),
          account({
            id: '33333333-3333-4333-8333-333333333333',
            name: 'Beta',
            status: 'closed',
            role: 'owner',
            canCreateProject: false,
          }),
        ],
      }),
    )
    await mounted

    const [zeta, alfa, beta] = sections()
    expect(sections().map((s) => s.querySelector('h2')?.textContent)).toEqual([
      'Zeta İnşaat',
      'Alfa Yapı',
      'Beta',
    ])
    expect(zeta?.textContent).toContain(tr.account_role_project_manager)
    const rows = [...(zeta?.querySelectorAll('li') ?? [])]
    expect(rows.map((row) => row.querySelector('a')?.textContent)).toEqual(['Kuzey', 'Güney'])
    expect(rows[0]?.textContent).toContain(tr.project_setup_pending)
    // No code: nothing is written in its place, no dash either (decision 0015, section 5).
    expect(rows[0]?.querySelector('.project-code')).toBeNull()
    expect(rows[0]?.textContent).not.toMatch(/[—–]|Belirtilmemiş/)
    expect(rows[0]?.textContent).not.toContain(tr.project_status_archived)
    expect(rows[1]?.textContent).toContain(tr.project_status_archived)
    expect(rows[1]?.textContent).toContain('DS-01')
    expect(alfa?.textContent).toContain(tr.account_status_suspended)
    expect(alfa?.textContent).toContain(tr.account_inactive)
    expect(alfa?.textContent).not.toContain(tr.account_role_owner)
    expect(beta?.textContent).toContain(tr.account_status_closed)
    expect(link(tr.project_new)).toBeUndefined()
    // A second way to create an account stays beside the page's heading.
    expect(link(tr.account_create)?.className).toContain('button-secondary')
    expect(link(tr.account_create)?.closest('.page-header')?.querySelector('h1')).not.toBeNull()
  })

  it('has one link in a row, the project name, and says the rest as text', async () => {
    const { mounted } = mountHome(
      ok({ accounts: [account({ projects: [projectSummary({ timezone: 'Asia/Baku' })] })] }),
    )
    await mounted

    const row = getContainer().querySelector('li.project-row')
    const links = [...(row?.querySelectorAll('a, button, [tabindex], [role]') ?? [])]
    expect(links.map((element) => element.textContent)).toEqual([projectSummary().name])
    expect(links[0]?.getAttribute('href')).toBe(`/projects/${PROJECT_1}`)
    expect(row?.textContent.replace(/\s+/g, ' ')).toBe(
      `${projectSummary().name} DS-01 Asia/Baku ${tr.project_status_active}`,
    )
    expect(row?.querySelector('[aria-hidden="true"]:not(svg)')).toBeNull()
  })

  it.each([
    [{}, ['Etkin']],
    [{ setupPending: true }, ['Kurulum bekliyor']],
    [{ status: 'archived' }, ['Arşivlendi']],
    [{ status: 'archived', setupPending: true }, ['Arşivlendi', 'Kurulum bekliyor']],
  ] as const)('labels a project with %j as %j', async (overrides, labels) => {
    const { mounted } = mountHome(
      ok({ accounts: [account({ projects: [projectSummary(overrides)] })] }),
    )
    await mounted
    const tags = [...getContainer().querySelectorAll('.project-tags .tag')]
    expect(tags.map((tag) => tag.textContent)).toEqual(labels)
  })

  it('has one main button: the first account where a project can be opened', async () => {
    const { mounted } = mountHome(
      ok({
        accounts: [
          account({ id: PROJECT_1, status: 'suspended', canCreateProject: false }),
          account({ id: ACCOUNT_A }),
          account({ id: ACCOUNT_B }),
        ],
      }),
    )
    await mounted

    const buttons = [...getContainer().querySelectorAll('main a[class*="button-"]')]
    expect(
      buttons.map((element) => [
        element.getAttribute('href'),
        element.className.includes('button-primary'),
      ]),
    ).toEqual([
      ['/accounts/new', false],
      [`/accounts/${PROJECT_1}/people`, false],
      [`/accounts/${ACCOUNT_A}/people`, false],
      [`/accounts/${ACCOUNT_A}/projects/new`, true],
      [`/accounts/${ACCOUNT_B}/people`, false],
      [`/accounts/${ACCOUNT_B}/projects/new`, false],
    ])
  })

  it('does not offer a second account button before the list is there, or beside the first', async () => {
    const held = gate()
    const { mounted } = mountHome(held.handler)
    await mounted
    expect(link(tr.account_create)).toBeUndefined()
    await held.release(ok({ accounts: [] }))
    const offers = [...getContainer().querySelectorAll('a[href="/accounts/new"]')]
    expect(offers).toHaveLength(1)
  })

  const offers = (): number =>
    getContainer().querySelectorAll('a[href="/accounts/new"], button[type="submit"]').length

  it('says why there is no second account in the place of the button', async () => {
    const accounts = [account(), account({ id: ACCOUNT_B, role: 'member' })]
    const { mounted } = mountHome(ok({ canCreateAccount: false, accounts }))
    await mounted

    expect(offers()).toBe(0)
    const note = getContainer().querySelector('.account-limit')
    // Everybody with an account sees it on every visit: one sentence, the rest is on the form's page.
    expect(note?.textContent).toBe(tr.account_limit_note)
    expect(getContainer().textContent).not.toContain(tr.account_limit_reached)
    // The rest of the page is as it was.
    expect(sections()).toHaveLength(2)
    expect(link(tr.project_new)?.className).toContain('button-primary')
  })

  it('tells somebody taken out of the account they created, with nothing to see, that it counts', async () => {
    const { mounted } = mountHome(ok({ canCreateAccount: false, accounts: [] }))
    await mounted

    expect(offers()).toBe(0)
    const text = getContainer().textContent
    expect(text).toContain(tr.account_limit_title)
    expect(text).toContain(tr.account_limit_reached)
    expect(text).not.toContain(tr.accounts_empty_text)
  })

  it.each(['owner', 'project_manager', 'member', null] as const)(
    'says it to who was taken out of theirs and is in the account of somebody else as %s',
    async (role) => {
      const accounts = [account({ role, canCreateProject: false })]
      const { mounted } = mountHome(ok({ canCreateAccount: false, accounts }))
      await mounted

      expect(offers()).toBe(0)
      expect(sections()).toHaveLength(1)
      const note = getContainer().querySelector('.account-limit')
      expect(note?.textContent).toBe(tr.account_limit_note)
    },
  )

  it.each([
    ['yes', { canCreateAccount: true }],
    ['nothing, as an older server does', {}],
  ])('offers the button when the server says %s', async (_what, said) => {
    const { mounted } = mountHome(ok({ ...said, accounts: [account()] }))
    await mounted

    expect(offers()).toBe(1)
    expect(getContainer().textContent).not.toContain(tr.account_limit_note)
  })

  it('keeps long names readable with a title attribute', async () => {
    const longName = 'Ç'.repeat(120)
    const { mounted } = mountHome(
      ok({ accounts: [account({ projects: [projectSummary({ name: longName })] })] }),
    )
    await mounted

    expect(link(longName)?.getAttribute('title')).toBe(longName)
  })

  it('shows an error with a retry button that loads the list again', async () => {
    const { api, mounted } = mountHome(networkDown)
    await mounted

    expect(alertText()).toContain(tr.error_network_error)
    api.routes.set('GET /api/projects', ok({ accounts: [account()] }))
    await click(button(tr.retry))

    expect(alertText()).toBe('')
    expect(sections()).toHaveLength(1)
    expect(api.calledWith('GET /api/projects')).toHaveLength(2)
  })

  it('keeps the system status at the bottom behind a disclosure', async () => {
    const { mounted } = mountHome(ok({ accounts: [account()] }))
    await mounted

    const details = getContainer().querySelector('details.system-details')
    expect(details?.querySelector('summary')?.textContent).toBe(tr.health_heading)
    expect(details?.querySelector('[data-service="database"]')).not.toBeNull()
    expect(getContainer().querySelector('main')?.lastElementChild).toBe(details)
  })

  it('does not load the list again when coming back home', async () => {
    const { api, mounted } = mountHome(
      ok({ accounts: [account({ projects: [projectSummary()] })] }),
    )
    await mounted
    const projectLink = link(projectSummary().name)
    if (projectLink === undefined) throw new Error('no link')
    await click(projectLink)
    const back = link(tr.back_to_projects)
    if (back === undefined) throw new Error('no back link')
    await click(back)

    expect(heading()).toBe(tr.projects_heading)
    expect(api.calledWith('GET /api/projects')).toHaveLength(1)
  })

  it('marks qk:projects:loaded when the list is on screen', async () => {
    performance.clearMarks(PERF.projectsLoaded)
    const { mounted } = mountHome(ok({ accounts: [account()] }))
    await mounted

    expect(performance.getEntriesByName(PERF.projectsLoaded)).toHaveLength(1)
  })

  // Far above the caps (1 account and 10 projects a user can create): the list also holds what
  // other firms share with them. The limit only catches a list that grows out of hand: jsdom on a
  // busy machine takes 2 to 4 s, a browser about 0.3 s (decision 0009 is measured there).
  it('renders 20 accounts × 200 projects quickly', async () => {
    const accounts = Array.from({ length: 20 }, (_, a) =>
      account({
        id: `${String(a).padStart(8, '0')}-0000-4000-8000-000000000000`,
        name: `Hesap ${String(a)}`,
        projects: Array.from({ length: 200 }, (_unused, p) =>
          projectSummary({
            id: `${String(a).padStart(8, '0')}-0000-4000-8000-${String(p).padStart(12, '0')}`,
            name: `Proje ${String(a)}-${String(p)}`,
            setupPending: p % 2 === 0,
          }),
        ),
      }),
    )
    const held = gate()
    const { mounted } = mountHome(held.handler)
    await mounted

    const started = performance.now()
    await held.release(ok({ accounts }))
    const elapsed = performance.now() - started

    expect(getContainer().querySelectorAll('li.project-row')).toHaveLength(4000)
    process.stdout.write(`[perf] 20 × 200 list rendered in ${elapsed.toFixed(0)} ms (jsdom)\n`)
    expect(elapsed).toBeLessThan(15_000)
  }, 20_000)
})
