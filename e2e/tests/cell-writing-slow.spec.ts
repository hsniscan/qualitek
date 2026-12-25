import { randomUUID } from 'node:crypto'
import type { Locator, Page, Route } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import type { Installation } from '../src/installation.ts'
import { person } from '../src/people.ts'
import type { MadeRecords } from '../src/records.ts'
import { accept, addParty, changeRecord, invite, openProject, register } from '../src/requests.ts'
import { button } from '../src/screens.ts'
import type { Visitor } from '../src/visitor.ts'
import { cell, cellBox, problems, saved, says, status, table, typeAt } from '../src/weld-cells.ts'
import { numbersOf, weldLog } from '../src/weld-log.ts'

// Typing into the weld log while something else goes on: the network is slow, the window becomes narrow, the
// list becomes another one (decision 0024, section 1). Every letter goes into the cell it was typed for, or
// the person is told; no weld is passed over in silence.

test.use({ installationName: 'cell-writing-slow' })

const WIDE = { width: 1440, height: 900 }

interface Log {
  readonly page: Page
  readonly sent: readonly Sent[]
  readonly address: string
  readonly made: MadeRecords
  /** Lets one more person in, who writes too. */
  readonly joins: (visitor: Visitor, name: string) => Promise<void>
  /** Somebody else has written that. */
  readonly by: (visitor: Visitor, weld: number, changes: object) => Promise<void>
}
async function log(
  visitor: (options?: object) => Promise<Visitor>,
  installation: Installation,
  name: string,
  welds: number,
  isWelded: (n: number) => boolean = () => false,
): Promise<Log> {
  const owner = await visitor({ viewport: WIDE })
  await register(owner, person(name))
  const project = await openProject(owner, { account: 'Örnek Montaj', project: 'Deneme Sahası' })
  const company = await addParty(owner, project, 'Ana Yüklenici', 'main_contractor')
  const { projectId } = project
  const companies = [{ id: company, welder: 'K-014' }]
  const made = weldLog({ projectId, companies, welds, isWelded })
  await installation.addRecords(made)
  const { page } = owner
  const sent: Sent[] = []
  page.on('request', (request) => {
    const record = /\/records\/weld\/([^/]+)\/update$/.exec(new URL(request.url()).pathname)?.[1]
    if (record === undefined) return
    const { changes } = request.postDataJSON() as Pick<Sent, 'changes'>
    sent.push({ record, changes })
  })
  const address = `/projects/${projectId}/m/weld_log`
  const own = made.records.filter(({ type }) => type === 'weld')
  return {
    ...{ page, sent, made, address },
    joins: async (other, guestName) => {
      const guest = person(guestName)
      await register(other, guest)
      const choice = { partyId: company, roleKeys: ['qc_inspector'] }
      await accept(other, await invite(owner, project, guest.email, choice))
      await other.page.goto(address)
    },
    by: (other, n, changes) => changeRecord(other, project, ['weld', own[n]?.id ?? ''], changes),
  }
}
interface Sent {
  readonly record: string
  readonly changes: Readonly<Record<string, unknown>>
}
const after = (ms: number) => async (route: Route) => {
  await new Promise((done) => setTimeout(done, ms))
  await route.continue()
}
/** Whoever asks waits until it is let go. */
function gate(): { readonly hold: (route: Route) => Promise<void>; readonly open: () => void } {
  let open = (): void => undefined
  const isOpen = new Promise<void>((resolve) => {
    open = resolve
  })
  return {
    hold: async (route) => {
      await isOpen
      await route.continue()
    },
    open: () => {
      open()
    },
  }
}
/** A page opens where it was left. */
const toTop = (page: Page): Promise<void> =>
  table(page)
    .locator('..')
    .evaluate((scroller) => {
      scroller.scrollTop = 0
    })
