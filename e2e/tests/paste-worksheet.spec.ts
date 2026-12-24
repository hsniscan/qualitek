import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { person } from '../src/people.ts'
import { accept, addParty, invite, openProject, register } from '../src/requests.ts'
import { button, comeBackToTheTab, expectPage } from '../src/screens.ts'
import { weldLog } from '../src/weld-log.ts'
import { pasteCells, WELD_CHOICES, WELD_HEADINGS, weldRows } from '../src/worksheet.ts'

// A part of a worksheet pasted into the weld log with Ctrl+V (decision 0027, part 6-5a): what is asked, how it is
// shown, and that nothing goes to the server.

test.use({ installationName: 'paste-worksheet' })

const START = 'Excel’den yapıştır'
const PREVIEW = 'Önizlemeyi göster'
const sheet = (page: Page): Locator => page.getByRole('dialog')
const count = (page: Page, text: string): Promise<void> =>
  expect(page.locator('main .grid-count')).toHaveText(text)
const column = (page: Page, heading: string): Locator =>
  sheet(page).getByRole('combobox', { name: `${heading}: programdaki sütun`, exact: true })
const choice = (page: Page, name: string): Locator =>
  sheet(page).getByRole('radio', { name, exact: true })
const rowAt = (page: Page, row: number): Locator =>
  sheet(page).locator(`tr[data-row="${String(row)}"] > *`)

const NUMBER = ['Isometric', 'Spool', 'Weld no']
const SMALL = [
  ['Isometric', 'Spool', 'JOINT NO', 'Weld date', 'Fit-up date', 'Weld type', 'WPS'],
  ['ISO-02001', 'SP-01', 'W01', '12.08.2026', '02.12.2026', 'BW', 'WPS-01'],
  ['ISO-02001', '', 'W02', '11.08.2026', '15.12.2026', 'BW', '#N/A'],
  ['ISO-02001', 'SP-01', 'W02R1', '10.08.2026', '01.12.2026', 'FL', '-'],
  ['', '', '', '', '', '', ''],
  ['ISO-02002', '', 'W01', '09.08.2026', '01.12.2026', 'BW', 'WPS-01'],
]

