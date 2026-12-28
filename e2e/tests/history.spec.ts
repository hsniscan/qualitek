import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import type { Installation } from '../src/installation.ts'
import { lowTargetsOf, overflowOf } from '../src/layout.ts'
import { person } from '../src/people.ts'
import { anyCard, beside, over, tab } from '../src/record-card.ts'
import {
  accept,
  addParty,
  addRecord,
  invite,
  openProject,
  register,
  type Project,
} from '../src/requests.ts'
import { button } from '../src/screens.ts'
import type { Visitor } from '../src/visitor.ts'
import { cell, cellBox, saved, says, status, typeAt } from '../src/weld-cells.ts'
import { weldLog } from '../src/weld-log.ts'

// The history of a row of the weld log (decision 0029, section 5), which is a part of its card (decision 0032): who has
// changed what, for whoever did it and for a company that may not know who it was, with the real server and Chrome.

test.use({ installationName: 'history' })

const WIDE = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
const NAME = 'Ada Örnek'
/** What an id looks like: none may be read on screen. */
const ID = /[0-9a-f]{8}-[0-9a-f]{4}/i

interface Log {
  readonly owner: Visitor
  readonly project: Project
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
    ...{ owner, project, address },
    joins: async (other, name) => {
      const guest = person(name)
      await register(other, guest)
      const choice = { partyId: company, roleKeys: ['subcon_quality'] }
      await accept(other, await invite(owner, project, guest.email, choice))
      await other.page.goto(address)
    },
  }
}
/** The whole number of the weld. */
const WELD = 'ISO-00500 / W01'
const panel = (page: Page): Locator => beside(page, WELD)
const blocks = (page: Page): Locator => anyCard(page).locator('.history-block')
const openHistory = async (page: Page, column: string): Promise<void> => {
  await (await cell(page, 0, column)).click()
  await button(status(page), 'Geçmiş').click()
  await blocks(page).first().waitFor()
}
/** The newest button that writes this once more. */
const writeOld = (page: Page, name: string): Locator =>
  button(anyCard(page), `Eski değeri yaz: ${name}`).first()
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
    await expect(panel(page)).toBeVisible()
    await expect(tab(panel(page), 'Geçmiş')).toHaveAttribute('aria-selected', 'true')
    await expect(panel(page).getByRole('heading', { level: 2, name: WELD })).toBeFocused()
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
    await says(page, 0, 'Diameter', '8 in')
    // The table is used beside it, and what is written there is read in it.
    await typeAt(page, 0, 'Diameter', '9')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Escape')
    await expect(line(blocks(page).first(), 'Diameter')).toContainText('9 in')
    await (await cell(page, 0, 'Diameter')).click()
    await button(panel(page), 'Kartı kapat').click()
    await expect(panel(page)).toHaveCount(0)
    await expect(await cell(page, 0, 'Diameter')).toBeFocused()
  })

  await test.step('from the menu of the row', async () => {
    await (await cell(page, 0, 'Diameter')).click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'Geçmiş', exact: true }).click()
    await expect(line(blocks(page).first(), 'Diameter')).toContainText('9 in')
    await page.keyboard.press('Escape')
    await expect(panel(page)).toHaveCount(0)
  })

  await test.step('with the keyboard alone', async () => {
    const opener = button(status(page), 'Geçmiş')
    await opener.focus()
    await page.keyboard.press('Enter')
    await expect(panel(page).getByRole('heading', { level: 2 })).toBeFocused()
    await button(panel(page), 'Kartı kapat').focus()
    await page.keyboard.press('Enter')
    await expect(panel(page)).toHaveCount(0)
    await expect(await cell(page, 0, 'Diameter')).toBeFocused()
  })

  await test.step('a company of the project reads the same, and not who it was', async () => {
    const other = await visitor(WIDE)
    await joins(other, 'Can Deneme')
    await says(other.page, 0, 'Weld no', 'W01')
    await (await cell(other.page, 0, 'Diameter')).click()
    await button(status(other.page), 'Geçmiş').click()
    await expect(blocks(other.page)).toHaveCount(6)
    await expect(blocks(other.page).first()).toContainText('Başka firmadan bir kişi')
    await expect(line(blocks(other.page).first(), 'Diameter')).toContainText('9 in')
    await expect(panel(other.page)).not.toContainText(NAME)
    expect(await panel(other.page).innerText()).not.toMatch(ID)
  })
})

