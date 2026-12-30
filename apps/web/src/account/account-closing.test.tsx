import { describe, expect, it } from 'vitest'
import { section } from '../home/test-support.ts'
import { messages, translator, type Locale } from '../messages.ts'
import {
  ACCOUNT_PEOPLE,
  bodies,
  buttonIn,
  dialog,
  focusedText,
  hasButton,
  openDialog,
  said,
} from '../people/test-support.ts'
import { reopenMoment } from '../projects/use-account-closing.ts'
import { accountPath, accountPeoplePath, PATHS } from '../routing/routing.ts'
import { comeBackToTheTab } from '../shell/test-support.ts'
import {
  ACCOUNT_A,
  ACCOUNT_B,
  PROJECT_1,
  PROJECT_2,
  account,
  closedAccount,
  deletedProject,
  projectSummary,
  type AccountFixture,
  type ClosedAccountFixture,
  type DeletedProjectFixture,
} from '../test/fixtures.ts'
import {
  alertText,
  click,
  fail,
  fakeApi,
  flush,
  focusedAlertText,
  form,
  gate,
  goBack,
  heading,
  input,
  link,
  mountApp,
  networkDown,
  ok,
  setupDom,
  submit,
  type,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'
import { accountPeople } from '../test/people-fixtures.ts'

// Closing a company account on its page and opening it again from "Projelerim" (decision 0026, section 6).

const tr = messages.tr
const t = translator('tr')
const getContainer = setupDom()

const LIST = 'GET /api/projects'
const CLOSE = `POST /api/accounts/${ACCOUNT_A}/close`
const REOPEN = `POST /api/accounts/${ACCOUNT_A}/reopen`
const NAME = 'Örnek  Yapı'
const WRITTEN = 'Örnek Yapı'
const UNTIL = '2027-01-29T11:20:00.000Z'

interface Listed {
  readonly accounts?: readonly AccountFixture[]
  readonly closed?: readonly ClosedAccountFixture[]
  readonly deleted?: readonly DeletedProjectFixture[]
  readonly canCreate?: boolean
}
const list = ({ accounts = [], closed = [], deleted = [], canCreate = false }: Listed): Handler =>
  ok({ canCreateAccount: canCreate, accounts, closedAccounts: closed, deletedProjects: deleted })
const firm = account({ name: NAME })
const shut = closedAccount({ name: NAME, reopenUntil: UNTIL })
const allClosed = list({ closed: [shut], canCreate: true })

async function open(answer: Handler, path: string, locale: Locale = 'tr'): Promise<FakeApi> {
  const api = fakeApi({
    'GET /api/auth/me': ok({ user: { ...user, locale } }),
    [LIST]: answer,
    [ACCOUNT_PEOPLE]: ok(accountPeople({ people: [] })),
    [CLOSE]: ok({ reopenUntil: UNTIL }),
    [REOPEN]: ok({}),
  })
  await mountApp(api, { path })
  return api
}
const openPage = (listed: Listed = { accounts: [firm] }): Promise<FakeApi> =>
  open(list(listed), accountPath(ACCOUNT_A))
const openHome = (listed: Listed): Promise<FakeApi> => open(list(listed), PATHS.home)

const words = (place: Element): string => place.textContent.replace(/\s+/g, ' ').trim()
const page = (): string => words(getContainer())
const part = (): HTMLElement => section(tr.account_close_heading)
const ask = (): Promise<void> => click(buttonIn(part(), tr.account_close))
const confirmButton = (): HTMLButtonElement => buttonIn(openDialog(), tr.account_close)
const write = (name: string): void => {
  type(input(tr.account_close_name_label), name)
}
const closedPart = (): HTMLElement => section(tr.closed_accounts_heading)
const closedSaid = t('account_close_done', { name: WRITTEN, when: reopenMoment(UNTIL, 'tr') })

describe('the part of the page that closes the account', () => {
  it('has no button while there are projects, and says how many and that nobody waits 30 days', async () => {
    await openPage({
      accounts: [
        account({
          projects: [
            projectSummary({ id: PROJECT_1 }),
            projectSummary({ id: PROJECT_2, status: 'archived' }),
            projectSummary({ id: ACCOUNT_B, isDemo: true, demoReady: true }),
          ],
        }),
      ],
    })
    expect(words(part())).toBe(
      'Firma hesabını kapatKapatmak için önce bu hesaptaki 3 projeyi silin.' +
        'Projeler silinince hesabı hemen kapatabilirsiniz; silinen projelerin 30 günü beklenmez.',
    )
    expect(part().querySelector('button')).toBeNull()
  })

  it('is the last one, and there also while deleted projects still have their 30 days', async () => {
    await openPage({ accounts: [firm], deleted: [deletedProject()] })
    expect(hasButton(part(), tr.account_close)).toBe(true)
    const headings = [...getContainer().querySelectorAll('h2')].map((one) => one.textContent)
    expect(headings.at(-1)).toBe(tr.account_close_heading)
  })

  it('is not there in a suspended account', async () => {
    await openPage({ accounts: [account({ status: 'suspended' })] })
    expect(page()).not.toContain(tr.account_close_heading)
  })
})

describe('closing a company account', () => {
  it('asks first, and opens its button by the name as it is read', async () => {
    const api = await openPage()
    await ask()
    const asked = words(openDialog())
    expect(asked).toContain('“Örnek Yapı” firma hesabı kapatılsın mı?')
    expect(asked).toContain(tr.account_close_closes)
    expect(asked).toContain(tr.account_close_kept)
    expect(asked).not.toContain(tr.account_close_deleted)
    expect(focusedText()).toBe(tr.cancel)
    const closed = confirmButton()
    expect(closed.className).not.toContain('button-danger')
    expect(closed.getAttribute('aria-disabled')).toBe('true')
    const why = document.getElementById(closed.getAttribute('aria-describedby') ?? '')
    expect(why?.textContent).toBe(tr.account_close_name_hint)
    write('Örnek')
    await click(closed)
    expect(api.calledWith(CLOSE)).toHaveLength(0)
    write(WRITTEN)
    expect(closed.getAttribute('aria-disabled')).toBe('false')
  })

  it('says of the deleted projects of this account that their time goes on', async () => {
    await openPage({ accounts: [firm], deleted: [deletedProject()] })
    await ask()
    expect(words(openDialog())).toContain(tr.account_close_deleted)
  })

  it('and nothing of those of another account', async () => {
    await openPage({ accounts: [firm], deleted: [deletedProject({ accountId: ACCOUNT_B })] })
    await ask()
    expect(words(openDialog())).not.toContain(tr.account_close_deleted)
  })

  it('brings the person to "Projelerim", tells until when and puts the focus there', async () => {
    const api = await openPage()
    await ask()
    write(WRITTEN)
    api.routes.set(LIST, allClosed)
    await click(confirmButton())
    expect(bodies(api, CLOSE)).toEqual([{ name: WRITTEN }])
    expect(dialog()).toBeNull()
    expect(window.location.pathname).toBe(PATHS.home)
    expect(heading()).toBe(tr.projects_heading)
    expect(words(getContainer())).toContain(closedSaid)
    expect(words(closedPart())).toContain(
      `Örnek Yapı Geri açmak için son gün: ${reopenMoment(UNTIL, 'tr')}.`,
    )
    expect(focusedText()).toBe(tr.closed_accounts_heading)
  })

  it('says it once, not on every visit', async () => {
    const api = await openPage()
    await ask()
    write(WRITTEN)
    api.routes.set(LIST, allClosed)
    await click(confirmButton())
    const create = link(tr.account_create)
    if (create === undefined) throw new Error('no way to a new account')
    await click(create)
    await goBack()
    expect(words(closedPart())).toContain(WRITTEN)
    expect(said()).toBe('')
  })

  it('is still said when the list cannot be read afterwards', async () => {
    const api = await openPage()
    await ask()
    write(WRITTEN)
    api.routes.set(LIST, networkDown)
    await click(confirmButton())
    expect(page()).toContain(tr.error_network_error)
    expect(page()).toContain(closedSaid)
  })

  it('is sent once, however often the button is pressed, and Escape waits for the answer', async () => {
    const api = await openPage()
    const held = gate()
    api.routes.set(CLOSE, held.handler)
    await ask()
    write(WRITTEN)
    const pressed = confirmButton()
    await click(pressed)
    expect(pressed.textContent).toBe(tr.account_close_pending)
    await click(pressed)
    openDialog().dispatchEvent(new Event('cancel', { cancelable: true }))
    expect(dialog()).not.toBeNull()
    api.routes.set(LIST, allClosed)
    await held.release(ok({ reopenUntil: UNTIL }))
    expect(api.calledWith(CLOSE)).toHaveLength(1)
    expect(dialog()).toBeNull()
  })

  it('leaves the person where they have gone meanwhile', async () => {
    const api = await openHome({ accounts: [firm], canCreate: true })
    const there = link(tr.company_account_label)
    if (there === undefined) throw new Error('no way to the account')
    await click(there)
    const held = gate()
    api.routes.set(CLOSE, held.handler)
    await ask()
    write(WRITTEN)
    await click(confirmButton())
    await goBack()
    const create = link(tr.selection_account_create)
    if (create === undefined) throw new Error('no way to a new account')
    await click(create)
    api.routes.set(LIST, allClosed)
    await held.release(ok({ reopenUntil: UNTIL }))
    expect(window.location.pathname).toBe(PATHS.accountNew)
  })

  it.each([
    [fail(409, 'name_mismatch'), tr.error_name_mismatch],
    [fail(403, 'forbidden'), tr.error_forbidden],
    [fail(409, 'account_inactive'), tr.error_account_inactive],
    [networkDown, tr.error_network_error],
  ])('a refusal is said on the page, and it can be tried again', async (answer, text) => {
    const api = await openPage()
    api.routes.set(CLOSE, answer)
    await ask()
    write(WRITTEN)
    await click(confirmButton())
    expect(dialog()).toBeNull()
    expect(window.location.pathname).toBe(accountPath(ACCOUNT_A))
    expect(focusedAlertText()).toBe(text)
    expect(hasButton(part(), tr.account_close)).toBe(true)
  })

  it('a project opened meanwhile is shown, with why the account was not closed', async () => {
    const api = await openPage()
    api.routes.set(CLOSE, fail(409, 'account_projects_left'))
    await ask()
    write(WRITTEN)
    api.routes.set(LIST, list({ accounts: [account({ projects: [projectSummary()] })] }))
    await click(confirmButton())
    expect(focusedAlertText()).toBe(tr.error_account_projects_left)
    expect(words(section(tr.account_page_projects_heading))).toContain('Deneme Sahası')
    expect(words(part())).toContain('1 projeyi silin')
    expect(part().querySelector('button')).toBeNull()
  })

  it('closed by another owner, or by a request whose answer was lost, the page says so', async () => {
    const api = await openPage()
    api.routes.set(LIST, allClosed)
    await comeBackToTheTab()
    expect(heading()).toBe(NAME)
    expect(alertText()).toBe(tr.account_page_closed)
    expect(link(tr.back_to_projects)?.getAttribute('href')).toBe(PATHS.home)
  })

  it('and right away when the answer to the person was lost', async () => {
    const api = await openPage()
    api.routes.set(CLOSE, networkDown)
    await ask()
    write(WRITTEN)
    api.routes.set(LIST, allClosed)
    await click(confirmButton())
    expect(focusedAlertText()).toBe(tr.account_page_closed)
    const back = link(tr.back_to_projects)
    if (back === undefined) throw new Error('no way back')
    await click(back)
    expect(words(closedPart())).toContain(WRITTEN)
    expect(page()).not.toContain('Yeni proje')
  })

  it('with its question open: the focus goes to what is said', async () => {
    const api = await openPage()
    await ask()
    api.routes.set(LIST, allClosed)
    await comeBackToTheTab()
    expect(dialog()).toBeNull()
    expect(focusedAlertText()).toBe(tr.account_page_closed)
  })

  it('the page of its people says so too, with nobody on it to be changed', async () => {
    await open(allClosed, accountPeoplePath(ACCOUNT_A))
    expect(alertText()).toBe(tr.account_page_closed)
    expect(getContainer().querySelectorAll('main button')).toHaveLength(0)
  })
})

describe('the closed accounts', () => {
  it('whoever has nothing else reads of them and not the welcome, and can open a new one', async () => {
    await openHome({ closed: [shut], canCreate: true })
    expect(heading()).toBe(tr.projects_heading)
    expect(page()).not.toContain(tr.welcome_company_heading)
    expect(words(closedPart())).toContain(tr.closed_accounts_note)
    expect(page()).toContain('Açık bir firma hesabınız yok. Firma hesabı oluştur')
    expect(link(tr.account_create)?.getAttribute('href')).toBe(PATHS.accountNew)
    expect(link(tr.selection_invite_open)).toBeDefined()
  })

  it('without the right to a new one there is no way to it', async () => {
    await openHome({ closed: [shut] })
    expect(link(tr.account_create)).toBeUndefined()
    expect(page()).toContain(tr.account_limit_note)
  })

  it('beside an open one nobody reads that there is none', async () => {
    await openHome({ accounts: [account({ id: ACCOUNT_B })], closed: [shut], canCreate: true })
    expect(page()).not.toContain(tr.closed_accounts_only)
    expect(link(tr.selection_account_create)).toBeDefined()
  })

  it('a search leaves them out, and closing one ends the search', async () => {
    const many = account({
      id: ACCOUNT_B,
      name: 'Büyük Firma',
      projects: Array.from({ length: 11 }, (_, n) =>
        projectSummary({ id: `project-${String(n)}`, name: `Saha ${String(n)}` }),
      ),
    })
    const busy = account({ name: NAME, projects: [projectSummary({ name: 'Örnek Saha' })] })
    const api = await openHome({ accounts: [busy, many], closed: [closedAccount({ id: 'old' })] })
    type(input(tr.selection_search_label), 'örnek')
    await flush()
    expect(page()).not.toContain(tr.closed_accounts_heading)
    const there = getContainer().querySelector<HTMLAnchorElement>(
      `a[href="${accountPath(ACCOUNT_A)}"]`,
    )
    if (there === null) throw new Error('no way to the account')
    await click(there)
    api.routes.set(LIST, list({ accounts: [firm, many] }))
    await comeBackToTheTab()
    await ask()
    write(WRITTEN)
    api.routes.set(LIST, list({ accounts: [many], closed: [shut] }))
    await click(confirmButton())
    expect(input(tr.selection_search_label).value).toBe('')
    expect(words(closedPart())).toContain(WRITTEN)
  })

  it('are not there when there are none', async () => {
    await openHome({ accounts: [firm] })
    expect(page()).not.toContain(tr.closed_accounts_heading)
  })

  it('a deleted project in one says what comes first, and has no button', async () => {
    await openHome({
      closed: [shut],
      deleted: [
        deletedProject({ canRestore: false }),
        deletedProject({ id: PROJECT_1, accountId: ACCOUNT_B, name: 'Başka Saha' }),
      ],
    })
    const rows = [...section(tr.deleted_projects_heading).querySelectorAll('li')]
    expect(rows.map(words)).toEqual([
      expect.stringContaining(
        'Geri açmak için önce firma hesabını geri açın. Son gün: 22 Ocak 2027 14:05.',
      ),
      expect.stringContaining('Geri açmak için son gün: 22 Ocak 2027 14:05.'),
    ])
    expect(rows.map((one) => hasButton(one, tr.project_restore))).toEqual([false, true])
  })

  it('in English', async () => {
    await open(allClosed, PATHS.home, 'en')
    expect(words(section(messages.en.closed_accounts_heading))).toContain(
      `You can reopen it until ${reopenMoment(UNTIL, 'en')}.`,
    )
    expect(page()).toContain('You have no open company account. Create company account')
  })
})

describe('opening one again', () => {
  const reopen = (): Promise<void> => click(buttonIn(closedPart(), tr.account_reopen))

  it('puts it back in the list, says so, and the focus goes to it', async () => {
    const api = await openHome({ closed: [shut], canCreate: true })
    api.routes.set(LIST, list({ accounts: [firm], deleted: [deletedProject()] }))
    await reopen()
    expect(bodies(api, REOPEN)).toEqual([{}])
    expect(words(getContainer())).toContain('“Örnek Yapı” geri açıldı.')
    expect(page()).not.toContain(tr.closed_accounts_heading)
    expect(document.activeElement?.textContent).toBe(NAME)
    // Its deleted project does not come by itself, but can by now.
    expect(hasButton(section(tr.deleted_projects_heading), tr.project_restore)).toBe(true)
  })

  it('is sent once on a double press', async () => {
    const api = await openHome({ closed: [shut] })
    const held = gate()
    api.routes.set(REOPEN, held.handler)
    await reopen()
    await reopen()
    await held.release(ok({}))
    expect(api.calledWith(REOPEN)).toHaveLength(1)
  })

  it('is still said when the list cannot be read afterwards', async () => {
    const api = await openHome({ closed: [shut] })
    api.routes.set(LIST, networkDown)
    await reopen()
    expect(page()).toContain(tr.error_network_error)
    expect(page()).toContain('“Örnek Yapı” geri açıldı.')
  })

  it.each([
    ['account_reopen_limit', 'önce yeni hesabınızı kapatın'],
    ['account_reopen_creator_limit', 'önce onun kapatması gerekir'],
    ['account_reopen_expired', 'süresi doldu'],
  ])('%s is said in words of its own, over a list that is read again', async (code, text) => {
    const api = await openHome({ closed: [shut] })
    api.routes.set(REOPEN, fail(409, code))
    api.routes.set(
      LIST,
      list({ accounts: [account({ id: ACCOUNT_B, name: 'Yeni Firma' })], closed: [shut] }),
    )
    await reopen()
    expect(focusedAlertText()).toContain(text)
    expect(link('Yeni Firma')).toBeUndefined()
    expect(section('Yeni Firma')).toBeDefined()
    expect(hasButton(closedPart(), tr.account_reopen)).toBe(true)
  })

  it('a lost answer can be asked for again', async () => {
    const api = await openHome({ closed: [shut] })
    api.routes.set(REOPEN, networkDown)
    await reopen()
    expect(focusedAlertText()).toBe(tr.error_network_error)
    api.routes.set(REOPEN, ok({}))
    api.routes.set(LIST, list({ accounts: [firm] }))
    await reopen()
    expect(alertText()).toBe('')
    expect(page()).toContain('“Örnek Yapı” geri açıldı.')
  })
})

describe('a new account', () => {
  it('is refused in words of its own after many were closed', async () => {
    const api = await open(list({ canCreate: true }), PATHS.accountNew)
    api.routes.set('POST /api/accounts', fail(409, 'closed_accounts_full'))
    type(input(tr.account_name_label), 'Örnek Yapı')
    await submit(form())
    await flush()
    expect(focusedAlertText()).toBe(tr.error_closed_accounts_full)
  })
})
