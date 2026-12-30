import { expect, type Locator, type Page } from '@playwright/test'
import { button } from './screens.ts'

// The cells of the weld log, by their row on screen and the heading of their column.

export const table = (page: Page): Locator =>
  page.getByRole('grid', { name: 'Weld log', exact: true })

export async function cell(
  page: Page,
  row: number,
  column: string,
  grid = table(page),
): Promise<Locator> {
  const head = page.getByRole('columnheader', { name: column, exact: true })
  if ((await head.count()) === 0) {
    // Only what is in sight is drawn.
    await button(page, 'Sütunlar').click()
    await page.getByPlaceholder('Sütunun ya da grubun adı').fill(column.replace(',', ''))
    await page.keyboard.press('Enter')
    await expect(head).toBeVisible()
  }
  const at = Number(await head.getAttribute('aria-colindex')) - 1
  return grid.locator(`[data-row="${String(row)}"] [data-column="${String(at)}"]`)
}

/** The box of the open cell. */
export const cellBox = (page: Page): Locator => page.locator('.cell-box')
export const problems = (page: Page, n: number): Locator =>
  button(page, `${String(n)} hücre kaydedilmedi`)
export const status = (page: Page): Locator => page.locator('.grid-status')
export const saved = (page: Page): Promise<void> => expect(status(page)).toContainText('Kaydedildi')

export async function typeAt(page: Page, row: number, column: string, text: string): Promise<void> {
  await (await cell(page, row, column)).click()
  await page.keyboard.type(text)
}
export const says = async (
  page: Page,
  row: number,
  column: string,
  text: string | RegExp,
): Promise<void> => expect(await cell(page, row, column)).toHaveText(text)

/** As in a project whose definition offers it: the ready weld log has no filter by the drawing. */
export async function offerFilterByDrawing(page: Page): Promise<void> {
  await page.route('**/views/weld_log_grid', async (route) => {
    const response = await route.fetch()
    const answer = (await response.json()) as { readonly data: { readonly filters: string[] } }
    const data = { ...answer.data, filters: ['iso', ...answer.data.filters] }
    await route.fulfill({ response, json: { ...answer, data } })
  })
}