const QUERY = '**/records/weld/query'
/** Down to a row that has not been read, and is not the first of them; its place in the list. */
async function goOn(page: Page, column = 'Diameter'): Promise<number> {
  await (await cell(page, 1, column)).click()
  // How far that is depends on what had been read by the time that nothing more was.
  for (let i = 0; i < 40; i += 1) {
    await page.keyboard.press('PageDown')
    const row = await page.evaluate(() => {
      const own = document.querySelector('.grid-row:has(.grid-waiting[tabindex="0"])')
      const at = Number(own?.getAttribute('data-row') ?? 0)
      const above = document.querySelector(`.grid-row.is-coming[data-row="${String(at - 1)}"]`)
      return own === null || above === null ? null : at
    })
    if (row !== null) return row
  }
  throw new Error('every row has been read')
}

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

  await test.step('nor when the row is still on its way', async () => {
    const rows = gate()
    await page.route(QUERY, rows.hold)
    await goOn(page)
    await page.keyboard.type('14')
    await expect(status(page)).toContainText('Diameter: 14')
    rows.open()
    await expect(cellBox(page)).toHaveValue('14')
    const before = sent.length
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
    // Also the page ahead: what is on its way by now is not held up by a gate.
    await page.waitForLoadState('networkidle')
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

  await test.step('the list is read again while the row is on its way', async () => {
    await again()
    const rows = gate()
    await page.route(QUERY, rows.hold)
    await goOn(page)
    await page.keyboard.type('1')
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await page.keyboard.type('3')
    await page.keyboard.press('Enter')
    const lost = 'Diameter sütununa yazdığınız “1” kaydedilmedi'
    await expect(status(page)).toContainText(lost)
    rows.open()
    await expect(page.locator('.grid-row.is-coming')).toHaveCount(0)
    await page.keyboard.type('4')
    await expect(status(page)).toContainText(lost)
    await expect(status(page)).toContainText(NO_CELL)
    expect(sent).toEqual([])
    await page.unroute(QUERY)
  })

  await test.step('half the number of a welder is let go of the same way, and nobody is looked up by it', async () => {
    await again()
    const asked: unknown[] = []
    page.on('request', (request) => {
      if (/\/records\/weld\/options$/.test(request.url())) asked.push(request.postDataJSON())
    })
    const rows = gate()
    await page.route(QUERY, rows.hold)
    await goOn(page, 'Root, Welder 1')
    await page.keyboard.type('K-0')
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await page.keyboard.type('14')
    await page.keyboard.press('Enter')
    await expect(status(page)).toContainText('sütununa yazdığınız “K-0” kaydedilmedi')
    rows.open()
    await expect(page.locator('.grid-row.is-coming')).toHaveCount(0)
    await page.keyboard.type('K-014')
    await expect(status(page)).toContainText(NO_CELL)
    expect([sent, asked]).toEqual([[], []])
    await page.unroute(QUERY)
  })

  await test.step('another row is pressed that is on its way too: that one is written, and only that', async () => {
    await again()
    const rows = gate()
    await page.route(QUERY, rows.hold)
    const row = await goOn(page)
    await page.keyboard.type('7')
    const head = page.getByRole('columnheader', { name: 'Diameter', exact: true })
    const [column, line] = [
      await head.boundingBox(),
      await page.locator(`[data-row="${String(row - 1)}"]`).boundingBox(),
    ]
    if (column === null || line === null) throw new Error('nothing is drawn there')
    await page.mouse.click(column.x + column.width / 2, line.y + line.height / 2)
    await expect(status(page)).toContainText('Diameter sütununa yazdığınız “7” kaydedilmedi')
    await page.keyboard.type('9')
    rows.open()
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

  await test.step('it is asked about before the page is left', async () => {
    await button(page, 'Süzgeçleri temizle').click()
    await expect(page.locator('main .grid-count')).toHaveText('700 kayıt')
    await again()
    const rows = gate()
    await page.route(QUERY, rows.hold)
    await goOn(page)
    await page.keyboard.type('14')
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
    rows.open()
    await expect(page.locator('.grid-row.is-coming')).toHaveCount(0)
    expect(sent).toHaveLength(1)
  })
})

/** Which row they stand in; null: in none. */
const standsIn = (page: Page): Promise<string | null> =>
  page.evaluate(
    () =>
      document
        .querySelector('.grid-body [role="gridcell"][tabindex="0"]')
        ?.closest('[data-row]')
        ?.getAttribute('data-row') ?? null,
  )
/** Where the text of a cell stands. */
const textBox = async (at: Locator): Promise<{ x: number; y: number; width: number }> =>
  at.evaluate((element) => {
    const range = document.createRange()
    range.selectNodeContents(element)
    const { x, y, width, height } = range.getBoundingClientRect()
    return { x, y: y + height / 2, width }
  })
/** Three welds of a drawing that comes before all others. */
function before({ projectId, records, links }: MadeRecords): MadeRecords {
  const ids = new Map<string, string>()
  const added = records
    .filter(({ key }) => /^ISO-01001([|](SP-01([|]W0[123])?|SP-02))?$/.test(key))
    .map((one) => {
      const id = randomUUID()
      ids.set(one.id, id)
      const data = 'iso_no' in one.data ? { ...one.data, iso_no: 'ISO-01000' } : one.data
      return { ...one, id, data, key: one.key.replace('ISO-01001', 'ISO-01000') }
    })
  const theirs = links.flatMap((one) => {
    const from = ids.get(one.from)
    return from === undefined ? [] : [{ ...one, from, to: ids.get(one.to) ?? one.to }]
  })
  return { projectId, records: added, links: theirs }
}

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

  await test.step('welds come in above while they look elsewhere: Enter leads to the next one', async () => {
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
    for (const value of ['91', '88']) {
      await keyboard.type(value)
      await keyboard.press('Enter')
    }
    await expect.poll(() => sent.length).toBe(count + 2)
    expect(sent.slice(count)).toEqual([
      { record: weld(5), changes: { size_inch: 91 } },
      { record: weld(6), changes: { size_inch: 88 } },
    ])
    await page.unrouteAll({ behavior: 'wait' })
  })
})

