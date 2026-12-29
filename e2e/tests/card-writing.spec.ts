import type { Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { person } from '../src/people.ts'
import {
  anyCard,
  beside,
  cardBox,
  cardLog,
  fact,
  tab,
  toChange,
  WIDE,
  writeOnCard,
  type CardLog,
} from '../src/record-card.ts'
import { button, link } from '../src/screens.ts'
import { cell, cellBox, saved, says, status, typeAt } from '../src/weld-cells.ts'
import { numbersOf } from '../src/weld-log.ts'
import { gate } from '../src/weld-writing.ts'

// Changing the values of a record on its card (decision 0032, "7b": Y1 to Y10), with the real server and Chrome. On a
// phone, and with more links than a box takes, it is in card-touch.spec.ts.

test.use({ installationName: 'card-writing' })

const NAME = numbersOf(0).join(' / ')
const UPDATE = 'POST /api/projects/:id/records/weld/:id/update'
const undo = (page: Page): Promise<void> => page.keyboard.press('Control+z')
const redo = (page: Page): Promise<void> => page.keyboard.press('Control+y')
/** The table with the card of its first weld beside it. */
async function openCard(page: Page, { cardOf, weld }: CardLog, at = 0): Promise<void> {
  await page.goto(cardOf(weld(at)))
  await expect(fact(anyCard(page), 'Isometric')).toContainText(numbersOf(at)[0])
  await says(page, 0, 'Weld no', 'W01')
}
/**
 * From the press itself until what it leads to has been drawn, in milliseconds: told by the page, so that the way to
 * the browser is not in it. `is`: whether the box is to be there then.
 */
async function msUntilBox(page: Page, is: boolean, press: () => Promise<void>): Promise<number> {
  const drawn = await page.evaluateHandle((isThere) => {
    let pressed = 0
    const note = ({ timeStamp }: Event): void => {
      pressed = timeStamp
    }
    const kind = isThere ? 'pointerdown' : 'keydown'
    window.addEventListener(kind, note, { capture: true, once: true })
    const ms = new Promise<number>((resolve) => {
      const look = (): void => {
        const isNow = document.querySelector('.record-card .cell-box') !== null
        if (pressed === 0 || isNow !== isThere) requestAnimationFrame(look)
        // The frame it is in has been drawn when the next task runs.
        else
          setTimeout(() => {
            resolve(performance.now() - pressed)
          })
      }
      requestAnimationFrame(look)
    })
    return { ms }
  }, is)
  await press()
  return drawn.evaluate(({ ms }) => ms)
}
/** Neither a button, nor a pencil, nor the line that says there is one. */
async function expectOnlyRead(page: Page): Promise<void> {
  for (const name of ['Genel', 'NDT', 'Bağlantılar']) {
    await tab(anyCard(page), name).click()
    await expect(anyCard(page).getByRole('tabpanel')).toContainText(/ISO-|RT/)
    await expect(anyCard(page).getByRole('button', { name: /değiştir$/ })).toHaveCount(0)
    await expect(anyCard(page)).not.toContainText('Değiştirmek için değere basın')
  }
}

test('a value is written on the card: in the table at once, and still there after a reload', async ({
  visitor,
  installation,
}) => {
  const log = await cardLog(visitor, installation, { name: 'Ada Örnek' })
  const { page } = log.owner
  await openCard(page, log)
  const card = beside(page, NAME)
  const sent: unknown[] = []
  page.on('request', (request) => {
    if (request.url().endsWith('/update')) sent.push(request.postDataJSON())
  })

  await test.step('the table does not wait for the server, nor for the list that is read again', async () => {
    await cell(page, 0, 'Weld date')
    const [write, list] = [gate(), gate()]
    await page.route('**/update', write.hold)
    await page.route('**/records/weld/query', list.hold)
    await expect(card).toContainText('Değiştirmek için değere basın')
    await writeOnCard(page, 'Weld date', '5.12.2026')
    await expect(toChange(card, 'Weld date')).toBeFocused()
    await expect(toChange(card, 'Weld date')).toHaveText('05.12.2026')
    await says(page, 0, 'Weld date', '05.12.2026')
    write.open()
    await expect(card.locator('.record-sign')).toHaveText('Kaydedildi')
    await says(page, 0, 'Weld date', '05.12.2026')
    list.open()
    await saved(page)
    await page.unroute('**/records/weld/query')
    await page.unroute('**/update')
    // One operation, and of the one field alone.
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ changes: { weld_date: '2026-12-05' } })
    expect(Object.keys((sent[0] as { readonly changes: object }).changes)).toEqual(['weld_date'])
  })

  await test.step('on with Tab, and in a group; Escape leaves only the box', async () => {
    await toChange(card, 'Fit-up date').click()
    await page.keyboard.press('Control+a')
    await page.keyboard.type('4.12.2026')
    await page.keyboard.press('Tab')
    await expect(cardBox(page)).toHaveAttribute('aria-label', 'Weld date')
    await page.keyboard.press('Escape')
    await expect(cardBox(page)).toHaveCount(0)
    await expect(toChange(card, 'Fit-up date')).toHaveText('04.12.2026')
    const heat = card.locator('tr', { hasText: 'Side 1' }).getByRole('button', { name: 'H-0000' })
    await heat.click()
    await page.keyboard.press('Control+a')
    await page.keyboard.type('H-0777')
    await page.keyboard.press('Enter')
    await expect(card.locator('tr', { hasText: 'Side 1' })).toContainText('H-0777')
    await saved(page)
  })

  await test.step('a field comes and goes with what it depends on', async () => {
    await expect(fact(card, 'Repair of')).toHaveCount(0)
    await writeOnCard(page, 'Repair weld', 'Evet')
    await expect(fact(card, 'Repair of')).toBeVisible()
    await writeOnCard(page, 'Repair weld', 'Hayır')
    await expect(fact(card, 'Repair of')).toHaveCount(0)
  })

  await page.reload()
  await expect(fact(card, 'Weld date')).toHaveText('05.12.2026')
  await expect(fact(card, 'Fit-up date')).toHaveText('04.12.2026')
  await expect(card.locator('tr', { hasText: 'Side 1' })).toContainText('H-0777')
  await says(page, 0, 'Weld date', '05.12.2026')

  await test.step('each of the five is an operation of its own, with one line', async () => {
    await tab(card, 'Geçmiş').click()
    const blocks = card.locator('.history-block')
    await expect(blocks).toHaveCount(5)
    await expect(card.locator('.history-line')).toHaveCount(5)
    await expect(blocks.last()).toContainText('Weld date')
  })
})

