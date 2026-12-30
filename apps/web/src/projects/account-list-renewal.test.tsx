import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { messages } from '../messages.ts'
import { PERF } from '../perf.ts'
import { newProjectPath, PATHS } from '../routing/routing.ts'
import { comeBackToTheTab, HOME, openShell, PROJECT, SETTINGS } from '../shell/test-support.ts'
import {
  ACCOUNT_A,
  account,
  installedAnswer,
  PROJECT_1,
  projectSummary,
  type AccountFixture,
} from '../test/fixtures.ts'
import {
  alertText,
  button,
  click,
  fail,
  gate,
  input,
  link,
  networkDown,
  ok,
  setupDom,
  type,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'

// The list of company accounts and projects in a tab somebody comes back to (decision 0017, section
// 6): read again without a sign, as the record of the open project is.

const tr = messages.tr
const getContainer = setupDom()
const idOf = (n: number): string => `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`
const list = (...accounts: readonly AccountFixture[]): Handler =>
  ok({ canCreateAccount: false, closedAccounts: [], deletedProjects: [], accounts })
const withProjects = (count: number, first = 'Saha'): AccountFixture =>
  account({
    projects: Array.from({ length: count }, (_, n) =>
      projectSummary({ id: idOf(n), name: `${first} ${String(n)}`, code: null }),
    ),
  })
const open = (answer: Handler, path: string = PATHS.home): Promise<FakeApi> =>
  openShell(installedAnswer(), { path, routes: { [HOME]: answer } })
const count = (api: FakeApi): number => api.calledWith(HOME).length
const busy = (): boolean => getContainer().querySelector('main [aria-busy="true"]') !== null

describe('coming back to the tab', () => {
  it('shows a project joined elsewhere meanwhile, with nothing in between', async () => {
    const api = await open(list())
    expect(getContainer().textContent).toContain(tr.welcome_heading)
    const held = gate()
    api.routes.set(HOME, held.handler)
    await comeBackToTheTab()
    expect(busy()).toBe(false)
    expect(getContainer().textContent).toContain(tr.welcome_heading)
    await held.release(list(withProjects(1)))
    expect(link('Saha 0')).toBeDefined()
  })

  it.each([
    ['the server cannot be reached', networkDown],
    ['the server is busy', fail(503, 'service_busy')],
  ])('keeps what is on screen when %s', async (_why, answer) => {
    const api = await open(list(withProjects(2)))
    api.routes.set(HOME, answer)
    await comeBackToTheTab()
    expect(count(api)).toBe(2)
    expect(link('Saha 1')).toBeDefined()
    expect(alertText()).toBe('')
  })

  it('asks once at a time, and again the next time', async () => {
    const api = await open(list(withProjects(1)))
    const held = gate()
    api.routes.set(HOME, held.handler)
    for (let times = 0; times < 3; times += 1) await comeBackToTheTab()
    expect(count(api)).toBe(2)
    await held.release(list(withProjects(2)))
    expect(link('Saha 1')).toBeDefined()
    await comeBackToTheTab()
    expect(count(api)).toBe(3)
  })

  it('does not draw a list anew that has not changed', async () => {
    await open(list(withProjects(2)))
    performance.clearMarks(PERF.projectsLoaded)
    await comeBackToTheTab()
    expect(performance.getEntriesByName(PERF.projectsLoaded)).toHaveLength(0)
  })

  it('asks for no list that nobody has read', async () => {
    const api = await open(list(withProjects(1)), SETTINGS)
    await comeBackToTheTab()
    expect(count(api)).toBe(0)
    expect(api.calledWith(PROJECT)).toHaveLength(2)
  })

  it('leaves one that could not be read to its button', async () => {
    const api = await open(networkDown)
    await comeBackToTheTab()
    expect(count(api)).toBe(1)
    expect(button(tr.retry)).toBeTruthy()
  })

  it('drops the answer once the list was forgotten: something was done after it was asked for', async () => {
    const api = await open(list(withProjects(1)))
    const held = gate()
    api.routes.set(HOME, held.handler)
    await comeBackToTheTab()
    // The project is gone for this person, which has the list read anew.
    api.routes.set(PROJECT, fail(404, 'not_found'))
    api.routes.set(`GET /api/projects/${idOf(0)}`, fail(404, 'not_found'))
    api.routes.set(HOME, list())
    await click(link('Saha 0') ?? button('none'))
    await click(link(tr.back_to_projects) ?? button('none'))
    expect(link('Saha 0')).toBeUndefined()
    await held.release(list(withProjects(1)))
    expect(link('Saha 0')).toBeUndefined()
    expect(count(api)).toBe(3)
  })
})

describe('what somebody is in the middle of', () => {
  it('stays: the words of a search and the focus, also when few projects are left', async () => {
    const api = await open(list(withProjects(11)))
    const field = input(tr.selection_search_label)
    field.focus()
    type(field, 'saha 1')
    api.routes.set(HOME, list(withProjects(3)))
    await comeBackToTheTab()
    expect(input(tr.selection_search_label)).toBe(field)
    expect(field.value).toBe('saha 1')
    expect(document.activeElement).toBe(field)
    expect(link('Saha 1')).toBeDefined()
    expect(link('Saha 2')).toBeUndefined()
    // Emptied, it stays where it is: it has the focus.
    type(field, '')
    expect(document.activeElement).toBe(field)
    expect(link('Saha 2')).toBeDefined()
  })

  it('goes to the heading when the row with the focus is gone', async () => {
    const api = await open(list(withProjects(3)))
    link('Saha 2')?.focus()
    api.routes.set(HOME, list(withProjects(2)))
    await comeBackToTheTab()
    expect(document.activeElement).toBe(getContainer().querySelector('h1'))

    // A row that stays keeps it.
    link('Saha 1')?.focus()
    api.routes.set(HOME, list(withProjects(2, 'Yeni ad')))
    await comeBackToTheTab()
    expect(document.activeElement).toBe(link('Yeni ad 1'))
  })

  it('is not given a focus nobody had: the person had left the row before', async () => {
    const api = await open(list(withProjects(3)))
    link('Saha 2')?.focus()
    act(() => {
      link('Saha 2')?.blur()
    })
    api.routes.set(HOME, list(withProjects(2)))
    await comeBackToTheTab()
    expect(document.activeElement).toBe(document.body)
  })

  it('stays in the project switcher too', async () => {
    const mine = projectSummary({ id: PROJECT_1 })
    const from = (one: AccountFixture): AccountFixture => ({
      ...one,
      projects: [mine, ...one.projects],
    })
    const api = await open(list(from(withProjects(11))), SETTINGS)
    await click(button(`Proje değiştir: ${mine.name}, Örnek Yapı`))
    const field = getContainer().querySelector<HTMLInputElement>('.popover input')
    if (field === null) throw new Error('no search')
    field.focus()
    type(field, 'saha 1')
    api.routes.set(HOME, list(from(withProjects(3, 'Yeni saha'))))
    await comeBackToTheTab()
    expect(getContainer().querySelector('.popover input')).toBe(field)
    expect(field.value).toBe('saha 1')
    expect(document.activeElement).toBe(field)
    expect(link('Yeni saha 1')).toBeDefined()
  })

  it('stays in a form', async () => {
    const api = await open(list(withProjects(1)), newProjectPath(ACCOUNT_A))
    const field = input(tr.project_name_label)
    field.focus()
    type(field, 'Yarım kalan ad')
    api.routes.set(HOME, list(withProjects(2)))
    await comeBackToTheTab()
    expect(count(api)).toBe(2)
    expect(input(tr.project_name_label)).toBe(field)
    expect(field.value).toBe('Yarım kalan ad')
    expect(document.activeElement).toBe(field)
  })
})
