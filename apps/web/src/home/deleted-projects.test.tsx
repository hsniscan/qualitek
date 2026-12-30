import { describe, expect, it } from 'vitest'
import { messages, type Locale } from '../messages.ts'
import { buttonIn, focusedText, hasButton, said } from '../people/test-support.ts'
import { PATHS } from '../routing/routing.ts'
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
  fakeApi,
  heading,
  link,
  mountApp,
  ok,
  setupDom,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'
import { section } from './test-support.ts'

// Who is told that a project was deleted, under the list of the projects (decision 0026, section 3).

const tr = messages.tr
const getContainer = setupDom()
const LIST = 'GET /api/projects'
const RESTORE = `POST /api/accounts/${ACCOUNT_A}/projects/${PROJECT_2}/restore`

const list = (
  accounts: readonly AccountFixture[],
  ...deletedProjects: readonly DeletedProjectFixture[]
): Handler => ok({ canCreateAccount: true, closedAccounts: [], accounts, deletedProjects })
/** Somebody else's, as a subcontractor sees it. */
const theirs = deletedProject({
  accountId: ACCOUNT_B,
  accountName: 'Deneme Yatırım',
  canRestore: false,
})

async function open(answer: Handler, locale: Locale = 'tr'): Promise<FakeApi> {
  const api = fakeApi({
    'GET /api/auth/me': ok({ user: { ...user, locale } }),
    [LIST]: answer,
    [RESTORE]: ok({ codeDropped: false }),
  })
  await mountApp(api, { path: PATHS.home })
  return api
}
const words = (place: Element): string => place.textContent.replace(/\s+/g, ' ').trim()

describe('the note on a deleted project', () => {
  it('says to a subcontractor who deleted it, whose it was and when it is gone; nothing opens it', async () => {
    const elsewhere = account({
      id: ACCOUNT_B,
      role: null,
      canCreateProject: false,
      projects: [projectSummary()],
    })
    await open(list([elsewhere], theirs))
    const place = section(tr.deleted_projects_heading)
    expect([...place.querySelectorAll('li')].map(words)).toEqual([
      'Silinen Saha SS-01 Deneme Yatırım ' +
        'Bu projeyi hesap sahibi sildi. 22 Ocak 2027 gününden sonra kalıcı olarak silinir.',
    ])
    expect(place.querySelector('a')).toBeNull()
    expect(hasButton(place, tr.project_restore)).toBe(false)
  })

  it('somebody whose only project was deleted reads the note, not the welcome', async () => {
    await open(list([], theirs))
    expect(heading()).toBe(tr.projects_heading)
    expect(words(section(tr.deleted_projects_heading))).toContain('Bu projeyi hesap sahibi sildi.')
    expect(words(getContainer())).not.toContain(tr.welcome_company_heading)
    // The ways on are still there.
    expect(link(tr.selection_invite_open)).toBeDefined()
    expect(link(tr.selection_account_create)).toBeDefined()
  })

  it('is not there when nothing was deleted', async () => {
    await open(list([account({ projects: [projectSummary()] })]))
    expect(words(getContainer())).not.toContain(tr.deleted_projects_heading)
  })

  it('in English', async () => {
    await open(list([], theirs), 'en')
    expect(words(section(messages.en.deleted_projects_heading))).toContain(
      'The account owner deleted this project. It is deleted for good after January 22, 2027.',
    )
  })
})

describe('an owner on the same page', () => {
  it('opens the project again; the last one leaves the list and the focus is not lost', async () => {
    const api = await open(list([account()], deletedProject()))
    const place = section(tr.deleted_projects_heading)
    expect(words(place)).toContain('Geri açmak için son gün: 22 Ocak 2027 14:05.')
    const button = buttonIn(place, tr.project_restore)
    button.focus()
    const back = projectSummary({ id: PROJECT_2, name: 'Silinen Saha' })
    api.routes.set(LIST, list([account({ projects: [projectSummary({ id: PROJECT_1 }), back] })]))
    await click(button)
    expect(api.calledWith(RESTORE)).toHaveLength(1)
    expect(said()).toBe('“Silinen Saha” geri açıldı.')
    expect(link('Silinen Saha')).toBeDefined()
    expect(words(getContainer())).not.toContain(tr.deleted_projects_heading)
    expect(focusedText()).toBe(tr.projects_heading)
  })
})
