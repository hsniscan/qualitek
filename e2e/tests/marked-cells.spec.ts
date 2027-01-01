import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { anyCard, beside, cardLog, fact, PHONE, tab } from '../src/record-card.ts'
import { person } from '../src/people.ts'
import { addParty, addRecord, changeRecord, uploadRows } from '../src/requests.ts'
import { button } from '../src/screens.ts'
import { cell, cellBox, saved, status, table, typeAt } from '../src/weld-cells.ts'

// Red and yellow cells (decision 0034, sections 4a and 4c; X42, X45): a text that an upload has left where it does not
// fit, and a value that is to be looked at, with the real server and Chrome.

test.use({ installationName: 'marked-cells' })

const UNKNOWN = 'Tanımsız ya da size açık değil'
const UNFIT = 'Bu sütuna uymuyor'
const CHECK = 'Kontrol edin: Kaynak tarihi fit-up tarihinden önce.'

const isRed = (found: Locator): Promise<void> => expect(found).toHaveClass(/is-misfit/u)
const isPlain = (found: Locator): Promise<void> =>
  expect(found).not.toHaveClass(/is-misfit|is-doubtful/u)
/** One of the ready filters, by what it is called in their list. */
async function filterBy(page: Page, name: string): Promise<void> {
  await page.locator('.filter-row .filter-button').first().click()
  await page.getByRole('radio', { name, exact: true }).check()
  await page.keyboard.press('Escape')
}

