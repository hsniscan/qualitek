import { expect, type Locator, type Page } from '@playwright/test'
import type { Person } from './people.ts'
import type { Visitor } from './visitor.ts'

// What a person does on the Turkish screens, found the way a person finds it: by role and by
// the words on it. The words are written out here and in the tests on purpose: a text that
// changes by accident is found by them.

export const SUBCONTRACTOR_ROLE = 'Taşeron kalite sorumlusu'

export const heading = (page: Page, name: string): Locator =>
  page.getByRole('heading', { level: 1, name, exact: true })
export const button = (scope: Page | Locator, name: string): Locator =>
  scope.getByRole('button', { name, exact: true })
export const link = (scope: Page | Locator, name: string): Locator =>
  scope.getByRole('link', { name, exact: true })
/** The box beside a package or a role. */
export const box = (page: Page, name: string): Locator =>
  page.getByRole('checkbox', { name, exact: true })
/** Presses the words beside a box: the label lies over the whole line, the box included. */
export const press = (page: Page, name: string): Promise<void> =>
  page
    .locator('label')
    .filter({ has: box(page, name) })
    .click()
/** A card, named by its heading. */
export const card = (page: Page, name: string): Locator =>
  page.getByRole('region', { name, exact: true })
/** The row of a person, an invitation or a party. */
export const row = (scope: Locator, text: string): Locator =>
  scope.getByRole('listitem').filter({ hasText: text })
export const alert = (page: Page, text: string): Locator =>
  page.getByRole('alert').filter({ hasText: text })

/** The menu of the open project; a phone has it in the panel. */
export const menu = (page: Page): Locator => page.getByRole('navigation', { name: 'Ana menü' })
/** The menu names the project that is open, on every page of it. */
export const expectProject = (page: Page, name: string): Promise<void> =>
  expect(page.getByRole('button', { name: `Proje değiştir: ${name}, ` })).toBeVisible()
/** The tab was away and is looked at again; what a browser says then is said here. */
export const comeBackToTheTab = (page: Page): Promise<void> =>
  page.evaluate(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })

/** The address without its host. A failure shows it, so never for a page that may hold a key. */
export const expectPath = (page: Page, path: string): Promise<void> =>
  expect(page).toHaveURL((url) => `${url.pathname}${url.search}` === path)

/** The heading of the page and the title of the tab say the same short thing. */
export async function expectPage(page: Page, name: string): Promise<void> {
  await expect(heading(page, name)).toBeVisible()
  await expect(page).toHaveTitle(`${name} – Qualitek`)
}

async function fillSignIn(page: Page, person: Person, email: string): Promise<void> {
  await page.getByRole('textbox', { name: 'E-posta' }).fill(email)
  await person.password.use((value) => page.getByLabel('Parola', { exact: true }).fill(value))
}

export async function signIn(page: Page, person: Person): Promise<void> {
  await expectPage(page, 'Giriş yap')
  await fillSignIn(page, person, person.email)
  await button(page, 'Giriş yap').click()
}

export async function signOut(page: Page): Promise<void> {
  await button(page.getByRole('group', { name: 'Hesap' }), 'Çıkış yap').click()
}

/** Fills the registration form; `typed` is the address as the person writes it. */
export async function registerOnScreen(page: Page, person: Person, typed: string): Promise<void> {
  await expectPage(page, 'Hesap oluştur')
  await page.getByRole('textbox', { name: 'Ad Soyad' }).fill(person.name)
  await fillSignIn(page, person, typed)
  await button(page, 'Hesap oluştur').click()
}

export const expectSignedInAs = (page: Page, person: Person): Promise<void> =>
  expect(page.getByRole('group', { name: 'Hesap' })).toContainText(person.name)

/** Answers a question with its main button; its name is that of the button that asked it. */
export async function confirm(page: Page, title: string, answer: string): Promise<void> {
  const dialog = page.getByRole('dialog', { name: title, exact: true })
  await button(dialog, answer).click()
  await expect(dialog).toBeHidden()
}

/** The link as the inviter sees it. It is a secret: read it, never compare it in an assertion. */
export const linkField = (page: Page): Locator =>
  card(page, 'Davet bağlantısı').getByRole('textbox', { name: 'Davet bağlantısı' })

/** The box for a link that came as a text; empty again once the link is opened. */
export const pasteField = (page: Page): Locator =>
  page.getByRole('textbox', { name: 'Bağlantı geldiyse buraya yapıştırın' })

/** Every address of the tab's own history, the ones the back button leads to. */
export async function historyOf({ page, context }: Visitor): Promise<string> {
  const session = await context.newCDPSession(page)
  const { entries } = await session.send('Page.getNavigationHistory')
  await session.detach()
  return entries.map(({ url }) => url).join('\n')
}
