import type { Locator, Page, Route } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import type { Installation } from '../src/installation.ts'
import { person } from '../src/people.ts'
import { addParty, openProject, register } from '../src/requests.ts'
import { button } from '../src/screens.ts'
import type { Visitor } from '../src/visitor.ts'
import { cell, cellBox, offerFilterByDrawing, status, table } from '../src/weld-cells.ts'
import { numbersOf, weldLog } from '../src/weld-log.ts'

// Welds that are typed in rows under the weld log (decision 0024, section 5), with the real server and its database.

test.use({ installationName: 'cell-new-rows' })

const WIDE = { width: 1440, height: 900 }
const COMPANY = 'Ana Yüklenici'

interface Weld {
  readonly iso: string
  readonly spool: string
  readonly no: string
  readonly size: number | null
}
interface Log {
  readonly owner: Visitor
  readonly page: Page
  readonly address: string
  /** All welds of the project, as the server has them. */
  readonly welds: () => Promise<readonly Weld[]>
  /** What was asked to be opened: its id and request. */
  readonly creations: readonly { readonly id: string; readonly requestId: string }[]
}
async function log(
  visitor: (options?: object) => Promise<Visitor>,
  installation: Installation,
  name: string,
  welds: number,
): Promise<Log> {
  const owner = await visitor({ viewport: WIDE })
  await register(owner, person(name))
  const project = await openProject(owner, { account: 'Örnek Montaj', project: 'Deneme Sahası' })
  const company = await addParty(owner, project, COMPANY, 'main_contractor')
  const { projectId } = project
  await installation.addRecords(
    weldLog({ projectId, companies: [{ id: company, welder: 'K-014' }], welds }),
  )
  const { page } = owner
  const creations: { id: string; requestId: string }[] = []
  page.on('request', (request) => {
    if (!new URL(request.url()).pathname.endsWith('/records/weld/create')) return
    creations.push(request.postDataJSON() as (typeof creations)[number])
  })
  interface Linked {
    readonly items: readonly { readonly label: string }[]
  }
  interface Row {
    readonly values: {
      readonly iso: Linked
      readonly spool: Linked
      readonly weld_no: string
      readonly size_inch: number | null
    }
  }
  return {
    ...{ owner, page, creations, address: `/projects/${projectId}/m/weld_log` },
    welds: async () => {
      const { origin } = new URL(page.url())
      const found: Weld[] = []
      for (let offset = 0; ; offset += 100) {
        const answer = await owner.context.request.post(
          `${origin}/api/projects/${projectId}/records/weld/query`,
          {
            headers: { origin },
            data: {
              ...{ offset, limit: 100, view: 'weld_log_grid' },
              ...{ columns: ['iso', 'spool', 'weld_no', 'size_inch'] },
              sort: [{ field: 'iso' }, { field: 'spool' }, { field: 'weld_no' }],
            },
          },
        )
        const { data } = (await answer.json()) as {
          readonly data: { readonly rows: readonly Row[]; readonly hasMore: boolean }
        }
        for (const { values } of data.rows)
          found.push({
            iso: values.iso.items[0]?.label ?? '',
            spool: values.spool.items[0]?.label ?? '',
            no: values.weld_no,
            size: values.size_inch,
          })
        if (!data.hasMore) return found
      }
    },
  }
}
const after = (ms: () => number) => async (route: Route) => {
  await new Promise((done) => setTimeout(done, ms()))
  await route.continue()
}
/** What the element says from now on, each time it is something else. */
async function everySaid(element: Locator): Promise<() => Promise<readonly string[]>> {
  const said = await element.evaluateHandle((one) => {
    const all: string[] = []
    new MutationObserver(() => {
      if (all.at(-1) !== one.textContent) all.push(one.textContent)
    }).observe(one, { childList: true, characterData: true, subtree: true })
    return all
  })
  return () => said.jsonValue()
}
const newRows = (page: Page): Locator => table(page).locator('.grid-row.is-new')
const keys = async (page: Page, ...names: readonly string[]): Promise<void> => {
  for (const name of names) await page.keyboard.press(name)
}
const TO_DIAMETER = ['Tab', 'Tab', 'Tab', 'Tab', 'Tab', 'Tab'] as const
/** From the number of an open new row through its other cells to the diameter. */
async function firstRow(page: Page, iso: string, spool: string, no: string): Promise<void> {
  await expect(cellBox(page)).toBeFocused()
  await page.keyboard.type(iso)
  await keys(page, 'Tab')
  await page.keyboard.type(spool)
  await keys(page, 'Tab')
  await page.keyboard.type(no)
  await keys(page, 'Tab')
  await page.keyboard.type(COMPANY)
  await keys(page, 'Tab', 'Tab', 'Tab')
  await page.keyboard.type('BW')
  await keys(page, 'Tab', 'Tab')
}

