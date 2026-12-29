import type { Locator, Page } from '@playwright/test'
import { expect } from './fixtures.ts'
import { anyCard, fact, type CardLog } from './record-card.ts'
import { button } from './screens.ts'

// "Kartı düzenle" over the card of a weld (decision 0032, 7c), as the tests of it find it on the page.

export const designer = (page: Page): Locator => page.locator('dialog.filter-panel:has(.card-step)')
export const pageOf = (page: Page): Locator => designer(page).getByRole('heading', { level: 2 })
/** A heading with what stands under it; of the tab it is in, where one is named. */
export const boxOf = (page: Page, name: string): Locator =>
  designer(page).getByRole('region', { name, exact: true })
export const field = (scope: Locator, name: string): Locator =>
  scope.getByRole('checkbox', { name, exact: true })
export const where = (page: Page): Locator => designer(page).getByRole('menu')
export const target = (page: Page, name: string | RegExp): Locator =>
  where(page).getByRole('menuitem', { name, exact: true })
export const summary = (page: Page): Locator => designer(page).locator('.design-effect')
/** What is said on the card once it was saved. */
export const strip = (page: Page): Locator => anyCard(page).locator('.card-saved')
/** Of the card, by the name over it. */
export const cardSection = (page: Page, name: string): Locator =>
  anyCard(page).getByRole('region', { name, exact: true })

/** The card of the first weld, with everything on it. */
export async function openCard(page: Page, log: CardLog, n = 0): Promise<void> {
  await page.goto(log.cardOf(log.weld(n)))
  await expect(fact(anyCard(page), 'Isometric')).toHaveText(/^ISO-/)
}
export async function openDesigner(page: Page): Promise<void> {
  await button(anyCard(page), 'Kartı düzenle').click()
  await expect(button(designer(page), 'Devam')).toBeEnabled()
}
export async function choose(page: Page, names: readonly string[]): Promise<void> {
  for (const name of names) await field(designer(page), name).check()
}
/** Chooses them, and a place for them in the list. */
export async function moveTo(page: Page, names: readonly string[], to: string): Promise<void> {
  await choose(page, names)
  await button(designer(page), 'Taşı').click()
  await target(page, to).click()
}
export const nameIt = (page: Page, label: string, name: string): Promise<void> =>
  designer(page).getByRole('textbox', { name: label, exact: true }).fill(name)
/** Those in a new box of "Genel". */
export async function intoNewBox(page: Page, names: readonly string[], box: string): Promise<void> {
  await moveTo(page, names, 'Genel’de yeni başlık…')
  await nameIt(page, 'Başlığın adı', box)
  await button(designer(page), 'Tamam').click()
  await expect(boxOf(page, box)).toBeVisible()
}
/** Whether a box is on the card of anybody; on the page of the box as well. */
export const onCard = (page: Page, box: string): Locator =>
  designer(page).getByRole('switch', { name: `${box} başlığı kartta görünsün`, exact: true })
/** The page of a box that is there already. */
export async function editBox(page: Page, box: string): Promise<void> {
  await button(designer(page), `Düzenle: ${box}`).click()
  await expect(pageOf(page)).toHaveText('Başlığı düzenle')
}
/** The page of a tab that is there already. */
export async function editTab(page: Page, tab: string): Promise<void> {
  await button(designer(page), `Düzenle: ${tab} sekmesi`).click()
  await expect(pageOf(page)).toHaveText('Sekmeyi düzenle')
}
/** What is over each part of the card, from the top. */
export const headingsOf = async (page: Page): Promise<readonly string[]> =>
  anyCard(page).getByRole('tabpanel').getByRole('heading').allTextContents()
export async function toSummary(page: Page): Promise<void> {
  await button(designer(page), 'Devam').click()
  await expect(pageOf(page)).toHaveText('Kaydetmeden önce')
}
export async function saveCard(page: Page): Promise<void> {
  await button(designer(page), 'Herkes için kaydet').click()
  await expect(designer(page)).toHaveCount(0)
  await expect(strip(page)).toContainText('Weld kartı herkes için değişti.')
}
