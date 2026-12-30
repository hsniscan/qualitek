import { describe, expect, it } from 'vitest'
import type { AccountPersonProject } from '../api/account-people-client.ts'
import { section } from '../home/test-support.ts'
import { messages, translator, type Locale } from '../messages.ts'
import {
  ACCOUNT_PEOPLE,
  PARTY_CLIENT,
  PARTY_SUB,
  bodies,
  buttonIn,
  dialog,
  focusedText,
  hasButton,
  openDialog,
  said,
} from '../people/test-support.ts'
import { accountPath } from '../routing/routing.ts'
import {
  ACCOUNT_A,
  ACCOUNT_B,
  PROJECT_1,
  PROJECT_2,
  account,
  deletedProject,
  projectSummary,
  type AccountFixture,
  type DeletedProjectFixture,
} from '../test/fixtures.ts'
import {
  click,
  fail,
  fakeApi,
  focusedAlertText,
  gate,
  heading,
  input,
  mountApp,
  networkDown,
  ok,
  setupDom,
  type,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'
import {
  accountPeople,
  accountPerson,
  accountPersonProject,
  party,
} from '../test/people-fixtures.ts'
import { personFacts } from './people-summary.ts'

// Deleting a project and opening it again on the page of its company account (decision 0026).

const tr = messages.tr
const t = translator('tr')
const getContainer = setupDom()

const LIST = 'GET /api/projects'
const DELETE = `POST /api/accounts/${ACCOUNT_A}/projects/${PROJECT_1}/delete`
const RESTORE = `POST /api/accounts/${ACCOUNT_A}/projects/${PROJECT_2}/restore`
const UNTIL = '2027-01-22T11:05:00.000Z'
const NAME = 'Kuzey  Sahası'
const WRITTEN = 'Kuzey Sahası'

const mine = projectSummary({ id: PROJECT_1, name: NAME, code: 'KZ-01' })
const firm = (overrides: Partial<AccountFixture> = {}): AccountFixture =>
  account({ projects: [mine], ...overrides })
const list = (
  accounts: readonly AccountFixture[],
  ...deletedProjects: readonly DeletedProjectFixture[]
): Handler => ok({ canCreateAccount: false, closedAccounts: [], accounts, deletedProjects })
const gone = deletedProject({ id: PROJECT_1, name: NAME, code: 'KZ-01' })

const inProject = (partyId: string | null, active = true): AccountPersonProject[] => [
  accountPersonProject({
    active,
    party: partyId === null ? null : party({ id: partyId }),
  }),
]
const crowd = ok(
  accountPeople({
    people: [
      accountPerson({ projects: inProject(null) }),
      accountPerson({ userId: PROJECT_1, projects: inProject(PARTY_SUB) }),
      accountPerson({ userId: PROJECT_2, projects: inProject(PARTY_SUB) }),
      accountPerson({ userId: ACCOUNT_B, projects: inProject(PARTY_CLIENT) }),
      accountPerson({ userId: ACCOUNT_A, projects: inProject(PARTY_CLIENT, false) }),
    ],
  }),
)

interface Options {
  readonly list?: Handler
  readonly people?: Handler
  readonly locale?: Locale
}
async function open(options: Options = {}): Promise<FakeApi> {
  const api = fakeApi({
    'GET /api/auth/me': ok({ user: { ...user, locale: options.locale ?? 'tr' } }),
    [LIST]: options.list ?? list([firm()]),
    [ACCOUNT_PEOPLE]: options.people ?? crowd,
    [DELETE]: ok({ restoreUntil: UNTIL }),
    [RESTORE]: ok({ codeDropped: false }),
  })
  await mountApp(api, { path: accountPath(ACCOUNT_A) })
  return api
}

const projects = (): HTMLElement => section(tr.account_page_projects_heading)
const ask = (): Promise<void> => click(buttonIn(projects(), tr.project_delete))
const confirmButton = (): HTMLButtonElement => buttonIn(openDialog(), tr.project_delete_confirm)
const write = (name: string): void => {
  type(input(tr.project_delete_name_label), name)
}
const words = (place: Element): string => place.textContent.replace(/\s+/g, ' ').trim()

describe('deleting a project', () => {
  it('asks first: which one, who is in it, what goes with it, and its name', async () => {
    const api = await open()
    await ask()
    const asked = words(openDialog())
    expect(asked).toContain(words(headingOf(t('project_delete_title', { name: NAME }))))
    for (const part of [
      'Kod: KZ-01.',
      'Açıldığı gün: 1 Aralık 2026.',
      'Projede 4 kişi ve 2 firma var.',
      tr.project_delete_records,
      tr.project_delete_kept,
    ]) {
      expect(asked).toContain(part)
    }
    expect(focusedText()).toBe(tr.cancel)
    expect(api.calledWith(DELETE)).toHaveLength(0)
  })

  it('does not wait for the people, and says nothing it does not know', async () => {
    await open({ people: networkDown })
    await ask()
    expect(words(openDialog())).not.toContain('kişi')
    write(WRITTEN)
    expect(confirmButton().getAttribute('aria-disabled')).toBe('false')
  })

  it('opens its button by the name as it is read, and says why it is closed', async () => {
    const api = await open()
    await ask()
    const closed = confirmButton()
    expect(closed.getAttribute('aria-disabled')).toBe('true')
    const why = document.getElementById(closed.getAttribute('aria-describedby') ?? '')
    expect(why?.textContent).toBe(tr.project_delete_name_hint)
    write('Kuzey')
    await click(closed)
    expect(api.calledWith(DELETE)).toHaveLength(0)
    // Two spaces in the name are one on the screen.
    write(WRITTEN)
    expect(closed.getAttribute('aria-disabled')).toBe('false')
  })

  it('moves it to the deleted ones, tells until when and puts the focus there', async () => {
    const api = await open()
    await ask()
    write(WRITTEN)
    api.routes.set(LIST, list([firm({ projects: [] })], gone))
    await click(confirmButton())

    expect(bodies(api, DELETE)).toEqual([{ name: WRITTEN }])
    expect(dialog()).toBeNull()
    expect(said()).toBe(t('project_delete_done', { name: NAME, when: '22 Ocak 2027 14:05' }))
    expect(words(projects())).toContain(tr.account_projects_empty)
    const deleted = section(tr.deleted_projects_heading)
    expect(words(deleted)).toContain('Geri açmak için son gün: 22 Ocak 2027 14:05.')
    expect(deleted.querySelector('a')).toBeNull()
    expect(focusedText()).toBe(tr.deleted_projects_heading)
    // The people are read again as well: they say which projects they are in.
    expect(api.calledWith(ACCOUNT_PEOPLE)).toHaveLength(2)
    expect(heading()).toBe('Örnek Yapı')
  })

  it('is sent once, however often the button is pressed, and Escape waits for the answer', async () => {
    const api = await open()
    const held = gate()
    api.routes.set(DELETE, held.handler)
    await ask()
    write(WRITTEN)
    const pressed = confirmButton()
    await click(pressed)
    expect(pressed.textContent).toBe(tr.project_delete_pending)
    await click(pressed)
    openDialog().dispatchEvent(new Event('cancel', { cancelable: true }))
    expect(dialog()).not.toBeNull()
    await held.release(ok({ restoreUntil: UNTIL }))
    expect(api.calledWith(DELETE)).toHaveLength(1)
    expect(dialog()).toBeNull()
  })

  it.each([
    [fail(409, 'name_mismatch'), tr.error_name_mismatch],
    [fail(403, 'forbidden'), tr.error_forbidden],
    [networkDown, tr.error_network_error],
  ])('a refusal is said on the page; the project stays', async (answer, text) => {
    const api = await open()
    api.routes.set(DELETE, answer)
    await ask()
    write(WRITTEN)
    await click(confirmButton())
    expect(dialog()).toBeNull()
    expect(focusedAlertText()).toBe(text)
    expect(words(projects())).toContain('Kuzey Sahası')
  })

  it('a list that cannot be read again is not shown as if it still held', async () => {
    const api = await open()
    await ask()
    write(WRITTEN)
    api.routes.set(LIST, networkDown)
    await click(confirmButton())
    expect(words(getContainer())).toContain(tr.error_network_error)
    expect(words(getContainer())).not.toContain('KZ-01')
    // It was done all the same, and that is still said.
    expect(said()).toBe(t('project_delete_done', { name: NAME, when: '22 Ocak 2027 14:05' }))
  })
})

describe('the deleted projects of the account', () => {
  const deleted = deletedProject()
  const place = (): HTMLElement => section(tr.deleted_projects_heading)

  it('are those of this account only; without one there is no such part', async () => {
    const other = deletedProject({ accountId: ACCOUNT_B, id: PROJECT_1, name: 'Başka Saha' })
    await open({ list: list([firm()], deleted, other) })
    expect(words(place())).toContain('Silinen Saha')
    expect(words(getContainer())).not.toContain('Başka Saha')
  })

  it('come back with "Geri aç", and the focus goes to the project', async () => {
    const api = await open({ list: list([firm()], deleted) })
    const back = projectSummary({ id: PROJECT_2, name: 'Silinen Saha', code: 'SS-01' })
    api.routes.set(LIST, list([firm({ projects: [mine, back] })]))
    await click(buttonIn(place(), tr.project_restore))
    expect(bodies(api, RESTORE)).toEqual([{}])
    expect(said()).toBe('“Silinen Saha” geri açıldı.')
    expect(focusedText()).toBe('Silinen Saha')
    expect(words(getContainer())).not.toContain(tr.deleted_projects_heading)
  })

  it('an archived one is behind a closed heading: the focus goes to that of the projects', async () => {
    const api = await open({ list: list([firm()], deleted) })
    const back = projectSummary({ id: PROJECT_2, name: 'Silinen Saha', status: 'archived' })
    api.routes.set(LIST, list([firm({ projects: [mine, back] })]))
    await click(buttonIn(place(), tr.project_restore))
    expect(focusedText()).toBe(tr.account_page_projects_heading)
  })

  it('is still said to have come back when the list cannot be read again', async () => {
    const api = await open({ list: list([firm()], deleted) })
    api.routes.set(LIST, networkDown)
    await click(buttonIn(place(), tr.project_restore))
    expect(words(getContainer())).toContain(tr.error_network_error)
    expect(said()).toBe('“Silinen Saha” geri açıldı.')
  })

  it('without its code when another project has it by now, and that is said', async () => {
    const api = await open({ list: list([firm()], deleted) })
    api.routes.set(RESTORE, ok({ codeDropped: true }))
    await click(buttonIn(place(), tr.project_restore))
    expect(said()).toBe(
      t('project_restore_done_without_code', { name: 'Silinen Saha', code: 'SS-01' }),
    )
  })

  it.each([
    ['limit_reached', tr.project_restore_no_room],
    ['project_restore_expired', tr.error_project_restore_expired],
  ])('%s is said in words of its own', async (code, text) => {
    const api = await open({ list: list([firm()], deleted) })
    api.routes.set(RESTORE, fail(409, code))
    await click(buttonIn(place(), tr.project_restore))
    expect(focusedAlertText()).toBe(text)
    expect(hasButton(place(), tr.project_restore)).toBe(true)
  })

  it('in a suspended account the projects have no "Sil"', async () => {
    await open({ list: list([firm({ status: 'suspended' })]) })
    expect(hasButton(projects(), tr.project_delete)).toBe(false)
  })
})

describe('the people in the account', () => {
  it('are not said to be in a deleted project, nor to hold the roles they had there', () => {
    const person = accountPerson({
      isOwner: false,
      projects: [accountPersonProject({ name: 'Silinen Saha', deleted: true })],
    })
    expect(personFacts(person, t, 'tr')).toEqual({ roles: '', where: '' })
  })
})

/** The heading of the open question. */
function headingOf(text: string): Element {
  const found = [...openDialog().querySelectorAll('h2')].find((one) => one.textContent === text)
  if (found === undefined) throw new Error(`no heading "${text}"`)
  return found
}