test('fifty welds one after the other, with the keyboard alone and a slow network', async ({
  visitor,
  installation,
}) => {
  test.setTimeout(120_000)
  const { page, address, welds, creations } = await log(visitor, installation, 'Ada Örnek', 100)
  await page.goto(address)
  await expect(page.locator('.grid-count')).toHaveText('100 kayıt')
  await expect(button(page, 'Yeni Weld')).toBeEnabled()
  let turn = 0
  await page.route(
    '**/records/weld/*',
    after(() => 300 + ((turn += 1) % 4) * 250),
  )

  const typed: Weld[] = []
  await test.step('typed without a word of the server', async () => {
    await button(page, 'Yeni Weld').click()
    for (let n = 0; n < 50; n += 1) {
      const [iso] = numbersOf(Math.floor(n / 10) * 10)
      const spool = 'SP-02'
      const no = `W${String(20 + n)}`
      const size = 2 + (n % 24)
      if (n === 0) await firstRow(page, iso, spool, no)
      else {
        await expect(cellBox(page)).toHaveValue(no)
        if (n % 10 === 0) {
          await keys(page, 'Shift+Tab', 'Shift+Tab')
          await page.keyboard.type(iso)
          await keys(page, 'Tab')
          // The spool of the drawing before is not this one's.
          await expect(cellBox(page)).toHaveValue('')
          await page.keyboard.type(spool)
          await keys(page, 'Tab')
          await expect(cellBox(page)).toHaveValue(no)
        }
        await keys(page, ...TO_DIAMETER)
      }
      await page.keyboard.type(String(size))
      typed.push({ iso, spool, no, size })
      await keys(page, 'Enter')
    }
    await keys(page, 'Escape')
  })

  await test.step('each is there once, with its own values, by a request of its own', async () => {
    await expect(page.locator('.grid-count')).toHaveText('150 kayıt (50 yeni)', {
      timeout: 60_000,
    })
    // What is still held back goes on first: taken away under it, the route is "already handled".
    await page.unrouteAll({ behavior: 'wait' })
    await expect(page.locator('.write-problems')).toHaveCount(0)
    const all = await welds()
    expect(all).toHaveLength(150)
    const added = all.filter(({ no }) => Number(no.slice(1)) >= 20)
    const byNumber = (some: readonly Weld[]): readonly Weld[] =>
      some.toSorted((a, b) => a.no.localeCompare(b.no))
    expect(byNumber(added)).toEqual(byNumber(typed))
    expect(new Set(creations.map(({ id }) => id)).size).toBe(50)
    expect(new Set(creations.map(({ requestId }) => requestId)).size).toBe(50)
  })

  await test.step('they go to their places in the list when it is read again', async () => {
    // The number comes after the rows, as on a slow computer: on its way there no other one is ever said.
    await page.route(
      '**/records/weld/count',
      after(() => 1_500),
    )
    // Whoever goes up is not shown what is under them: nothing but the number says how long the list is.
    await table(page).locator('.grid-row.is-new').last().hover()
    await page.mouse.wheel(0, -3_000)
    // The one they are in is drawn wherever it is.
    await expect(newRows(page)).toHaveCount(1)
    const said = await everySaid(page.locator('.grid-count'))
    await button(page, 'Yenile').click()
    await expect(page.locator('.grid-count')).toHaveText('150 kayıt')
    await page.waitForResponse('**/records/weld/count')
    await expect(page.locator('.grid-count')).toHaveText('150 kayıt')
    expect(new Set(await said())).toEqual(new Set(['150 kayıt']))
    await page.unrouteAll({ behavior: 'wait' })
    await expect(page.locator('.grid-saved')).toHaveCount(0)
  })
})

