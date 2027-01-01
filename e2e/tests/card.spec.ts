import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { overflowOf } from '../src/layout.ts'
import { person } from '../src/people.ts'
import {
  anyCard,
  beside,
  cardLog,
  countAsked,
  fact,
  over,
  PHONE,
  pressCardButton,
  rowInCard,
  tab,
  tie,
  WIDE,
} from '../src/record-card.ts'
import { addParty, addRecord, deleteRecord, register } from '../src/requests.ts'
import { button, expectPath, link, signIn } from '../src/screens.ts'
import { cell, cellBox, saved, says, status, table, typeAt } from '../src/weld-cells.ts'
import { numbersOf } from '../src/weld-log.ts'
import { scrollTo } from '../src/weld-writing.ts'

// The card of a record beside the table (decision 0032, "Parça B"), with the real server and Chrome. Its history is
// in history.spec.ts.

test.use({ installationName: 'card' })

const nameOf = (n: number): string => numbersOf(n).join(' / ')
const search = (page: Page): Locator => page.getByPlaceholder('Numarayla ara')
/** How far down the table is. */
const scrolled = (page: Page): Promise<number> =>
  table(page)
    .locator('..')
    .evaluate((scroller) => scroller.scrollTop)
/** The buttons under the table that cannot be pressed where they stand. */
const underTable = (page: Page): Promise<readonly string[]> =>
  status(page).evaluate((line) =>
    [...line.querySelectorAll('button')]
      .filter((one) => {
        const { left, right, top, height } = one.getBoundingClientRect()
        const ends = [left + 2, right - 2]
        return ends.some((x) => !one.contains(document.elementFromPoint(x, top + height / 2)))
      })
      .map((one) => one.textContent),
  )
/** Until what the press leads to is on screen (decision 0032, K10); written into the report too. */
async function expectWithin(
  limit: number,
  what: string,
  press: () => Promise<void>,
  shown: Locator,
): Promise<void> {
  const pressed = performance.now()
  await press()
  await shown.waitFor()
  const ms = performance.now() - pressed
  test.info().annotations.push({ type: `ms, ${what}`, description: ms.toFixed(0) })
  expect(ms, what).toBeLessThan(limit)
}