test('a marked cell says why, is corrected, undone and filtered by, in the table, on the card and on a phone', async ({
  visitor,
  installation,
}) => {
  const log = await cardLog(visitor, installation, { name: 'Ada Örnek', welds: 20 })
  const { owner, project, address } = log
  const { page } = owner
  const company = await addParty(owner, project, 'Ana Yüklenici', 'main_contractor')
  await addRecord(owner, project, 'wps', {
    ...{ wps_no: 'WPS-01', owner: company, process: ['gtaw'], status: 'approved' },
  })
  await changeRecord(owner, project, ['weld', log.weld(1)], { weld_date: null })
  await uploadRows(
    owner,
    project,
    ['weld', 'weld_log_import'],
    [
      { id: log.weld(0), texts: { wps: 'WPS-07', 'welders[1]': 'K-027' } },
      { id: log.weld(1), texts: { weld_date: 'iskele yok' } },
      { id: log.weld(2), changes: { weld_date: '2026-11-11' } },
    ],
  )
  // By itself: the server reads three records of one person at a time.
  await uploadRows(
    owner,
    project,
    ['weld', 'weld_log_import'],
    [{ id: log.weld(3), texts: { 'rt.result': 'belirsiz' } }],
  )
  await page.goto(address)
  await expect(table(page)).toBeVisible()
  await test.step('it shows what the file had, with a sign and the reason', async () => {
    const date = await cell(page, 1, 'Weld date')
    await expect(date).toHaveText(`iskele yok (${UNFIT.toLocaleLowerCase('tr')})`)
    await isRed(date)
    await expect(date.locator('svg')).toBeVisible()
    await expect(date.getByTitle(`${UNFIT}: iskele yok`)).toBeVisible()
    await date.click()
    await expect(status(page)).toContainText('iskele yok (bu sütuna uymuyor)')
    const welder = await cell(page, 0, 'Root, Welder 2')
    await expect(welder).toContainText('K-027 (tanımsız ya da size açık değil)')
    const early = await cell(page, 2, 'Weld date')
    await expect(early).toHaveClass(/is-doubtful/u)
    await expect(early.getByTitle(CHECK)).toContainText('11.11.2026')
  })

  await test.step('a cell nobody writes by hand has the same colour as the others', async () => {
    const ground = (one: Locator): Promise<string> =>
      one.evaluate((element) => getComputedStyle(element).backgroundColor)
    await (await cell(page, 0, 'Weld no')).click()
    const red = await ground(await cell(page, 1, 'Weld date'))
    // Its heading says as well that it is filled by uploads alone.
    await button(page, 'Sütunlar').click()
    await page.keyboard.type('rt result')
    await page.keyboard.press('Enter')
    const head = page.getByRole('columnheader', { name: /^RT \(Radiography\), Result/u })
    const at = Number(await head.getAttribute('aria-colindex')) - 1
    const resultOf = (row: number): Locator =>
      table(page).locator(`[data-row="${String(row)}"] [data-column="${String(at)}"]`)
    await expect(resultOf(3)).toContainText('belirsiz')
    await expect(resultOf(3)).toHaveClass(/is-locked/u)
    expect(await ground(resultOf(3))).toBe(red)
    expect(await ground(resultOf(4))).not.toBe(red)
  })

  await test.step('a box that is left empty keeps the text', async () => {
    const date = await cell(page, 1, 'Weld date')
    await typeAt(page, 1, 'Weld date', '1')
    await page.keyboard.press('Backspace')
    await (await cell(page, 4, 'Weld date')).click()
    await isRed(date)
    await expect(status(page)).not.toContainText('Kaydedildi')
  })

  await test.step('the value that is written takes its place, and undoing brings the text back', async () => {
    const date = await cell(page, 1, 'Weld date')
    await typeAt(page, 1, 'Weld date', '12.12.2026')
    await page.keyboard.press('Enter')
    await saved(page)
    await expect(date).toHaveText('12.12.2026')
    await isPlain(date)
    await page.keyboard.press('Control+z')
    await expect(status(page)).toContainText('Geri alındı')
    await expect(date).toContainText('iskele yok')
    await isRed(date)
    await page.keyboard.press('Control+y')
    await expect(date).toHaveText('12.12.2026')
  })

  await test.step('Delete takes the text away and leaves the cell empty', async () => {
    const welder = await cell(page, 0, 'Root, Welder 2')
    await welder.click()
    await page.keyboard.press('Delete')
    await expect(welder).toHaveText('')
    await isPlain(welder)
    await saved(page)
    await page.keyboard.press('Control+z')
    await expect(welder).toContainText('K-027')
  })

  await test.step('the list of a link begins with all there is, and says what the file had', async () => {
    const wps = await cell(page, 0, 'WPS')
    await wps.click()
    await page.keyboard.press('Enter')
    await expect(cellBox(page)).toHaveValue('')
    const list = page.locator('.cell-list')
    await expect(list.getByRole('option', { name: /WPS-01/u })).toBeVisible()
    await expect(list).toContainText(`${UNKNOWN}: WPS-07`)
    await page.keyboard.press('Escape')
    await isRed(wps)
  })

  await test.step('the table is filtered by what does not fit, and by what is to be checked', async () => {
    await filterBy(page, 'Tanımsız ya da uymayan')
    await expect(status(page)).toContainText('2 kayıt')
    await filterBy(page, 'Kontrol edin')
    await expect(status(page)).toContainText('1 kayıt')
    await expect(await cell(page, 0, 'Weld date')).toContainText('11.11.2026')
    await page.reload()
    await expect(status(page)).toContainText('1 kayıt')
    await filterBy(page, 'Hepsi')
    await expect(status(page)).toContainText('20 kayıt')
  })

  await test.step('the card has the same, and its history both the text and the value', async () => {
    await page.goto(log.cardOf(log.weld(0)))
    const card = beside(page, /W01/u)
    await expect(fact(card, 'WPS')).toContainText(UNKNOWN)
    await expect(fact(card, 'WPS').locator('.mark')).toContainText('WPS-07')
    await page.goto(log.cardOf(log.weld(1)))
    await tab(anyCard(page), 'Geçmiş').click()
    const lines = anyCard(page).locator('.history-line')
    await expect(lines.filter({ hasText: 'iskele yok' }).first()).toContainText(
      'iskele yok (bu sütuna uymuyor)',
    )
    await expect(lines.filter({ hasText: '12.12.2026' }).first()).toContainText('iskele yok')
  })

  await test.step('on a phone the cell, its sheet and the card say it', async () => {
    const other = await visitor(PHONE)
    await log.joins(other, person('Can Deneme'), 'Taşeron A')
    const phone = other.page
    await phone.goto(address)
    await filterPhone(phone)
    const wps = await cell(phone, 0, 'WPS')
    await expect(wps).toContainText('WPS-07')
    await isRed(wps)
    await wps.tap()
    await wps.tap()
    await expect(phone.locator('.edit-sheet')).toContainText(`${UNKNOWN}: WPS-07`)
    await phone.goto(log.cardOf(log.weld(0)))
    await expect(fact(anyCard(phone), 'WPS')).toContainText(UNKNOWN)
  })
})