test('what is missing, taken or not there; another drawing; a page that is loaded again', async ({
  visitor,
  installation,
}) => {
  const { owner, page, address, welds } = await log(visitor, installation, 'Can Deneme', 20)
  const problems = page.locator('.write-problems')
  const at = async (row: number, column: string): Promise<Locator> => cell(page, row, column)
  await page.goto(address)
  await expect(page.locator('.grid-count')).toHaveText('20 kayıt')

  await test.step('a row that lacks something is not saved, and says what', async () => {
    await button(page, 'Yeni Weld').click()
    await expect(cellBox(page)).toBeFocused()
    await page.keyboard.type('ISO-01001')
    await keys(page, 'Tab')
    await page.keyboard.type('SP-01')
    await keys(page, 'Tab')
    await page.keyboard.type('W01')
    await (await at(19, 'Diameter')).click()
    await expect(await at(20, 'Weld type')).toHaveText('zorunlu')
    await expect(problems).toHaveText('1 satır kaydedilmedi')
    expect(await welds()).toHaveLength(20)
  })

  await test.step('a number that is taken: the row stays, and goes with another one', async () => {
    await (await at(20, 'Firma')).click()
    await page.keyboard.type(COMPANY)
    await keys(page, 'Tab', 'Tab', 'Tab')
    await page.keyboard.type('BW')
    owner.expectRefusal('409 POST /api/projects/:id/records/weld/create')
    await (await at(19, 'Diameter')).click()
    await expect(await at(20, 'Weld no')).toHaveClass(/is-refused/)
    await problems.click()
    await expect(page.locator('.problem-line')).toContainText('Bu numara kullanılıyor')
    await button(page, 'Hücreye git').click()
    await expect(cellBox(page)).toHaveValue('W01')
    await cellBox(page).fill('W30')
    await keys(page, 'Enter')
    await expect((await at(20, 'Weld no')).locator('.grid-saved')).toBeVisible()
    await expect(cellBox(page)).toHaveValue('W31')
  })

  await test.step('another drawing: what belonged to the one before is not saved with it', async () => {
    await keys(page, 'Shift+Tab', 'Shift+Tab')
    await page.keyboard.type('ISO-01002')
    await keys(page, 'Tab')
    await expect(cellBox(page)).toHaveValue('')
    await keys(page, 'Tab', 'Enter')
    // Five in a row by Enter alone.
    for (const no of ['W32', 'W33', 'W34', 'W35']) {
      await expect(cellBox(page)).toHaveValue(no)
      await keys(page, 'Enter')
    }
    await keys(page, 'Escape')
    await expect(page.locator('.grid-count')).toHaveText('26 kayıt (6 yeni)')
    const added = (await welds()).filter(({ no }) => /^W3/.test(no))
    expect(added).toEqual([
      { iso: 'ISO-01001', spool: 'SP-01', no: 'W30', size: null },
      ...['W31', 'W32', 'W33', 'W34', 'W35'].map((no) => ({
        ...{ iso: 'ISO-01002', spool: '', no, size: null },
      })),
    ])
  })

  await test.step('nobody meant the last one: it goes without a word', async () => {
    await expect(newRows(page)).toHaveCount(7)
    await (await at(19, 'Diameter')).click()
    await expect(newRows(page)).toHaveCount(6)
    await expect(problems).toHaveCount(0)
  })

  await test.step('a repair has no number after it', async () => {
    await (await at(25, 'Weld no')).click()
    await keys(page, 'Enter', 'Enter')
    await cellBox(page).fill('W04R1')
    await keys(page, 'Enter')
    await expect(page.locator('.grid-count')).toHaveText('27 kayıt (7 yeni)')
    await expect(cellBox(page)).toHaveValue('')
  })

  await test.step('a page that is loaded again has the row that is not saved', async () => {
    await page.keyboard.type('W40')
    await keys(page, 'Tab', 'Escape')
    await keys(page, 'Shift+Tab')
    await (await at(27, 'Isometric')).click()
    await page.keyboard.type('ISO-09999')
    await (await at(19, 'Diameter')).click()
    // it can be opened from here: that is asked, and nothing else is wrong with the row
    const asked = 'ISO-09999 bulunamadı. 1 satır onu bekliyor.'
    await expect(status(page)).toContainText(asked)
    page.once('dialog', (dialog) => void dialog.accept())
    await page.reload()
    await expect(newRows(page)).toHaveCount(1)
    await expect(status(page)).toContainText(asked)
    await expect(page.locator('.grid-count')).toHaveText('27 kayıt')
    await expect(await at(27, 'Isometric')).toHaveText('ISO-09999?')
    await expect(await at(27, 'Weld no')).toHaveText('W40')
    await expect(await at(27, 'Firma')).toHaveText(COMPANY)
  })

  await test.step('leaving the table is asked about; the row can be thrown away', async () => {
    await page.getByRole('link', { name: 'Isometrics', exact: true }).click()
    const question = page.getByRole('dialog')
    await expect(question).toContainText('1 satır kaydedilmedi')
    await button(question, 'Kal').click()
    await button(page, 'Hücreye git').click()
    await expect(cellBox(page)).toHaveValue('ISO-09999')
    // The drawing of the row before is back, and the row waits for as long as somebody is in it.
    await keys(page, 'Escape')
    await expect(await at(27, 'Isometric')).toHaveText('ISO-01002')
    await expect(status(page)).not.toContainText('bulunamadı')
    await button(page, 'Satırdan vazgeç').click()
    await expect(newRows(page)).toHaveCount(0)
    expect(await welds()).toHaveLength(27)
  })
})

