import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { person } from '../src/people.ts'
import { anyCard, cardLog, PHONE, WIDE, writeOnCard } from '../src/record-card.ts'
import { proposeChange } from '../src/requests.ts'
import { button } from '../src/screens.ts'
import { cell, status, table, typeAt } from '../src/weld-cells.ts'

// A subcontractor types over a VT result that is there (decision 0034 §7, 8-9e): it waits for the yes of the main
// company, in the cell, on the card and on a phone, with the real server and Chrome.

test.use({ installationName: 'proposals-cells' })

const VT = 'VT result'
const ASKED = 'Bu hücre dolu. Değişikliğiniz ana firmanın onayına gönderildi.'
const WAITS = 'Accepted (Onay bekliyor: Rejected)'
const tip = (page: Page): Locator => page.locator('.cell-tip')
const list = (page: Page): Locator => page.locator('dialog.proposals-dialog')
const shotOf =
  (page: Page) =>
  (name: string): Promise<unknown> =>
    page.screenshot({ path: test.info().outputPath(`${name}.png`) })

/** How many questions about what waits went, and how long each took. */
function watchLists(page: Page): readonly number[] {
  const took: number[] = []
  page.on('requestfinished', (request) => {
    if (!request.url().endsWith('/proposals/list')) return
    took.push(Math.round(request.timing().responseEnd))
  })
  return took
}
const reject = async (page: Page): Promise<void> => {
  await typeAt(page, 0, VT, 'rej')
  await page.keyboard.press('Enter')
}

test('a subcontractor changes a VT result in the table, and it is written once the main company says yes', async ({
  visitor,
  installation,
}) => {
  const log = await cardLog(visitor, installation, { name: 'Eda Örnek', welds: 20 })
  const { owner, address } = log
  const sub = await visitor(WIDE)
  await log.joins(sub, person('Ada Deneme'), 'Taşeron A')
  const { page } = sub
  const shot = shotOf(page)
  const lists = watchLists(page)
  await page.goto(address)
  await expect(table(page)).toBeVisible()
  const vt = await cell(page, 0, VT)
  await expect(vt).toHaveText('Accepted')

  await test.step('typed over a value it waits, and the value stays', async () => {
    await reject(page)
    await expect(status(page)).toContainText(ASKED)
    await expect(vt).toHaveText(WAITS)
    await expect(status(page)).not.toContainText('Kaydedildi')
    await expect(button(page, 'Önerilerim, 1 değer onay bekliyor')).toBeVisible()
    // Nothing waited when the page was read: it was not asked for.
    expect(lists).toHaveLength(0)
    await shot('gonderildi')
    await vt.click()
    await expect(tip(page)).toContainText('Ana firma onaylayınca yazılır.')
    await shot('hucre')
  })

  await test.step('Ctrl+Z takes it back, and Ctrl+Y asks for it again', async () => {
    await page.keyboard.press('Control+z')
    await expect(vt).toHaveText('Accepted')
    await expect(status(page)).toContainText('Öneriniz geri çekildi.')
    await shot('geri-cekildi')
    await page.keyboard.press('Control+y')
    await expect(vt).toHaveText(WAITS)
  })

  await test.step('read again the page has one question more, and typing what stands there takes it back', async () => {
    const before = lists.length
    await page.reload()
    await expect(vt).toHaveText(WAITS)
    expect(lists.length - before).toBe(1)
    await typeAt(page, 0, VT, 'acc')
    await page.keyboard.press('Enter')
    await expect(vt).toHaveText('Accepted')
    await expect(status(page)).toContainText('Öneriniz geri çekildi.')
  })

  await test.step('the button under the cell takes it back too', async () => {
    await reject(page)
    await expect(vt).toHaveText(WAITS)
    await vt.click()
    await button(tip(page), 'Önerimi geri çek').click()
    await expect(vt).toHaveText('Accepted')
    await expect(tip(page)).toHaveCount(0)
  })

  await test.step('on the card it is the same', async () => {
    await page.goto(log.cardOf(log.weld(0)))
    await expect(anyCard(page)).toBeVisible()
    await writeOnCard(page, VT, 'rej')
    const note = anyCard(page).locator('.waits-note')
    await expect(note).toContainText('Onay bekliyor: Rejected')
    await note.scrollIntoViewIfNeeded()
    await shot('kart')
  })

  await test.step('the main company sees it in the cell, and says yes in the list', async () => {
    const { page: main } = owner
    await main.goto(address)
    const theirs = await cell(main, 0, VT)
    await expect(theirs).toHaveText(WAITS)
    await theirs.click()
    await shotOf(main)('ana-firma')
    await button(tip(main), 'Listeyi aç').click()
    await list(main)
      .getByRole('checkbox', { name: /^Hepsini seç/u })
      .check()
    const yes = button(list(main), '1 değeri onayla')
    await expect(yes).toHaveAttribute('aria-disabled', 'false')
    await yes.click()
    await expect(list(main)).toContainText('1 değer yazıldı.')
    await page.goto(address)
    await expect(await cell(page, 0, VT)).toHaveText('Rejected')
    await expect(theirs).toHaveText('Rejected')
    await shot('onaylandi')
  })
})

