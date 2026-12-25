import type { Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { person } from '../src/people.ts'
import { accept, addParty, invite, openProject, register } from '../src/requests.ts'
import { button, expectPage } from '../src/screens.ts'
import { cell, cellBox, saved, says, status, typeAt } from '../src/weld-cells.ts'
import { weldLog } from '../src/weld-log.ts'

// The quality engineer writes an NDT rule and then a weld in a row under the weld log (decision 0030, section 2;
// decision 0024, section 5): the rates come from the rule, also the one the row has shown as a default.

test.use({ installationName: 'new-row-rates' })

const WIDE = { viewport: { width: 1440, height: 900 } }
const COMPANY = 'Ana Yüklenici'
const [VT, VT_RULE, RT] = ['VT oranı', 'VT rule', 'RT (Radiography), NDT oranı']

const keys = async (page: Page, ...names: readonly string[]): Promise<void> => {
  for (const name of names) await page.keyboard.press(name)
}

test('a weld that is typed under the log has the rates of the rule', async ({
  visitor,
  installation,
}) => {
  const [owner, engineer] = [await visitor(WIDE), await visitor(WIDE)]
  const someone = person('Can Deneme')
  await register(owner, person('Ayşe Örnek'))
  await register(engineer, someone)
  const project = await openProject(owner, { account: 'Örnek Montaj', project: 'Deneme Sahası' })
  const { projectId } = project
  const partyId = await addParty(owner, project, COMPANY, 'main_contractor')
  const choice = { partyId, roleKeys: ['qc_engineer'] }
  await accept(engineer, await invite(owner, project, someone.email, choice))
  const companies = [{ id: partyId, welder: 'K-014' }]
  await installation.addRecords(weldLog({ projectId, companies, welds: 10 }))
  const { page } = engineer

  await test.step('the rule: BW from 2 inches on, RT 10 and VT 50', async () => {
    await page.goto(`/projects/${projectId}/m/ndt/ndt_rules_grid`)
    await button(page.locator('.grid-message'), 'Kural ekle').click()
    const sheet = page.getByRole('dialog', { name: 'Kural ekle', exact: true })
    await sheet.locator('label', { hasText: 'BW' }).first().click()
    await sheet.getByRole('textbox', { name: 'Diameter En az', exact: true }).fill('2')
    await sheet.getByRole('textbox', { name: /^VT/ }).fill('50')
    await sheet.getByRole('textbox', { name: /^RT/ }).fill('10')
    await button(sheet, 'Kaydet').click()
    await expect(sheet).toBeHidden()
    await expect(page.locator('main .grid-count')).toHaveText('1 kayıt')
  })

  await test.step('the row shows the default until it is saved, and then the rates and their rule', async () => {
    await page.goto(`/projects/${projectId}/m/weld_log`)
    await expectPage(page, 'Weld log')
    await button(page, 'Yeni Weld').click()
    await expect(cellBox(page)).toBeFocused()
    await page.keyboard.type('ISO-01001')
    await keys(page, 'Tab')
    await page.keyboard.type('SP-01')
    await keys(page, 'Tab')
    await page.keyboard.type('W50')
    await keys(page, 'Tab')
    await page.keyboard.type(COMPANY)
    await keys(page, 'Tab', 'Tab', 'Tab')
    await page.keyboard.type('BW')
    await keys(page, 'Tab', 'Tab')
    await page.keyboard.type('4')
    await keys(page, 'Tab', 'Escape')
    await says(page, 10, VT, '%100')
    await (await cell(page, 9, VT)).click()
    await expect(await cell(page, 10, VT)).toHaveText('%50')
    await says(page, 10, RT, '%10')
    await says(page, 10, VT_RULE, 'NDT-001')
    await expect(page.locator('.write-problems')).toHaveCount(0)
  })

  await test.step('a rate that is typed in the next row stays, the default itself too', async () => {
    await (await cell(page, 10, 'Weld no')).click()
    await keys(page, 'Enter', 'Enter')
    await expect(cellBox(page)).toHaveValue('W51')
    await keys(page, 'Tab', 'Escape')
    await (await cell(page, 11, VT)).click()
    await says(page, 11, VT, '%100')
    await page.keyboard.type('100')
    await keys(page, 'Tab', 'Escape')
    await (await cell(page, 9, VT)).click()
    await says(page, 11, RT, '%10')
    await says(page, 11, VT, '%100')
    await says(page, 11, VT_RULE, '')
    await page.reload()
    await expect(page.locator('main .grid-count')).toHaveText('12 kayıt')
  })

  const write = async (on: Page, column: string, text: string): Promise<void> => {
    await typeAt(on, 0, column, text)
    await keys(on, 'Enter', 'Escape')
  }
  const said = status(page).locator('.undo-said')

  await test.step('Ctrl+Z on a rate whose diameter somebody else has changed: the rate of the rule', async () => {
    await write(page, 'Diameter', '1')
    await saved(page)
    await write(page, VT, '70')
    await saved(page)
    await owner.page.goto(`/projects/${projectId}/m/weld_log`)
    await write(owner.page, 'Diameter', '4')
    await saved(owner.page)
    await (await cell(page, 0, VT)).click()
    await page.keyboard.press('Control+z')
    await expect(said).toHaveText(
      `Geri alındı. W01, ${VT}: yazdığınız değer kaldırıldı; şimdi kuralın değeri duruyor: %50.`,
    )
    await says(page, 0, VT, '%50')
    await page.keyboard.press('Control+y')
    await says(page, 0, VT, '%70')
    await page.keyboard.press('Control+z')
    await says(page, 0, VT, '%50')
  })

  await test.step('without a connection a rate, a diameter and Delete on the rate: it stays empty', async () => {
    engineer.mayBeOffline()
    await page.context().setOffline(true)
    // that the way is closed is seen by this one, and the others wait
    await typeAt(page, 1, 'Diameter', '6')
    await keys(page, 'Enter', 'Escape')
    await expect(status(page)).toContainText('Bağlantı yok')
    await write(page, VT, '80')
    await write(page, 'Diameter', '8')
    await (await cell(page, 0, VT)).click()
    await page.keyboard.press('Delete')
    await says(page, 0, VT, '')
    await page.context().setOffline(false)
    await saved(page)
    await says(page, 0, 'Diameter', '8 in')
    await page.reload()
    await says(page, 0, 'Diameter', '8 in')
    await says(page, 0, VT, '')
  })
})