test('without a connection, in a filtered table and in an empty one', async ({
  visitor,
  installation,
}) => {
  const { owner, page, address, welds, creations } = await log(
    ...([visitor, installation, 'Ece Deneme', 20] as const),
  )
  await page.goto(address)
  await expect(page.locator('.grid-count')).toHaveText('20 kayıt')

  await test.step('rows wait for the connection, and are there once when it is back', async () => {
    await button(page, 'Yeni Weld').click()
    await firstRow(page, 'ISO-01001', 'SP-01', 'W50')
    await page.keyboard.type('4')
    await expect(status(page)).not.toContainText('kaydediliyor')
    owner.mayBeOffline()
    await page.context().setOffline(true)
    await keys(page, 'Enter', 'Enter', 'Enter', 'Escape')
    await expect(status(page)).toContainText('Bağlantı yok')
    await page.context().setOffline(false)
    await expect(page.locator('.grid-count')).toHaveText('23 kayıt (3 yeni)', { timeout: 30_000 })
    expect((await welds()).filter(({ no }) => no.startsWith('W5')).map(({ no }) => no)).toEqual([
      ...['W50', 'W51', 'W52'],
    ])
    expect(new Set(creations.map(({ requestId }) => requestId)).size).toBe(3)
    await (await cell(page, 19, 'Diameter')).click()
  })

  await test.step('a row that is typed stays when the list becomes another one', async () => {
    await button(page, 'Yeni Weld').click()
    await expect(cellBox(page)).toHaveValue('W53')
    await cellBox(page).fill('W53A')
    await page.getByPlaceholder('Numarayla ara').fill('W01')
    await expect(page.locator('.grid-count')).toHaveText('2 kayıt')
    // Those that were saved are records of the list by now; the one that is typed is under the shorter one.
    await expect(newRows(page)).toHaveCount(1)
    await expect(await cell(page, 2, 'Weld no')).toHaveText('W53A')
    await expect(newRows(page).locator('.is-carried').first()).toBeVisible()
    await page.getByPlaceholder('Numarayla ara').fill('yok')
    await expect(page.locator('.grid-count')).toHaveText('0 kayıt')
    await expect(await cell(page, 0, 'Weld no')).toHaveText('W53A')
    await (await cell(page, 0, 'Weld no')).click()
    await keys(page, 'Enter', 'Enter', 'Escape')
    await expect(page.locator('.grid-count')).toHaveText('1 kayıt (1 yeni)')
    expect((await welds()).filter(({ no }) => no === 'W53A')).toHaveLength(1)
  })
})

