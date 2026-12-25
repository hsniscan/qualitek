import type { Locator } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { button } from '../src/screens.ts'
import { cell, cellBox, problems, saved, says, status, table, typeAt } from '../src/weld-cells.ts'
import { numbersOf } from '../src/weld-log.ts'
import {
  after,
  before,
  COMING,
  gate,
  goFar,
  isRead,
  log,
  QUERY,
  standsIn,
  toTop,
  weldSeen,
  WIDE,
} from '../src/weld-writing.ts'

// Typing into the weld log while something else goes on: the network is slow, the window becomes narrow, the
// list becomes another one (decision 0024, section 1). Every letter goes into the cell it was typed for, or
// the person is told; no weld is passed over in silence.

test.use({ installationName: 'cell-writing-slow' })

test('the letters that come too early, a window that changes and a list that comes late', async ({
  visitor,
  installation,
}) => {
  const { page, sent, address } = await log(visitor, installation, 'Ada Örnek', 450)

  await test.step('what writing takes is loaded late: no letter is missing', async () => {
    const kit = gate()
    await page.route('**/assets/kit-*.js', kit.hold)
    await page.goto(address)
    await typeAt(page, 1, 'Diameter', '12')
    await says(page, 1, 'Diameter', '12')
    await expect(cellBox(page)).toHaveCount(0)
    kit.open()
    await expect(cellBox(page)).toHaveValue('12')
    await page.keyboard.type('.5')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await says(page, 1, 'Diameter', '12,5 in')
    await saved(page)
  })

  await test.step('a row that is still on its way takes none: that is said, and once it is there they choose it again', async () => {
    const rows = gate()
    await page.route(QUERY, rows.hold)
    const row = await goFar(page)
    await page.keyboard.type('77')
    await expect(status(page)).toContainText(COMING)
    rows.open()
    await isRead(page)
    expect(await standsIn(page)).toBeNull()
    await expect(status(page)).toContainText(COMING)
    const before = sent.length
    // Esc leads back to the row they were in, and nothing else does.
    await page.keyboard.press('ArrowDown')
    expect(await standsIn(page)).toBeNull()
    await page.keyboard.press('Escape')
    expect(await standsIn(page)).toBe(String(row))
    await page.keyboard.type('14')
    await expect(cellBox(page)).toHaveValue('14')
    await expect(status(page)).not.toContainText(COMING)
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await expect
      .poll(() => sent.slice(before).map(({ changes }) => changes))
      .toEqual([{ size_inch: 14 }])
    await saved(page)
    await page.unroute(QUERY)
  })

  await test.step('the number of a weld is whole after the window was narrow', async () => {
    await page.keyboard.press('Control+Home')
    await typeAt(page, 4, 'Weld no', 'W05A')
    // Here the columns of the number become one, and two again.
    for (const width of [960, 1440, 820, 1440]) {
      await page.setViewportSize({ ...WIDE, width })
      await expect(cellBox(page)).toHaveValue('W05A')
    }
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await says(page, 4, 'Weld no', 'W05A')
    await saved(page)
    expect(sent.at(-1)?.changes).toEqual({ weld_no: 'W05A' })
  })

  await test.step('the way to a cell comes late: what is typed elsewhere stays out of it', async () => {
    await typeAt(page, 1, 'Diameter', 'geniş')
    await page.keyboard.press('ArrowDown')
    await problems(page, 1).click()
    const search = page.getByRole('textbox', { name: 'Numarayla ara' })
    await search.fill('ISO-01030')
    await expect(page.locator('main .grid-count')).toHaveText('10 kayıt')
    const rows = gate()
    await page.route(QUERY, rows.hold)
    const before = sent.length
    await button(page, 'Hücreye git').click()
    await typeAt(page, 3, 'Diameter', '34')
    rows.open()
    // The list has become another one under them: what they had typed is listed.
    await problems(page, 2).waitFor()
    await page.keyboard.type('567')
    await expect(status(page)).toContainText('Hiçbir hücrede değilsiniz.')
    await expect(cellBox(page)).toHaveCount(0)
    expect(sent.slice(before)).toEqual([])
    const lines = page.locator('.problem-line')
    await expect(lines.filter({ hasText: 'ISO-01030' })).toContainText('34')
    await expect(lines.filter({ hasText: 'ISO-01001' })).toContainText('geniş')
    await page.unroute(QUERY)
  })
})