test('a yellow value is said to be right in the menu of its row and on the card, and that goes back', async ({
  visitor,
  installation,
}) => {
  const log = await cardLog(visitor, installation, { name: 'Ece Örnek', welds: 6 })
  const { owner, project, address } = log
  const { page } = owner
  await uploadRows(
    owner,
    project,
    ['weld', 'weld_log_import'],
    [
      { id: log.weld(1), changes: { weld_date: '2026-11-11' } },
      { id: log.weld(2), changes: { weld_date: '2026-11-11' } },
    ],
  )
  await page.goto(address)
  const isYellow = (found: Locator): Promise<void> => expect(found).toHaveClass(/is-doubtful/u)
  const strip = page.locator('.standing.is-warning')

  await test.step('in the list of what is to be checked the row stays where it is, and the count goes down', async () => {
    await expect(strip).toContainText('kontrol edilecek 2 kayıt')
    await filterBy(page, 'Kontrol edin')
    await expect(status(page)).toContainText('2 kayıt')
    const date = await cell(page, 0, 'Weld date')
    await isYellow(date)
    await date.click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'Doğru, işareti kaldır: Weld date' }).click()
    await expect(status(page)).toContainText('Weld date: “Doğru” dendi.')
    await isPlain(date)
    await expect(date).toContainText('11.11.2026')
    await expect(strip).toContainText('kontrol edilecek 1 kayıt')
  })

  await test.step('Ctrl+Z takes it back, and Ctrl+Y says it again', async () => {
    const date = await cell(page, 0, 'Weld date')
    await page.keyboard.press('Control+z')
    await expect(status(page)).toContainText('Weld date: onay kaldırıldı.')
    await isYellow(date)
    await page.keyboard.press('Control+y')
    await isPlain(date)
    await page.reload()
    await expect(status(page)).toContainText('1 kayıt')
  })

  await test.step('on the card the button turns into the other one, and the history tells both', async () => {
    await page.goto(log.cardOf(log.weld(2)))
    const card = anyCard(page)
    await card.getByRole('button', { name: 'Doğru, işareti kaldır: Weld date' }).click()
    const open = card.getByRole('button', { name: 'Onayı kaldır: Weld date' })
    await expect(open).toBeFocused()
    await expect(card.locator('.mark.is-doubt')).toHaveCount(0)
    await expect(open).toHaveAttribute('aria-disabled', 'false')
    await open.press('Enter')
    await expect(card.locator('.mark.is-doubt')).toHaveCount(1)
    await tab(card, 'Geçmiş').click()
    const lines = card.locator('.history-line').filter({ hasText: 'Weld date' })
    await expect(lines.nth(0)).toContainText('Onay kaldırıldı')
    await expect(lines.nth(1)).toContainText('“Doğru” dendi')
  })

  await test.step('on a phone it is on the card, and a finger finds it', async () => {
    const other = await visitor(PHONE)
    await log.joins(other, person('Can Örnek'), 'Taşeron A')
    const phone = other.page
    await phone.goto(log.cardOf(log.weld(2)))
    const right = anyCard(phone).getByRole('button', {
      name: 'Doğru, işareti kaldır: Weld date',
    })
    await right.tap()
    await expect(anyCard(phone).locator('.mark.is-doubt')).toHaveCount(0)
  })
})

/** The filters of a small screen stand in a panel over it. */
async function filterPhone(page: Page): Promise<void> {
  await button(page, 'Süzgeçler').click()
  await button(page, 'Hazır süzgeçler').click()
  await page.getByRole('radio', { name: 'Tanımsız ya da uymayan', exact: true }).check()
  await button(page, 'Kayıtları göster').first().click()
  await expect(status(page)).toContainText('2 kayıt')
}