for (const speed of ['fast', 'slow'] as const)
  test(`a spool that is not there: no weld after it is saved without one (${speed} network)`, async ({
    visitor,
    installation,
  }) => {
    const { page, address, welds, creations } = await log(
      ...([visitor, installation, 'Derya Örnek', 20] as const),
    )
    const spool = (row: number): Promise<Locator> => cell(page, row, 'Spool')
    await page.goto(address)
    await expect(page.locator('.grid-count')).toHaveText('20 kayıt')
    if (speed === 'slow')
      await page.route(
        '**/records/weld/options',
        after(() => 700),
      )

    await test.step('Enter goes on from the row with the wrong one', async () => {
      await button(page, 'Yeni Weld').click()
      await firstRow(page, 'ISO-01001', 'SP-09', 'W50')
      await page.keyboard.type('4')
      if (speed === 'fast') {
        await expect(await spool(20)).toHaveClass(/is-asks/)
        await keys(page, 'Enter')
        // It can be opened from here: it is asked about, and stops nobody.
        await expect(cellBox(page)).toHaveValue('W51')
        await expect(newRows(page)).toHaveCount(2)
      } else await keys(page, 'Enter')
      await keys(page, 'Enter', 'Enter')
    })

    await test.step('all of them wait, and say why', async () => {
      for (const row of [20, 21]) {
        await expect(await spool(row)).toHaveText('SP-09?')
        await expect(await spool(row)).toHaveClass(/is-asks/)
      }
      await (await cell(page, 19, 'Diameter')).click()
      await expect(status(page)).toContainText('SP-09 bulunamadı. 3 satır onu bekliyor.')
      await expect(page.locator('.write-problems')).toHaveCount(0)
      expect(await welds()).toHaveLength(20)
      expect(creations).toHaveLength(0)
    })

    await test.step('one that is put right is saved, with its spool', async () => {
      await (await spool(21)).click()
      await page.keyboard.type('SP-02')
      await (await cell(page, 19, 'Diameter')).click()
      await expect(page.locator('.grid-count')).toHaveText('21 kayıt (1 yeni)')
      expect((await welds()).filter(({ no }) => no.startsWith('W5'))).toEqual([
        { iso: 'ISO-01001', spool: 'SP-02', no: 'W51', size: 4 },
      ])
    })
  })

