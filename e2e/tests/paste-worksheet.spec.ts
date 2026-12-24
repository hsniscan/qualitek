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
  ['ISO-02001', 'SP-01', 'W02R1', '10.08.2026', '01.12.2026', 'BW', '-'],
  ['ISO-02001', 'SP-01', 'W02F', '10.08.2026', '01.12.2026', 'FL', ''],
  ['', '', '', '', '', '', ''],
  ['ISO-02002', '', 'W01', '09.08.2026', '01.12.2026', 'BW', 'WPS-01'],
]

/** Scrolls the rows to the side: each heading stands over the cells of its column, and some of these are seen. */
async function expectAligned(page: Page, left: number): Promise<void> {
  const found = await sheet(page)
    .getByRole('region', { name: 'Okunan satırlar' })
    .evaluate(async (scroller, to) => {
      scroller.scrollLeft = to
      await new Promise(requestAnimationFrame)
      await new Promise(requestAnimationFrame)
      const lefts = (row: string): readonly number[] =>
        [...scroller.querySelectorAll(`${row} > *`)].map((one) =>
          Math.round(one.getBoundingClientRect().left),
        )
      const { right } = scroller.getBoundingClientRect()
      const stay = [...scroller.querySelectorAll('thead .paste-fixed')]
      const edge = Math.max(...stay.map((one) => one.getBoundingClientRect().right))
      const heads = lefts('thead tr')
      return { heads, cells: lefts('tr[data-row="2"]'), room: right - edge }
    }, left)
  expect(found.cells).toEqual(found.heads)
  // before they are scrolled the others stand between those that stay
  if (left > 0) expect(found.room).toBeGreaterThan(300)
}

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
    await expect(sheet(page)).toContainText('5 satır ve 7 sütun kopyaladınız.')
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
    await expect(rowAt(page, 7).nth(1)).toContainText('Yazılmaz')
    await expect(sheet(page)).toContainText('Hiçbir şey yazılmadı.')
    // a repair goes on from another number; what is no weld at all is not called a record
    await expect(sheet(page)).toContainText('1 satırın numarası')
    await expect(sheet(page)).toContainText('(W02 ve W02R1 gibi)')
    await expect(rowAt(page, 5).nth(1)).toContainText('Yeni kayıt olamaz')
    await expect(sheet(page)).toContainText('boş ya da okunamadı: Weld type.')
    await expect(sheet(page)).toContainText('Bu satırlar yeni kayıt olarak yazılmaz.')
    await expect(sheet(page).getByRole('region', { name: 'Okunamayanlar' })).toContainText(
      'Programdaki listede böyle bir seçenek yok.',
    )
  })

  await test.step('the headings stay over their columns, however wide the window is', async () => {
    for (const width of [1440, 900, 899, 800]) {
      await page.setViewportSize({ width, height: 900 })
      for (const left of [0, 300]) await expectAligned(page, left)
    }
    await page.setViewportSize({ width: 1440, height: 900 })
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

test('the quality manager of a subcontractor pastes, and pastes again where that is asked for', async ({
  visitor,
  installation,
}) => {
  const [owner, manager] = [
    await visitor(),
    await visitor({ viewport: { width: 1024, height: 768 } }),
  ]
  const someone = person('Deniz Deneme')
  await register(owner, person('Ayşe Deneme'))
  await register(manager, someone)
  const project = await openProject(owner, { account: 'Deneme Montaj', project: 'Örnek Tesis' })
  const party = await addParty(owner, project, 'Taraf İki', 'subcontractor')
  const seat = { partyId: party, roleKeys: ['subcon_quality'] }
  await accept(manager, await invite(owner, project, someone.email, seat))
  const companies = [{ id: party, welder: 'K-022' }]
  await installation.addRecords(weldLog({ projectId: project.projectId, companies, welds: 10 }))
  const { page } = manager
  await page.goto(`/projects/${project.projectId}/m/weld_log`)
  await count(page, '10 kayıt')
  await button(page, START).click()
  const asked = manager.asked().length

  await test.step('without the number nothing goes on; Ctrl+V takes the right part', async () => {
    await pasteCells(page, [
      ['Weld date', 'WPS'],
      ['2026-12-08', 'WPS-01'],
      ['2026-12-09', 'WPS-01'],
    ])
    await button(sheet(page), PREVIEW).click()
    await expect(sheet(page).getByRole('alert')).toContainText(
      'bu pencerede yeniden Ctrl+V tuşlarına basın',
    )
    await pasteCells(page, [
      ['Isometric', 'Spool', 'Weld no', 'Weld date', 'Weld type'],
      ['ISO-01001', 'SP-01', 'W01', '2026-12-08', 'BW'],
      ['ISO-01001', 'SP-01', 'W01F', '2026-12-09', 'FL'],
    ])
    await expect(sheet(page)).toContainText('2 satır ve 5 sütun kopyaladınız.')
    await expect(sheet(page).getByRole('alert')).toHaveCount(0)
  })

  await test.step('one that cannot be read leaves the part that is there', async () => {
    await pasteCells(page, [['W01']])
    await expect(sheet(page).getByRole('alert')).toContainText('ekranda önceki bölüm duruyor')
    await expect(column(page, 'Weld no')).toHaveValue('weld_no')
    await button(sheet(page), PREVIEW).click()
    await expect(rowAt(page, 2).nth(4)).toHaveText('W01')
    await expect(rowAt(page, 3).nth(1)).toContainText('Yeni kayıt olamaz')
    await expect(sheet(page)).not.toContainText('ayrı kayıt olur')
  })

  await test.step('nothing was sent', async () => {
    await button(sheet(page), 'Kapat').click()
    await expect(sheet(page)).toHaveCount(0)
    expect(manager.asked().slice(asked)).toEqual([])
  })
})
