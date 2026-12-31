import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { person } from '../src/people.ts'
import {
  accept,
  addParty,
  invite,
  namePlaces,
  openProject,
  register,
  type Project,
} from '../src/requests.ts'
import { overflowOf } from '../src/layout.ts'
import { button } from '../src/screens.ts'
import type { Visitor } from '../src/visitor.ts'
import { cell, cellBox, problems, saved, says, typeAt } from '../src/weld-cells.ts'
import { numbersOf, weldLog } from '../src/weld-log.ts'
import { gate } from '../src/weld-writing.ts'

// Two places of the welders change their names while somebody else has the table open (decision 0031, 6b-5, K87).

test.use({ installationName: 'cell-places' })

const WIDE = { viewport: { width: 1440, height: 900 } }
const UPDATE = '400 POST /api/projects/:id/records/weld/:id/update'
const CREATE = '400 POST /api/projects/:id/records/weld/create'
const [ROOT, CAP] = ['Root, Welder 1', 'Cap, Welder 1']

/** The first root welder is called the first cap welder from now on, and the other way round; or back again. */
const swap = (owner: Visitor, project: Project, isBack: boolean): Promise<void> =>
  namePlaces(owner, project, 'weld_log_grid', {
    field: 'welders',
    names: [
      { place: 0, group: isBack ? 'Root' : 'Cap' },
      { place: 1, group: isBack ? 'Root' : 'Cap' },
      { place: 2, group: isBack ? 'Cap' : 'Root' },
      { place: 3, group: isBack ? 'Cap' : 'Root' },
    ],
  })

const headed = (page: Page, name: string): Promise<string | null> =>
  page.getByRole('columnheader', { name, exact: true }).getAttribute('aria-colindex')

interface Welder {
  readonly key: string
  readonly slot: number
}
/** Who stands in which place of the weld, as the server has it. */
async function weldersOf(page: Page, projectId: string, id: string): Promise<readonly Welder[]> {
  const { origin } = new URL(page.url())
  const response = await page.request.get(`${origin}/api/projects/${projectId}/records/weld/${id}`)
  const { data } = (await response.json()) as {
    readonly data: { readonly values: { readonly welders: { readonly items: readonly Welder[] } } }
  }
  return data.values.welders.items.map(({ key, slot }) => ({ key, slot }))
}

/** The welds with that number, as the server has them. */
async function weldsNamed(page: Page, projectId: string, no: string): Promise<readonly string[]> {
  const { origin } = new URL(page.url())
  const answer = await page.request.post(`${origin}/api/projects/${projectId}/records/weld/query`, {
    headers: { origin },
    data: { offset: 0, limit: 100, view: 'weld_log_grid', columns: ['weld_no'] },
  })
  const { data } = (await answer.json()) as {
    readonly data: {
      readonly rows: readonly { readonly id: string; readonly values: { weld_no: string } }[]
    }
  }
  return data.rows.flatMap(({ id, values }) => (values.weld_no === no ? [id] : []))
}