test('another drawing in a weld that is on its way: nothing of the one before is saved with it', async ({
  visitor,
  installation,
}) => {
  const { page, address, welds } = await log(visitor, installation, 'Ege Deneme', 20)
  await page.goto(address)
  await expect(page.locator('.grid-count')).toHaveText('20 kayıt')
  await button(page, 'Yeni Weld').click()
  await firstRow(page, 'ISO-01001', 'SP-01', 'W50')
  await page.keyboard.type('4')
  await keys(page, 'Enter')
  await expect(page.locator('.grid-count')).toHaveText('21 kayıt (1 yeni)')

  await page.route(
    '**/records/weld/create',
    after(() => 3_000),
  )
  const opening = page.waitForRequest('**/records/weld/create')
  await expect(cellBox(page)).toHaveValue('W51')
  await keys(page, 'Enter', 'Escape')
  await opening
  const [diameter, spool] = [await cell(page, 21, 'Diameter'), await cell(page, 21, 'Spool')]
  await expect(diameter).toHaveText('4 in')
  await (await cell(page, 21, 'Isometric')).click()
  await page.keyboard.type('ISO-01002')
  await keys(page, 'Tab', 'Escape')
  const said = [await everySaid(diameter), await everySaid(spool)]
  await expect(diameter).toHaveText('')
  await expect(page.locator('.grid-count')).toHaveText('22 kayıt (2 yeni)')
  const saved = async (): Promise<Weld | undefined> =>
    (await welds()).find(({ no }) => no === 'W51')
  await expect.poll(saved).toEqual({ iso: 'ISO-01002', spool: '', no: 'W51', size: null })
  // They did not come back meanwhile.
  for (const texts of said) expect((await texts()).filter((text) => text !== '')).toEqual([])
  await expect(page.locator('.write-problems')).toHaveCount(0)

  // And its spool after that: typed over one of their own first, then over one that came along.
  await button(page, 'Yeni Weld').click()
  await expect(cellBox(page)).toHaveValue('W52')
  await keys(page, 'Shift+Tab')
  await page.keyboard.type('SP-01')
  await keys(page, 'Tab')
  for (const [row, no, iso, other] of [
    [22, 'W52', 'ISO-01001', 'SP-02'],
    [23, 'W53', 'ISO-01002', 'SP-01'],
  ] as const) {
    const sent = page.waitForRequest('**/records/weld/create')
    await expect(cellBox(page)).toHaveValue(no)
    await keys(page, 'Enter', 'Escape')
    await sent
    await (await cell(page, row, 'Isometric')).click()
    await page.keyboard.type(iso)
    await keys(page, 'Tab')
    await page.keyboard.type(other)
    await keys(page, 'Tab', 'Escape')
    const count = `${String(row + 1)} kayıt (${String(row - 19)} yeni)`
    await expect(page.locator('.grid-count')).toHaveText(count)
    await expect
      .poll(async () => (await welds()).find((one) => one.no === no))
      .toEqual({ iso, spool: other, no, size: null })
    await expect(page.locator('.write-problems')).toHaveCount(0)
    if (row === 23) continue
    await (await cell(page, row, 'Weld no')).click()
    await keys(page, 'Enter', 'Enter')
  }
})