test('beside the table: it goes with the row, and the table is used as before', async ({
  visitor,
  installation,
}) => {
  const log = await cardLog(visitor, installation, { name: 'Ada Örnek', welds: 1_200 })
  const { owner, address } = log
  const { page } = owner
  await page.goto(address)
  await says(page, 0, 'Weld no', 'W01')
  // The second hundred of the welds, by their number.
  await search(page).fill('ISO-0101')
  await expect(status(page).locator('.grid-count')).toHaveText('100 kayıt')
  const order = page.getByRole('columnheader', { name: 'Weld no', exact: true })
  await order.click()
  await expect(order).toHaveAttribute('aria-sort', 'ascending')
  // The arrow is there at once; the table begins at its top again when the list has come.
  await says(page, 1, 'Weld no', 'W01')
  await cell(page, 0, 'Diameter')
  await scrollTo(page, 25)
  await (await cell(page, 30, 'Diameter')).click()
  const down = await scrolled(page)
  const nameAt = async (row: number): Promise<string> =>
    [
      await (await cell(page, row, 'Isometric')).innerText(),
      await (await cell(page, row, 'Spool')).innerText(),
      await (await cell(page, row, 'Weld no')).innerText(),
    ].join(' / ')
  const [first, second] = [await nameAt(30), await nameAt(31)]

  await test.step('opened with the button of the row, in a second', async () => {
    const line = page.locator('.grid-body [data-row="30"]')
    await line.hover()
    await expect(button(line, 'Kartı aç')).toBeVisible()
    await expectWithin(
      1_000,
      'the card',
      () => button(line, 'Kartı aç').click(),
      fact(beside(page, first), 'Isometric').getByRole('link'),
    )
    await expect(beside(page, first)).toContainText('31 / 100')
    // Only ids stand in the address, and the search does not.
    expect(new URL(page.url()).pathname).toMatch(new RegExp(`^${address}/weld_log_grid/r/weld/`))
    expect(page.url()).not.toContain('0101')
  })

  await test.step('it takes its room from the table and covers nothing of it', async () => {
    const [own, grid] = [
      await anyCard(page).boundingBox(),
      await table(page).locator('..').boundingBox(),
    ]
    if (own === null || grid === null) throw new Error('one of them is not drawn')
    expect(own.width).toBeGreaterThanOrEqual(480)
    expect(own.width).toBeLessThanOrEqual(660)
    expect(grid.width).toBeGreaterThanOrEqual(420)
    expect(grid.x + grid.width).toBeLessThanOrEqual(own.x)
    await expect(rowInCard(page)).toHaveAttribute('data-row', '30')
    expect(await scrolled(page)).toBe(down)
  })

  await test.step('it goes with the row they go to, in half a second, and stays on its tab', async () => {
    // The button has left them in the table: the arrow leads on.
    await expectWithin(
      500,
      'to the next row',
      () => page.keyboard.press('ArrowDown'),
      fact(beside(page, second), 'Isometric').getByRole('link'),
    )
    await page.keyboard.press('ArrowUp')
    await expect(beside(page, first)).toBeVisible()
    await tab(anyCard(page), 'NDT').click()
    await expect(anyCard(page).getByRole('tabpanel')).toContainText('RT (Radiography)')
    await (await cell(page, 31, 'Weld no')).click()
    await expect(beside(page, second).getByRole('tabpanel')).toContainText('RT (Radiography)')
    await expect(tab(anyCard(page), 'NDT')).toHaveAttribute('aria-selected', 'true')
    await expect(rowInCard(page)).toHaveAttribute('data-row', '31')
    // K11: what is not to be examined is not named, in no part of the card.
    const methods = anyCard(page).getByRole('tabpanel').locator('tbody tr')
    await expect(methods).toHaveCount(2)
    await expect(methods.filter({ hasText: 'MT/PT' })).toContainText('100')
    for (const name of ['Genel', 'NDT', 'Bağlantılar', 'Geçmiş']) {
      await tab(anyCard(page), name).click()
      await expect(anyCard(page)).not.toContainText('UT (Ultrasonic')
      await expect(anyCard(page)).not.toContainText('PMI')
    }
    await tab(anyCard(page), 'Genel').click()
  })

  await test.step('from the card, the table goes along and the focus stays', async () => {
    const up = button(anyCard(page), 'Önceki kayıt')
    await up.click()
    await expect(beside(page, first)).toBeVisible()
    await expect(up).toBeFocused()
    await expect(rowInCard(page)).toHaveAttribute('data-row', '30')
  })

  await test.step('what is written in the table is read in it', async () => {
    await typeAt(page, 30, 'Diameter', '14')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Escape')
    await expect(cellBox(page)).toHaveCount(0)
    await expect(beside(page, first).locator('.record-summary')).toContainText('Diameter 14 in')
    await saved(page)
  })

  await test.step('the line under the table has two rows at the most, and every button of it', async () => {
    await expect(status(page).getByRole('button')).toHaveText([
      'Yenile',
      'Geçmiş',
      'Satır işlemleri',
      'Geri al',
      '',
      '',
    ])
    // The widest a screen often is, the one of the pictures, and the narrowest with room for both.
    for (const width of [1920, 1440, 1206]) {
      await page.setViewportSize({ width, height: 900 })
      await expect(anyCard(page)).toBeVisible()
      const [box, shown] = [await status(page).boundingBox(), await underTable(page)]
      expect(box?.height, String(width)).toBeLessThanOrEqual(88)
      expect(shown, String(width)).toEqual([])
    }
    await page.setViewportSize(WIDE.viewport)
  })

  await test.step('nothing of the table is another one once it is closed', async () => {
    await button(anyCard(page), 'Kartı kapat').click()
    await expect(anyCard(page)).toHaveCount(0)
    const value = await cell(page, 30, 'Diameter')
    // Room under it for the next row, also in the table beside a card.
    await scrollTo(page, 25)
    const at = await scrolled(page)
    await value.click()
    await page.keyboard.press('Control+Enter')
    await expect(beside(page, first)).toBeVisible()
    await button(anyCard(page), 'Sonraki kayıt').click()
    await expect(beside(page, second)).toBeVisible()
    await button(anyCard(page), 'Önceki kayıt').click()
    await expect(beside(page, first)).toBeVisible()
    await button(anyCard(page), 'Kartı kapat').click()
    await expect(anyCard(page)).toHaveCount(0)
    await expectPath(page, `${address}?sort=weld_no`)
    await expect(search(page)).toHaveValue('ISO-0101')
    expect(await scrolled(page)).toBe(at)
    await expect(rowInCard(page)).toHaveCount(0)
    await expect(value).toBeFocused()
  })

  await test.step('what waits to be saved is neither asked about nor lost', async () => {
    owner.mayBeOffline()
    await owner.context.setOffline(true)
    await typeAt(page, 30, 'Diameter', '16')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Escape')
    await expect(status(page)).toContainText('Bağlantı yok: 1 hücre bekliyor')
    await (await cell(page, 30, 'Weld no')).click()
    await pressCardButton(page, 30)
    await expect(anyCard(page)).toBeVisible()
    await button(anyCard(page), 'Kartı kapat').click()
    await expect(anyCard(page)).toHaveCount(0)
    await owner.context.setOffline(false)
    await saved(page)
    await page.reload()
    // It opens where it was left. Before that the column would be looked for by its name, which leads to the top.
    await expect(page.locator('.grid-body [data-row="30"]')).toBeVisible()
    await says(page, 30, 'Diameter', '16 in')
  })

  await test.step('a box they have folded has only its name, in the next row and after a reload (D14)', async () => {
    await pressCardButton(page, 30)
    const [name, rest] = ['Fabrication', 'Öteki bilgiler']
    const facts = (title: string): Locator =>
      anyCard(page).getByRole('region', { name: title, exact: true }).locator('.record-facts')
    await expect(facts(name)).toBeVisible()
    // With the arrow, at the other end of its heading.
    const head = anyCard(page).locator('.record-box-head').filter({ hasText: name })
    await head.click({ position: { x: ((await head.boundingBox())?.width ?? 0) - 24, y: 22 } })
    await expect(button(anyCard(page), name)).toBeFocused()
    await button(anyCard(page), 'Sonraki kayıt').click()
    await expect(fact(beside(page, second), 'Isometric')).toBeVisible()
    await expect(facts(name)).toHaveCount(0)
    await page.reload()
    await expect(fact(beside(page, second), 'Isometric')).toBeVisible()
    await expect(facts(rest)).toBeVisible()
    await expect(facts(name)).toHaveCount(0)
    await expect(button(anyCard(page), name)).toHaveAttribute('aria-expanded', 'false')
  })
})