test('what is typed over it without a connection is not lost with the page, and another tab is heard of', async ({
  visitor,
  installation,
}) => {
  const log = await cardLog(visitor, installation, { name: 'Ali Örnek', welds: 20 })
  const sub = await visitor(WIDE)
  await log.joins(sub, person('Su Deneme'), 'Taşeron A')
  const { page, context } = sub
  await page.goto(log.address)
  const vt = await cell(page, 0, VT)
  await reject(page)
  await expect(vt).toHaveText(WAITS)

  await test.step('loaded again it goes on, and takes back what waits', async () => {
    let tried = 0
    await page.route(/\/update$/u, (route) => {
      tried += 1
      return route.abort()
    })
    sub.mayBeOffline()
    await typeAt(page, 3, VT, 'rej')
    await page.keyboard.press('Enter')
    await expect.poll(() => tried).toBeGreaterThan(0)
    await typeAt(page, 0, VT, 'acc')
    await page.keyboard.press('Enter')
    await page.unrouteAll()
    await page.reload()
    await expect(await cell(page, 3, VT)).toHaveText(WAITS)
    await expect(vt).toHaveText('Accepted')
    await page.reload()
    await expect(await cell(page, 3, VT)).toHaveText(WAITS)
    await expect(vt).toHaveText('Accepted')
  })

  await test.step('with the button, and then Ctrl+Z, nothing older goes', async () => {
    await reject(page)
    await expect(vt).toHaveText(WAITS)
    await vt.click()
    await button(tip(page), 'Önerimi geri çek').click()
    await expect(vt).toHaveText('Accepted')
    await page.keyboard.press('Control+z')
    await expect(status(page)).toContainText('Son yaptığınız, önerinizi geri çekmekti.')
    await expect(vt).toHaveText('Accepted')
  })

  await test.step('taken back in this tab and replaced in the other, the new one is shown', async () => {
    const other = await context.newPage()
    await reject(page)
    await expect(vt).toHaveText(WAITS)
    await other.goto(log.address)
    const theirs = await cell(other, 0, VT)
    await expect(theirs).toHaveText(WAITS)
    await typeAt(other, 0, VT, 'acc')
    await other.keyboard.press('Enter')
    await expect(theirs).toHaveText('Accepted')
    await typeAt(other, 0, VT, 'rej')
    await other.keyboard.press('Enter')
    await expect(theirs).toHaveText(WAITS)
    await vt.click()
    await button(tip(page), 'Önerimi geri çek').click()
    await expect(status(page)).toContainText('Yenisi hâlâ onay bekliyor')
    await expect(vt).toHaveText(WAITS)
  })
})

test('on a phone it waits in the cell and in its sheet, and a page of a hundred is asked for at once', async ({
  visitor,
  installation,
}) => {
  const log = await cardLog(visitor, installation, { name: 'Can Örnek', welds: 200 })
  const { project, address } = log
  const sub = await visitor(PHONE)
  await log.joins(sub, person('Ece Deneme'), 'Taşeron A')
  const { page } = sub
  const lists = watchLists(page)
  const timed = async (name: string): Promise<void> => {
    const from = Date.now()
    await page.goto(address)
    await expect(table(page).locator('[data-row="0"]')).toContainText(/W/u)
    const took = String(Date.now() - from)
    await expect(button(page, 'Yenile')).toBeVisible()
    await page.waitForLoadState('networkidle')
    const description = `rows ${took} ms, lists ${JSON.stringify(lists)}`
    test.info().annotations.push({ type: name, description })
  }
  await timed('nothing waits')
  await timed('nothing waits')
  expect(lists).toHaveLength(0)
  const own = Array.from({ length: 100 }, (_, n) => n).filter((n) => Math.floor(n / 10) % 2 === 0)
  for (const n of own)
    await proposeChange(sub, project, ['weld', log.weld(n)], { vt_result: 'rej' })
  await timed('values wait')
  const vt = await cell(page, 0, VT)
  await expect(vt).toHaveText(WAITS)
  await (await cell(page, 1, VT)).tap()
  await expect(tip(page)).toContainText('Onay bekliyor: Rejected')
  await page.screenshot({ path: test.info().outputPath('telefon-hucre.png') })
  await vt.tap()
  await vt.tap()
  const sheet = page.locator('dialog.edit-sheet')
  await expect(sheet).toContainText('Ana firma onaylayınca yazılır.')
  await page.screenshot({ path: test.info().outputPath('telefon-bolme.png') })
  const back = button(sheet, 'Önerimi geri çek')
  // Just opened, the sheet takes no press yet.
  await expect(button(sheet, 'Vazgeç')).not.toHaveAttribute('aria-disabled', 'true')
  await back.tap()
  await expect(sheet.locator('.waits-note')).toHaveCount(0)
  await button(sheet, 'Vazgeç').tap()
  await expect(vt).toHaveText('Accepted')
})