test('an old value is written again like any other, and Ctrl+Z takes it back', async ({
  visitor,
  installation,
}) => {
  const { owner, address, joins } = await log(visitor, installation)
  const { page } = owner
  await page.goto(address)
  await says(page, 0, 'Weld no', 'W01')
  await typeAt(page, 0, 'Diameter', '6')
  await page.keyboard.press('ArrowDown')
  await saved(page)
  await says(page, 0, 'Diameter', '6 in')

  await test.step('they are led to its cell, and what was done last is undone there', async () => {
    await openHistory(page, 'Weld type')
    // neither for its number nor for what stands there now
    await expect(panel(page).locator('.history-write')).toHaveCount(1)
    const place = await writeOld(page, 'Diameter, 4 in').boundingBox()
    if (place === null) throw new Error('the button is not drawn')
    // Pressed twice: the second press is for the button too, not for what comes in its place.
    await page.mouse.dblclick(place.x + place.width / 2, place.y + place.height / 2)
    await says(page, 0, 'Diameter', '4 in')
    // The card stays, and has what was done.
    await expect(blocks(page)).toHaveCount(3)
    await expect(line(blocks(page).first(), 'Diameter')).toContainText('4 in')
    await expect(await cell(page, 0, 'Diameter')).toBeFocused()
    await saved(page)
    await page.keyboard.press('Control+z')
    await says(page, 0, 'Diameter', '6 in')
    await expect(status(page).locator('.undo-said')).toHaveText(
      'Geri alındı. W01, Diameter: 4 in → 6 in',
    )
  })

  await test.step('a welder comes back, and goes again', async () => {
    for (const name of ['K-022', 'K-014']) {
      await typeAt(page, 0, 'Root, Welder 2', name)
      await page.keyboard.press('Enter')
      await page.keyboard.press('Escape')
      await says(page, 0, 'Root, Welder 2', name)
      await saved(page)
    }
    await openHistory(page, 'Diameter')
    await writeOld(page, 'Root, Welder 2, K-022').click()
    await says(page, 0, 'Root, Welder 2', 'K-022')
    await saved(page)
    await openHistory(page, 'Diameter')
    await writeOld(page, 'Root, Welder 2, boş').click()
    await says(page, 0, 'Root, Welder 2', '')
    await saved(page)
    await page.reload()
    await says(page, 0, 'Diameter', '6 in')
    await says(page, 0, 'Root, Welder 2', '')
  })

  const other = await visitor(WIDE)
  await joins(other, 'Can Deneme')
  const othersWrite = async (text: string): Promise<void> => {
    await typeAt(other.page, 0, 'Diameter', text)
    await other.page.keyboard.press('ArrowDown')
    await says(other.page, 0, 'Diameter', `${text} in`)
    await saved(other.page)
  }
  await says(other.page, 0, 'Weld no', 'W01')

  await test.step('what somebody else has written since is read there, and written over unasked', async () => {
    await othersWrite('8')
    // the row on screen is older than its history
    await says(page, 0, 'Diameter', '6 in')
    await openHistory(page, 'Weld type')
    await expect(line(blocks(page).first(), 'Diameter')).toContainText('8 in')
    // the server is asked first whether what they read there still stands
    owner.expectRefusal('409 POST /api/projects/:id/records/weld/:id/update')
    await writeOld(page, 'Diameter, 4 in').click()
    await says(page, 0, 'Diameter', '4 in')
    await saved(page)
    await expect(page.locator('.write-problems')).toHaveCount(0)
  })

  await test.step('what they write while it is read is asked about, and stays until then', async () => {
    await openHistory(page, 'Weld type')
    await other.page.reload()
    await says(other.page, 0, 'Diameter', '4 in')
    await othersWrite('10')
    owner.expectRefusal('409 POST /api/projects/:id/records/weld/:id/update')
    await writeOld(page, 'Diameter, 8 in').click()
    const problems = page.locator('.write-problems')
    await expect(problems).toHaveText('1 hücre kaydedilmedi')
    await problems.click()
    const asked = page.locator('.problem-line')
    await expect(asked).toContainText('Siz yazarken bir başkası burayı 10 in yaptı.')
    await other.page.reload()
    await says(other.page, 0, 'Diameter', '10 in')
    await button(asked, '8 in yazılsın').click()
    await says(page, 0, 'Diameter', '8 in')
    await saved(page)
    await other.page.reload()
    await says(other.page, 0, 'Diameter', '8 in')
  })
})

