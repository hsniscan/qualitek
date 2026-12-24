import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import type { Installation } from '../src/installation.ts'
import { lowTargetsOf, overflowOf } from '../src/layout.ts'
import { person } from '../src/people.ts'
import { accept, addParty, addRecord, invite, openProject, register } from '../src/requests.ts'
import { button } from '../src/screens.ts'
import type { Visitor } from '../src/visitor.ts'
import { cell, cellBox, saved, says, status, typeAt } from '../src/weld-cells.ts'
import { weldLog } from '../src/weld-log.ts'

// The history of a row of the weld log (decision 0029, section 5): who has changed what, for whoever did it and for a
// company that may not know who it was, with the real server and Chrome.

test.use({ installationName: 'history' })

const WIDE = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
const NAME = 'Ada Örnek'
/** What an id looks like: none may be read on screen. */
const ID = /[0-9a-f]{8}-[0-9a-f]{4}/i

interface Log {
  readonly owner: Visitor
  readonly address: string
  /** Lets somebody of the subcontractor in, and shows them the table. */
  readonly joins: (visitor: Visitor, name: string) => Promise<void>
}
/** A weld on a drawing of its own stands over twenty others, which nobody has written: 'ISO-00500 / W01'. */
async function log(
  visitor: (options?: object) => Promise<Visitor>,
  installation: Installation,
): Promise<Log> {
  const owner = await visitor(WIDE)
  await register(owner, person(NAME))
  const project = await openProject(owner, { account: 'Örnek Montaj', project: 'Deneme Sahası' })
  const company = await addParty(owner, project, 'Taşeron A', 'subcontractor')
  const { projectId } = project
  const companies = [{ id: company, welder: 'K-014' }]
  await installation.addRecords(weldLog({ projectId, companies, welds: 20 }))
  const iso = await addRecord(owner, project, 'isometric', {
    ...{ iso_no: 'ISO-00500', revision: '0', fabrication_company: company },
  })
  await addRecord(owner, project, 'welder', {
    ...{ welder_no: 'K-022', name: 'Deneme Kaynakçı', company, status: 'active' },
  })
  await addRecord(owner, project, 'weld', {
    ...{ iso: { id: iso }, company, weld_no: 'W01', weld_type: 'bw', size_inch: 4 },
  })
  const address = `/projects/${projectId}/m/weld_log`
  return {
    ...{ owner, address },
    joins: async (other, name) => {
      const guest = person(name)
      await register(other, guest)
      const choice = { partyId: company, roleKeys: ['subcon_quality'] }
      await accept(other, await invite(owner, project, guest.email, choice))
      await other.page.goto(address)
    },
  }
}
const panel = (page: Page): Locator => page.getByRole('dialog', { name: 'W01 · Geçmiş' })
const blocks = (page: Page): Locator => panel(page).locator('.history-block')
/** A line of the first operation: the field, and what became of what. */
const line = (block: Locator, name: string): Locator =>
  block.locator('.history-line').filter({ hasText: name })

