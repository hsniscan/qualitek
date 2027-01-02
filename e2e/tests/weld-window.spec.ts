import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { person } from '../src/people.ts'
import { anyCard, cardLog, WIDE } from '../src/record-card.ts'
import { button } from '../src/screens.ts'
import { cell, table } from '../src/weld-cells.ts'

// "Değiştir" of a kind that has no form of its own (243. karar): the window is made of the card.

test.use({ installationName: 'weld-window' })

const VT = 'VT result'
const windowOf = (page: Page): Locator => page.locator('dialog.form-dialog')
async function openWindow(page: Page, row: number): Promise<Locator> {
  await (await cell(page, row, VT)).click({ button: 'right' })
  const before = Date.now()
  await page.getByRole('menuitem', { name: 'Değiştir' }).click()
  await expect(windowOf(page)).toBeVisible()
  await expect(windowOf(page).getByRole('combobox').first()).toBeVisible()
  test.info().annotations.push({ type: 'opened in ms', description: String(Date.now() - before) })
  return windowOf(page)
}

test('a weld is changed in the window by both companies', async ({ visitor, installation }) => {
  const log = await cardLog(visitor, installation, { name: 'Eda Örnek', welds: 20 })
  const { page: main } = log.owner
  const shot = (page: Page, name: string): Promise<unknown> =>
    page.screenshot({ path: test.info().outputPath(`${name}.png`) })

  await test.step('the main company writes at once, and Ctrl+Z brings it back', async () => {
    await main.goto(log.address)
    await expect(table(main)).toBeVisible()
    const vt = await cell(main, 0, VT)
    const own = await openWindow(main, 0)
    await shot(main, 'ana-firma')
    await own
      .getByRole('combobox', { name: VT })
      .or(own.getByLabel('Result'))
      .first()
      .selectOption({ label: 'Rejected' })
    await button(own, 'Kaydet').click()
    await expect(own).toHaveCount(0)
    await expect(vt).toHaveText('Rejected')
    await main.keyboard.press('Control+z')
    await expect(vt).toHaveText('Accepted')
  })

  await test.step('a welder is looked for in the window, and what was typed over somebody else’s value is asked', async () => {
    const own = await openWindow(main, 1)
    const welder = own.getByRole('combobox', { name: 'Cap, Welder 1' })
    await welder.fill('K-014')
    await own.getByRole('option', { name: /K-014/u }).first().click()
    await expect(welder).toHaveValue('K-014')
    const day = own.getByRole('textbox', { name: 'Weld date' })
    await day.fill('05.12.2026')
    // Meanwhile the same record is changed in another tab.
    const other = await main.context().newPage()
    await other.goto(log.address)
    const theirs = await openWindow(other, 1)
    await theirs.getByRole('textbox', { name: 'Weld date' }).fill('04.12.2026')
    await button(theirs, 'Kaydet').click()
    await expect(theirs).toHaveCount(0)
    await other.close()
    log.owner.expectRefusal('409 POST /api/projects/:id/records/weld/:id/update')
    await button(own, 'Kaydet').click()
    await expect(own.locator('.form-mark')).toContainText('04.12.2026')
    await expect(day).toHaveValue('05.12.2026')
    await expect(welder).toHaveValue('K-014')
    await expect(button(own, 'Kaydet')).toHaveAttribute('aria-disabled', 'false')
    await button(own, 'Kaydet').click()
    await expect(own).toHaveCount(0)
    await expect(await cell(main, 1, 'Weld date')).toHaveText('05.12.2026')
  })

  await test.step('of a subcontractor a full value waits, and the button is on the card too', async () => {
    const other = await visitor(WIDE)
    await log.joins(other, person('Ada Deneme'), 'Taşeron A')
    const { page } = other
    await page.goto(log.cardOf(log.weld(0)))
    await button(anyCard(page), 'Değiştir').click()
    const own = windowOf(page)
    await expect(own).toBeVisible()
    await shot(page, 'taseron')
    await own.getByLabel('Result').first().selectOption({ label: 'Rejected' })
    await button(own, 'Kaydet').click()
    await expect(page.locator('dialog')).toContainText('Onaya gönderildi')
    await shot(page, 'sonuc')
    await button(page.locator('dialog'), 'Kapat').click()
    await expect(page.locator('dialog')).toHaveCount(0)
    // What the window did not ask for still stands on the card.
    await expect(anyCard(page).getByText('Taşeron A', { exact: true }).first()).toBeVisible()
    await shot(page, 'kart-sonra')
  })
})