test('a value typed under a name the place has no more is not saved unasked', async ({
  visitor,
  installation,
}) => {
  const owner = await visitor(WIDE)
  await register(owner, person('Ada Deneme'))
  const project = await openProject(owner, { account: 'Örnek Montaj', project: 'Deneme Terminali' })
  const main = await addParty(owner, project, 'Ana Yüklenici', 'main_contractor')
  const { projectId } = project
  const made = weldLog({ projectId, companies: [{ id: main, welder: 'K-014' }], welds: 40 })
  await installation.addRecords(made)
  const id = made.records.filter(({ type }) => type === 'weld')[1]?.id ?? ''
  const [guest, other] = [person('Okan Deneme'), await visitor(WIDE)]
  await register(other, guest)
  const choice = { partyId: main, roleKeys: ['project_manager'] }
  await accept(other, await invite(owner, project, guest.email, choice))
  const { page } = other
  await page.goto(`/projects/${projectId}/m/weld_log`)
  await says(page, 1, ROOT, 'K-014')
  const inPlace = (...slots: readonly number[]): Promise<void> =>
    expect
      .poll(() => weldersOf(page, projectId, id))
      .toEqual(slots.map((slot) => ({ key: 'K-014', slot })))
  await inPlace(0)
  const at = await headed(page, ROOT)
  const firstIs = (name: string): Promise<void> =>
    expect(async () => {
      // a table that is read again begins at its first column
      await cell(page, 1, name)
      expect(await headed(page, name)).toBe(at)
    }).toPass({ timeout: 10_000 })

  await test.step('the server refuses it, the table is read again, and both names are told', async () => {
    await swap(owner, project, false)
    other.expectRefusal(UPDATE)
    await (await cell(page, 1, ROOT)).click()
    await page.keyboard.press('Delete')
    // the table is read again by itself: the first place is called so now
    await firstIs(CAP)
    await problems(page, 1).click()
    await expect(page.locator('.problem-line')).toContainText(`${ROOT} → ${CAP}`)
    await inPlace(0)
  })

  await test.step('"Sil" leaves what stands there', async () => {
    await button(page.locator('.problem-line'), 'Sil').click()
    await expect(problems(page, 1)).toHaveCount(0)
    await says(page, 1, CAP, 'K-014')
    await inPlace(0)
  })

  await test.step('"Yine de kaydet" writes it where it was typed, under the new name', async () => {
    await swap(owner, project, true)
    other.expectRefusal(UPDATE)
    // the third place, which the page still calls so
    await typeAt(page, 1, ROOT, 'K-014')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await firstIs(ROOT)
    await problems(page, 1).click()
    await expect(page.locator('.problem-line')).toContainText(`${ROOT} → ${CAP}`)
    await inPlace(0)
    await button(page.locator('.problem-line'), 'Yine de kaydet').click()
    await saved(page)
    await inPlace(0, 2)
    await says(page, 1, CAP, 'K-014')
  })

  await test.step('a new row is saved without that place, which is asked about', async () => {
    const [iso, spool] = numbersOf(0)
    await button(page, 'Yeni Weld').click()
    await expect(cellBox(page)).toBeFocused()
    for (const text of [iso, spool, 'W99', 'Ana Yüklenici']) {
      await page.keyboard.type(text)
      await page.keyboard.press('Tab')
    }
    for (const text of ['', '', 'BW', '', '4']) {
      await page.keyboard.type(text)
      await page.keyboard.press('Tab')
    }
    await page.keyboard.press('Escape')
    const found = page.waitForResponse(
      (answer) => answer.request().postData()?.includes('"resolve"') === true,
    )
    await typeAt(page, 40, ROOT, 'K-014')
    await page.keyboard.press('Tab')
    await found
    await page.keyboard.press('Escape')
    // the names change while the row is on its way
    const { hold, open } = gate()
    await page.route('**/records/weld/create', hold)
    other.expectRefusal(CREATE)
    const sent = page.waitForRequest('**/records/weld/create')
    await (await cell(page, 38, ROOT)).click()
    await sent
    await swap(owner, project, false)
    open()
    await firstIs(CAP)
    await problems(page, 1).click()
    await expect(page.locator('.problem-line')).toContainText(`${ROOT} → ${CAP}`)
    await button(page.locator('.problem-line'), 'Yine de kaydet').click()
    await saved(page)
    await expect.poll(() => weldsNamed(page, projectId, 'W99')).toHaveLength(1)
    const [newest = ''] = await weldsNamed(page, projectId, 'W99')
    await expect.poll(() => weldersOf(page, projectId, newest)).toEqual([{ key: 'K-014', slot: 0 }])
  })
})

const PHONE = { viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true }
/** Two touches of one finger are never so close: a button that has just come takes none (`useQuiet`). */
const LOOKS_MS = 750

