import type { Locator, Page } from '@playwright/test'
import { expect } from './fixtures.ts'
import { anyCard, fact, type CardLog } from './record-card.ts'
import { button } from './screens.ts'
import type { Pointer } from './table-layout.ts'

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

export const grip = (page: Page, box: string): Locator =>
  designer(page).getByRole('button', { name: `${box} başlığını taşı`, exact: true })
/** The headings of a tab in the order they stand in on the page, by the name of the tab. */
export const inTab = (page: Page, name: string): Promise<readonly string[]> =>
  designer(page)
    .getByRole('region', { name: `${name} sekmesi`, exact: true })
    .getByRole('heading', { level: 4 })
    .allTextContents()
interface Rect {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}
const rectOf = async (one: Locator): Promise<Rect> => {
  const rect = await one.boundingBox()
  if (rect === null) throw new Error('not on the page')
  return rect
}
/** Holds a box by its grip until the page has moved on by itself so far that the other one is seen, and goes right over it. */
export async function holdOver(
  page: Page,
  pointer: Pointer,
  box: string,
  other: string,
): Promise<void> {
  const body = designer(page).locator('.filter-panel-body')
  await grip(page, box).scrollIntoViewIfNeeded()
  const [at, all, there] = [
    await rectOf(grip(page, box)),
    await rectOf(body),
    await rectOf(boxOf(page, other)),
  ]
  const x = at.x + at.width / 2
  await pointer.down(x, at.y + at.height / 2)
  await pointer.move(x, there.y > at.y ? all.y + all.height - 6 : all.y + 6)
  const topOf = async (): Promise<number> => (await rectOf(boxOf(page, other))).y
  // Clear of both edges: there the page would go on moving.
  await expect.poll(topOf).toBeGreaterThan(all.y + 70)
  await expect.poll(topOf).toBeLessThan(all.y + all.height - 90)
  await pointer.move(x, all.y + all.height / 2)
  await pointer.move(x, (await topOf()) + 4)
  await expect(boxOf(page, box)).toHaveClass(/is-dragged/)
  await expect(boxOf(page, other)).toHaveClass(/is-line-before/)
}
/** Lets go of it. What is on the page stays where it was, but for the room that the box takes and leaves. */
export async function letGo(
  page: Page,
  pointer: Pointer,
  box: string,
  other: string,
): Promise<void> {
  const [own, before] = [await rectOf(boxOf(page, box)), await rectOf(boxOf(page, other))]
  await pointer.up()
  await expect(boxOf(page, box)).not.toHaveClass(/is-dragged/)
  await expect(grip(page, box)).toBeFocused()
  await expect(grip(page, box)).toBeInViewport({ ratio: 1 })
  const { y } = await rectOf(boxOf(page, other))
  expect(Math.abs(y - before.y)).toBeLessThan(own.height + 60)
}