test('what is let go of goes nowhere, until the person chooses a cell again', async ({
  visitor,
  installation,
}) => {
  const isWelded = (n: number): boolean => n % 3 === 0
  const { page, sent, address } = await log(visitor, installation, 'Ece Deneme', 700, isWelded)
  const NO_CELL = 'Hiçbir hücrede değilsiniz.'
  await page.goto(address)
  /** Come to anew: read again, or opened by the same address, it would begin and read on where it was left. */
  const again = async (): Promise<void> => {
    await page.goto('about:blank')
    await page.goto(address)
    await (await cell(page, 1, 'Diameter')).click()
  }
  await test.step('the list changes under an open cell: its record comes back too late', async () => {
    await button(page, 'Weld date').click()
    const filter = page.getByRole('dialog', { name: 'Weld date' })
    await filter.getByText('Boş olanlar', { exact: true }).click()
    await page.keyboard.press('Escape')
    await expect(page.locator('main .grid-count')).toHaveText('466 kayıt')
    await (await cell(page, 2, 'Diameter')).click()
    for (let i = 0; i < 6; i += 1) await page.keyboard.press('PageDown')
    // On the first page here, and on the second of the whole list.
    const row = Number(
      await page.locator('.grid-row:has([tabindex="0"])').first().getAttribute('data-row'),
    )
    expect(row).toBeGreaterThan(67)
    expect(row).toBeLessThan(100)
    const [first, second] = [gate(), gate()]
    let asked = 0
    await page.route(QUERY, (route) => ((asked += 1) === 1 ? first : second).hold(route))
    await button(page, 'Süzgeçleri temizle').click()
    await typeAt(page, row, 'Diameter', '12')
    first.open()
    await expect(cellBox(page)).toHaveCount(0)
    await page.keyboard.type('.7')
    second.open()
    await expect(page.locator('main .grid-count')).toHaveText('700 kayıt')
    await expect.poll(() => asked).toBeGreaterThan(1)
    await page.keyboard.type('5')
    await page.keyboard.press('Enter')
    await expect(status(page)).toContainText(NO_CELL)
    await expect(cellBox(page)).toHaveCount(0)
    // What had been typed by then is listed, and not wanted.
    await problems(page, 1).click()
    await expect(page.locator('.problem-line')).toContainText('12')
    await page.locator('.problem-line').getByRole('button', { name: 'Vazgeç' }).click()
    await expect(page.locator('.problem-line')).toHaveCount(0)
    expect(sent).toEqual([])
    await page.unroute(QUERY)
  })

  await test.step('the list is read again while the row is on its way: they are still in it', async () => {
    await again()
    const rows = gate()
    await page.route(QUERY, rows.hold)
    const row = await goFar(page)
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    rows.open()
    await isRead(page)
    expect(await standsIn(page)).toBe(String(row))
    await expect(cellBox(page)).toHaveCount(0)
    expect(sent).toEqual([])
    await page.unroute(QUERY)
  })

  await test.step('nobody is looked up by half the number of a welder', async () => {
    await again()
    const asked: unknown[] = []
    page.on('request', (request) => {
      if (/\/records\/weld\/options$/.test(request.url())) asked.push(request.postDataJSON())
    })
    const rows = gate()
    await page.route(QUERY, rows.hold)
    await goFar(page, 'Root, Welder 1')
    await page.keyboard.type('K-0', { delay: 100 })
    rows.open()
    // The row comes while they type on.
    await page.keyboard.type('14', { delay: 100 })
    await page.keyboard.press('Enter')
    await isRead(page)
    await expect(status(page)).toContainText(COMING)
    await expect(cellBox(page)).toHaveCount(0)
    expect([sent, asked]).toEqual([[], []])
    await page.unroute(QUERY)
  })

  await test.step('another row is pressed that is on its way too: that one is written, and only that', async () => {
    await again()
    const rows = gate()
    await page.route(QUERY, rows.hold)
    const row = await goFar(page)
    const head = page.getByRole('columnheader', { name: 'Diameter', exact: true })
    const [column, line] = [
      await head.boundingBox(),
      await page.locator(`[data-row="${String(row - 1)}"]`).boundingBox(),
    ]
    if (column === null || line === null) throw new Error('nothing is drawn there')
    await page.mouse.click(column.x + column.width / 2, line.y + line.height / 2)
    rows.open()
    await isRead(page)
    await page.keyboard.type('9')
    await expect(cellBox(page)).toHaveValue('9')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await says(page, row - 1, 'Diameter', '9 in')
    await saved(page)
    expect(sent.map(({ changes }) => changes)).toEqual([{ size_inch: 9 }])
    await page.unroute(QUERY)
  })

  await test.step('on the way to a cell of the list nothing is taken, and that is said', async () => {
    await page.keyboard.press('Control+Home')
    await typeAt(page, 1, 'Diameter', 'geniş')
    await page.keyboard.press('ArrowDown')
    await problems(page, 1).click()
    await page.getByRole('textbox', { name: 'Numarayla ara' }).fill('ISO-01030')
    await expect(page.locator('main .grid-count')).toHaveText('10 kayıt')
    const rows = gate()
    await page.route(QUERY, rows.hold)
    await button(page, 'Hücreye git').click()
    await expect(status(page)).toContainText('Hücreye gidiliyor.')
    await expect(table(page)).toBeFocused()
    await page.keyboard.type('88')
    await expect(status(page)).toContainText(NO_CELL)
    rows.open()
    await expect(page.locator('main .grid-count')).toHaveText('1 kayıt')
    await expect(cellBox(page)).toHaveCount(0)
    // Once more, and with patience.
    await button(page, 'Hücreye git').click()
    await expect(cellBox(page)).toHaveValue('geniş')
    await page.keyboard.press('Escape')
    await page.unroute(QUERY)
  })

  await test.step('what waits for its cell is asked about before the page is left', async () => {
    await button(page, 'Süzgeçleri temizle').click()
    await expect(page.locator('main .grid-count')).toHaveText('700 kayıt')
    await page.goto('about:blank')
    const kit = gate()
    await page.route('**/assets/kit-*.js', kit.hold)
    await page.goto(address)
    await typeAt(page, 1, 'Diameter', '14')
    await page.locator('nav a').filter({ hasNotText: 'Weld log' }).first().click()
    const question = page.getByRole('dialog', { name: 'Yazdığınız kaydedilmedi' })
    await expect(question).toContainText('Diameter sütununa yazdığınız “14”')
    await question.getByRole('button', { name: 'Kal' }).click()
    await expect(table(page)).toBeVisible()
    await button(page, 'Çıkış yap').click()
    await expect(question).toContainText('Diameter sütununa yazdığınız “14”')
    await expect(question).toContainText('Çıkarsanız silinir.')
    await question.getByRole('button', { name: 'Kal' }).click()
    await expect(table(page)).toBeVisible()
    kit.open()
    await expect(cellBox(page)).toHaveCount(0)
    expect(sent).toHaveLength(1)
  })
})