test('a linked record is opened in the same card, and every way back leads where they were', async ({
  visitor,
  installation,
}) => {
  const log = await cardLog(visitor, installation, { name: 'Ece Deneme' })
  const { page } = log.owner
  await page.goto('/')
  await page.goto(log.address)
  await says(page, 0, 'Weld no', 'W01')
  await tie(log, log.weld(0))
  await page.reload()
  await (await cell(page, 0, 'Weld type')).click()
  await pressCardButton(page, 0)
  const own = beside(page, nameOf(0))
  await expect(fact(own, 'Test package')).toHaveText('TP-01')
  await expect(fact(own, 'WPS')).toHaveText('WPS-01 / Ana Yüklenici')
  await expect(fact(own, 'Welding process')).toHaveText('TIG (GTAW), SMAW')

  await test.step('the drawing, with its welds and its spools', async () => {
    for (const way of ['the arrow', 'the browser']) {
      await link(own, 'ISO-01001').first().click()
      const drawing = beside(page, 'ISO-01001')
      await expect(drawing.locator('.record-summary')).toContainText('Revision 0')
      await expect(drawing.locator('.record-summary')).toContainText('Line L-100')
      await tab(drawing, 'Welds').click()
      await expect(tab(drawing, 'Welds')).toContainText('10')
      await expect(drawing.getByRole('tabpanel')).toContainText('W05')
      await expect(tab(drawing, 'Spools')).toContainText('2')
      // The table behind it stays in its row, and there is nothing to go up or down to.
      await expect(rowInCard(page)).toHaveAttribute('data-row', '0')
      await expect(button(drawing, 'Sonraki kayıt')).toHaveCount(0)
      if (way === 'the browser') await page.goBack()
      else await button(drawing, `Geri dön: ${nameOf(0)}`).click()
      await expect(own).toBeVisible()
      await expect(button(own, 'Sonraki kayıt')).toBeVisible()
    }
  })

  await test.step('from there the cross leads to the table, also when the search was used meanwhile', async () => {
    await tab(own, 'Genel').click()
    await link(own, 'ISO-01001').first().click()
    await expect(beside(page, 'ISO-01001')).toBeVisible()
    await search(page).fill('W01')
    await expect(status(page).locator('.grid-count')).toHaveText('4 kayıt')
    await search(page).fill('')
    await expect(status(page).locator('.grid-count')).toHaveText('40 kayıt')
    await button(anyCard(page), 'Kartı kapat').click()
    await expect(anyCard(page)).toHaveCount(0)
    await expect(table(page)).toBeVisible()
    await expect(search(page)).toHaveValue('')
    // The step before that is no card.
    await page.goBack()
    await expect(table(page)).toHaveCount(0)
    await expect(anyCard(page)).toHaveCount(0)
  })
})

