import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { person } from '../src/people.ts'
import { cardLog, PHONE } from '../src/record-card.ts'
import { uploadRows } from '../src/requests.ts'
import { button } from '../src/screens.ts'
import { cell, saved, status, table, typeAt } from '../src/weld-cells.ts'

// "Bağla" in "Yüklemeden kalanlar" (decision 0034 §4a, 8-12b; X46): a number the program did not know is linked on all its
// records at once, with the real server and Chrome, and goes back.

test.use({ installationName: 'text-binding' })

const list = (page: Page): Locator => page.getByRole('dialog')
const title = (page: Page, name: string): Locator =>
  list(page).getByRole('heading', { level: 2, name })
const bindOf = (page: Page, company: string): Locator =>
  button(list(page), `WPS, WPS-09: hepsini bir kayda bağla, ${company}`)

test('a number nobody knew is linked on all its cells once its record is there, and goes back', async ({
  visitor,
  installation,
}) => {
  const log = await cardLog(visitor, installation, { name: 'Eda Örnek', welds: 20 })
  const { owner, project, address } = log
  const { page } = owner
  // The server reads three records of one person at a time.
  for (const some of [
    [0, 1],
    [2, 10],
  ])
    await uploadRows(
      owner,
      project,
      ['weld', 'weld_log_import'],
      some.map((n) => ({ id: log.weld(n), texts: { wps: 'WPS-09' } })),
    )
  await page.goto(address)
  await expect(table(page)).toBeVisible()
  const wps = await cell(page, 0, 'WPS')
  await expect(wps).toHaveClass(/is-misfit/u)

  await test.step('there is no record yet: it says so, and nothing can be linked', async () => {
    await button(page, 'Listeyi aç').click()
    await bindOf(page, 'Taşeron A').click()
    await expect(title(page, '“WPS-09” yazan hücreleri bağla')).toBeFocused()
    await expect(list(page)).toContainText('Bu numarayla bir kayıt yok')
  })

  await test.step('the record is opened from there, for a company they choose, and nothing is linked by that', async () => {
    const form = page.locator('dialog.form-dialog')
    const open = button(page, 'WPS olarak aç')
    await open.press('Enter')
    await expect(form.getByRole('textbox', { name: 'WPS no' })).toHaveValue('WPS-09')
    const firm = form.getByRole('combobox', { name: /^Sahibi/u })
    await expect(firm.locator('option:checked')).toHaveText('Taşeron A')
    // Escape takes the window on top alone.
    await page.keyboard.press('Escape')
    await expect(form).toHaveCount(0)
    await expect(open).toBeFocused()
    await open.press('Enter')
    await form.getByRole('button', { name: /^Process: /u }).click()
    await form.getByRole('checkbox', { name: /GTAW/u }).check()
    await firm.selectOption({ label: 'Taşeron B' })
    await button(form, 'Aç').click()
    await expect(form).toHaveCount(0)
    await expect(title(page, '“WPS-09” yazan hücreleri bağla')).toBeFocused()
    await expect(list(page).getByRole('radio', { name: /^WPS-09/u })).not.toBeChecked()
    await page.keyboard.press('Escape')
    await expect(title(page, 'Yüklemeden kalanlar')).toBeFocused()
    await button(list(page), 'Tabloya dön').click()
    await expect(wps).toHaveClass(/is-misfit/u)
  })

  await test.step('the record of another company is warned of, and linked once it is chosen', async () => {
    await typeAt(page, 4, 'Weld date', '12.05.2026')
    await page.keyboard.press('Enter')
    await saved(page)
    await button(page, 'Listeyi aç').click()
    await bindOf(page, 'Taşeron A').click()
    const only = list(page).getByRole('radio', { name: /^WPS-09/u })
    await expect(only).not.toBeChecked()
    await expect(list(page)).toContainText(
      'Bu WPS Taşeron B firmasının, Weld log kayıtları Taşeron A firmasının.',
    )
    const go = button(list(page), '3 hücreyi bağla')
    await expect(go).toHaveAttribute('aria-disabled', 'true')
    await only.press('Space')
    await expect(go).toHaveAttribute('aria-disabled', 'false')
    await go.press('Enter')
    await expect(title(page, 'Bağlama bitti')).toBeFocused()
    await expect(list(page)).toContainText('3 hücre bağlandı.')
    const back = button(list(page), 'Listeye dön')
    await expect(back).toHaveAttribute('aria-disabled', 'false')
    await back.click()
    await expect(bindOf(page, 'Taşeron A')).toHaveCount(0)
    await expect(bindOf(page, 'Taşeron B')).toBeVisible()
    await button(list(page), 'Tabloya dön').click()
    await expect(wps).toHaveText('WPS-09 / Taşeron B')
    await expect(wps).not.toHaveClass(/is-misfit/u)
  })

  await test.step('Ctrl+Z undoes neither that nor what is older, and says where it is undone', async () => {
    await wps.click()
    await page.keyboard.press('Control+z')
    await expect(status(page)).toContainText('Son yaptığınız toplu bağlama')
    await expect(wps).toHaveText('WPS-09 / Taşeron B')
    await expect(await cell(page, 4, 'Weld date')).toContainText('12.05.2026')
  })

  await test.step('on a phone somebody of the other company links theirs with a finger, and takes it back', async () => {
    const other = await visitor(PHONE)
    await log.joins(other, person('Can Deneme'), 'Taşeron B')
    const phone = other.page
    await phone.goto(address)
    await button(phone, 'Listeyi aç').tap()
    const line = phone.getByRole('button', { name: /^WPS, WPS-09: hepsini/u })
    await expect(line).toBeInViewport()
    await line.tap()
    await expect(phone.getByRole('radio', { name: /^WPS-09/u })).toBeChecked()
    const go = button(list(phone), '1 hücreyi bağla')
    await expect(go).toHaveAttribute('aria-disabled', 'false')
    await go.tap()
    await expect(list(phone)).toContainText('1 hücre bağlandı.')
    const undo = button(list(phone), 'Geri al')
    await expect(undo).toHaveAttribute('aria-disabled', 'false')
    await undo.tap()
    await expect(list(phone)).toContainText('1 hücreye eski yazısı döndü.')
    const back = button(list(phone), 'Listeye dön')
    await expect(back).toHaveAttribute('aria-disabled', 'false')
    await back.tap()
    await expect(line).toBeVisible()
  })
})