/** Where the text of a cell stands. */
const textBox = async (at: Locator): Promise<{ x: number; y: number; width: number }> =>
  at.evaluate((element) => {
    const range = document.createRange()
    range.selectNodeContents(element)
    const { x, y, width, height } = range.getBoundingClientRect()
    return { x, y: y + height / 2, width }
  })
test('the cell that is pressed is the one that is written, or none is', async ({
  visitor,
  installation,
}) => {
  test.setTimeout(120_000)
  const isWelded = (n: number): boolean => n % 3 === 0 || n < 60
  const opened = await log(visitor, installation, 'Oya Deneme', 700, isWelded)
  const { page, sent, address, made } = opened
  const weld = (n: number): string => {
    const key = numbersOf(n).join('|')
    return made.records.find((one) => one.type === 'weld' && one.key === key)?.id ?? '?'
  }
  const { mouse, keyboard } = page
  await page.goto(address)

  await test.step('a hand that slides over the text by up to three pixels', async () => {
    let turn = 7
    const roll = (): number => (turn = (turn * 48_271) % 2_147_483_647) / 2_147_483_647
    const texts: { x: number; y: number; width: number }[] = []
    for (let row = 0; row < 13; row += 1)
      texts.push(await textBox(await cell(page, row, 'Weld date')))
    for (const slide of [0, 1, 2, 3]) {
      const missed: string[] = []
      for (let i = 0; i < 40; i += 1) {
        const row = 6 + ((i * 5) % 7)
        const [stood, pressed] = [texts[1 + (i % 3)], texts[row]]
        if (stood === undefined || pressed === undefined) throw new Error('no row')
        await mouse.click(stood.x, stood.y)
        if (i % 2 === 0) await keyboard.press('ArrowDown')
        const { x, y, width } = pressed
        const from = x + 4 + roll() * (width - 8)
        await mouse.move(from, y)
        await mouse.down()
        await mouse.move(from + (roll() < 0.5 ? -slide : slide), y)
        await mouse.up()
        const at = await standsIn(page)
        if (at !== String(row)) missed.push(`${String(row)}: ${String(at)}`)
      }
      expect(missed, `${String(slide)} pixels`).toEqual([])
    }
    await (await cell(page, 2, 'Weld date')).click()
    const { x, y } = await textBox(await cell(page, 9, 'Weld date'))
    await mouse.move(x + 12, y)
    await mouse.down()
    await mouse.move(x + 14, y)
    await mouse.up()
    await keyboard.type('5.12')
    await keyboard.press('Enter')
    await keyboard.press('Escape')
    await saved(page)
    expect(sent).toEqual([{ record: weld(9), changes: { weld_date: '2026-12-05' } }])
  })

  await test.step('a text can still be selected and copied; what is typed then goes nowhere', async () => {
    await (await cell(page, 2, 'Side 1, Heat no')).click()
    const { x, y, width } = await textBox(await cell(page, 4, 'Side 1, Heat no'))
    await mouse.move(x + 1, y)
    await mouse.down()
    await mouse.move(x + width / 2, y)
    await mouse.move(x + width + 2, y)
    await mouse.up()
    expect(await standsIn(page)).toBeNull()
    // Told by the page and not put on the clipboard, which is that of the whole computer.
    await page.evaluate(() => {
      document.addEventListener(
        'copy',
        (event) => {
          event.preventDefault()
          document.body.dataset['copied'] = window.getSelection()?.toString() ?? ''
        },
        { once: true },
      )
    })
    await keyboard.press('Control+c')
    await expect(page.locator('body')).toHaveAttribute('data-copied', 'H-0004')
    const count = sent.length
    await keyboard.type('77')
    await keyboard.press('Enter')
    await expect(status(page)).toContainText('Hiçbir hücrede değilsiniz.')
    await expect(cellBox(page)).toHaveCount(0)
    expect(sent).toHaveLength(count)
  })

  const filled = async (): Promise<void> => {
    await button(page, 'Weld date').click()
    const filter = page.getByRole('dialog', { name: 'Weld date' })
    await filter.getByText('Boş olanlar', { exact: true }).click()
    await page.keyboard.press('Escape')
  }
  await test.step('the list becomes another one while the button is down', async () => {
    await filled()
    await expect(page.locator('main .grid-count')).toHaveText('426 kayıt')
    await (await cell(page, 5, 'Diameter')).click()
    const rows = gate()
    await page.route(QUERY, rows.hold)
    await button(page, 'Süzgeçleri temizle').click()
    // The first without a day is the 62nd of the whole list.
    const pressed = await (await cell(page, 0, 'Diameter')).boundingBox()
    if (pressed === null) throw new Error('nothing is drawn there')
    await mouse.move(pressed.x + pressed.width / 2, pressed.y + pressed.height / 2)
    await mouse.down()
    rows.open()
    await expect(page.locator('main .grid-count')).toHaveText('700 kayıt')
    await mouse.up()
    expect(await standsIn(page)).toBe('61')
    const count = sent.length
    await keyboard.type('9')
    await keyboard.press('Enter')
    await keyboard.press('Escape')
    await saved(page)
    expect(sent.slice(count)).toEqual([{ record: weld(61), changes: { size_inch: 9 } }])
    await page.unroute(QUERY)
  })

  await test.step('and the row that was pressed is not in it', async () => {
    await toTop(page)
    await (await cell(page, 5, 'Diameter')).click()
    const rows = gate()
    await page.route(QUERY, rows.hold)
    await filled()
    const pressed = await (await cell(page, 3, 'Diameter')).boundingBox()
    if (pressed === null) throw new Error('nothing is drawn there')
    await mouse.move(pressed.x + pressed.width / 2, pressed.y + pressed.height / 2)
    await mouse.down()
    rows.open()
    await expect(page.locator('main .grid-count')).toHaveText('426 kayıt')
    await mouse.up()
    expect(await standsIn(page)).toBeNull()
    const count = sent.length
    await keyboard.type('9')
    await keyboard.press('Enter')
    await expect(status(page)).toContainText('Hiçbir hücrede değilsiniz.')
    expect(sent).toHaveLength(count)
    await page.unroute(QUERY)
  })

  await test.step('welds come in above while they look elsewhere: Enter leads to the one that is seen there', async () => {
    await page.goto('about:blank')
    await page.goto(address)
    await expect(page.locator('main .grid-count')).toHaveText('700 kayıt')
    await (await cell(page, 5, 'Diameter')).click()
    await table(page)
      .locator('..')
      .evaluate((scroller) => {
        scroller.scrollTop = 12_000
      })
    await expect(page.locator('.grid-row:not(.is-coming)').last()).toContainText('ISO-0103')
    await installation.addRecords(before(made))
    await page.route(QUERY, after(500))
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await expect(page.locator('main .grid-count')).toHaveText('703 kayıt')
    const count = sent.length
    await keyboard.type('91')
    await keyboard.press('Enter')
    // Its page is on its way: the 7th of the list is by now the one that was the 4th.
    await keyboard.type('88')
    await expect(status(page)).toContainText(COMING)
    await isRead(page)
    await keyboard.press('Escape')
    expect(await weldSeen(page)).toBe('ISO-01001 W04')
    await keyboard.type('88')
    await keyboard.press('Enter')
    await keyboard.press('Escape')
    await expect.poll(() => sent.length).toBe(count + 2)
    expect(sent.slice(count)).toEqual([
      { record: weld(5), changes: { size_inch: 91 } },
      { record: weld(3), changes: { size_inch: 88 } },
    ])
    await page.unrouteAll({ behavior: 'wait' })
  })
})

