import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ACCOUNT_PEOPLE,
  bodies,
  buttonIn,
  dialog,
  focusedText,
  openDialog,
  said,
} from '../people/test-support.ts'
import { messages } from '../messages.ts'
import { DEMO_FILL_MS } from '../projects/use-demo.ts'
import { accountPath, modulePath, projectInvitePath, projectPath } from '../routing/routing.ts'
import { WRITES_KEPT } from '../session/writes-kept.ts'
import {
  ACCOUNT_A,
  PROJECT_1,
  PROJECT_2,
  account,
  installedAnswer,
  projectSummary,
  type AccountFixture,
  type ProjectAnswer,
  type ProjectFixture,
} from '../test/fixtures.ts'
import {
  button,
  click,
  fail,
  fakeApi as pageApi,
  flush,
  focusedAlertText,
  gate,
  heading,
  mountApp,
  networkDown,
  ok,
  setupDom,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'
import { accountPeople, projectPeople } from '../test/people-fixtures.ts'
import { rowsOf, section } from './test-support.ts'

const fakeApi = (routes: Readonly<Record<string, Handler>>): FakeApi =>
  pageApi({ 'GET /api/auth/me': ok({ user }), ...routes })

// The demo project (decision 0026, section 5): opened, waited for, started again, deleted.

const tr = messages.tr
const getContainer = setupDom()

const LIST = 'GET /api/projects'
const OPEN = `POST /api/accounts/${ACCOUNT_A}/demo`
const REMOVE = `POST /api/accounts/${ACCOUNT_A}/demo/${PROJECT_2}/delete`
const DEMO = `GET /api/projects/${PROJECT_2}`

const real = projectSummary({ name: 'Kuzey Rıhtımı', code: 'KR-01' })
const demo = (overrides: Partial<ProjectFixture> = {}): ProjectFixture =>
  projectSummary({
    ...{ id: PROJECT_2, name: 'Deneme projesi', code: 'DENEME', isDemo: true, demoReady: true },
    ...overrides,
  })
const justNow = (): string => new Date().toISOString()
/** Also what the server says of one that was opened now, where the clock of the computer is ahead. */
const minutesAgo = (n: number): string => new Date(Date.now() - n * 60_000).toISOString()

const listed = (...projects: readonly ProjectFixture[]): AccountFixture =>
  account({ projects, canOpenDemo: !projects.some(({ isDemo }) => isDemo) })
const list = (one: AccountFixture): Handler =>
  ok({ canCreateAccount: false, closedAccounts: [], accounts: [one], deletedProjects: [] })
const opened = (project = demo()): Handler =>
  ok({ project: { ...project, accountId: ACCOUNT_A } }, 201)
const inside = (project = demo()): ProjectAnswer => {
  const answer = installedAnswer()
  return { ...answer, project: { ...answer.project, ...project } }
}
const visible = (): string => getContainer().textContent.replace(/\s+/g, ' ')
const later = async (ms: number): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}
const isPending = (name: string): boolean => button(name).getAttribute('aria-disabled') === 'true'
const asked = (api: FakeApi): readonly Record<string, unknown>[] => bodies(api, OPEN)

afterEach(() => {
  vi.useRealTimers()
})