test('who changed what is read beside the table, and typing goes on in the same cell', async ({
  visitor,
  installation,
}) => {
  const { owner, address, joins } = await log(visitor, installation)
  const { page } = owner
  await page.goto(address)
  await says(page, 0, 'Weld no', 'W01')

  await test.step('three cells are changed, one of them the name of a welder', async () => {
    await typeAt(page, 0, 'Weld date', '5.12.2026')
    await page.keyboard.press('ArrowDown')
    await typeAt(page, 0, 'Root, Welder 2', 'K-022')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await says(page, 0, 'Root, Welder 2', 'K-022')
    await typeAt(page, 0, 'Diameter', '6')
    await page.keyboard.press('ArrowDown')
    await saved(page)
  })

  await test.step('the newest first, and what the record was opened with behind a button', async () => {
    await (await cell(page, 0, 'Diameter')).click()
    const pressed = performance.now()
    await button(status(page), 'Geçmiş').click()
    await blocks(page).first().waitFor()
    // Of a row with a long history the server takes no longer (bench/records/history.ts).
    const ms = performance.now() - pressed
    test.info().annotations.push({ type: 'ms', description: ms.toFixed(0) })
    expect(ms).toBeLessThan(1_000)
    await expect(panel(page)).toContainText('ISO-00500')
    await expect(blocks(page)).toHaveCount(4)
    const [first, second, third, opening] = [0, 1, 2, 3].map((n) => blocks(page).nth(n)) as [
      Locator,
      Locator,
      Locator,
      Locator,
    ]
    await expect(first).toContainText(NAME)
    await expect(first.locator('time')).toHaveText(/^\d\d\.\d\d\.\d{4} \d\d:\d\d$/)
    await expect(line(first, 'Diameter')).toContainText('4 in')
    await expect(line(first, 'Diameter')).toContainText('6 in')
    await expect(line(second, 'Root, Welder 2')).toContainText('boş')
    await expect(line(second, 'Root, Welder 2')).toContainText('K-022')
    await expect(line(third, 'Weld date')).toContainText('05.12.2026')
    await expect(opening).toContainText('Kaydı açtı, 5 alanı doldurdu')
    await button(opening, 'Göster').click()
    await expect(line(opening, 'Isometric')).toContainText('ISO-00500')
    await expect(line(opening, 'Firma')).toContainText('Taşeron A')
    await expect(line(opening, 'Weld type')).toContainText('BW')
    expect(await panel(page).innerText()).not.toMatch(ID)
  })

  await test.step('Escape closes it, and what is typed then goes into the cell they were in', async () => {
    await page.keyboard.press('Escape')
    await expect(panel(page)).toHaveCount(0)
    await expect(await cell(page, 0, 'Diameter')).toBeFocused()
    await page.keyboard.type('8')
    await expect(cellBox(page)).toHaveAttribute('aria-label', 'Diameter')
  })

  await test.step('from an open cell: what stands in it is saved, and is in the history', async () => {
    await button(status(page), 'Geçmiş').click()
    await expect(line(blocks(page).first(), 'Diameter')).toContainText('8 in')
    // beside the panel
    await page.mouse.click(20, 450)
    await expect(panel(page)).toHaveCount(0)
    await expect(await cell(page, 0, 'Diameter')).toBeFocused()
    await says(page, 0, 'Diameter', '8 in')
  })

  await test.step('with the keyboard alone', async () => {
    const opener = button(status(page), 'Geçmiş')
    await opener.focus()
    await page.keyboard.press('Enter')
    await expect(button(panel(page), 'Geçmişi kapat')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(await cell(page, 0, 'Diameter')).toBeFocused()
  })

  await test.step('a company of the project reads the same, and not who it was', async () => {
    const other = await visitor(WIDE)
    await joins(other, 'Can Deneme')
    await says(other.page, 0, 'Weld no', 'W01')
    await (await cell(other.page, 0, 'Diameter')).click()
    await button(status(other.page), 'Geçmiş').click()
    await expect(blocks(other.page)).toHaveCount(5)
    await expect(blocks(other.page).first()).toContainText('Başka firmadan bir kişi')
    await expect(line(blocks(other.page).first(), 'Diameter')).toContainText('8 in')
    await expect(panel(other.page)).not.toContainText(NAME)
    expect(await panel(other.page).innerText()).not.toMatch(ID)
  })
})

test('while the panel is still on its way what is typed goes on into the open cell', async ({
  visitor,
  installation,
}) => {
  const { owner, address } = await log(visitor, installation)
  const { page } = owner
  let letGo = (): void => undefined
  const held = new Promise<void>((resolve) => {
    letGo = resolve
  })
  const part = '**/assets/HistoryPanel-*.js'
  await page.route(part, async (route) => {
    await held
    await route.continue()
  })
  const asked = page.waitForRequest(part)
  await page.goto(address)
  await says(page, 0, 'Weld no', 'W01')
  await typeAt(page, 0, 'Diameter', '1')
  await asked
  await button(status(page), 'Geçmiş').click()
  await expect(cellBox(page)).toBeFocused()
  await page.keyboard.type('2')
  await expect(cellBox(page)).toHaveValue('12')
  const came = page.waitForResponse(part)
  letGo()
  await (await came).finished()

  // Whoever typed on has gone on: it does not come over the cell.
  await expect(cellBox(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await saved(page)
  await says(page, 0, 'Diameter', '12 in')
  await expect(panel(page)).toHaveCount(0)

  // Now it is there, and opens at once: with the one thing that was written.
  await (await cell(page, 0, 'Diameter')).click()
  await button(status(page), 'Geçmiş').click()
  await expect(blocks(page)).toHaveCount(2)
  await expect(line(blocks(page).first(), 'Diameter')).toContainText('12 in')

  await test.step('marking a text in it does not close it, wherever the mouse is let go of', async () => {
    const who = await blocks(page).first().locator('.history-who').boundingBox()
    if (who === null) throw new Error('nobody is named')
    await page.mouse.move(who.x + who.width - 2, who.y + who.height / 2)
    await page.mouse.down()
    await page.mouse.move(20, who.y + who.height / 2, { steps: 5 })
    await page.mouse.up()
    // A press beside it would have closed it by now.
    await button(blocks(page).last(), 'Göster').click()
    await expect(panel(page)).toHaveCount(1)
    await page.mouse.click(20, 450)
    await expect(panel(page)).toHaveCount(0)
  })
})

test('on a phone it is opened from the sheet of a cell and covers the screen', async ({
  visitor,
  installation,
}) => {
  const { joins } = await log(visitor, installation)
  const phone = await visitor(PHONE)
  await joins(phone, 'Can Deneme')
  const { page } = phone
  const target = await cell(page, 0, 'Diameter')
  await target.tap()
  await target.tap()
  const sheet = page.locator('dialog.edit-sheet')
  await expect(cellBox(page)).toBeFocused()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('10')
  await button(sheet, 'Geçmiş').tap()

  await expect(sheet).toHaveCount(0)
  // What was typed is saved, and it was this person who did it.
  await expect(blocks(page).first()).toContainText('Can Deneme')
  await expect(line(blocks(page).first(), 'Diameter')).toContainText('10 in')
  await expect(blocks(page).last()).toContainText('Başka firmadan bir kişi')
  await button(blocks(page).last(), 'Göster').tap()
  const box = await panel(page).boundingBox()
  expect(box).toEqual({ x: 0, y: 0, width: 390, height: 844 })
  expect(await overflowOf(page)).toEqual([])
  const own = await panel(page).evaluate((one) => one.scrollWidth - one.clientWidth)
  expect(own).toBe(0)
  const low = await lowTargetsOf(page)
  expect(low.filter((text) => /Geçmiş|Göster|Gizle|kapat|eskiler/.test(text))).toEqual([])

  await button(panel(page), 'Geçmişi kapat').tap()
  await expect(panel(page)).toHaveCount(0)
  await expect(await cell(page, 0, 'Diameter')).toBeFocused()
  await says(page, 0, 'Diameter', '10 in')
})