test('its address leads there in another session, and tells nothing to who may not see it', async ({
  visitor,
  installation,
}) => {
  const log = await cardLog(visitor, installation, { name: 'Ada Örnek' })
  const { owner, address, weld, cardOf } = log
  const { page } = owner
  const GONE = 'Bu kayıt bulunamadı ya da görme yetkiniz yok.'

  await test.step('copied from the card', async () => {
    await owner.context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.goto(address)
    await pressCardButton(page, 0)
    await button(beside(page, nameOf(0)), 'Bağlantıyı kopyala').click()
    await expect(anyCard(page)).toContainText('Bağlantı kopyalandı.')
    const copied = await page.evaluate(() => navigator.clipboard.readText())
    expect(new URL(copied).pathname).toBe(cardOf(weld(0)))
    expect(copied).not.toMatch(/ISO|W01/)
  })

  await test.step('whoever is not signed in comes to it after that', async () => {
    const [other, who] = [await visitor(WIDE), person('Can Deneme')]
    await log.joins(other, who, 'Taşeron A')
    await other.context.clearCookies()
    await other.page.goto(cardOf(weld(2)))
    await signIn(other.page, who)
    await expect(beside(other.page, nameOf(2))).toBeVisible()
    await says(other.page, 0, 'Weld no', 'W01')
    await expect(rowInCard(other.page)).toHaveAttribute('data-row', '2')
    // Closed, the table is there and not the page before the site.
    await button(anyCard(other.page), 'Kartı kapat').click()
    await expectPath(other.page, `${address}/weld_log_grid`)
    await expect(table(other.page)).toBeVisible()

    await test.step('one of another company, one that is deleted and one that never was are the same', async () => {
      await deleteRecord(owner, log.project, ['weld', weld(3)])
      const never = weld(4).replace(/^.{8}/, '0badc0de')
      const said: string[] = []
      for (const one of [weld(10), weld(3), never]) {
        const asked = countAsked(other.page)
        other.expectRefusal('404 GET /api/projects/:id/records/weld/:id')
        await other.page.goto(cardOf(one))
        await expect(anyCard(other.page)).toContainText(GONE)
        await says(other.page, 0, 'Weld no', 'W01')
        said.push(await anyCard(other.page).innerText())
        // The table is read once: a record that is not there does not have it read again and again.
        expect(asked(/GET .*\/views\/weld_log_grid$/)).toBe(1)
        // What an upload has left is asked of the table, and is no record.
        expect(asked(/GET .*\/records\/weld\/(?!texts$)[^/]+$/)).toBe(1)
      }
      expect(new Set(said).size).toBe(1)
      expect(said[0]).not.toMatch(/ISO|SP-|W\d|Taşeron/)
      await other.page.goto(`${address}/weld_log_grid/r/weld/no-id-at-all`)
      await expect(anyCard(other.page)).toContainText(GONE)
    })
  })

  await test.step('who is not in the project does not learn that there is one', async () => {
    const stranger = await visitor(WIDE)
    await register(stranger, person('Efe Örnek'))
    stranger.expectRefusal('404 GET /api/projects/:id')
    await stranger.page.goto(cardOf(weld(0)))
    await expect(stranger.page.locator('body')).toContainText('Proje bulunamadı')
    await expect(anyCard(stranger.page)).toHaveCount(0)
    await expect(stranger.page.locator('body')).not.toContainText(/ISO-|Deneme Sahası/)
  })
})

