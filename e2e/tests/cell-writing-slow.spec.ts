import type { Page, Route } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import type { Installation } from '../src/installation.ts'
import { person } from '../src/people.ts'
import { addParty, openProject, register } from '../src/requests.ts'
import { button } from '../src/screens.ts'
import type { Visitor } from '../src/visitor.ts'
import { cell, cellBox, problems, saved, says, status, table, typeAt } from '../src/weld-cells.ts'
import { numbersOf, weldLog } from '../src/weld-log.ts'

// Typing into the weld log while something else goes on: the network is slow, the window becomes narrow, the
// list becomes another one (decision 0024, section 1). Every letter goes into the cell it was typed for, or
// the person is told; no weld is passed over in silence.

test.use({ installationName: 'cell-writing-slow' })

const WIDE = { width: 1440, height: 900 }

async function log(
  visitor: (options?: object) => Promise<Visitor>,
  installation: Installation,
  name: string,
  welds: number,
): Promise<{ readonly page: Page; readonly sent: readonly Sent[]; readonly address: string }> {
  const owner = await visitor({ viewport: WIDE })
  await register(owner, person(name))
  const project = await openProject(owner, { account: 'Örnek Montaj', project: 'Deneme Sahası' })
  const company = await addParty(owner, project, 'Ana Yüklenici', 'main_contractor')
  const { projectId } = project
  const companies = [{ id: company, welder: 'K-014' }]
  await installation.addRecords(weldLog({ projectId, companies, welds, isWelded: () => false }))
  const { page } = owner
  const sent: Sent[] = []
  page.on('request', (request) => {
    const record = /\/records\/weld\/([^/]+)\/update$/.exec(new URL(request.url()).pathname)?.[1]
    if (record === undefined) return
    const { changes } = request.postDataJSON() as Pick<Sent, 'changes'>
    sent.push({ record, changes })
  })
  return { page, sent, address: `/projects/${projectId}/m/weld_log` }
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
const QUERY = '**/records/weld/query'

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
    await (await cell(page, 1, 'Diameter')).click()
    for (let i = 0; i < 24; i += 1) await page.keyboard.press('PageDown')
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
  await table(page)
    .locator('..')
    .evaluate((scroller) => {
      scroller.scrollTop = 0
    })
  const [, , weldNo] = numbersOf(FILLED)
  await says(page, 0, 'Weld no', weldNo)
  await expect(page.locator('[data-row="0"]').first()).toContainText(numbersOf(FILLED)[0])
})