test('a column of a filtered list is filled in without a stop: every weld gets its day', async ({
  visitor,
  installation,
}) => {
  // More than two pages of the list, and more than the server gives at a time.
  test.setTimeout(120_000)
  const FILLED = 215
  const { page, sent, address } = await log(visitor, installation, 'Can Deneme', 450)
  await page.goto(address)
  await button(page, 'Weld date').click()
  const filter = page.getByRole('dialog', { name: 'Weld date' })
  await filter.getByText('Boş olanlar', { exact: true }).click()
  await page.keyboard.press('Escape')
  await expect(button(page, 'Weld date: Boş olanlar')).toBeVisible()
  await cell(page, 0, 'Weld date').then((first) => first.click())
  await page.route(QUERY, after(500))
  await page.route('**/update', after(20))
  for (let n = 0; n < FILLED; n += 1) {
    await page.keyboard.type('5.12')
    await page.keyboard.press('Enter')
  }
  await page.keyboard.press('Escape')
  await expect.poll(() => sent.length, { timeout: 40_000 }).toBe(FILLED)
  await saved(page)
  expect(new Set(sent.map(({ record }) => record)).size).toBe(FILLED)
  await page.unrouteAll({ behavior: 'wait' })
  // Those without a day begin right after the last one that was filled in.
  await page.reload()
  await expect(page.locator('main .grid-count')).toHaveText(`${String(450 - FILLED)} kayıt`)
  // It opens where it was left; how far down that is depends on how far the person had got.
  await toTop(page)
  const [, , weldNo] = numbersOf(FILLED)
  await says(page, 0, 'Weld no', weldNo)
  await expect(page.locator('[data-row="0"]').first()).toContainText(numbersOf(FILLED)[0])
})
