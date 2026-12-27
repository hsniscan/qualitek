import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { person } from '../src/people.ts'
import { accept, addParty, invite, openProject, register } from '../src/requests.ts'
import { alert, button, expectPage, signIn } from '../src/screens.ts'
import { weldLog } from '../src/weld-log.ts'

// "Sütunlar" (decision 0021, 6-2): somebody arranges the weld log on their own screen, finds it so on
// another computer, and nobody else's screen changes.

test.use({ installationName: 'table-columns' })

const table = (page: Page): Locator => page.getByRole('grid', { name: 'Weld log', exact: true })
const panel = (page: Page): Locator => page.getByRole('dialog', { name: 'Sütunlar', exact: true })
const box = (page: Page, name: string): Locator =>
  panel(page).getByRole('checkbox', { name, exact: true })
const move = (page: Page, name: string, way: 'yukarı' | 'aşağı'): Locator =>
  panel(page).getByRole('button', { name: `${name}: ${way} taşı`, exact: true })
/** The first columns behind the frozen ones, in the order they are drawn. */
const firstColumns = (page: Page, n: number): Promise<readonly (string | null)[]> =>
  table(page)
    .getByRole('columnheader')
    .evaluateAll((all) =>
      all
        .toSorted((a, b) => Number(a.ariaColIndex) - Number(b.ariaColIndex))
        .map((one) => one.getAttribute('aria-label')),
    )
    .then((names) => names.slice(3, 3 + n))
const columnCount = (page: Page): Locator => page.locator('.grid-aside')
/** Asked again until the row is there to stay: a row on its way makes way for its record. */
const expectRowHeight = (page: Page, height: number): Promise<void> =>
  expect
    .poll(async () => (await table(page).locator('[data-row="1"]').boundingBox())?.height)
    .toBe(height)
const saved = (page: Page): Promise<unknown> =>
  page.waitForResponse((one) => one.url().endsWith('/weld_log_grid/arrangement') && one.ok())