test('Ctrl+Z takes back what was done in the table, on the card and on a linked one, in one order', async ({
  visitor,
  installation,
}) => {
  const log = await cardLog(visitor, installation, { name: 'Ece Deneme' })
  const { page } = log.owner
  await openCard(page, log)
  const [card, drawing] = [beside(page, NAME), beside(page, 'ISO-01001')]

  await typeAt(page, 0, 'Diameter', '24')
  // Sideways, and the card stays with its weld.
  await page.keyboard.press('Tab')
  await page.keyboard.press('Escape')
  await writeOnCard(page, 'Wall thickness', '9,5')
  await expect(fact(card, 'Diameter')).toHaveText('24 in')
  await link(card, 'ISO-01001').first().click()
  await expect(fact(drawing, 'Revision')).toHaveText('0')
  await writeOnCard(page, 'Revision', '7')
  await saved(page)

  await test.step('back, the last one first, wherever the focus is', async () => {
    await undo(page)
    await expect(fact(drawing, 'Revision')).toHaveText('0')
    await says(page, 0, 'Wall thickness', '9,5 mm')
    await undo(page)
    await says(page, 0, 'Wall thickness', '7,1 mm')
    await says(page, 0, 'Diameter', '24 in')
    await (await cell(page, 0, 'Diameter')).click()
    await undo(page)
    await says(page, 0, 'Diameter', '2 in')
    await expect(button(page, 'Geri al, Ctrl+Z')).toHaveCount(0)
  })

  await test.step('and forth again, in the order they were made', async () => {
    await redo(page)
    await says(page, 0, 'Diameter', '24 in')
    await says(page, 0, 'Wall thickness', '7,1 mm')
    await redo(page)
    await says(page, 0, 'Wall thickness', '9,5 mm')
    await expect(fact(anyCard(page), 'Revision')).toHaveText('0')
    await redo(page)
    await expect(fact(anyCard(page), 'Revision')).toHaveText('7')
    await expect(status(page)).toContainText('Yinelendi. ISO-01001, Revision')
  })

  await page.reload()
  await expect(fact(drawing, 'Revision')).toHaveText('7')
  await says(page, 0, 'Diameter', '24 in')
  await says(page, 0, 'Wall thickness', '9,5 mm')

  await test.step('an old value of the drawing is written from its history', async () => {
    await tab(drawing, 'Geçmiş').click()
    await button(drawing, 'Eski değeri yaz: Revision, 0').first().click()
    await expect(fact(drawing, 'Revision')).toHaveText('0')
    await saved(page)
    await page.reload()
    await expect(fact(drawing, 'Revision')).toHaveText('0')
  })

  await test.step('before a table that is only read the card is written on, and undone', async () => {
    await page.goto(
      log.cardOf(log.weld(0)).replace('/m/weld_log/weld_log_grid', '/m/ndt/ndt_log_grid'),
    )
    const ndt = page.getByRole('grid', { name: 'NDT log', exact: true })
    const size = await cell(page, 0, 'Diameter', ndt)
    await expect(size).toHaveText('24 in')
    await size.click()
    await page.keyboard.type('5')
    await expect(cellBox(page)).toHaveCount(0)
    await writeOnCard(page, 'Diameter', '12')
    await expect(size).toHaveText('12 in')
    await saved(page)
    await undo(page)
    await expect(size).toHaveText('24 in')
    await expect(status(page)).toContainText('Geri alındı. W01, Diameter')
    await redo(page)
    await expect(size).toHaveText('12 in')
    await expect(status(page)).toContainText('Yinelendi. W01, Diameter')
    await page.reload()
    await expect(size).toHaveText('12 in')
  })
})

