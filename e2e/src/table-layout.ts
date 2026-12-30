import type { Locator, Page } from '@playwright/test'
import { expect } from './fixtures.ts'
import { button } from './screens.ts'
import { columns, heading, openPanel, panel } from './table-design.ts'
import { table } from './weld-cells.ts'

// "Sıra ve görünüm" (decision 0031, 6b-6): the order of the weld log for everybody, and what starts hidden in it, as the
// tests of it find them on the page.

/** Of the ready weld log, behind the columns that always stand at the left. */
export const READY = [
  ...['Firma', 'Area', 'Line', 'Isometric, Revision', 'Weld type', 'Shop / field', 'Diameter'],
  ...['Wall thickness', 'Piping class', 'Fluid code'],
]

/** The first columns behind the frozen ones, as the table is drawn. */
export const inTable = (page: Page, n: number): Promise<readonly (string | null)[]> =>
  table(page)
    .getByRole('columnheader')
    .evaluateAll((all) =>
      all
        .toSorted((a, b) => Number(a.ariaColIndex) - Number(b.ariaColIndex))
        .map((one) => one.getAttribute('aria-label')),
    )
    .then((names) => names.slice(3, 3 + n))
export const expectInTable = (page: Page, names: readonly string[]): Promise<void> =>
  expect.poll(() => inTable(page, names.length)).toEqual(names)

const list = (page: Page): Locator => panel(page).locator('.layout-list > .layout-row')
/** Of a column or a group, on the page "Sıra ve görünüm". */
export const place = (page: Page, name: string): Locator =>
  list(page).filter({
    has: page.getByRole('button', { name: new RegExp(`^${name}: (?:taşı|kapat)$`) }),
  })
/** Its box: whether everybody has it in the table. */
export const shownBox = (page: Page, name: string): Locator =>
  place(page, name).getByRole('checkbox', { name, exact: true })
/** The first of them, without what stands beside the names. */
export const inDraft = (page: Page, n: number): Promise<readonly string[]> =>
  list(page)
    .locator('> .layout-line > .layout-name')
    .evaluateAll((all) => all.map((one) => one.firstChild?.textContent ?? ''))
    .then((names) => names.slice(0, n))
export const expectInDraft = (page: Page, names: readonly string[]): Promise<void> =>
  expect.poll(() => inDraft(page, names.length)).toEqual(names)

export async function openLayout(page: Page): Promise<void> {
  if ((await panel(page).count()) === 0) await openPanel(page)
  await button(panel(page), 'Sıra ve görünüm').click()
  await expect(heading(page)).toHaveText('Sıra ve görünüm')
  // A page that has just come takes nothing for a moment, so that the second of two touches does nothing on it.
  await expect(button(panel(page), 'Devam')).toBeEnabled()
}
export async function toSummary(page: Page): Promise<void> {
  await button(panel(page), 'Devam').click()
  await expect(heading(page)).toHaveText('Kaydetmeden önce')
}
export async function saveForAll(page: Page): Promise<void> {
  await button(panel(page), 'Herkes için kaydet').click()
  await expect(panel(page)).toContainText('Ortak düzen değişti.')
}
export async function backToTable(page: Page): Promise<void> {
  await button(panel(page), 'Tabloya dön').click()
  await expect(panel(page)).toHaveCount(0)
}
/** On the person's own screen, in "Sütunlar". */
export const own = {
  open: async (page: Page): Promise<void> => {
    await button(page, 'Sütunlar').click()
    await expect(columns(page)).toBeVisible()
  },
  up: (page: Page, name: string): Promise<void> =>
    button(columns(page), `${name}: yukarı taşı`).click(),
  box: (page: Page, name: string): Locator =>
    columns(page).getByRole('checkbox', { name, exact: true }),
  /** Waits until the last change is kept: a page that is read anew is to find it. */
  kept: async (page: Page, change: () => Promise<void>): Promise<void> => {
    const answer = page.waitForResponse(
      (one) => one.url().endsWith('/weld_log_grid/arrangement') && one.ok(),
    )
    await change()
    await answer
  },
}

/** A mouse, or a finger: what is held by the grip of a row. */
export interface Pointer {
  readonly down: (x: number, y: number) => Promise<void>
  readonly move: (x: number, y: number) => Promise<void>
  readonly up: () => Promise<void>
}
export const mouseOf = ({ mouse }: Page): Pointer => ({
  down: async (x, y) => {
    await mouse.move(x, y)
    await mouse.down()
  },
  move: (x, y) => mouse.move(x, y, { steps: 5 }),
  up: () => mouse.up(),
})
/** The touches of a real finger: the browser would scroll with them where the page lets it. */
export async function fingerOf(page: Page): Promise<Pointer> {
  const session = await page.context().newCDPSession(page)
  const send = async (
    type: 'touchStart' | 'touchMove' | 'touchEnd',
    touchPoints: { x: number; y: number }[],
  ): Promise<void> => {
    await session.send('Input.dispatchTouchEvent', { type, touchPoints })
  }
  let last = { x: 0, y: 0 }
  return {
    down: async (x, y) => {
      last = { x, y }
      await send('touchStart', [last])
    },
    move: async (x, y) => {
      const from = last
      for (const share of [0.25, 0.5, 0.75, 1]) {
        last = { x: from.x + (x - from.x) * share, y: from.y + (y - from.y) * share }
        await send('touchMove', [last])
      }
    },
    up: async () => {
      // Held still first, as somebody does who aims: after a flick Chrome takes the next tap for the end of it.
      await page.waitForTimeout(150)
      await send('touchEnd', [])
    },
  }
}

const boxOf = async (
  one: Locator,
): Promise<{ x: number; y: number; width: number; height: number }> => {
  const box = await one.boundingBox()
  if (box === null) throw new Error('not on the page')
  return box
}
export const scroller = (page: Page): Locator => panel(page).locator('.filter-panel-body')
async function holdAt(
  page: Page,
  pointer: Pointer,
  name: string,
  edge: 'top' | 'end',
): Promise<void> {
  await place(page, name).scrollIntoViewIfNeeded()
  const grip = await boxOf(place(page, name).locator('.layout-grip').first())
  const x = grip.x + grip.width / 2
  await pointer.down(x, grip.y + grip.height / 2)
  const { y, height } = await boxOf(scroller(page))
  await pointer.move(x, edge === 'top' ? y + 6 : y + height - 6)
}
/** Takes hold of a row and goes with it to the upper edge of the list, which then moves on by itself. */
export const holdAtTheTop = (page: Page, pointer: Pointer, name: string): Promise<void> =>
  holdAt(page, pointer, name, 'top')
/** The same at the lower edge. */
export const holdAtTheEnd = (page: Page, pointer: Pointer, name: string): Promise<void> =>
  holdAt(page, pointer, name, 'end')
/** Drags a row until it stands right under another one that is above it. */
export async function dragUnder(
  page: Page,
  pointer: Pointer,
  name: string,
  target: string,
): Promise<void> {
  await holdAtTheTop(page, pointer, name)
  const edge = (await boxOf(scroller(page))).y
  // Clear of the edge: there the list would go on moving.
  await expect.poll(async () => (await boxOf(place(page, target))).y).toBeGreaterThan(edge + 60)
  const x = (await boxOf(place(page, name).locator('.layout-grip').first())).x + 8
  await pointer.move(x, edge + 120)
  const { y, height } = await boxOf(place(page, target))
  await pointer.move(x, y + height - 6)
  await expect(place(page, name)).toHaveClass(/is-dragged/)
  await pointer.up()
  await expect(place(page, name)).not.toHaveClass(/is-dragged/)
}
