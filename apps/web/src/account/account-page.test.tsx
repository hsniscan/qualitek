import { act } from 'react'
import { describe, expect, it } from 'vitest'
import type { AccountPerson } from '../api/account-people-client.ts'
import { openArchived, rowsOf, section } from '../home/test-support.ts'
import { messages, type Locale } from '../messages.ts'
import { accountPath, navigate, newProjectPath } from '../routing/routing.ts'
import {
  ACCOUNT_A,
  ACCOUNT_B,
  PROJECT_1,
  PROJECT_2,
  UNKNOWN_ID,
  account,
  projectSummary,
  type AccountFixture,
} from '../test/fixtures.ts'
import {
  alertText,
  button,
  click,
  describedBy,
  fail,
  fakeApi,
  flush,
  gate,
  hang,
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
import { accountPeople, accountPerson, accountPersonProject } from '../test/people-fixtures.ts'

const tr = messages.tr
const getContainer = setupDom()

const LIST = 'GET /api/projects'
const PEOPLE = `GET /api/accounts/${ACCOUNT_A}/people`

const list = (...accounts: readonly AccountFixture[]): Handler =>
  ok({ canCreateAccount: false, closedAccounts: [], deletedProjects: [], accounts })
const full = account({
  name: 'Örnek Montaj',
  projects: [
    projectSummary({ id: PROJECT_1, name: 'Kuzey', code: 'KZ-01' }),
    projectSummary({ id: PROJECT_2, name: 'Güney', code: null, setupPending: true }),
    projectSummary({ id: ACCOUNT_B, name: 'Eski', code: 'ES-09', status: 'archived' }),
  ],
})
const me = accountPerson({ userId: user.id, displayName: user.displayName, email: user.email })
const people = (...others: readonly AccountPerson[]): Handler =>
  ok(accountPeople({ people: [me, ...others] }))

interface Options {
  readonly accounts?: Handler
  readonly people?: Handler
  readonly locale?: Locale
  readonly path?: string
}

async function open(options: Options = {}): Promise<FakeApi> {
  const api = fakeApi({
    'GET /api/auth/me': ok({ user: { ...user, locale: options.locale ?? 'tr' } }),
    [LIST]: options.accounts ?? list(full),
    [PEOPLE]: options.people ?? people(),
  })
  await mountApp(api, { path: options.path ?? accountPath(ACCOUNT_A) })
  return api
}

const text = (): string => getContainer().textContent
const personRows = (): readonly string[] =>
  [...getContainer().querySelectorAll('.person-row')].map((row) =>
    row.textContent.replace(/\s+/g, ' ').trim(),
  )

describe('the page of a company account', () => {
  it.each(['tr', 'en'] as const)('names it and has its four parts, in %s', async (locale) => {
    await open({ locale })
    const words = messages[locale]

    expect(heading()).toBe('Örnek Montaj')
    expect(document.title).toBe('Örnek Montaj – Qualitek')
    expect(text()).toContain(words.account_page_owner)
    expect(link(words.back_to_projects)?.getAttribute('href')).toBe('/')
    const parts = [...getContainer().querySelectorAll('h2')].map((one) => one.textContent)
    expect(parts).toEqual([
      words.account_page_projects_heading,
      words.account_templates_heading,
      words.account_page_people_heading,
      words.account_close_heading,
    ])
  })

  it('is one press from "Projelerim", with focus on its name and no second look at the list', async () => {
    const api = await open({ path: '/' })
    const there = link(tr.company_account_label)
    if (there === undefined) throw new Error('no way to the account')
    await click(there)

    expect(window.location.pathname).toBe(accountPath(ACCOUNT_A))
    expect(document.activeElement?.textContent).toBe('Örnek Montaj')
    expect(api.calledWith(LIST)).toHaveLength(1)
  })

  it('shows its projects without waiting for its people', async () => {
    const held = gate()
    await open({ people: held.handler })

    expect(rowsOf(section(tr.account_page_projects_heading))).toHaveLength(2)
    const part = section(tr.account_page_people_heading)
    expect(part.querySelector('[aria-busy="true"]')).not.toBeNull()
    // The way to all of them waits for nothing either.
    expect(link(tr.account_page_people_manage)?.getAttribute('href')).toBe(
      `${accountPath(ACCOUNT_A)}/people`,
    )

    await held.release(people())
    expect(part.querySelector('[aria-busy="true"]')).toBeNull()
    expect(personRows()).toHaveLength(1)
  })

  it('is reserved while the list is on its way', async () => {
    const held = gate()
    const api = await open({ accounts: held.handler })
    expect(getContainer().querySelector('.page-placeholder[aria-busy="true"]')).not.toBeNull()
    expect(link(tr.back_to_projects)).toBeDefined()
    expect(document.title).toBe(`${tr.company_account_label} – Qualitek`)
    // Nobody knows yet whether they may see the people.
    expect(api.calledWith(PEOPLE)).toHaveLength(0)
    await held.release(list(full))
    expect(heading()).toBe('Örnek Montaj')
  })
})

describe('its projects', () => {
  it('say what is to be done with each: invite, install, or nothing once archived', async () => {
    await open()
    const part = section(tr.account_page_projects_heading)
    expect(rowsOf(part)).toEqual([
      `Kuzey KZ-01 Etkin ${tr.invite_form_open} ${tr.project_delete}`,
      `Güney Kurulum bekliyor ${tr.install_submit} ${tr.project_delete}`,
    ])
    expect(openArchived(part, 1).tagName).toBe('H3')
    expect(rowsOf(part)[2]).toBe(`Eski ES-09 Arşivlendi ${tr.project_delete}`)

    const target = (name: string): string | null | undefined => link(name)?.getAttribute('href')
    expect(target('Kuzey')).toBe(`/projects/${PROJECT_1}`)
    expect(target(tr.invite_form_open)).toBe(`/projects/${PROJECT_1}/people/invite`)
    expect(target(tr.install_submit)).toBe(`/projects/${PROJECT_2}`)
    expect(target('Eski')).toBe(`/projects/${ACCOUNT_B}`)
    expect(target(tr.project_new)).toBe(`${accountPath(ACCOUNT_A)}/projects/new`)
  })

  it('name the project with each link that every row repeats', async () => {
    await open()
    for (const [name, project] of [
      [tr.invite_form_open, 'Kuzey'],
      [tr.install_submit, 'Güney'],
    ] as const) {
      const action = link(name)
      if (action === undefined) throw new Error(`no link ${name}`)
      expect(describedBy(action)).toBe(project)
    }
  })

  it('may be none yet', async () => {
    await open({ accounts: list(account()) })
    expect(text()).toContain(tr.account_projects_empty)
    expect(link(tr.project_new)?.className).toContain('button-primary')
    expect(text()).toContain(tr.account_page_new_person)
  })

  it.each([
    ['none', []],
    ['one that waits for its packages', [projectSummary({ setupPending: true })]],
    ['an archived one', [projectSummary({ status: 'archived' })]],
  ] as const)('with %s there is no “Kişi davet et” to point at', async (_what, projects) => {
    await open({ accounts: list({ ...full, projects }) })
    expect(link(tr.invite_form_open)).toBeUndefined()
    expect(text()).toContain(tr.account_page_new_person)
    expect(text()).not.toContain('yukarıda projenin yanındaki')
  })

  it('are where giving up on a new one leads back to; from “Projelerim” that is there', async () => {
    await open()
    const press = async (name: string): Promise<void> => {
      const target = link(name)
      if (target === undefined) throw new Error(`no link ${name}`)
      await click(target)
    }
    await press(tr.project_new)
    await press(tr.cancel)
    expect(window.location.pathname).toBe(accountPath(ACCOUNT_A))
    await press(tr.back_to_projects)
    await press(tr.project_new)
    await press(tr.cancel)
    expect(window.location.pathname).toBe('/')
  })

  it('are not where giving up leads to for somebody who came from another account', async () => {
    const other = account({ id: ACCOUNT_B, name: 'Öteki Montaj' })
    await open({ accounts: list(full, other), path: accountPath(ACCOUNT_B) })
    act(() => {
      navigate(newProjectPath(ACCOUNT_A))
    })
    await flush()
    expect(link(tr.cancel)?.getAttribute('href')).toBe('/')
  })

  it.each([
    ['suspended', tr.account_status_suspended],
    ['closed', tr.account_status_closed],
  ] as const)('are not shown in a %s account; its people are', async (status, label) => {
    await open({ accounts: list({ ...full, status, canCreateProject: false }) })
    expect(getContainer().querySelector('.page-header')?.textContent).toContain(label)
    expect(text()).toContain(tr.account_inactive)
    expect(rowsOf(getContainer())).toEqual([])
    expect(link(tr.project_new)).toBeUndefined()
    expect(personRows()).toHaveLength(1)
    expect(link(tr.account_page_people_manage)).toBeDefined()
  })
})

describe('its people', () => {
  const worker = accountPerson({ userId: 'w', displayName: 'Saha Kişisi', isOwner: false })
  const inProjects = (...names: readonly string[]): AccountPerson => ({
    ...worker,
    projects: names.map((name) => accountPersonProject({ id: name, name })),
  })

  it('are the owners, then who is in a project, with what they are and where', async () => {
    const gone = { ...worker, userId: 'g', displayName: 'Ayrılan Kişi', active: false }
    await open({ people: ok(accountPeople({ people: [gone, inProjects('Kuzey'), me] })) })
    expect(personRows()).toEqual([
      `${user.displayName} ${user.email} Hesap sahibi Bütün projeler`,
      'Saha Kişisi birinci@ornek.test Saha sorumlusu Kuzey',
    ])
    expect(getContainer().querySelector('.person-row button')).toBeNull()
    expect(text()).toContain('yukarıda projenin yanındaki “Kişi davet et”.')
  })

  it('in several projects are counted, their roles said once', async () => {
    const left = accountPersonProject({ id: 'l', name: 'Batı', active: false })
    const busy = inProjects('Kuzey', 'Güney', 'Doğu')
    await open({ people: people({ ...busy, projects: [...busy.projects, left] }) })
    expect(personRows()[1]).toBe('Saha Kişisi birinci@ornek.test Saha sorumlusu 3 proje')
  })

  it('without a role say only where they are', async () => {
    const plain = { ...worker, projects: [accountPersonProject({ name: 'Kuzey', roles: [] })] }
    await open({ people: people(plain) })
    expect(personRows()[1]).toBe('Saha Kişisi birinci@ornek.test Kuzey')
  })

  it.each([
    [4, 5, null],
    [5, 5, 'Listede olmayan kişi: 1'],
    [40, 5, 'Listede olmayan kişi: 36'],
  ])('with %d others are %d, and the page says how many more', async (others, shown, more) => {
    const crowd = Array.from({ length: others }, (_, n) => ({
      ...worker,
      userId: `w${String(n)}`,
      displayName: `Kişi ${String(n)}`,
    }))
    // Somebody in no project any more is not a person of the account here, nor counted.
    const gone = { ...worker, userId: 'g', displayName: 'Ayrılan Kişi', active: false }
    await open({ people: people(...crowd, gone) })
    expect(personRows()).toHaveLength(shown)
    if (more === null) expect(text()).not.toContain('Listede olmayan')
    else expect(text()).toContain(more)
  })

  it('may fail on their own, with a retry; the projects stay', async () => {
    const api = await open({ people: networkDown })
    const part = section(tr.account_page_people_heading)
    expect(part.querySelector('[role="alert"]')?.textContent).toBe(tr.error_network_error)
    expect(rowsOf(getContainer())).toHaveLength(2)
    expect(link(tr.account_page_people_manage)).toBeDefined()

    api.routes.set(PEOPLE, people())
    await click(button(tr.retry))
    expect(alertText()).toBe('')
    expect(personRows()).toHaveLength(1)
    // The button is gone; the focus stays at the part it was in.
    expect(document.activeElement?.textContent).toBe(tr.account_page_people_heading)
    expect(api.calledWith(LIST)).toHaveLength(1)
  })
})

describe('is closed to everyone but an owner', () => {
  const expectClosed = (): void => {
    expect(heading()).toBe(tr.company_account_label)
    expect(document.title).toBe(`${tr.company_account_label} – Qualitek`)
    expect(alertText()).toBe(tr.account_page_not_found)
    expect(link(tr.back_to_projects)?.getAttribute('href')).toBe('/')
    expect(text()).not.toContain('Örnek Montaj')
    expect(link(tr.account_page_people_manage)).toBeUndefined()
  }

  it.each(['project_manager', 'member', null] as const)('the role %s', async (role) => {
    const api = await open({ accounts: list({ ...full, role, canCreateProject: false }) })
    expectClosed()
    expect(api.calledWith(PEOPLE)).toHaveLength(0)
  })

  it.each([accountPath(UNKNOWN_ID), '/accounts/xyz'])('the address %s', async (path) => {
    await open({ path })
    expectClosed()
  })

  it.each([
    [404, 'not_found'],
    [403, 'forbidden'],
  ])('somebody whose ownership ended meanwhile (%d %s)', async (status, code) => {
    const second = gate()
    const answers = [list(full), second.handler]
    const accounts: Handler = (body) => (answers.shift() ?? hang)(body)
    const api = await open({ accounts, people: fail(status, code) })
    // At once: not only when the list, read again, does not have the account any more.
    expect(api.calledWith(LIST)).toHaveLength(2)
    expectClosed()
    await second.release(list())
    expectClosed()
    const home = link(tr.back_to_projects)
    if (home === undefined) throw new Error('no way home')
    await click(home)
    expect(api.calledWith(LIST)).toHaveLength(2)
    expect(text()).not.toContain('Örnek Montaj')
  })

  it('offers a retry when the list cannot be read', async () => {
    const api = await open({ accounts: networkDown })
    expect(alertText()).toBe(tr.error_network_error)
    api.routes.set(LIST, list(full))
    await click(button(tr.retry))
    expect(heading()).toBe('Örnek Montaj')
    // There was no heading to go to before: the one that came has the focus.
    expect(document.activeElement).toBe(getContainer().querySelector('h1'))
  })
})