test('the columns somebody hides and moves are theirs, on every computer, and nobody else’s', async ({
  visitor,
  installation,
}) => {
  const size = { viewport: { width: 1440, height: 900 } }
  const [owner, elsewhere, guest] = [await visitor(size), await visitor(size), await visitor(size)]
  const [ada, can] = [person('Ada Örnek'), person('Can Deneme')]
  await register(owner, ada)
  await register(guest, can)
  const project = await openProject(owner, { account: 'Örnek Montaj', project: 'Deneme Sahası' })
  const company = await addParty(owner, project, 'Taşeron Bir', 'subcontractor')
  const choice = { partyId: company, roleKeys: ['subcon_quality'] }
  await accept(guest, await invite(owner, project, can.email, choice))
  const companies = [{ id: company, welder: 'K-014' }]
  await installation.addRecords(weldLog({ projectId: project.projectId, companies, welds: 230 }))
  const path = `/projects/${project.projectId}/m/weld_log`
  const { page } = owner
  await page.goto(path)
  await expectPage(page, 'Weld log')
  await expect(page.getByText('230 kayıt')).toBeVisible()
  const asDefined = await firstColumns(page, 4)
  const before = await columnCount(page).innerText()

  await test.step('a group and a column are hidden at once, and it says how many', async () => {
    await button(page, 'Sütunlar').click()
    await expect(panel(page)).toContainText('Her zaman solda duranlar:')
    const kept = saved(page)
    await box(page, 'PMI (Positive material identification)').uncheck()
    await kept
    await expect(columnCount(page)).toContainText('2 sütun gizli')
    await box(page, 'Shop / field').uncheck()
    await expect(columnCount(page)).toContainText('3 sütun gizli')
  })

  await test.step('a press on a name leads to the column, and arranges nothing', async () => {
    const hidden = panel(page).getByRole('button', { name: 'Shop / field: sütuna git' })
    await expect(hidden).toHaveCount(0)
    await button(panel(page), 'Weld type: sütuna git').click()
    await expect(panel(page)).toHaveCount(0)
    const aim = page.getByRole('columnheader', { name: 'Weld type', exact: true })
    const at = await aim.getAttribute('aria-colindex')
    await expect(table(page).locator(':focus')).toHaveAttribute('aria-colindex', at ?? '')
    await expect(columnCount(page)).toContainText('3 sütun gizli')

    // On a small screen the panel lies over the table, and gives the focus back to it as well.
    await page.setViewportSize({ width: 390, height: 844 })
    await page.keyboard.press('Control+g')
    await expect(page.getByRole('textbox', { name: 'Sütun ara' })).toBeFocused()
    await page.keyboard.type('diameter')
    await page.keyboard.press('Enter')
    await expect(panel(page)).toHaveCount(0)
    await expect(table(page).locator(':focus')).toBeInViewport()
    await page.setViewportSize({ width: 1440, height: 900 })
    await button(page, 'Sütunlar').click()
  })

  await test.step('with the keyboard a column goes to the front, and the focus goes with it', async () => {
    const up = move(page, 'Weld type', 'yukarı')
    await up.focus()
    await page.keyboard.press('Enter')
    await expect(up).toBeFocused()
    await expect(panel(page).getByRole('status')).toContainText('Weld type:')
    while ((await up.getAttribute('aria-disabled')) !== 'true') {
      await page.keyboard.press('Enter')
      await expect(up).toBeFocused()
    }
    await expect(up).toBeInViewport()
    await expect.poll(async () => (await firstColumns(page, 1))[0]).toBe('Weld type')
  })

  await test.step('low rows', async () => {
    await expectRowHeight(page, 40)
    const kept = saved(page)
    await panel(page).getByRole('checkbox', { name: 'Sık satır' }).check()
    await kept
    await expectRowHeight(page, 32)
    await page.keyboard.press('Escape')
    await expect(button(page, 'Sütunlar')).toBeFocused()
  })

  const arranged = await firstColumns(page, 4)
  const expectArranged = async (one: Page): Promise<void> => {
    await expect(columnCount(one)).toContainText('3 sütun gizli')
    expect(await firstColumns(one, 4)).toEqual(arranged)
    await expectRowHeight(one, 32)
  }
  await test.step('a reload and another computer have the same', async () => {
    expect(arranged).not.toEqual(asDefined)
    await page.reload()
    await expect(page.getByText('230 kayıt')).toBeVisible()
    await expectArranged(page)
    const { page: other } = elsewhere
    await other.goto(path)
    await signIn(other, ada)
    await expectPage(other, 'Weld log')
    await expect(other.getByText('230 kayıt')).toBeVisible()
    await expectArranged(other)
  })

  await test.step('the other person has the table as it was', async () => {
    const { page: theirs } = guest
    await theirs.goto(path)
    await expect(theirs.getByText('230 kayıt')).toBeVisible()
    expect(await firstColumns(theirs, 4)).toEqual(asDefined)
    await expect(columnCount(theirs)).toHaveText(before)
    await expectRowHeight(theirs, 40)
  })

  await test.step('what cannot be kept is said, and stays on the screen', async () => {
    owner.expectRefusal('429 POST /api/projects/:id/views/weld_log_grid/arrangement')
    const refused = { success: false, data: null, error: { code: 'rate_limited' } }
    const address = '**/weld_log_grid/arrangement'
    await page.route(address, (route) => route.fulfill({ status: 429, json: refused }))
    await button(page, 'Sütunlar').click()
    await box(page, 'Diameter').uncheck()
    await page.keyboard.press('Escape')
    const said = alert(page, 'Sütun düzeniniz kaydedilemedi.')
    await expect(said).toBeVisible()
    await expect(columnCount(page)).toContainText('4 sütun gizli')
    await expect(page.getByText('230 kayıt')).toBeVisible()
    await page.unroute(address)
    const kept = saved(page)
    await button(page, 'Yeniden dene').click()
    await kept
    await expect(said).toHaveCount(0)
    await expect(button(page, 'Sütunlar')).toBeFocused()
  })

  await test.step('a row stays in sight all the way down the list', async () => {
    await button(page, 'Sütunlar').click()
    const first = panel(page)
      .getByRole('button', { name: /: aşağı taşı$/ })
      .first()
    const name = (await first.getAttribute('aria-label'))?.replace(': aşağı taşı', '') ?? ''
    const down = move(page, name, 'aşağı')
    await down.focus()
    while ((await down.getAttribute('aria-disabled')) !== 'true') {
      await page.keyboard.press('Enter')
      await expect(down).toBeFocused()
    }
    await expect(down).toBeInViewport()
    await page.keyboard.press('Escape')
  })

  await test.step('in a low window the whole box is in sight', async () => {
    for (const size of [
      { width: 700, height: 420 },
      { width: 1280, height: 420 },
      { width: 700, height: 600 },
    ]) {
      await page.setViewportSize(size)
      await button(page, 'Sütunlar').click()
      await expect(panel(page)).toBeInViewport({ ratio: 1 })
      await expect(button(panel(page), 'Ortak düzene dön')).toBeInViewport({ ratio: 1 })
      await page.keyboard.press('Escape')
    }
    await page.setViewportSize({ width: 1440, height: 900 })
  })

  await test.step('back to the arrangement for everybody', async () => {
    await button(page, 'Sütunlar').click()
    const kept = saved(page)
    await button(panel(page), 'Ortak düzene dön').click()
    await kept
    expect(await firstColumns(page, 4)).toEqual(asDefined)
    await page.reload()
    // All of them are shown again. Which are in sight is not asked: the table opens where it was left.
    await expect(columnCount(page)).toContainText(/\d+ sütun$/)
    await expect(columnCount(page)).toContainText(before.match(/\d+ sütun$/)?.[0] ?? 'no count')
    await expect(columnCount(page)).not.toContainText('gizli')
    await expectRowHeight(page, 40)
  })
})
