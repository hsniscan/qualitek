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
/** Of what is seen, for `toBeInViewport`: scrolled to by itself it may lack a part of a pixel. */
export const WHOLE = 0.98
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
/** What is held, and by what. */
interface Held {
  readonly item: Locator
  readonly grip: Locator
}
const heldBox = (page: Page, box: string): Held => ({
  item: boxOf(page, box),
  grip: grip(page, box),
})
/** A tab with all its boxes, on the page of the card. */
export const tabOf = (page: Page, name: string): Locator => boxOf(page, `${name} sekmesi`)
export const tabGrip = (page: Page, name: string): Locator =>
  designer(page).getByRole('button', { name: `${name} sekmesini taşı`, exact: true })
const heldTab = (page: Page, name: string): Held => ({
  ...{ item: tabOf(page, name), grip: tabGrip(page, name) },
})
/** Holds it by its grip until the page has moved on by itself so far that the other one is seen, and goes right over it. */
async function carryOver(page: Page, pointer: Pointer, held: Held, other: Locator): Promise<void> {
  const body = designer(page).locator('.filter-panel-body')
  // For a moment after the page has come nothing on it is taken hold of.
  await expect(held.grip).toBeEnabled()
  await held.grip.scrollIntoViewIfNeeded()
  const [at, all, there] = [await rectOf(held.grip), await rectOf(body), await rectOf(other)]
  const [x, isDown] = [at.x + at.width / 2, there.y > at.y]
  await pointer.down(x, at.y + at.height / 2)
  await pointer.move(x, isDown ? all.y + all.height - 6 : all.y + 6)
  const topOf = async (): Promise<number> => (await rectOf(other)).y
  const isAtTheEnd = (): Promise<boolean> =>
    body.evaluate(
      (one, down) =>
        down ? one.scrollTop + one.clientHeight >= one.scrollHeight - 1 : one.scrollTop === 0,
      isDown,
    )
  // Clear of both edges: there the page would go on moving, but where it is at its end. Looked at often: it soon goes
  // past one in the middle of it.
  const isClear = async (): Promise<boolean> => {
    const top = await topOf()
    return (top > all.y + 70 && top < all.y + all.height - 90) || (await isAtTheEnd())
  }
  await expect.poll(isClear, { intervals: [20] }).toBe(true)
  await pointer.move(x, all.y + all.height / 2)
  await pointer.move(x, (await topOf()) + 4)
  await expect(held.item).toHaveClass(/is-dragged/)
  await expect(other).toHaveClass(/is-line-before/)
}
async function isLetGo(page: Page, pointer: Pointer, held: Held): Promise<void> {
  await pointer.up()
  await expect(held.item).not.toHaveClass(/is-dragged/)
  await expect(held.grip).toBeFocused()
  await expect(held.grip).toBeInViewport({ ratio: WHOLE })
}
/** A box, over another one. */
export const holdOver = (page: Page, pointer: Pointer, box: string, other: string): Promise<void> =>
  carryOver(page, pointer, heldBox(page, box), boxOf(page, other))
/** Lets go of it. What is on the page stays where it was, but for the room that the box takes and leaves. */
export async function letGo(
  page: Page,
  pointer: Pointer,
  box: string,
  other: string,
): Promise<void> {
  const [own, before] = [await rectOf(boxOf(page, box)), await rectOf(boxOf(page, other))]
  await isLetGo(page, pointer, heldBox(page, box))
  const { y } = await rectOf(boxOf(page, other))
  expect(Math.abs(y - before.y)).toBeLessThan(own.height + 60)
}
/** A tab, to the left of another one. */
export async function dragTab(
  page: Page,
  pointer: Pointer,
  name: string,
  other: string,
): Promise<void> {
  await carryOver(page, pointer, heldTab(page, name), tabOf(page, other))
  await isLetGo(page, pointer, heldTab(page, name))
}
/** The tabs in the order they stand in on the page. */
export const tabsOf = (page: Page): Promise<readonly string[]> =>
  designer(page)
    .getByRole('heading', { level: 3, name: / sekmesi$/u })
    .allTextContents()
    .then((all) => all.map((one) => one.replace(/ sekmesi$/u, '')))
/** Nothing runs out of "Kartı düzenle", and a finger can hit everything on it; what lies under it is not looked at. */
export async function fits(page: Page): Promise<void> {
  const wide = await designer(page).evaluate((panel) => {
    const { right } = panel.getBoundingClientRect()
    const over = [...panel.querySelectorAll('*')].filter(
      (one) => one.getBoundingClientRect().right > right + 1,
    )
    const moves = [panel, ...panel.querySelectorAll('.filter-panel-body')].filter(
      (one) => one.scrollWidth > one.clientWidth,
    )
    return [...over, ...moves].map((one) => `${one.tagName} ${one.textContent.slice(0, 40)}`)
  })
  expect(wide).toEqual([])
  const low = await designer(page)
    .locator('button, select, input[type="text"], label:has(input)')
    .evaluateAll((all) =>
      all.filter((one) => one.getBoundingClientRect().height < 44).map((one) => one.textContent),
    )
  expect(low).toEqual([])
}

/** What the server calls neither by a name of the project nor by one that it keeps for itself. */
const OWN_WORDS: Readonly<Record<string, string>> = {
  ...{ general: 'Genel', parents: 'Bağlı olduğu kayıtlar' },
  ...{ rest: 'Öteki bilgiler', custom: 'Ek alanlar' },
}
interface Told {
  readonly id: string
  readonly label: { readonly tr: string } | null
}
interface ToldField {
  readonly name: string
}
export interface StoredCard {
  readonly tabs: readonly (Told & {
    readonly boxes: readonly (Told & {
      readonly off?: true
      readonly fields: readonly ToldField[]
    })[]
  })[]
  readonly hidden: readonly ToldField[]
}
/** The card of a weld as the server has it for everybody, read from it and from no page. */
export async function storedCard({ owner, project }: CardLog): Promise<StoredCard> {
  const { origin } = new URL(owner.page.url())
  const read = async (path: string): Promise<unknown> => {
    const response = await owner.context.request.get(`${origin}${path}`)
    return ((await response.json()) as { readonly data: unknown }).data
  }
  const { user } = (await read('/api/auth/me')) as { readonly user: { readonly id: string } }
  const at = `/api/projects/${project.projectId}/cards/weld/design?person=${user.id}`
  const { tabs, hidden } = (await read(at)) as StoredCard
  return { tabs, hidden }
}
const wordOf = ({ id, label }: Told): string => label?.tr ?? OWN_WORDS[id] ?? '?'
/** The headings of each tab, in their order. */
export const headingsIn = ({ tabs }: StoredCard): Readonly<Record<string, readonly string[]>> =>
  Object.fromEntries(tabs.map((tab) => [wordOf(tab), tab.boxes.map(wordOf)]))
/** What each heading has under it and whether it is closed, wherever it stands. */
export const insideOf = ({ tabs, hidden }: StoredCard): Readonly<Record<string, object>> => ({
  ...Object.fromEntries(
    tabs.flatMap(({ boxes }) =>
      boxes.map((box) => [
        wordOf(box),
        { isOff: box.off === true, fields: box.fields.map(({ name }) => name) },
      ]),
    ),
  ),
  hidden,
})
