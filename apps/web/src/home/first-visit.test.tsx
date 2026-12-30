import { describe, expect, it } from 'vitest'
import { messages, type Locale } from '../messages.ts'
import { PATHS } from '../routing/routing.ts'
import { comeBackToTheTab } from '../shell/test-support.ts'
import { ACCOUNT_B, account, projectSummary, type AccountFixture } from '../test/fixtures.ts'
import {
  click,
  fakeApi,
  gate,
  heading,
  link,
  mountApp,
  ok,
  setupDom,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'

// Somebody without a company account and without a project: two ways to begin (decision 0017, §4).

const tr = messages.tr
const getContainer = setupDom()
const LIST = 'GET /api/projects'
const list = (canCreateAccount: boolean, ...accounts: readonly AccountFixture[]): Handler =>
  ok({ canCreateAccount, closedAccounts: [], deletedProjects: [], accounts })
/** Nothing of it is open to them: the project they had joined is gone from the list. */
const empty = account({ id: ACCOUNT_B, role: 'member', canCreateProject: false, projects: [] })

async function open(answer: Handler, locale: Locale = 'tr'): Promise<FakeApi> {
  const api = fakeApi({ 'GET /api/auth/me': ok({ user: { ...user, locale } }), [LIST]: answer })
  await mountApp(api, { path: PATHS.home })
  return api
}
const way = (name: string): Element => {
  const found = [...getContainer().querySelectorAll('.way')].find(
    (one) => one.querySelector('h2')?.textContent === name,
  )
  if (found === undefined) throw new Error(`no way "${name}"`)
  return found
}
const headings = (): readonly string[] =>
  [...getContainer().querySelectorAll('h1, h2')].map((one) => one.textContent)

describe('the first visit', () => {
  it.each(['tr', 'en'] as const)('asks how to begin, with two ways: %s', async (locale) => {
    const words = messages[locale]
    await open(list(true), locale)
    expect(headings()).toEqual([
      words.welcome_heading,
      words.welcome_company_heading,
      words.welcome_invitation_heading,
    ])
    expect(document.title).toBe(`${words.welcome_heading} – Qualitek`)
    expect(getContainer().textContent).toContain(words.welcome_hint)
    expect(getContainer().textContent).not.toContain(words.selection_invite_open)
  })

  it('leads the one who starts to the form, in three steps told beforehand', async () => {
    await open(list(true))
    const company = way(tr.welcome_company_heading)
    expect([...company.querySelectorAll('li')].map(({ textContent }) => textContent)).toEqual([
      'Firma hesabını açın.',
      'İlk projenizi oluşturun.',
      'Ekibinizi projeye davet edin.',
    ])
    const start = company.querySelector('a')
    expect(start?.textContent).toBe(tr.account_create)
    expect(start?.getAttribute('href')).toBe(PATHS.accountNew)
    expect(start?.className).toContain('button-primary')
  })

  // Whose host's account is suspended has nothing in the list (decision 0017, "2-3 notları"): they
  // must not spend the one account they may open on it.
  it.each([
    ['nothing at all', []],
    ['an account without a project for them', [empty]],
  ])('tells the one invited what to do and what not: %s', async (_what, accounts) => {
    await open(list(true, ...accounts))
    const invited = way(tr.welcome_invitation_heading)
    expect(invited.textContent).toContain('Firma hesabı açmanız gerekmez.')
    expect(invited.textContent).toContain(
      'Katıldığınız bir proje burada görünmüyorsa şu an size açık değildir; sizi davet eden kişiye sorun.',
    )
    expect(invited.querySelector('.own-address')?.textContent).toContain(user.email)
    expect(invited.querySelector('textarea')).not.toBeNull()
  })

  it('says why there is no way to an account for who may open none; the other way stays', async () => {
    await open(list(false))
    const company = way(tr.welcome_company_heading)
    expect(company.querySelector('a, button')).toBeNull()
    expect(company.textContent).toContain('Yeni bir firma hesabı açamıyorsunuz.')
    expect(company.textContent).toContain(tr.account_limit_reached)
    expect(way(tr.welcome_invitation_heading).querySelector('textarea')).not.toBeNull()
  })

  it('is over with the first account or project', async () => {
    const api = await open(list(true))
    api.routes.set(LIST, list(false, account({ projects: [projectSummary()] })))
    await comeBackToTheTab()
    expect(heading()).toBe(tr.projects_heading)
    expect(document.title).toBe(`${tr.projects_heading} – Qualitek`)
    expect(getContainer().querySelector('.way')).toBeNull()
  })

  it('is not shown before it is known; the heading only changes its words', async () => {
    const held = gate()
    await open(held.handler)
    expect(heading()).toBe(tr.projects_heading)
    const title = getContainer().querySelector('h1')
    await held.release(list(true))
    // The same heading: a focus on it stays.
    expect(getContainer().querySelector('h1')).toBe(title)
    expect(heading()).toBe(tr.welcome_heading)
  })
})

describe('under the list', () => {
  it.each([true, false])('is the way to open a link; an account may be opened: %s', async (can) => {
    await open(list(can, account({ projects: [projectSummary()] })))
    const notes = [...getContainer().querySelectorAll('.page-note')].map((one) => one.textContent)
    expect(notes).toEqual([
      'Yeni bir davet mi bekliyorsunuz? Davet bağlantısını aç',
      can ? tr.selection_account_create : `${tr.account_limit_note} ${tr.selection_limit_details}`,
    ])
    const toLink = link(tr.selection_invite_open)
    if (toLink === undefined) throw new Error('no way to the page')
    await click(toLink)
    expect(window.location.pathname).toBe(PATHS.invite)
    expect(getContainer().querySelector('textarea')).not.toBeNull()
  })
})