describe('opening the demo project', () => {
  it('is offered in the company account of the owner, and only while there is none', async () => {
    const api = fakeApi({ [LIST]: list(listed(real)) })
    await mountApp(api)
    expect(section('Örnek Yapı').textContent).toContain(tr.demo_offer_text)
    expect(button(tr.demo_open)).toBeDefined()
  })

  it('is not offered beside one that is there, which carries its own label', async () => {
    await mountApp(fakeApi({ [LIST]: list(listed(real, demo())) }))
    expect(visible()).not.toContain(tr.demo_open)
    expect(rowsOf(getContainer())).toEqual([
      'Kuzey Rıhtımı KR-01 Etkin',
      'Deneme projesi DENEME Örnek veri',
    ])
  })

  it('says that it is being prepared, sends one request for two presses, and enters the project', async () => {
    const held = gate()
    const api = fakeApi({
      [LIST]: list(listed(real)),
      [OPEN]: held.handler,
      [DEMO]: ok(inside()),
    })
    await mountApp(api)
    const press = button(tr.demo_open)
    // Both before anything is drawn anew.
    act(() => {
      press.click()
      press.click()
    })
    expect(isPending(tr.demo_opening)).toBe(true)
    const status = [...getContainer().querySelectorAll('.demo-offer [role="status"]')]
    expect(status.map((one) => one.textContent)).toEqual([tr.demo_opening_note])
    await held.release(opened())
    await flush()
    expect(window.location.pathname).toContain(projectPath(PROJECT_2))
    expect(asked(api)).toEqual([
      {
        id: expect.stringMatching(/^[0-9a-f-]{36}$/) as string,
        timezone: expect.any(String) as string,
        locale: 'tr',
      },
    ])
    expect(visible()).toContain(tr.demo_banner_text)
  })

  it('asks once more, for the same project, when the answer is lost', async () => {
    let calls = 0
    const api = fakeApi({
      [LIST]: list(listed(real)),
      [OPEN]: (body) => (++calls === 1 ? networkDown(body) : opened()(body)),
      [DEMO]: ok(inside()),
    })
    await mountApp(api)
    await click(button(tr.demo_open))
    await flush()
    expect(asked(api)).toHaveLength(2)
    expect(asked(api)[0]).toEqual(asked(api)[1])
    expect(window.location.pathname).toContain(projectPath(PROJECT_2))
  })

  it('no answer at all: the page says so, and the next press goes on with the same project', async () => {
    const api = fakeApi({ [LIST]: list(listed(real)), [OPEN]: networkDown })
    await mountApp(api)
    await click(button(tr.demo_open))
    expect(focusedAlertText()).toBe(tr.demo_no_answer)
    await click(button(tr.demo_open))
    expect(asked(api)).toHaveLength(4)
    expect(new Set(asked(api).map(({ id }) => id)).size).toBe(1)
  })

  it.each([
    ['service_busy', 503, tr.demo_busy],
    ['demo_cleaning', 409, tr.error_demo_cleaning],
    ['demo_unavailable', 409, tr.error_demo_unavailable],
    ['demo_sample_changed', 409, tr.error_demo_sample_changed],
    ['conflict', 409, tr.demo_changed],
  ])('%s is said in its own words, and it can be asked for again', async (code, status, text) => {
    const api = fakeApi({ [LIST]: list(listed(real)), [OPEN]: fail(status, code) })
    await mountApp(api)
    await click(button(tr.demo_open))
    expect(focusedAlertText()).toBe(text)
    expect(isPending(tr.demo_open)).toBe(false)
    await click(button(tr.demo_open))
    const [first, second] = asked(api)
    expect(first?.['id'] === second?.['id']).toBe(code === 'service_busy')
  })

  it('leaves whoever went to another page meanwhile where they are', async () => {
    const held = gate()
    const api = fakeApi({
      [LIST]: list(listed(real)),
      [OPEN]: held.handler,
      [ACCOUNT_PEOPLE]: ok(accountPeople()),
    })
    await mountApp(api)
    await click(button(tr.demo_open))
    const [away] = [
      ...getContainer().querySelectorAll<HTMLElement>(`a[href="${accountPath(ACCOUNT_A)}"]`),
    ]
    if (away === undefined) throw new Error('no way to the company account')
    await click(away)
    await held.release(opened())
    await flush()
    expect(window.location.pathname).toBe(accountPath(ACCOUNT_A))
  })
})