test('without a connection nothing that was written on the card is lost when it is closed', async ({
  visitor,
  installation,
}) => {
  const log = await cardLog(visitor, installation, { name: 'Ada Örnek' })
  const { page, context } = log.owner
  await openCard(page, log)
  const card = beside(page, NAME)
  log.owner.mayBeOffline()
  await context.setOffline(true)
  await writeOnCard(page, 'Wall thickness', '8,4')
  await expect(card.locator('.record-sign')).toHaveText('Bekliyor')
  // Another one is half typed when it is closed.
  await toChange(card, 'Diameter').click()
  await page.keyboard.press('Control+a')
  await page.keyboard.type('18')
  await button(card, 'Kartı kapat').click()
  await expect(anyCard(page)).toHaveCount(0)
  await expect(status(page)).toContainText('Bağlantı yok: 2 hücre bekliyor')
  await says(page, 0, 'Diameter', '18 in')
  await context.setOffline(false)
  await saved(page)
  await expect(status(page)).not.toContainText('Bağlantı yok')
  await openCard(page, log)
  await expect(fact(card, 'Wall thickness')).toHaveText('8,4 mm')
  await expect(fact(card, 'Diameter')).toHaveText('18 in')
})

test('two people on the card of one weld: nobody is written over unasked', async ({
  visitor,
  installation,
}) => {
  const log = await cardLog(visitor, installation, { name: 'Pelin Örnek' })
  const { owner, joins } = log
  const other = await visitor(WIDE)
  await joins(other, person('Can Deneme'), 'Taşeron A')
  const [page, theirs] = [owner.page, other.page]
  await openCard(page, log)
  const card = beside(page, NAME)

  for (const [was, answer, then] of [
    ['2', '22 in kalsın', '22'],
    ['22', '30 in yazılsın', '30'],
  ] as const) {
    await test.step(answer, async () => {
      await openCard(theirs, log)
      await expect(fact(anyCard(theirs), 'Diameter')).toHaveText(`${was} in`)
      await toChange(card, 'Diameter').click()
      await page.keyboard.press('Control+a')
      await page.keyboard.type(was === '2' ? '20' : '30')
      const now = was === '2' ? '22' : '26'
      await writeOnCard(theirs, 'Diameter', now)
      await saved(theirs)
      owner.expectRefusal(`409 ${UPDATE}`)
      await page.keyboard.press('Enter')
      await expect(card.locator('.record-why')).toContainText(
        `Siz yazarken bir başkası burayı ${now} in yaptı.`,
      )
      await button(card, answer).click()
      await expect(card.locator('.record-why')).toHaveCount(0)
      await expect(fact(card, 'Diameter')).toContainText(`${then} in`)
      await expect(status(page).locator('.write-problems')).toHaveCount(0)
      await openCard(theirs, log)
      await expect(fact(anyCard(theirs), 'Diameter')).toHaveText(`${then} in`)
    })
  }
})

