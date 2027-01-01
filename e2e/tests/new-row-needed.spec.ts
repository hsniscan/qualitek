import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { person } from '../src/people.ts'
import { accept, addParty, invite, openProject, register } from '../src/requests.ts'
import { button } from '../src/screens.ts'
import { cell, cellBox } from '../src/weld-cells.ts'
import { weldLog } from '../src/weld-log.ts'

// Rows that lack what a new record needs (decision 0024, section 5): a certificate waits for the day it expires, and a
// hidden column does not hide that. And a WPS, whose owner says who else sees it.

test.use({ installationName: 'new-row-needed' })

const WIDE = { viewport: { width: 1440, height: 900 } }
const COMPANY = 'Ana Yüklenici'
const NEW = 'Yeni Qualification (certificate)'

const headings = (page: Page): Promise<readonly string[]> =>
  page.getByRole('columnheader').allTextContents()
const keys = async (page: Page, ...names: readonly string[]): Promise<void> => {
  for (const name of names) await page.keyboard.press(name)
}

test('what a new record needs is a cell of its row', async ({ visitor, installation }) => {
  const [owner, engineer] = [await visitor(WIDE), await visitor(WIDE)]
  const someone = person('Can Deneme')
  await register(owner, person('Ayşe Örnek'))
  await register(engineer, someone)
  const project = await openProject(owner, { account: 'Örnek Montaj', project: 'Deneme Sahası' })
  const { projectId } = project
  const partyId = await addParty(owner, project, COMPANY, 'main_contractor')
  await accept(
    engineer,
    await invite(owner, project, someone.email, { partyId, roleKeys: ['qc_engineer'] }),
  )
  const companies = [{ id: partyId, welder: 'K-014' }]
  await installation.addRecords(weldLog({ projectId, companies, welds: 2 }))
  const { page } = owner
  const problems = page.locator('.write-problems')
  const count = page.locator('main .grid-count')
  const address = `/projects/${projectId}/m/wpqt/qualification_grid`
  const grid = page.getByRole('grid', { name: 'Qualifications', exact: true })
  const at = (column: string, row = 0): Promise<Locator> => cell(page, row, column, grid)

  await test.step('a certificate without its expiry date is not saved, and the cell says so', async () => {
    await page.goto(address)
    await button(page, NEW).first().click()
    await expect(cellBox(page)).toBeFocused()
    expect((await headings(page)).slice(0, 3)).toEqual([
      ...['Certificate no', 'Certificate date', 'Welder'],
    ])
    await page.keyboard.type('CERT-01')
    await keys(page, 'Tab', 'Tab')
    await page.keyboard.type('K-014')
    await (await at('Processes')).click()
    await page.keyboard.type('GTAW')
    await keys(page, 'Enter', 'Escape')
    await (await at('Certificate date')).click()
    await page.keyboard.type('01.06.2025')
    await keys(page, 'Enter')
    await expect(await at('Expiry date')).toHaveText('zorunlu')
    await expect(problems).toHaveText('1 satır kaydedilmedi')
    await expect(count).toHaveText('0 kayıt')
  })

  await test.step('hidden, it is shown again by the way to the cell; with it the row is saved', async () => {
    await button(page, 'Sütunlar').click()
    await page.getByRole('checkbox', { name: 'Expiry date', exact: true }).uncheck()
    await keys(page, 'Escape')
    await expect.poll(() => headings(page)).not.toContain('Expiry date')
    await problems.click()
    await expect(page.locator('.problem-line')).toContainText('Expiry date')
    await button(page, 'Hücreye git').click()
    await expect(cellBox(page)).toBeFocused()
    await page.keyboard.type('01.06.2027')
    await keys(page, 'Enter', 'Escape')
    await expect(problems).toHaveCount(0)
    await expect(count).toHaveText('1 kayıt (1 yeni)')
    await page.reload()
    await expect(count).toHaveText('1 kayıt')
    await expect(await at('Certificate date')).toHaveText('01.06.2025')
    await expect(await at('Expiry date')).toHaveText('01.06.2027')
    await expect(await at('Processes')).toContainText('GTAW')
  })

  await test.step('whoever opens no certificate has no row for it', async () => {
    await engineer.page.goto(address)
    await expect(engineer.page.locator('main .grid-count')).toHaveText('1 kayıt')
    expect((await headings(engineer.page)).slice(0, 2)).toEqual([
      ...['Certificate no', 'Certificate date'],
    ])
    await expect(button(engineer.page, NEW)).toHaveCount(0)
  })

  await test.step('the owner of a WPS never comes along, and others see it only after a yes', async () => {
    await page.goto(`/projects/${projectId}/m/welding_resources/wps_grid`)
    const wps = page.getByRole('grid', { name: 'WPS management', exact: true })
    const rows = wps.locator('.grid-row.is-new')
    await expect(count).toHaveText(/^\d+ kayıt$/)
    const before = Number.parseInt((await count.textContent()) ?? '', 10)
    const type = async (row: number, no: string): Promise<void> => {
      await expect(cellBox(page)).toBeFocused()
      await expect(await cell(page, row, 'Sahibi', wps)).toHaveText('')
      await page.keyboard.type(no)
      await keys(page, 'Tab')
      await page.keyboard.type(COMPANY)
      await (await cell(page, row, 'Process', wps)).click()
      await page.keyboard.type('GTAW')
      await (await cell(page, row, 'Durum', wps)).click()
      await page.keyboard.type('Approved')
      await keys(page, 'Enter')
    }
    await button(page, 'Yeni WPS').first().click()
    await type(before, 'WPS-101')
    // Nothing is saved before somebody has said that all may see it.
    await expect(problems).toHaveText('1 satır kaydedilmedi')
    await expect(await cell(page, before + 1, 'Sahibi', wps)).toHaveText('')
    await keys(page, 'Escape')
    await problems.click()
    await button(page, 'Bütün taraflar görsün').click()
    await expect(problems).toHaveCount(0)
    await expect(rows.first().locator('.grid-saved')).toBeVisible()
    await expect(await cell(page, before, 'Sahibi', wps)).toContainText(COMPANY)
  })
})