describe('a demo project that is not full', () => {
  it('leads nowhere while it is being prepared, and opens by itself once it is ready', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    let ready = false
    const createdAt = justNow()
    const api = fakeApi({
      [LIST]: (body) =>
        list(listed(demo({ demoReady: ready, setupPending: !ready, createdAt })))(body),
    })
    await mountApp(api)
    expect(rowsOf(getContainer())).toEqual(['Deneme projesi DENEME Hazırlanıyor'])
    expect(getContainer().querySelector('li.project-row a')).toBeNull()
    ready = true
    await later(5_000)
    expect(rowsOf(getContainer())).toEqual(['Deneme projesi DENEME Örnek veri'])
    expect(getContainer().querySelector('li.project-row a')).not.toBeNull()
  })

  it('after a minute it could not be prepared: "Yeniden dene" opens another in its place', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const unfilled = demo({ demoReady: false, createdAt: justNow() })
    const api = fakeApi({ [LIST]: list(listed(unfilled)), [OPEN]: fail(409, 'demo_cleaning') })
    await mountApp(api)
    expect(visible()).not.toContain(tr.demo_failed)
    await later(DEMO_FILL_MS)
    expect(rowsOf(getContainer())).toEqual([`Deneme projesi ${tr.demo_failed} ${tr.demo_again}`])
    await click(button(tr.demo_again))
    await later(0)
    expect(asked(api)).toMatchObject([{ replaces: PROJECT_2 }])
  })

  it.each([
    ['a clock that is ahead', () => minutesAgo(3)],
    ['a clock that is behind', () => minutesAgo(-3)],
  ])('is not given up before a minute on the page, nor after it: %s', async (_name, createdAt) => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const unfilled = demo({ demoReady: false, createdAt: createdAt() })
    await mountApp(fakeApi({ [LIST]: list(listed(unfilled)) }))
    await later(DEMO_FILL_MS - 5_000)
    expect(rowsOf(getContainer())).toEqual(['Deneme projesi DENEME Hazırlanıyor'])
    await later(5_000)
    expect(rowsOf(getContainer())).toEqual([`Deneme projesi ${tr.demo_failed} ${tr.demo_again}`])
  })

  it('says the same to whoever comes by its address, on any of its pages', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const answer = inside(demo({ demoReady: false, createdAt: minutesAgo(3) }))
    const api = fakeApi({ [DEMO]: ok(answer), [LIST]: list(listed()), [OPEN]: opened() })
    await mountApp(api, { path: modulePath(PROJECT_2, 'defter') })
    expect(heading()).toBe('Deneme projesi')
    expect(visible()).not.toContain(tr.demo_failed)
    await later(DEMO_FILL_MS)
    expect(visible()).toContain(tr.demo_failed)
    expect(document.querySelector('.app-shell')).toBeNull()
    await click(button(tr.demo_again))
    expect(asked(api)).toMatchObject([{ replaces: PROJECT_2 }])
  })

  it('comes on screen as soon as it is full', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    let ready = false
    const createdAt = justNow()
    const api = fakeApi({
      [DEMO]: (body) => ok(inside(demo({ demoReady: ready, createdAt })))(body),
      [LIST]: list(listed(demo())),
    })
    await mountApp(api, { path: projectPath(PROJECT_2) })
    expect(visible()).toContain(tr.demo_opening_note)
    expect(visible()).not.toContain(tr.demo_again)
    ready = true
    await later(5_000)
    expect(document.querySelector('.app-shell')).not.toBeNull()
    expect(visible()).toContain(tr.demo_banner_text)
  })
})