test('the row under the last one that is read stays the one under it when others add rows above', async ({
  visitor,
  installation,
}) => {
  const { page, sent, made, address } = await log(visitor, installation, 'Nil Deneme', 450)
  const welds = made.records.filter(({ type }) => type === 'weld')
  await page.goto(address)
  await expect(page.locator('main .grid-count')).toHaveText('450 kayıt')
  // Two pages have been read; the third is on its way while three welds come in at the top.
  await page.waitForLoadState('networkidle')
  const rows = gate()
  await page.route(QUERY, rows.hold)
  await table(page)
    .locator('..')
    .evaluate((scroller) => {
      const height = parseFloat(getComputedStyle(scroller).getPropertyValue('--grid-row'))
      scroller.scrollTop = 190 * height
    })
  await (await cell(page, 199, 'Diameter')).click()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.type('77')
  await expect(status(page)).toContainText('Diameter: 77')
  await installation.addRecords(before(made))
  rows.open()
  await expect(cellBox(page)).toHaveValue('77')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await saved(page)
  expect(sent).toEqual([{ record: welds[200]?.id, changes: { size_inch: 77 } }])
  await page.unrouteAll({ behavior: 'wait' })
})

test('two people: a letter goes into the weld that was chosen or into none, wherever others have moved it', async ({
  visitor,
  installation,
}) => {
  const { page, sent, made, address, joins, by } = await log(
    visitor,
    installation,
    'Efe Deneme',
    450,
  )
  const other = await visitor({ viewport: WIDE })
  await joins(other, 'Lale Örnek')
  const weld = (n: number): string | undefined =>
    made.records.filter(({ type }) => type === 'weld')[n]?.id
  const rows = { gate: gate() }
  /** By their diameter the 200th is the weld 97; the page after it is on its way over a slow network. */
  const atEdge = async (): Promise<void> => {
    await page.goto('about:blank')
    await page.goto(`${address}?sort=size_inch`)
    await expect(page.locator('main .grid-count')).toHaveText('450 kayıt')
    await toTop(page)
    await expect(page.locator('.grid-row.is-coming')).toHaveCount(0)
    await expect(await cell(page, 0, 'Diameter')).toHaveText('2 in')
    // The page ahead has been read as well.
    await page.waitForLoadState('networkidle')
    rows.gate = gate()
    await page.route(QUERY, rows.gate.hold)
    await table(page)
      .locator('..')
      .evaluate((scroller) => {
        const height = parseFloat(getComputedStyle(scroller).getPropertyValue('--grid-row'))
        scroller.scrollTop = 190 * height
      })
    await (await cell(page, 199, 'Diameter')).click()
    await expect(page.locator('.grid-row[data-row="200"]')).toHaveClass(/is-coming/)
  }
  const comes = async (): Promise<void> => {
    rows.gate.open()
    await expect(page.locator('.grid-row.is-coming')).toHaveCount(0)
  }

  for (const [name, size] of [
    ['further up', 4],
    ['further down', 8],
  ] as const)
    await test.step(`the weld they count from goes ${name}: nothing is written, and that is said`, async () => {
      await atEdge()
      await page.keyboard.press('ArrowDown')
      await page.keyboard.type('77')
      await expect(status(page)).toContainText('Diameter: 77')
      await by(other, 97, { size_inch: size })
      await comes()
      await expect(status(page)).toContainText(
        'Diameter sütununa yazdığınız “77” kaydedilmedi: satır gelmeden liste değişti.',
      )
      await page.keyboard.press('Enter')
      await page.keyboard.type('5')
      await expect(status(page)).toContainText('Hiçbir hücrede değilsiniz.')
      expect(sent).toEqual([])
      await page.unrouteAll({ behavior: 'wait' })
      await by(other, 97, { size_inch: 6 })
    })

  await test.step('three welds go to the top: the one that was pressed is written', async () => {
    await atEdge()
    const [head, line] = [
      await page.getByRole('columnheader', { name: 'Diameter', exact: true }).boundingBox(),
      await page.locator('[data-row="200"]').boundingBox(),
    ]
    if (head === null || line === null) throw new Error('nothing is drawn there')
    await page.mouse.click(head.x + head.width / 2, line.y + line.height / 2)
    await page.keyboard.type('77')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    for (const n of [4, 9, 14]) await by(other, n, { size_inch: 1 })
    await comes()
    await saved(page)
    expect(sent).toEqual([{ record: weld(102), changes: { size_inch: 77 } }])
    await expect(status(page)).toContainText('Liste değişti')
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