test('the area and the line of a new weld are those of its drawing, for as long as nobody types there', async ({
  visitor,
  installation,
}) => {
  const { page, address, welds, creations } = await log(visitor, installation, 'Mert Deneme', 20)
  const asked: string[] = []
  page.on('request', (request) => {
    const { pathname } = new URL(request.url())
    if (pathname.endsWith('/records/weld/options')) asked.push(request.postData() ?? '')
  })
  const given = async (row: number, area: string, line: string): Promise<void> => {
    await expect(await cell(page, row, 'Area')).toHaveText(area)
    await expect(await cell(page, row, 'Line')).toHaveText(line)
  }
  await page.goto(address)
  await expect(page.locator('.grid-count')).toHaveText('20 kayıt')
  // The names take their time: until they are there nothing stands in the two, and nothing is saved.
  let slow = 1_500
  await page.route(
    '**/records/weld/options',
    after(() => slow),
  )
  await button(page, 'Yeni Weld').click()
  await firstRow(page, 'ISO-01001', 'SP-01', 'W60')
  await given(20, 'Area 01', 'L-100')
  await expect(await cell(page, 20, 'Area')).toHaveCSS('font-style', 'italic')
  slow = 0

  // Another area by hand, and the next row begins with that of the drawing again, without a question.
  await (await cell(page, 20, 'Area')).click()
  await page.keyboard.type('Area 03')
  await keys(page, 'Tab', 'Escape')
  await (await cell(page, 20, 'Weld no')).click()
  const before = asked.length
  await keys(page, 'Enter', 'Enter')
  await expect(cellBox(page)).toHaveValue('W61')
  await given(20, 'Area 03', 'L-100')
  await given(21, 'Area 01', 'L-100')
  expect(asked).toHaveLength(before)

  // Another drawing has another area; what was typed there stays.
  await keys(page, 'Escape')
  await (await cell(page, 21, 'Isometric')).click()
  await page.keyboard.type('ISO-01002')
  await keys(page, 'Tab', 'Escape')
  await given(21, 'Area 02', 'L-100')
  await (await cell(page, 20, 'Area')).click()
  await expect.poll(() => creations.length).toBe(2)
  await expect.poll(async () => (await welds()).filter(({ no }) => /^W6/.test(no))).toHaveLength(2)
  await page.reload()
  await expect(page.locator('.grid-count')).toHaveText('22 kayıt')
  const areas = page.locator('.grid-row')
  await expect(areas.filter({ hasText: 'W60' })).toContainText('Area 03')
  await expect(areas.filter({ hasText: 'W61' })).toContainText('Area 02')
})

test('in a table filtered by a drawing the next weld has the spool and the diameter of the one before', async ({
  visitor,
  installation,
}) => {
  const { page, address, welds } = await log(visitor, installation, 'Naz Örnek', 20)
  await offerFilterByDrawing(page)
  await page.goto(address)
  await expect(page.locator('.grid-count')).toHaveText('20 kayıt')
  await button(page, 'Isometric').click()
  await page.getByRole('checkbox', { name: 'ISO-01001' }).check()
  await expect(page.locator('.grid-count')).toHaveText('10 kayıt')
  await keys(page, 'Escape')

  await button(page, 'Yeni Weld').click()
  await expect(cellBox(page)).toBeFocused()
  await expect(await cell(page, 10, 'Isometric')).toHaveText('ISO-01001')
  await page.keyboard.type('SP-01')
  await keys(page, 'Tab')
  await page.keyboard.type('W70')
  await keys(page, 'Tab')
  await page.keyboard.type(COMPANY)
  await keys(page, 'Tab', 'Tab', 'Tab')
  await page.keyboard.type('BW')
  await keys(page, 'Tab', 'Tab')
  await page.keyboard.type('6')
  await keys(page, 'Tab', 'Escape')

  const asked: string[] = []
  page.on('request', (request) => {
    const { pathname } = new URL(request.url())
    if (/\/records\/weld\/(options|resolve)$/.test(pathname)) asked.push(pathname)
  })
  await button(page, 'Yeni Weld').click()
  await expect(cellBox(page)).toHaveValue('W71')
  for (const [name, text] of [
    ['Isometric', 'ISO-01001'],
    ['Spool', 'SP-01'],
    ['Diameter', '6 in'],
    ['Area', 'Area 01'],
  ] as const)
    await expect(await cell(page, 11, name)).toHaveText(text)
  await expect(await cell(page, 11, 'Spool')).toHaveCSS('font-style', 'italic')
  await keys(page, 'Enter', 'Escape')
  await (await cell(page, 0, 'Area')).click()
  const like = { iso: 'ISO-01001', spool: 'SP-01', size: 6 }
  await expect
    .poll(async () => (await welds()).filter(({ no }) => /^W7/.test(no)))
    .toEqual([
      { ...like, no: 'W70' },
      { ...like, no: 'W71' },
    ])
  await expect(page.locator('.write-problems')).toHaveCount(0)
  // the row before has said all of it
  expect(asked).toEqual([])
})