describe('inside the demo project', () => {
  const site = (more: Readonly<Record<string, Handler>> = {}, answer = inside()): FakeApi =>
    fakeApi({ [DEMO]: ok(answer), [LIST]: list(listed(demo())), ...more })

  it.each(['roles', 'settings', 'people'])('the banner stands over the page "%s"', async (page) => {
    await mountApp(site(), { path: `${projectPath(PROJECT_2)}/${page}` })
    const banner = getContainer().querySelector('main .demo-banner')
    expect(banner?.textContent).toContain(tr.demo_banner_text)
    expect(banner?.textContent).toContain(tr.demo_banner_missing)
    expect(button(tr.demo_restart)).toBeDefined()
  })

  it('no other project has it', async () => {
    await mountApp(site({}, inside(demo({ isDemo: false, demoReady: false }))), {
      path: `${projectPath(PROJECT_2)}/settings`,
    })
    expect(getContainer().querySelector('.demo-banner')).toBeNull()
  })

  it('somebody who does not own the account is not offered to start it again', async () => {
    const answer = inside()
    const access = { ...answer.access, accountRole: 'member' }
    await mountApp(site({ [DEMO]: ok({ ...answer, access }) }), {
      path: `${projectPath(PROJECT_2)}/settings`,
    })
    expect(visible()).toContain(tr.demo_banner_text)
    expect(visible()).not.toContain(tr.demo_restart)
  })

  it('starts again after a question, and goes on in the project that takes its place', async () => {
    const next = demo({ id: PROJECT_1 })
    const api = site({ [OPEN]: opened(next), [`GET /api/projects/${PROJECT_1}`]: ok(inside(next)) })
    await mountApp(api, { path: `${projectPath(PROJECT_2)}/settings` })
    await click(button(tr.demo_restart))
    expect(openDialog().textContent).toContain(tr.demo_restart_text)
    expect(focusedText()).toBe(tr.cancel)
    expect(asked(api)).toEqual([])
    await click(buttonIn(openDialog(), tr.demo_restart))
    await flush()
    expect(asked(api)).toMatchObject([{ replaces: PROJECT_2 }])
    expect(window.location.pathname).toContain(projectPath(PROJECT_1))
    expect(dialog()).toBeNull()
  })

  it('is not called missing while another takes its place', async () => {
    const held = gate()
    let gone = false
    const api = site({
      [DEMO]: (body) => (gone ? fail(404, 'not_found')(body) : ok(inside())(body)),
      [OPEN]: (body) => {
        gone = true
        return held.handler(body)
      },
    })
    await mountApp(api, { path: `${projectPath(PROJECT_2)}/settings` })
    await click(button(tr.demo_restart))
    await click(buttonIn(openDialog(), tr.demo_restart))
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await flush()
    expect(dialog()?.textContent).toContain(tr.demo_opening_note)
    await held.release(fail(409, 'demo_cleaning'))
    await flush()
    expect(visible()).toContain(tr.project_not_found)
  })

  it('without an answer it is not called missing either: what may have happened stays on the page', async () => {
    let gone = false
    const api = site({
      [DEMO]: (body) => (gone ? fail(404, 'not_found')(body) : ok(inside())(body)),
      [OPEN]: (body) => {
        gone = true
        return networkDown(body)
      },
    })
    await mountApp(api, { path: `${projectPath(PROJECT_2)}/settings` })
    await click(button(tr.demo_restart))
    await click(buttonIn(openDialog(), tr.demo_restart))
    expect(focusedAlertText()).toBe(tr.demo_no_answer)
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await flush()
    expect(document.querySelector('.app-shell')).toBeNull()
    expect(visible()).not.toContain(tr.project_not_found)
    expect(visible()).toContain(tr.demo_no_answer)
    const back = [...getContainer().querySelectorAll('main a')].at(-1)
    expect(back?.textContent).toBe(tr.back_to_projects)
  })

  it('a refusal closes the question and is read out over the page', async () => {
    await mountApp(site({ [OPEN]: fail(409, 'demo_cleaning') }), {
      path: `${projectPath(PROJECT_2)}/settings`,
    })
    await click(button(tr.demo_restart))
    await click(buttonIn(openDialog(), tr.demo_restart))
    expect(dialog()).toBeNull()
    expect(focusedAlertText()).toBe(tr.error_demo_cleaning)
  })

  it('nobody can be invited: the reason stands where the button was, also at the address of the form', async () => {
    const people = `GET /api/projects/${PROJECT_2}/people`
    await mountApp(site({ [people]: ok(projectPeople()) }), { path: projectInvitePath(PROJECT_2) })
    // Everything else on the page is there.
    expect(visible()).toContain(tr.party_list_heading)
    expect(visible()).toContain(tr.demo_not_invited)
    const buttons = [...getContainer().querySelectorAll('main button, main a')]
    expect(buttons.map((one) => one.textContent)).not.toContain(tr.invite_form_open)
    expect(getContainer().querySelector('main form')).toBeNull()
  })
})

describe('deleting the demo project', () => {
  it.each([
    ['the server has deleted it', ok({})],
    ['it was gone already', fail(404, 'not_found')],
  ])('asks only yes or no; %s', async (_name, answer) => {
    let gone = false
    const api = fakeApi({
      [LIST]: (body) => list(gone ? listed(real) : listed(real, demo()))(body),
      [ACCOUNT_PEOPLE]: ok(accountPeople()),
      [REMOVE]: (body) => {
        gone = true
        return answer(body)
      },
    })
    await mountApp(api, { path: accountPath(ACCOUNT_A) })
    const row = [...getContainer().querySelectorAll('li.account-project')].at(-1)
    expect(row?.textContent).toContain(tr.demo_tag)
    expect(row?.textContent).not.toContain(tr.invite_form_open)
    if (row === undefined) throw new Error('no demo project')
    await click(buttonIn(row, tr.project_delete))
    expect(openDialog().textContent).toContain(tr.demo_delete_text)
    expect(openDialog().querySelector('input')).toBeNull()
    await click(buttonIn(openDialog(), tr.project_delete))
    await flush()
    expect(said()).toBe(tr.demo_delete_done)
    expect(focusedText()).toBe(tr.account_page_projects_heading)
    expect(rowsOf(getContainer())).toHaveLength(1)
  })
})