test('a box is there a tenth of a second after the press, and gone two tenths after Enter', async ({
  visitor,
  installation,
}) => {
  const log = await cardLog(visitor, installation, { name: 'Ada Örnek', welds: 1_200 })
  const { page } = log.owner
  await openCard(page, log)
  const card = beside(page, NAME)
  const [opened, closed]: [number[], number[]] = [[], []]
  // Each of them a few times, on fields with and without a list.
  for (let n = 1; n <= 3; n += 1)
    for (const [name, text] of [
      ['Diameter', String(10 + n)],
      ['Weld date', `${String(n)}.12.2026`],
      ['Area', n % 2 === 0 ? 'Area 01' : 'Area 02'],
    ] as const) {
      const value = toChange(card, name)
      await value.scrollIntoViewIfNeeded()
      opened.push(await msUntilBox(page, true, () => value.click()))
      await cardBox(page).fill(text)
      closed.push(await msUntilBox(page, false, () => page.keyboard.press('Enter')))
      await expect(value).toBeFocused()
      await saved(page)
    }
  for (const [what, all, limit] of [
    ['from the press to the box', opened, 100],
    ['from Enter until it is gone', closed, 200],
  ] as const) {
    const sorted = [...all].sort((a, b) => a - b)
    const [middle = 0, most = 0] = [sorted[Math.floor(sorted.length / 2)], sorted.at(-1)]
    const description = `${middle.toFixed(0)}, at most ${most.toFixed(0)}`
    test.info().annotations.push({ type: `ms, ${what}`, description })
    expect(middle, `${what}: ${all.map((ms) => ms.toFixed(0)).join(', ')}`).toBeLessThan(limit)
  }
})

test('who only reads has nothing to press, and nobody has in an archived project', async ({
  visitor,
  installation,
}) => {
  const log = await cardLog(visitor, installation, { name: 'Ece Deneme' })
  const { owner, project, joins } = log
  const reader = await visitor(WIDE)
  await joins(reader, person('Efe Örnek'), 'Taşeron A', 'read_only')
  await openCard(reader.page, log)
  await expectOnlyRead(reader.page)

  const { page } = owner
  await openCard(page, log)
  await expect(toChange(anyCard(page), 'Diameter')).toBeVisible()
  await installation.archive(project.projectId)
  owner.expectRefusal(`409 ${UPDATE}`)
  await writeOnCard(page, 'Diameter', '14')
  // Neither saved nor lost, until they let go of it.
  await expect(page.locator('main')).toContainText(
    'Proje arşivlenmiş; artık yazılamaz. 1 hücre bekliyor.',
  )
  await expect(fact(anyCard(page), 'Diameter')).toContainText('14 in')
  await button(page, 'Kaydedilmeyenleri bırak').click()
  await openCard(page, log)
  await expect(fact(anyCard(page), 'Diameter')).toHaveText('2 in')
  await expectOnlyRead(page)
})