test('a part of a worksheet is asked about once and shown as it was read; nothing is written', async ({
  visitor,
  installation,
}) => {
  const wide = { viewport: { width: 1440, height: 900 } }
  const [owner, reader] = [await visitor(wide), await visitor(wide)]
  const someone = person('Ece Deneme')
  await register(owner, person('Ayşe Örnek'))
  await register(reader, someone)
  const names = { account: 'Örnek Montaj', project: 'Deneme Terminali' }
  const project = await openProject(owner, names)
  const party = await addParty(owner, project, 'Taraf Bir', 'main_contractor')
  const seat = { partyId: party, roleKeys: ['read_only'] }
  await accept(reader, await invite(owner, project, someone.email, seat))
  const companies = [{ id: party, welder: 'K-014' }]
  await installation.addRecords(weldLog({ projectId: project.projectId, companies, welds: 20 }))
  const address = `/projects/${project.projectId}/m/weld_log`
  const { page } = owner
  await page.goto(address)
  await expectPage(page, 'Weld log')
  await count(page, '20 kayıt')
  await expect(page.locator('.grid [data-row="0"]')).toContainText('ISO-01001')
  await button(page, START).click()
  const asked = owner.asked().length

  await test.step('one cell is not enough, and the next try is taken', async () => {
    await pasteCells(page, [['W01']])
    await expect(sheet(page).getByRole('alert').first()).toContainText(
      'Tek bir hücre kopyaladınız.',
    )
    await pasteCells(page, SMALL)
    await expect(sheet(page)).toContainText('4 satır ve 7 sütun kopyaladınız.')
  })

  await test.step('the columns go by their names, the others are chosen', async () => {
    await expect(column(page, 'Isometric')).toHaveValue('iso')
    await expect(column(page, 'JOINT NO')).toHaveValue('')
    await button(sheet(page), PREVIEW).click()
    await expect(sheet(page)).toContainText('Satırların hangi kayıt olduğu belli değil.')
    await expect(column(page, 'JOINT NO')).toBeFocused()
    await column(page, 'JOINT NO').selectOption({ label: 'Weld no' })
    for (const name of NUMBER) {
      await expect(sheet(page).getByRole('group', { name: 'Numara sütunları' })).toContainText(name)
    }
  })

  await test.step('each question is asked once, and none is passed over', async () => {
    await expect(sheet(page)).toContainText('Şöyle yazan 1 hücre var: “-”. Boş mu demek?')
    await choice(page, 'Evet, boş').check()
    await button(sheet(page), PREVIEW).click()
    await expect(sheet(page)).toContainText('Cevaplanmamış soru var')
    await expect(sheet(page)).toContainText('Spool: 2 satırda boş. Neden?')
    await expect(choice(page, 'Birleştirilmiş hücre')).toBeFocused()
    await choice(page, 'Birleştirilmiş hücre').check()
    // with the arrow keys a question is not lost under the hands of who goes through it
    await choice(page, '8 Aralık 2026').focus()
    await page.keyboard.press('ArrowRight')
    await expect(choice(page, 'Bu sütunu yazma')).toBeChecked()
    await page.keyboard.press('ArrowLeft')
    await expect(choice(page, '8 Aralık 2026')).toBeChecked()
    await expect(sheet(page)).toContainText(
      'Fit-up date: önce gün. 1 hücreden anlaşıldı: 15.12.2026',
    )
    await button(sheet(page), PREVIEW).click()
  })

  await test.step('the preview shows every row as it was read', async () => {
    await expect(sheet(page).getByRole('heading', { level: 2 })).toHaveText(
      'Önizleme: Excel’iniz böyle okundu',
    )
    await expect(rowAt(page, 2)).toHaveText([
      ...['2', 'Okundu', 'ISO-02001', 'SP-01', 'W01', 'Butt weld (BW)'],
      ...['02.12.2026', '08.12.2026', 'WPS-01'],
    ])
    await expect(rowAt(page, 3).nth(3)).toHaveText('SP-01, üstteki değer')
    await expect(rowAt(page, 3).nth(1)).toHaveText('Sorunlu hücre var')
    // the first spool of another drawing is not the one above it
    await expect(rowAt(page, 6).nth(1)).toHaveText('Yazılmaz')
    await expect(sheet(page)).toContainText('Hiçbir şey yazılmadı.')
    await expect(sheet(page)).toContainText('(W02 ve W02R1 gibi)')
    await expect(sheet(page).getByRole('region', { name: 'Okunamayanlar' })).toContainText(
      'Programdaki listede böyle bir seçenek yok.',
    )
  })

  await test.step('leaving leaves everything as it was, and nothing was sent', async () => {
    await page.keyboard.press('Escape')
    await expect(sheet(page)).toHaveCount(0)
    await expect(button(page, START)).toBeFocused()
    expect(owner.asked().slice(asked)).toEqual([])
    const kept = await page.evaluate(() =>
      JSON.stringify([Object.entries(sessionStorage), Object.entries(localStorage), history.state]),
    )
    expect(kept).not.toContain('ISO-02001')
    await page.reload()
    await count(page, '20 kayıt')
  })

  await test.step('eight hundred rows of twenty columns are there at once', async () => {
    await button(page, START).click()
    // to the worksheet and back, and a press beside the box
    await comeBackToTheTab(page)
    await sheet(page).getByRole('heading', { level: 2 }).click()
    const began = await page.evaluate(() => performance.now())
    await pasteCells(page, [WELD_HEADINGS, ...weldRows(800)])
    await expect(sheet(page)).toContainText('800 satır ve 20 sütun kopyaladınız.')
    const toQuestions = (await page.evaluate(() => performance.now())) - began
    for (const [heading, name] of Object.entries(WELD_CHOICES)) {
      await column(page, heading).selectOption({ label: name })
    }
    await expect(choice(page, 'Bu sütunu yazma')).toHaveCount(1)
    // from the press to the picture, in the page itself
    const toPreview = await button(sheet(page), PREVIEW).evaluate(async (one) => {
      const start = performance.now()
      ;(one as HTMLButtonElement).click()
      while (document.querySelector('.paste-rows tr[data-row]') === null) {
        await new Promise(requestAnimationFrame)
      }
      await new Promise(requestAnimationFrame)
      return performance.now() - start
    })
    test.info().annotations.push({
      type: 'time',
      description: `questions ${toQuestions.toFixed(0)} ms, preview ${toPreview.toFixed(0)} ms`,
    })
    // decision 0009 and the table of decision 0027: one second and three
    expect(toPreview).toBeLessThan(3000)
    await expect(sheet(page)).toContainText('800 satır okundu')
    await expect(sheet(page)).toContainText('16.000 dolu hücre okundu')
    await expect(sheet(page)).toContainText('0 sorunlu hücre')
    await sheet(page)
      .getByRole('region', { name: 'Okunan satırlar' })
      .evaluate((one) => {
        one.scrollTop = one.scrollHeight
      })
    await expect(rowAt(page, 801).nth(4)).toHaveText('W10')
    await button(sheet(page), 'Kapat').click()
  })

  await test.step('who only reads has no button, and nobody has one on a phone', async () => {
    await reader.page.goto(address)
    await count(reader.page, '20 kayıt')
    await expect(button(reader.page, START)).toHaveCount(0)
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(button(page, START)).toBeHidden()
  })
})