describe('what was typed in the demo project and is not saved', () => {
  const OTHER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa9'
  const NEXT = demo({ id: PROJECT_1 })
  const keptOf = (project: string): string => `${WRITES_KEPT}${user.id}:${project}`
  /** A cell of the demo project and one of another project wait. */
  const typeInBoth = (): void => {
    for (const project of [PROJECT_2, OTHER]) window.sessionStorage.setItem(keptOf(project), 'x')
  }
  const waiting = (): readonly string[] =>
    [PROJECT_2, OTHER].filter((one) => window.sessionStorage.getItem(keptOf(one)) !== null)
  /** What writing takes is loaded: from here on the browser would ask before the page is left. */
  const isHeld = async (): Promise<void> => {
    await vi.waitFor(async () => {
      await flush()
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(true)
    })
  }
  afterEach(() => {
    window.sessionStorage.clear()
  })

  const restart = async (answer: Handler): Promise<void> => {
    typeInBoth()
    const api = fakeApi({
      ...{ [DEMO]: ok(inside()), [LIST]: list(listed(demo())), [OPEN]: answer },
      [`GET /api/projects/${PROJECT_1}`]: ok(inside(NEXT)),
    })
    await mountApp(api, { path: `${projectPath(PROJECT_2)}/settings` })
    await isHeld()
    await click(button(tr.demo_restart))
    await click(buttonIn(openDialog(), tr.demo_restart))
    await flush()
  }

  it.each([
    ['another was opened', opened(NEXT)],
    ['another was there already', ok({ project: { ...NEXT, accountId: ACCOUNT_A } })],
  ])('is left with it when it starts again, and only that: %s', async (_name, answer) => {
    await restart(answer)
    expect(window.location.pathname).toContain(projectPath(PROJECT_1))
    expect(waiting()).toEqual([OTHER])
    // The strip says it once it has lasted a moment.
    await vi.waitFor(
      () => {
        expect(getContainer().querySelectorAll('.unsaved-strip li')).toHaveLength(1)
      },
      { timeout: 3_000 },
    )
  })

  it.each([
    ['it was refused', fail(409, 'demo_cleaning')],
    ['the server was busy', fail(503, 'service_busy')],
    ['there was no answer', networkDown],
    ['the answer is the same project', opened(demo())],
  ])('stays when it did not start again: %s', async (_name, answer) => {
    await restart(answer)
    expect(waiting()).toEqual([PROJECT_2, OTHER])
  })

  it('"Yeniden dene" in the list leaves it as well', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    typeInBoth()
    const unfilled = demo({ demoReady: false, createdAt: justNow() })
    const api = fakeApi({
      ...{ [LIST]: list(listed(unfilled)), [OPEN]: opened(NEXT) },
      [`GET /api/projects/${PROJECT_1}`]: ok(inside(NEXT)),
    })
    await mountApp(api)
    await isHeld()
    await later(DEMO_FILL_MS)
    await click(button(tr.demo_again))
    await later(0)
    expect(waiting()).toEqual([OTHER])
  })

  it.each([
    ['deleted', ok({}), [OTHER]],
    ['gone already', fail(404, 'not_found'), [OTHER]],
    ['no answer', networkDown, [PROJECT_2, OTHER]],
    ['busy', fail(503, 'service_busy'), [PROJECT_2, OTHER]],
  ])('deleting it from the page of the account: %s', async (_name, answer, left) => {
    typeInBoth()
    const api = fakeApi({
      ...{ [LIST]: list(listed(real, demo())), [REMOVE]: answer },
      [ACCOUNT_PEOPLE]: ok(accountPeople()),
    })
    await mountApp(api, { path: accountPath(ACCOUNT_A) })
    await isHeld()
    const row = [...getContainer().querySelectorAll('li.account-project')].at(-1)
    await click(buttonIn(row ?? document.body, tr.project_delete))
    await click(buttonIn(openDialog(), tr.project_delete))
    await flush()
    expect(waiting()).toEqual(left)
  })
})
