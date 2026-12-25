import { randomUUID } from 'node:crypto'
import type { Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import type { MadeRecords } from '../src/records.ts'
import { button } from '../src/screens.ts'
import { cell, cellBox, saved, says, status, table } from '../src/weld-cells.ts'
import { numbersOf } from '../src/weld-log.ts'
import {
  after,
  before,
  COMING,
  gate,
  isRead,
  log,
  QUERY,
  scrollTo,
  toTop,
  WIDE,
  weldSeen,
  type Log,
} from '../src/weld-writing.ts'

// Two people in one weld log (decision 0024, section 1): while the first types from row to row, the second adds
// welds, puts right the number of a drawing or a diameter, and rows change places. A value goes to the weld that
// was seen in its row when it was typed. A row that is still on its way takes none: that is said, and no key does
// anything until Esc, or until they press a cell, and see which weld it is.

test.use({ installationName: 'cell-writing-moved' })

const NO_CELL = 'Hiçbir hücrede değilsiniz.'
/** How a weld is called on screen. */
const nameOf = (n: number): string => {
  const [iso, , weld] = numbersOf(n)
  return `${iso} ${weld}`
}
const recordsOf = ({ made }: Log, type: string): MadeRecords['records'] =>
  made.records.filter((one) => one.type === type)

/** What was written, and in which weld as it was called at first; `others`: those that came later. */
const writtenIn = (
  made: MadeRecords,
  sent: Log['sent'],
  others: ReadonlyMap<string, string> = new Map(),
): readonly unknown[] => {
  const welds = made.records.filter(({ type }) => type === 'weld')
  return sent.map(({ record, changes }) => [
    others.get(record) ?? nameOf(welds.findIndex(({ id }) => id === record)),
    changes,
  ])
}

/** The list begins there, and all of it that is wanted has been read; what is asked for next waits. */
async function open(
  { page, address, isQuiet }: Log,
  row: number,
  query = '',
): Promise<ReturnType<typeof gate>> {
  await page.goto('about:blank')
  await page.goto(`${address}${query}`)
  await expect(page.locator('main .grid-count')).toHaveText('700 kayıt')
  await toTop(page)
  await isQuiet()
  // Without what was read around the place where it was left.
  await button(page, 'Yenile').click()
  await isQuiet()
  await scrollTo(page, row)
  await isQuiet()
  const rows = gate()
  await page.route(QUERY, rows.hold)
  return rows
}
/** With the mouse on a row that is on its way: there is no cell to press, only a place. */
async function pressRow(page: Page, row: number): Promise<void> {
  const [column, line] = [
    await page.getByRole('columnheader', { name: 'Diameter', exact: true }).boundingBox(),
    await page.locator(`.grid-row.is-coming[data-row="${String(row)}"]`).boundingBox(),
  ]
  if (column === null || line === null) throw new Error('nothing is drawn there')
  await page.mouse.click(column.x + column.width / 2, line.y + line.height / 2)
}
/**
 * They type into a row that is on its way: nothing is written, nor what they type when it has come. Esc leads them
 * back to it, and what they type is for the weld they see, which is `name`.
 */
async function typesTwice(
  { page, sent, made }: Log,
  rows: ReturnType<typeof gate>,
  name: string,
  others: ReadonlyMap<string, string> = new Map(),
): Promise<void> {
  const count = sent.length
  // Another one every time: what stands there already is not written.
  const size = 80 + count
  await page.keyboard.type('77')
  await page.keyboard.press('Enter')
  rows.open()
  await isRead(page)
  await page.keyboard.type('78')
  await page.keyboard.press('Enter')
  await expect(status(page)).toContainText(COMING)
  await expect(cellBox(page)).toHaveCount(0)
  expect(await weldSeen(page)).toBeNull()
  await page.keyboard.press('Escape')
  expect(await weldSeen(page)).toBe(name)
  await page.keyboard.type(String(size))
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect.poll(() => sent.length).toBe(count + 1)
  await saved(page)
  expect(writtenIn(made, sent.slice(count), others)).toEqual([[name, { size_inch: size }]])
  await page.unrouteAll({ behavior: 'wait' })
}

test('whoever types on without a look, from a row that is on its way, writes nothing and presses nothing, until Esc', async ({
  visitor,
  installation,
}) => {
  test.setTimeout(120_000)
  const opened = await log(visitor, installation, 'Ada Deneme', 700)
  const { page, sent, made } = opened
  const said = page.locator('.grid-lost')

  for (const [key, row] of [
    ['Enter', 460],
    ['ArrowDown', 560],
  ] as const)
    await test.step(`down a column with ${key}: no weld gets the value of the next`, async () => {
      const rows = await open(opened, 180)
      await scrollTo(page, row - 5)
      await pressRow(page, row)
      const count = sent.length
      for (const value of ['75', '80', '85', '90']) {
        await page.keyboard.type(value)
        await page.keyboard.press(key)
        // It comes while they look at their paper for the next one.
        rows.open()
        await isRead(page)
        const until = await page.evaluate(() => performance.now() + 1_200)
        await page.waitForFunction((at) => performance.now() > at, until)
      }
      expect(writtenIn(made, sent.slice(count))).toEqual([])
      await expect(said).toHaveText(COMING)
      await expect(cellBox(page)).toHaveCount(0)
      expect(await weldSeen(page)).toBeNull()
      // They look up, and are back in the row they began in.
      await page.keyboard.press('Escape')
      await expect(said).toHaveCount(0)
      expect(await weldSeen(page)).toBe(nameOf(row))
      for (const value of ['75', '80']) {
        await page.keyboard.type(value)
        await page.keyboard.press('Enter')
      }
      await page.keyboard.press('Escape')
      await expect.poll(() => sent.length).toBe(count + 2)
      await saved(page)
      expect(writtenIn(made, sent.slice(count))).toEqual([
        [nameOf(row), { size_inch: 75 }],
        [nameOf(row + 1), { size_inch: 80 }],
      ])
      await page.unrouteAll({ behavior: 'wait' })
    })

  await test.step('along a row with Tab: what was saved before is not undone', async () => {
    const rows = await open(opened, 180)
    await (await cell(page, 185, 'Diameter')).click()
    await page.keyboard.type('41')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await saved(page)
    await expect(button(page, 'Geri al, Ctrl+Z')).toBeVisible()
    const undone: string[] = []
    page.on('request', (request) => {
      if (request.url().endsWith('/revert')) undone.push(request.url())
    })
    const count = sent.length
    await scrollTo(page, 455)
    await pressRow(page, 460)
    for (const [value, key] of [
      ['75', 'Tab'],
      ['80', 'Tab'],
      ['85', 'Enter'],
    ] as const) {
      await page.keyboard.type(value)
      await page.keyboard.press(key)
      await expect(table(page)).toBeFocused()
    }
    await expect(said).toHaveText(COMING)
    // Also in a window so low that the page scrolls.
    await page.setViewportSize({ width: 900, height: 600 })
    await expect(said).toBeInViewport({ ratio: 1 })
    await page.setViewportSize(WIDE)
    await page.keyboard.press('Escape')
    await expect(said).toHaveCount(0)
    rows.open()
    await isRead(page)
    expect(await weldSeen(page)).toBe(nameOf(460))
    await scrollTo(page, 180)
    await says(page, 185, 'Diameter', '41 in')
    expect([undone, sent.slice(count)]).toEqual([[], []])
    await page.unrouteAll({ behavior: 'wait' })
  })
})

test('a column is filled in downwards while a weld is added between those just written', async ({
  visitor,
  installation,
}) => {
  test.setTimeout(120_000)
  const opened = await log(visitor, installation, 'Can Deneme', 700)
  const { page, sent, made } = opened
  const welds = recordsOf(opened, 'weld')
  // The page from the 200th on has been read ahead, and the one after that waits.
  const rows = await open(opened, 180)
  await scrollTo(page, 290)
  await (await cell(page, 297, 'Diameter')).click()
  for (const value of ['51', '52', '53']) {
    await page.keyboard.type(value)
    await page.keyboard.press('Enter')
  }
  await expect.poll(() => sent.length).toBe(3)
  expect(sent.map(({ record }) => record)).toEqual(welds.slice(297, 300).map(({ id }) => id))
  const like = welds[298]
  if (like === undefined) throw new Error('no such weld')
  const id = randomUUID()
  await installation.addRecords({
    projectId: made.projectId,
    records: [
      {
        ...like,
        id,
        key: like.key.replace('W09', 'W09A'),
        data: { ...like.data, weld_no: 'W09A' },
      },
    ],
    links: made.links.filter(({ from }) => from === like.id).map((one) => ({ ...one, from: id })),
  })
  const added = `${numbersOf(298)[0]} W09A`
  await typesTwice(opened, rows, added, new Map([[id, added]]))
})

for (const [name, how] of [
  ['Efe Deneme', 'an arrow'],
  ['Ece Deneme', 'the mouse'],
] as const)
  test(`the number of a drawing is put right, and its ten welds go up, while the row that ${how} has led to is on its way`, async ({
    visitor,
    installation,
  }) => {
    test.setTimeout(120_000)
    const opened = await log(visitor, installation, name, 700)
    const { page, joins, by } = opened
    const other = await visitor({ viewport: WIDE })
    await joins(other, 'Lale Örnek')
    const iso = recordsOf(opened, 'isometric')[50]?.id ?? ''
    const rows = await open(opened, 500)
    await (await cell(page, 500, 'Diameter')).click()
    if (how === 'an arrow') await page.keyboard.press('ArrowUp')
    else {
      await scrollTo(page, 495)
      await pressRow(page, 499)
    }
    await by(other, ['isometric', iso], { iso_no: 'ISO-01048A' })
    // Ten have come in above the 499th: it is the 489th of before.
    await typesTwice(opened, rows, nameOf(489))
  })

test('welds go up in a list that is in order by their diameter, and then it is put in another order', async ({
  visitor,
  installation,
}) => {
  test.setTimeout(120_000)
  const opened = await log(visitor, installation, 'Umut Deneme', 700)
  const { page, sent, joins, by } = opened
  const other = await visitor({ viewport: WIDE })
  await joins(other, 'Su Örnek')
  const welds = recordsOf(opened, 'weld')

  await test.step('three of those further down go to the top', async () => {
    const rows = await open(opened, 80, '?sort=size_inch')
    await scrollTo(page, 190)
    // In the order of their diameter: 140 of each, and of the second the 60th.
    await (await cell(page, 199, 'Diameter')).click()
    expect(await weldSeen(page)).toBe(nameOf(296))
    await page.keyboard.press('ArrowDown')
    for (const n of [4, 9, 14]) await by(other, ['weld', welds[n]?.id ?? ''], { size_inch: 1 })
    await typesTwice(opened, rows, nameOf(286))
  })

  await test.step('in another order they are in no cell, and nothing is written', async () => {
    const rows = await open(opened, 300)
    await (await cell(page, 300, 'Diameter')).click()
    await page.keyboard.press('ArrowUp')
    await expect(page.locator('.grid-row[data-row="299"]')).toHaveClass(/is-coming/)
    const count = sent.length
    await page.keyboard.type('77')
    await expect(status(page)).toContainText(COMING)
    await page.getByRole('columnheader', { name: 'Weld no', exact: true }).click()
    await page.keyboard.type('78')
    rows.open()
    await expect(page.locator('.grid.is-stale')).toHaveCount(0)
    await page.keyboard.type('79')
    await expect(status(page)).toContainText(NO_CELL)
    await expect(cellBox(page)).toHaveCount(0)
    expect(sent).toHaveLength(count)
    await page.unrouteAll({ behavior: 'wait' })
  })
})

test('over a slow network whoever types from row to row never waits for one, though others add welds', async ({
  visitor,
  installation,
}) => {
  test.setTimeout(240_000)
  const FILLED = 230
  const opened = await log(visitor, installation, 'Nil Deneme', 700)
  const { page, sent, made, address } = opened
  const welds = recordsOf(opened, 'weld')
  await page.route(QUERY, after(1_500))
  await page.goto(address)
  await expect(page.locator('main .grid-count')).toHaveText('700 kayıt')
  await toTop(page)
  await (await cell(page, 5, 'Diameter')).click()
  const seen: (string | null)[] = []
  const said = page.locator('.grid-lost')
  for (let n = 0; n < FILLED; n += 1) {
    if (n % 60 === 30)
      await installation.addRecords(before(made, `ISO-00${String(100 + Math.floor(n / 60))}`))
    seen.push(await weldSeen(page))
    await page.keyboard.type(String(10 + (n % 50)))
    await page.keyboard.press('Enter')
    await expect(said, `in row ${String(n)}`).toHaveCount(0)
  }
  await page.keyboard.press('Escape')
  await expect.poll(() => sent.length, { timeout: 40_000 }).toBe(FILLED)
  await saved(page)
  // Every value is in the weld that was seen, and none was passed over.
  const names = sent.map(({ record }) => nameOf(welds.findIndex(({ id }) => id === record)))
  expect(names).toEqual(seen)
  expect(names).toEqual(Array.from({ length: FILLED }, (_, n) => nameOf(5 + n)))
  expect(sent.map(({ changes }) => changes['size_inch'])).toEqual(
    Array.from({ length: FILLED }, (_, n) => 10 + (n % 50)),
  )
  await expect(table(page)).toBeVisible()
  await page.unrouteAll({ behavior: 'wait' })
})
