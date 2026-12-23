import { describe, expect, it } from 'vitest'
import { messages, type Locale } from '../messages.ts'
import { PERF } from '../perf.ts'
import {
  ACCOUNT_A,
  ACCOUNT_B,
  PROJECT_1,
  PROJECT_2,
  account,
  installedAnswer,
  projectSummary,
  type AccountFixture,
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
import { openArchived, rowsOf, section } from './test-support.ts'

const tr = messages.tr
const getContainer = setupDom()

const list = (accounts: readonly AccountFixture[], canCreateAccount = true): Handler =>
  ok({ canCreateAccount, accounts })

async function openHome(projects: Handler, locale: Locale = 'tr'): Promise<FakeApi> {
  const me = ok({ user: { ...user, locale } })
  const api = fakeApi({ 'GET /api/auth/me': me, 'GET /api/projects': projects })
  await mountApp(api, { path: '/' })
  return api
}

const text = (): string => getContainer().textContent
const headings = (): readonly string[] =>
  [...getContainer().querySelectorAll('h1, h2, h3, h4')].map(
    ({ tagName, textContent }) => `${tagName.toLowerCase()} ${textContent}`,
  )
const accountCards = (): readonly HTMLElement[] => [
  ...getContainer().querySelectorAll<HTMLElement>('section[data-account]'),
]

const mine = account({ name: 'Örnek Montaj', projects: [projectSummary({ name: 'Kuzey' })] })
const theirs = account({
  id: ACCOUNT_B,
  name: 'Deneme Endüstri',
  role: null,
  canCreateProject: false,
  projects: [projectSummary({ id: PROJECT_2, name: 'Güney', code: 'GN-02' })],
})

describe('Projelerim: the list', () => {
  it('reserves the list while loading and marks it busy', async () => {
    const held = gate()
    await openHome(held.handler)

    expect(heading()).toBe(tr.projects_heading)
    const busy = getContainer().querySelector('.list-placeholder[aria-busy="true"]')
    expect(busy?.textContent).toContain(tr.loading)

    await held.release(list([]))
    expect(getContainer().querySelector('.list-placeholder')).toBeNull()
  })

  it.each(['tr', 'en'] as const)('has two parts, own projects first, in %s', async (locale) => {
    // The server's order is by name: somebody else's account comes first.
    await openHome(list([theirs, mine]), locale)
    const words = messages[locale]

    expect(headings()).toEqual([
      `h1 ${words.projects_heading}`,
      `h2 ${words.selection_own_heading}`,
      'h3 Örnek Montaj',
      `h2 ${words.selection_shared_heading}`,
    ])
    const own = section(words.selection_own_heading)
    expect(own.contains(section('Örnek Montaj'))).toBe(true)
    expect(section('Örnek Montaj').textContent).toContain(words.account_role_owner)
    expect(rowsOf(own)).toEqual([`Kuzey DS-01 ${words.project_status_active}`])
    // Somebody else's project says who opened it, not its code.
    expect(rowsOf(section(words.selection_shared_heading))).toEqual([
      `Güney Deneme Endüstri ${words.project_status_active}`,
    ])
  })

  it('shows only the invited part to somebody without an account of their own', async () => {
    await openHome(list([theirs]))

    expect(headings()).toEqual(['h1 Projelerim', 'h2 Davet edildiğim projeler'])
    expect(link(tr.project_new)).toBeUndefined()
    expect(link(tr.company_account_label)).toBeUndefined()
  })

  it.each(['project_manager', 'member', null] as const)(
    'counts an account with the role %s to the ones somebody was invited to',
    async (role) => {
      await openHome(list([{ ...theirs, role }]))
      expect(rowsOf(section(tr.selection_shared_heading))).toHaveLength(1)
      expect(accountCards()).toEqual([])
    },
  )

  it('shows only the own part to somebody nobody invited', async () => {
    await openHome(list([mine]))
    expect(headings()).toEqual(['h1 Projelerim', 'h2 Firmamın projeleri', 'h3 Örnek Montaj'])
  })

  it('leads from an own account to its page and to a new project', async () => {
    await openHome(list([account()]))

    expect(text()).toContain(tr.account_projects_empty)
    expect(link(tr.company_account_label)?.getAttribute('href')).toBe(`/accounts/${ACCOUNT_A}`)
    const create = link(tr.project_new)
    expect(create?.getAttribute('href')).toBe(`/accounts/${ACCOUNT_A}/projects/new`)
    expect(create?.className).toContain('button-primary')
  })

  it('gives every own account a card, and one of them the main button', async () => {
    await openHome(
      list([
        account({ id: PROJECT_1, name: 'Alfa', status: 'suspended', canCreateProject: false }),
        account({ id: ACCOUNT_A, name: 'Beta' }),
        account({ id: ACCOUNT_B, name: 'Zeta' }),
      ]),
    )

    const own = section(tr.selection_own_heading)
    expect(accountCards().map((card) => card.querySelector('h3')?.textContent)).toEqual([
      'Alfa',
      'Beta',
      'Zeta',
    ])
    expect(accountCards().every((card) => own.contains(card))).toBe(true)
    const buttons = [...getContainer().querySelectorAll('main a[class*="button-"]')]
    expect(
      buttons.map((one) => [one.getAttribute('href'), one.className.includes('button-primary')]),
    ).toEqual([
      [`/accounts/${PROJECT_1}`, false],
      [`/accounts/${ACCOUNT_A}`, false],
      [`/accounts/${ACCOUNT_A}/projects/new`, true],
      [`/accounts/${ACCOUNT_B}`, false],
      [`/accounts/${ACCOUNT_B}/projects/new`, false],
    ])
  })

  it.each([
    ['suspended', tr.account_status_suspended],
    ['closed', tr.account_status_closed],
  ] as const)('says that an own %s account shows no projects', async (status, label) => {
    await openHome(list([{ ...mine, status, canCreateProject: false }]))
    const own = section('Örnek Montaj')
    expect(own.textContent).toContain(label)
    expect(own.textContent).toContain(tr.account_inactive)
    expect(rowsOf(own)).toEqual([])
    // The people of the account can still be reached through its page.
    expect(link(tr.company_account_label)).toBeDefined()
  })

  // Today the server leaves such an account out for everybody but its owner.
  it('has no invited part without a project to open in it', async () => {
    const closed = { ...theirs, status: 'suspended', role: 'member' } as const
    await openHome(list([mine, closed]))
    expect(headings()).toEqual(['h1 Projelerim', 'h2 Firmamın projeleri', 'h3 Örnek Montaj'])
  })
})

describe('Projelerim: a row', () => {
  it('has one link, the project name, and says the rest as text', async () => {
    await openHome(list([mine]))

    const row = getContainer().querySelector('li.project-row')
    const links = [...(row?.querySelectorAll('a, button, [tabindex], [role]') ?? [])]
    expect(links.map((element) => element.textContent)).toEqual(['Kuzey'])
    expect(links[0]?.getAttribute('href')).toBe(`/projects/${PROJECT_1}`)
    expect(row?.querySelector('[aria-hidden="true"]:not(svg)')).toBeNull()
    // The time zone is no help in choosing (decision 0017, section 3).
    expect(row?.textContent).not.toContain('Europe/Istanbul')
  })

  it('writes nothing in the place of a missing code', async () => {
    await openHome(list([account({ projects: [projectSummary({ name: 'Kuzey', code: null })] })]))
    expect(rowsOf(getContainer())).toEqual(['Kuzey Etkin'])
    expect(getContainer().querySelector('.project-detail')).toBeNull()
  })

  it('keeps long names whole, and readable with a title attribute', async () => {
    const long = 'Ç'.repeat(120)
    const project = projectSummary({ name: long })
    await openHome(
      list([account({ name: long, projects: [project] }), { ...theirs, name: `${long}!` }]),
    )
    expect(link(long)?.getAttribute('title')).toBe(long)
    expect(section(long).querySelector('h3')?.textContent).toBe(long)
    expect(rowsOf(section(tr.selection_shared_heading))[0]).toContain(`${long}!`)
  })

  it.each([
    [{}, ['Etkin']],
    [{ setupPending: true }, ['Kurulum bekliyor']],
    [{ status: 'archived' }, ['Arşivlendi']],
    [{ status: 'archived', setupPending: true }, ['Arşivlendi', 'Kurulum bekliyor']],
  ] as const)('labels a project with %j as %j', async (overrides, labels) => {
    await openHome(list([account({ projects: [projectSummary(overrides)] })]))
    if ('status' in overrides) openArchived(getContainer(), 1)
    const tags = [...getContainer().querySelectorAll('.project-tags .tag')]
    expect(tags.map((tag) => tag.textContent)).toEqual(labels)
  })
})

describe('Projelerim: archived projects', () => {
  const archived = (id: string, name: string): ReturnType<typeof projectSummary> =>
    projectSummary({ id, name, status: 'archived' })

  it('stand closed at the end of their card, own and invited, one heading below it', async () => {
    const old = archived(PROJECT_1, 'Eski')
    await openHome(
      list([
        account({ name: 'Örnek Montaj', projects: [old, projectSummary({ id: PROJECT_2 })] }),
        { ...theirs, projects: [archived(ACCOUNT_A, 'Bitmiş'), ...theirs.projects] },
      ]),
    )
    for (const [name, project, level] of [
      ['Örnek Montaj', 'Eski', 'H4'],
      [tr.selection_shared_heading, 'Bitmiş', 'H3'],
    ] as const) {
      const card = section(name)
      expect(rowsOf(card)).toHaveLength(1)
      expect(card.textContent).not.toContain(project)
      expect(openArchived(card, 1).tagName).toBe(level)
      expect(rowsOf(card)).toHaveLength(2)
      // Open to look at: a link like every other.
      expect(link(project)?.getAttribute('href')).toMatch(/^\/projects\//)
      expect(rowsOf(card).at(-1)).toContain(tr.project_status_archived)
    }
  })

  it('are not called "no projects" where there are no others', async () => {
    const only = [archived(PROJECT_1, 'Eski')]
    await openHome(list([account({ projects: only }), { ...theirs, projects: only }]))
    expect(text()).not.toContain(tr.account_projects_empty)
    expect(getContainer().querySelectorAll('details.collapsed')).toHaveLength(2)
  })
})

describe('Projelerim: an account of one’s own', () => {
  const form = 'a[href="/accounts/new"]'
  const waysToForm = (): readonly string[] =>
    [...getContainer().querySelectorAll(form)].map(({ textContent }) => textContent.trim())

  it('is offered in words to somebody without anything', async () => {
    await openHome(list([]))
    expect(text()).toContain(tr.accounts_empty_title)
    expect(text()).toContain(tr.accounts_empty_text)
    expect(waysToForm()).toEqual([tr.account_create])
    expect(getContainer().querySelector(form)?.className).toContain('button-primary')
    // The two ways of the first visit come with their own job (decision 0017, part 2-5).
    expect(headings()).toEqual(['h1 Projelerim', `h2 ${tr.accounts_empty_title}`])
  })

  // Whose host's account is suspended has nothing in the list (decision 0017, "2-3 notları"): they
  // must not spend the one account they may open on it.
  it.each([
    ['nothing', []],
    ['an account without a project for them', [{ ...theirs, role: 'member', projects: [] }]],
  ] as const)('is not urged on somebody invited, who sees %s', async (_what, accounts) => {
    for (const locale of ['tr', 'en'] as const) {
      await openHome(list(accounts), locale)
      const words = messages[locale]
      const said = text()
      expect(said).toContain(words.selection_empty_invited)
      // Read before the button is reached.
      expect(said.indexOf(words.selection_empty_invited)).toBeLessThan(
        said.lastIndexOf(words.account_create),
      )
    }
  })

  it('is offered under the list, not beside the heading, to somebody who may open one', async () => {
    await openHome(list([theirs]))
    expect(waysToForm()).toEqual(['Kendi şirketiniz için firma hesabı açın'])
    const offer = getContainer().querySelector(form)
    const shared = section(tr.selection_shared_heading)
    expect(shared.compareDocumentPosition(offer as Node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(text()).not.toContain(tr.account_limit_note)
  })

  it.each(['owner', 'project_manager', 'member', null] as const)(
    'cannot be opened a second time: a sentence and the way to the rest, for the role %s',
    async (role) => {
      await openHome(list([{ ...theirs, role }], false))
      const note = getContainer().querySelector('.page-note')
      expect(note?.textContent).toBe(`${tr.account_limit_note} ${tr.selection_limit_details}`)
      expect(waysToForm()).toEqual([tr.selection_limit_details])
      expect(text()).not.toContain(tr.account_limit_reached)

      const details = link(tr.selection_limit_details)
      if (details === undefined) throw new Error('no way to the details')
      await click(details)
      expect(text()).toContain(tr.account_limit_reached)
      expect(getContainer().querySelector('form')).toBeNull()
    },
  )

  it('says at length why there is none to somebody with nothing to see', async () => {
    await openHome(list([], false))
    expect(waysToForm()).toEqual([])
    expect(text()).toContain(tr.account_limit_title)
    expect(text()).toContain(tr.account_limit_reached)
    expect(text()).toContain(tr.selection_empty_invited)
    expect(text()).not.toContain(tr.accounts_empty_text)
  })
})

describe('Projelerim: around the list', () => {
  it('shows an error with a retry button that loads the list again', async () => {
    const api = await openHome(networkDown)

    expect(alertText()).toContain(tr.error_network_error)
    api.routes.set('GET /api/projects', list([mine]))
    await click(button(tr.retry))

    expect(alertText()).toBe('')
    expect(accountCards()).toHaveLength(1)
    // The button is gone; the focus has not gone with it.
    expect(document.activeElement).toBe(getContainer().querySelector('h1'))
    expect(api.calledWith('GET /api/projects')).toHaveLength(2)
  })

  it('keeps the system status at the bottom behind a disclosure', async () => {
    await openHome(list([mine, theirs]))

    const details = getContainer().querySelector('details.system-details')
    expect(details?.querySelector('summary')?.textContent).toBe(tr.health_heading)
    expect(details?.querySelector('[data-service="database"]')).not.toBeNull()
    expect(getContainer().querySelector('.selection-page')?.lastElementChild).toBe(details)
  })

  it('does not load the list again when coming back home', async () => {
    const api = await openHome(list([mine]))
    api.routes.set(`GET /api/projects/${PROJECT_1}`, ok(installedAnswer()))
    for (const name of ['Kuzey', tr.app_title]) {
      const next = link(name)
      if (next === undefined) throw new Error(`no link ${name}`)
      await click(next)
    }

    expect(heading()).toBe(tr.projects_heading)
    expect(api.calledWith('GET /api/projects')).toHaveLength(1)
  })

  it('marks qk:projects:loaded when the list is on screen', async () => {
    performance.clearMarks(PERF.projectsLoaded)
    await openHome(list([mine]))
    expect(performance.getEntriesByName(PERF.projectsLoaded)).toHaveLength(1)
  })
})