test('a welder of another company, whom they may not see, is not written over unasked', async ({
  visitor,
  installation,
}) => {
  const { owner, project, address, joins } = await log(visitor, installation)
  const column = 'Root, Welder 2'
  const other = await addParty(owner, project, 'Taşeron B', 'subcontractor')
  await addRecord(owner, project, 'welder', {
    ...{ welder_no: 'X-900', name: 'Örnek Kaynakçı', company: other, status: 'active' },
  })
  const write = async (page: Page, name: string): Promise<void> => {
    await typeAt(page, 0, column, name)
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await says(page, 0, column, name)
    await saved(page)
  }
  const guest = await visitor(WIDE)
  await joins(guest, 'Can Deneme')
  await says(guest.page, 0, 'Weld no', 'W01')
  await write(guest.page, 'K-014')
  await owner.page.goto(address)
  await says(owner.page, 0, column, 'K-014')
  await write(owner.page, 'X-900')

  // Their row is older, and the history calls what stands there nothing.
  await says(guest.page, 0, column, 'K-014')
  await openHistory(guest.page, 'Diameter')
  await expect(line(blocks(guest.page).first(), column)).toContainText('boş')
  await expect(panel(guest.page)).not.toContainText('X-900')
  guest.expectRefusal('409 POST /api/projects/:id/records/weld/:id/update')
  await writeOld(guest.page, `${column}, K-014`).click()
  const problems = guest.page.locator('.write-problems')
  await expect(problems).toHaveText('1 hücre kaydedilmedi')
  await problems.click()
  await expect(guest.page.locator('.problem-line')).toContainText('Siz yazarken bir başkası')
  await expect(guest.page.locator('body')).not.toContainText('X-900')
  await owner.page.reload()
  await says(owner.page, 0, column, 'X-900')
})

test('while the card is still on its way what is typed goes on into the open cell', async ({
  visitor,
  installation,
}) => {
  const { owner, address } = await log(visitor, installation)
  const { page } = owner
  let letGo = (): void => undefined
  const held = new Promise<void>((resolve) => {
    letGo = resolve
  })
  const part = '**/assets/CardPanel-*.js'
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

  // Whoever typed on has gone on: it comes beside the table, and takes neither the focus nor what stands in the cell.
  await expect(panel(page)).toBeVisible()
  await expect(cellBox(page)).toBeFocused()
  await expect(cellBox(page)).toHaveValue('12')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Escape')
  await saved(page)
  await says(page, 0, 'Diameter', '12 in')

  // With the one thing that was written.
  await expect(blocks(page)).toHaveCount(2)
  await expect(line(blocks(page).first(), 'Diameter')).toContainText('12 in')

  await test.step('neither marking a text in it nor a press beside it closes it', async () => {
    const who = await blocks(page).first().locator('.history-who').boundingBox()
    if (who === null) throw new Error('nobody is named')
    await page.mouse.move(who.x + who.width - 2, who.y + who.height / 2)
    await page.mouse.down()
    await page.mouse.move(400, who.y + who.height / 2, { steps: 5 })
    await page.mouse.up()
    await (await cell(page, 0, 'Weld no')).click()
    await button(blocks(page).last(), 'Göster').click()
    await expect(line(blocks(page).last(), 'Weld type')).toContainText('BW')
    await expect(panel(page)).toHaveCount(1)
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
  await expect(writeOld(page, 'Diameter, 4 in')).toBeVisible()
  // What was typed is saved, and it was this person who did it.
  await expect(blocks(page).first()).toContainText('Can Deneme')
  await expect(line(blocks(page).first(), 'Diameter')).toContainText('10 in')
  await expect(blocks(page).last()).toContainText('Başka firmadan bir kişi')
  await button(blocks(page).last(), 'Göster').tap()
  const box = await over(page, WELD).boundingBox()
  expect(box).toEqual({ x: 0, y: 0, width: 390, height: 844 })
  expect(await overflowOf(page)).toEqual([])
  const own = await over(page, WELD).evaluate((one) => one.scrollWidth - one.clientWidth)
  expect(own).toBe(0)
  const low = await lowTargetsOf(page)
  expect(low.filter((text) => /Geçmiş|Göster|Gizle|kapat|eskiler|Eski değeri/.test(text))).toEqual(
    [],
  )

  await button(over(page, WELD), 'Kartı kapat').tap()
  await expect(anyCard(page)).toHaveCount(0)
  await expect(await cell(page, 0, 'Diameter')).toBeFocused()
  await says(page, 0, 'Diameter', '10 in')
})