test('on the page of a new row at a phone the place is asked about at its foot', async ({
  visitor,
  installation,
}) => {
  const owner = await visitor(WIDE)
  await register(owner, person('Ece Deneme'))
  const project = await openProject(owner, { account: 'Örnek Boru', project: 'Deneme Tesisi' })
  const main = await addParty(owner, project, 'Ana Yüklenici', 'main_contractor')
  const { projectId } = project
  const companies = [{ id: main, welder: 'K-014' }]
  await installation.addRecords(weldLog({ projectId, companies, welds: 30 }))
  const [guest, phone] = [person('Can Deneme'), await visitor(PHONE)]
  await register(phone, guest)
  const choice = { partyId: main, roleKeys: ['project_manager'] }
  await accept(phone, await invite(owner, project, guest.email, choice))
  const { page } = phone
  await page.goto(`/projects/${projectId}/m/weld_log`)

  const rowPage = page.locator('dialog:has(> .filter-panel-body .row-page)')
  const sheet = page.locator('dialog.edit-sheet')
  const field = (name: string): Locator =>
    page
      .locator('[data-field]')
      .filter({ has: page.locator('.row-field-name').getByText(name, { exact: true }) })
  const look = (): Promise<void> => page.waitForTimeout(LOOKS_MS)
  const fill = async (name: string, text: string): Promise<void> => {
    await field(name).locator('.row-field-line').tap()
    await expect(cellBox(page)).toBeFocused()
    await cellBox(page).fill(text)
    await button(sheet, 'Tamam').tap()
    await expect(sheet).toHaveCount(0)
  }
  await button(page, 'Yeni Weld').tap()
  await expect(rowPage).toBeVisible()
  await look()
  const [iso, spool] = numbersOf(0)
  for (const [name, text] of [
    ...[['Isometric', iso] as const, ['Spool', spool] as const, ['Weld no', 'W50'] as const],
    ...[['Firma', 'Ana Yüklenici'] as const, ['Weld type', 'BW'] as const],
    ...[['Shop / field', 'Shop'] as const, ['Diameter', '6'] as const],
  ])
    await fill(name, text)
  await rowPage.locator('.row-page-more').tap()
  await fill(ROOT, 'K-014')
  await expect(field(ROOT)).toContainText('K-014')
  await swap(owner, project, false)
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  // the table is read again under the page, which stays with what was typed: nothing goes without "Kaydet" (decision 184)
  await expect(field(CAP)).toContainText('K-014')
  await expect(rowPage).toBeVisible()
  await expect(field('Weld no')).toContainText('W50')
  expect(await weldsNamed(page, projectId, 'W50')).toEqual([])
  await look()
  // it is asked at the foot, by its name, whether "Öteki alanlar" is open or not
  await expect(rowPage).toContainText(`${CAP}: Bu yerin adı değişti: ${ROOT} → ${CAP}.`)
  // left like that, the row waits in the table, and the page asks the same when they are back
  await button(rowPage, 'Kapat').tap()
  await look()
  await button(page.locator('dialog.row-question'), 'Tabloda dursun').tap()
  await expect(rowPage).toHaveCount(0)
  await expect(page.locator('.write-problems')).toHaveText('1 satır kaydedilmedi')
  const row = page.locator('.grid-row.is-new [data-column="0"]').last()
  await page.locator('.grid-scroller').evaluate((one) => {
    one.scrollTop = one.scrollHeight
  })
  await expect(row).toContainText(`Bekliyor: ${CAP}`)
  await row.tap()
  await look()
  await expect(rowPage).toContainText(`${CAP}: Bu yerin adı değişti: ${ROOT} → ${CAP}.`)
  await rowPage.locator('.row-page-more').tap()
  await field(CAP).scrollIntoViewIfNeeded()
  await expect(field(CAP)).toContainText('K-014')
  await look()
  expect(await overflowOf(page)).toEqual([])
  const mine = button(rowPage, 'Yine de kaydet')
  expect((await mine.boundingBox())?.height).toBeGreaterThanOrEqual(44)

  // unanswered it is not saved, though they press the button of the page
  await button(rowPage, 'Kaydet').tap()
  await look()
  await expect(rowPage).toBeVisible()
  expect(await weldsNamed(page, projectId, 'W50')).toEqual([])
  await mine.tap()
  await expect(mine).toHaveCount(0)
  await look()
  await button(rowPage, 'Kaydet').tap()
  await expect(rowPage).toHaveCount(0)
  await expect.poll(() => weldsNamed(page, projectId, 'W50')).toHaveLength(1)
  const [id = ''] = await weldsNamed(page, projectId, 'W50')
  await expect.poll(() => weldersOf(page, projectId, id)).toEqual([{ key: 'K-014', slot: 0 }])
})