test('with the keyboard alone', async ({ visitor, installation }) => {
  const log = await cardLog(visitor, installation, { name: 'Ece Deneme' })
  const { page } = log.owner
  await page.goto(log.address)
  await says(page, 0, 'Weld no', 'W01')
  await (await cell(page, 1, 'Diameter')).click()

  await page.keyboard.press('Control+Enter')
  const own = beside(page, nameOf(1))
  await expect(own.getByRole('heading', { level: 2 })).toBeFocused()

  await test.step('its tabs with the arrows', async () => {
    await tab(own, 'Genel').focus()
    await page.keyboard.press('ArrowRight')
    await expect(tab(own, 'NDT')).toBeFocused()
    await expect(own.getByRole('tabpanel')).toContainText('RT (Radiography)')
    await page.keyboard.press('End')
    await expect(tab(own, 'Geçmiş')).toHaveAttribute('aria-selected', 'true')
    await page.keyboard.press('Home')
    await expect(tab(own, 'Genel')).toBeFocused()
  })

  await test.step('to the next record and into a linked one, and back', async () => {
    await button(own, 'Sonraki kayıt').focus()
    await page.keyboard.press('Enter')
    const next = beside(page, nameOf(2))
    await expect(next).toBeVisible()
    await expect(button(next, 'Sonraki kayıt')).toBeFocused()
    await link(next, 'ISO-01001').first().focus()
    await page.keyboard.press('Enter')
    const drawing = beside(page, 'ISO-01001')
    await expect(drawing.getByRole('heading', { level: 2 })).toBeVisible()
    await button(drawing, `Geri dön: ${nameOf(2)}`).focus()
    await page.keyboard.press('Enter')
    await expect(next).toBeVisible()
  })

  await test.step('Escape in it closes it, and leads back into the table', async () => {
    await button(anyCard(page), 'Sonraki kayıt').focus()
    await page.keyboard.press('Escape')
    await expect(anyCard(page)).toHaveCount(0)
    await expect(await cell(page, 2, 'Diameter')).toBeFocused()
  })

  await test.step('Escape in the table does not', async () => {
    await page.keyboard.press('Control+Enter')
    await expect(anyCard(page)).toBeVisible()
    await (await cell(page, 2, 'Diameter')).click()
    await page.keyboard.press('Escape')
    await expect(anyCard(page)).toBeVisible()
    // From an open cell: what stands in it is written first.
    await page.keyboard.type('18')
    await page.keyboard.press('Control+Enter')
    await expect(beside(page, nameOf(2)).locator('.record-summary')).toContainText('18 in')
  })
})

test('on a phone it has the whole screen, and the back button closes it', async ({
  visitor,
  installation,
}) => {
  const log = await cardLog(visitor, installation, { name: 'Can Deneme', options: PHONE })
  const { page } = log.owner
  await page.goto(log.address)
  await page.locator('.grid-body [data-row="0"] [data-column]').nth(1).tap()
  await button(status(page), 'Satır işlemleri').tap()
  await page.getByRole('menuitem', { name: 'Kartı aç', exact: true }).tap()
  const own = over(page, nameOf(0))
  await expect(fact(own, 'Isometric')).toHaveText('ISO-01001')
  expect(await own.boundingBox()).toEqual({ x: 0, y: 0, width: 375, height: 740 })
  for (const name of ['Genel', 'NDT', 'Bağlantılar', 'Geçmiş']) {
    await tab(own, name).tap()
    await expect(tab(own, name)).toHaveAttribute('aria-selected', 'true')
    expect(await overflowOf(page), name).toEqual([])
    expect(await own.evaluate((one) => one.scrollWidth - one.clientWidth), name).toBe(0)
  }
  const low = await own.evaluate((card) =>
    [...card.querySelectorAll('button, a')]
      .filter((one) => one.getBoundingClientRect().height < 44)
      .map((one) => one.getAttribute('aria-label') ?? one.textContent),
  )
  expect(low).toEqual([])

  await test.step('back from a linked record, and back to the table', async () => {
    await tab(own, 'Genel').tap()
    await link(own, 'ISO-01001').first().tap()
    await expect(over(page, 'ISO-01001')).toBeVisible()
    await page.goBack()
    await expect(own).toBeVisible()
    await page.goBack()
    await expect(anyCard(page)).toHaveCount(0)
    await expect(table(page)).toBeVisible()
    await says(page, 0, 'Diameter', '2 in')
  })
})

test('the owner of a WPS is written on its card, and the main contractor is asked about first', async ({
  visitor,
  installation,
}) => {
  const { owner, project, address } = await cardLog(visitor, installation, { name: 'Pelin Örnek' })
  const { page } = owner
  await addParty(owner, project, 'Ana Yüklenici', 'main_contractor')
  const company = await addParty(owner, project, 'Taşeron C', 'subcontractor')
  const wps = await addRecord(owner, project, 'wps', {
    ...{ wps_no: 'WPS-07', owner: company, process: ['gtaw'], status: 'approved' },
  })
  await page.goto(`${address}/weld_log_grid/r/wps/${wps}`)
  const card = anyCard(page)
  const value = fact(card, 'Sahibi').locator('.record-change')
  await expect(value).toHaveText('Taşeron C')
  await value.click()
  await page.keyboard.press('Control+A')
  await page.keyboard.type('Ana Yüklenici')
  await page.keyboard.press('Enter')
  await expect(card.locator('.record-refused')).toHaveText('Ana Yüklenici')
  await page.reload()
  await expect(value).toBeVisible()
  await expect(card.locator('.record-refused')).toHaveText('Ana Yüklenici')
  await button(card, 'Bütün taraflar görsün').click()
  await expect(card.locator('.record-refused')).toHaveCount(0)
  await page.reload()
  await expect(value).toHaveText('Ana Yüklenici')
})
