import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import type { Installation } from '../src/installation.ts'
import { lowTargetsOf, overflowOf } from '../src/layout.ts'
import { person, type Person } from '../src/people.ts'
import {
  accept,
  addParty,
  addRecord,
  changeRecord,
  invite,
  openProject,
  register,
  type Project,
} from '../src/requests.ts'
import { button, expectPage, signIn } from '../src/screens.ts'
import type { Visitor } from '../src/visitor.ts'
import { cell, cellBox, says, status, table } from '../src/weld-cells.ts'
import { weldLog } from '../src/weld-log.ts'

// Deleting a row of a table (decision 0023, NK-3 §1, §2, §5 and §6): the menu of the row, what is asked, what the server
// refuses, and bringing it back; of welds, of rules and of a drawing with welds on it.

test.use({ installationName: 'row-deleting' })

const WIDE = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
const WIDTHS = [390, 768, 1024, 1440] as const
const RT = 'RT (Radiography), NDT oranı'
const DELETE = /\/records\/[^/]+\/[^/]+\/delete$/

interface Site {
  readonly project: Project
  /** Who may delete, and puts the rules to the welds. */
  readonly engineer: Visitor
  readonly guest: Person
  readonly welds: readonly string[]
  readonly deletions: readonly string[]
  readonly at: (section: string) => string
}
async function site(
  visitor: (options?: object) => Promise<Visitor>,
  installation: Installation,
  names: readonly [owner: string, engineer: string],
  role = 'qc_engineer',
): Promise<Site> {
  const [owner, engineer] = [await visitor(WIDE), await visitor(WIDE)]
  await register(owner, person(names[0]))
  const project = await openProject(owner, { account: 'Örnek Montaj', project: 'Deneme Sahası' })
  const company = await addParty(owner, project, 'Ana Yüklenici', 'main_contractor')
  const guest = person(names[1])
  await register(engineer, guest)
  const choice = { partyId: company, roleKeys: [role] }
  await accept(engineer, await invite(owner, project, guest.email, choice))
  const made = weldLog({
    projectId: project.projectId,
    companies: [{ id: company, welder: 'K-014' }],
    welds: 12,
  })
  // none of them has a rate yet: the rules give it
  await installation.addRecords({
    ...made,
    records: made.records.map((one) =>
      one.type === 'weld' ? { ...one, data: { ...one.data, ndt: undefined } } : one,
    ),
  })
  const deletions: string[] = []
  engineer.page.on('request', (request) => {
    if (DELETE.test(new URL(request.url()).pathname)) deletions.push(request.url())
  })
  return {
    ...{ project, engineer, guest, deletions },
    welds: made.records.filter(({ type }) => type === 'weld').map(({ id }) => id),
    at: (section) => `/projects/${project.projectId}/m/${section}`,
  }
}

const menu = (page: Page): Locator => page.getByRole('menu')
const act = (page: Page, name: string): Locator =>
  menu(page).getByRole('menuitem', { name, exact: true })
const asked = (page: Page, name: string): Locator =>
  page.getByRole('dialog', { name: `${name} silinsin mi?`, exact: true })
const refused = (page: Page, name: string): Locator =>
  page.getByRole('dialog', { name: `${name} silinmedi`, exact: true })
const rowOf = (page: Page, row: number, grid = table(page)): Locator =>
  grid.locator(`.grid-body > [data-row="${String(row)}"]`)
const rules = (page: Page): Locator => page.getByRole('grid', { name: 'NDT rules', exact: true })
const strip = (page: Page): Locator => page.locator('.standing')

/** At every width nothing reaches over the edge (K16). */
async function fits(page: Page): Promise<void> {
  const { height } = WIDE.viewport
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height })
    // The page hears of its new width a moment after it has it: what it settles at is asked, and soon.
    await expect
      .poll(() => overflowOf(page), { message: `at ${String(width)}`, timeout: 2_000 })
      .toEqual([])
  }
  await page.setViewportSize(WIDE.viewport)
}
async function deleteRow(page: Page, at: Locator, name: string): Promise<void> {
  await at.click({ button: 'right' })
  await act(page, 'Sil').click()
  await button(asked(page, name), 'Kaydı sil').click()
}

test('a weld is deleted from its row and brought back', async ({ visitor, installation }) => {
  const { engineer, deletions, at, project, welds } = await site(visitor, installation, [
    'Ayşe Örnek',
    'Can Deneme',
  ])
  const { page } = engineer
  await page.goto(at('weld_log'))
  await expectPage(page, 'Weld log')
  const third = 'ISO-01001 / SP-01 / W03'

  await test.step('the menu is of the row that was pressed, with either way to it', async () => {
    await (await cell(page, 0, 'Diameter')).click()
    await (await cell(page, 2, 'Diameter')).click({ button: 'right' })
    await expect(menu(page)).toHaveCount(1)
    await expect(menu(page)).toContainText(third)
    await expect(act(page, 'Kartı aç')).toBeFocused()
    await expect(act(page, 'Değiştir')).toHaveCount(1)
    // a letter goes into no cell
    await page.keyboard.type('77')
    await expect(cellBox(page)).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await expect(await cell(page, 2, 'Diameter')).toBeFocused()
    for (const key of ['Shift+F10', 'ContextMenu']) {
      await page.keyboard.press(key)
      await expect(menu(page)).toHaveCount(1)
      await expect(menu(page)).toContainText(third)
      await page.keyboard.press('Escape')
      await expect(await cell(page, 2, 'Diameter')).toBeFocused()
    }
    // a press on another row is in that one
    await (await cell(page, 2, 'Diameter')).click({ button: 'right' })
    await rowOf(page, 0).locator('[data-column="2"]').click()
    await expect(menu(page)).toHaveCount(0)
    await expect(rowOf(page, 0).locator('[data-column="2"]')).toBeFocused()
  })

  await test.step('it is asked first, and a press meant for the menu does not answer it', async () => {
    await (await cell(page, 2, 'Diameter')).click({ button: 'right' })
    await act(page, 'Sil').click()
    const question = asked(page, third)
    await expect(question).toContainText('Yalnız bir hücresi yanlışsa silmeyin')
    await expect(button(question, 'Vazgeç')).toBeFocused()
    // faster than anybody reads, and again and again
    const box = await button(question, 'Kaydı sil').boundingBox()
    if (box === null) throw new Error('no button')
    for (let press = 0; press < 4; press += 1)
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { delay: 200 })
    await expect(question).toBeVisible()
    expect(deletions).toEqual([])
    await page.keyboard.press('Escape')
    await expect(question).toBeHidden()
    await expect(await cell(page, 2, 'Diameter')).toBeFocused()
    await expect(rowOf(page, 2)).not.toHaveClass(/is-deleted/)
  })

  await test.step('deleted: pale in its place, said once, and nothing is typed into it', async () => {
    await deleteRow(page, await cell(page, 2, 'Diameter'), third)
    await expect(status(page)).toContainText('W03 silindi.')
    expect(deletions).toHaveLength(1)
    await expect(rowOf(page, 2)).toHaveClass(/is-deleted/)
    await expect(await cell(page, 2, 'Diameter')).toBeFocused()
    await page.keyboard.type('9')
    await expect(cellBox(page)).toHaveCount(0)
    await expect(status(page)).toContainText('Bu kayıt silindi.')
    await expect(button(page, 'Satır işlemleri')).toHaveCount(0)
    await (await cell(page, 2, 'Diameter')).click({ button: 'right' })
    await expect(menu(page)).toHaveCount(0)
  })

  await test.step('"Geri al" brings it back unasked, "Yinele" asks before it deletes it again', async () => {
    await button(page, 'Geri al, Ctrl+Z').click()
    await expect(status(page)).toContainText('Geri alındı. W03 satırı geri geldi.')
    await expect(rowOf(page, 2)).not.toHaveClass(/is-deleted/)
    await page.keyboard.press('Control+y')
    const again = asked(page, 'ISO-01001 / SP-01 / W03')
    await expect(again).toContainText('Geri aldığınız silmeyi yineliyorsunuz.')
    await button(again, 'Vazgeç').click()
    await expect(rowOf(page, 2)).not.toHaveClass(/is-deleted/)
    await says(page, 2, 'Diameter', '6 in')
  })

  await test.step('somebody else has changed it: what, and it is not deleted by that press', async () => {
    await (await cell(page, 1, 'Diameter')).click({ button: 'right' })
    await act(page, 'Sil').click()
    const question = asked(page, 'ISO-01001 / SP-01 / W02')
    await changeRecord(engineer, project, ['weld', welds[1] ?? ''], { size_inch: 10 })
    engineer.expectRefusal('409 POST /api/projects/:id/records/weld/:id/delete')
    await button(question, 'Kaydı sil').click()
    await expect(question).toContainText('ISO-01001 / SP-01 / W02 siz bakarken değişti.')
    await expect(question).toContainText('Diameter: 4 in → 10 in')
    await fits(page)
    await button(question, 'Vazgeç').click()
    await says(page, 1, 'Diameter', '10 in')
    await expect(rowOf(page, 1)).not.toHaveClass(/is-deleted/)
  })
})

test('a rule is deleted: the welds keep its rate until the rules are put to them', async ({
  visitor,
  installation,
}) => {
  const { engineer, at, project } = await site(visitor, installation, ['Ece Örnek', 'Efe Deneme'])
  const { page } = engineer
  await page.goto(at('ndt/ndt_rules_grid'))
  await expect(rules(page)).toBeVisible()
  await addRecord(engineer, project, 'ndt_rule', {
    weld_types: ['bw'],
    rates: { rt: { percent: 10 } },
  })
  await addRecord(engineer, project, 'ndt_rule', {
    ...{ weld_types: ['bw'], size_min: 6, vt_rate: 100 },
    rates: { rt: { percent: 20 } },
  })
  await page.reload()
  const second = rowOf(page, 1, rules(page))
  await expect(strip(page)).toContainText('12 kayıt değişecek (Weld).')

  await test.step('just put to the welds, it is not said that none has a value of it', async () => {
    await button(strip(page), 'Uygula').click()
    await expect(strip(page)).toContainText('12 kayıt değişti.')
    await second.locator('[data-column="1"]').click({ button: 'right' })
    await act(page, 'Sil').click()
    const question = asked(page, 'NDT-002')
    await expect(question).toContainText('Bu satırdan değer almış kayıtlar olabilir.')
    await expect(question).toContainText('BW kaynaklarında, 6 inç ve üstünde: VT %100, RT %20')
    await page.keyboard.press('Escape')
  })

  await test.step('counted, it is told how many; deleted, no weld has changed and the strip counts', async () => {
    await page.reload()
    // the count has ended when nothing is said of it any more
    await expect(strip(page)).toHaveText('')
    await deleteRow(page, second.locator('[data-column="1"]'), 'NDT-002')
    await expect(status(page)).toContainText('NDT-002 silindi.')
    await expect(strip(page)).toContainText('6 kayıt değişecek (Weld).')
    await expect(second).toHaveClass(/is-deleted/)
    await fits(page)
  })

  await test.step('back, it has its number and the strip has nothing to say', async () => {
    await button(page, 'Geri al, Ctrl+Z').click()
    await expect(second).not.toHaveClass(/is-deleted/)
    await expect(second).toContainText('NDT-002')
    await expect(strip(page)).toHaveText('')
  })

  await test.step('deleted once more and applied, the welds have the rate of the rule that is left', async () => {
    await second.locator('[data-column="1"]').click({ button: 'right' })
    await act(page, 'Sil').click()
    const question = asked(page, 'NDT-002')
    await expect(question).toContainText('6 kaydın değeri bu satırdan geliyor (Weld).')
    await fits(page)
    await button(question, 'Kaydı sil').click()
    await expect(strip(page)).toContainText('6 kayıt değişecek (Weld).')
    await button(strip(page), 'Uygula').click()
    await expect(strip(page)).toContainText('6 kayıt değişti.')
    await page.goto(at('weld_log'))
    await cell(page, 0, 'VT oranı')
    await says(page, 2, RT, '%10')
  })
})

test('a drawing with welds on it is not deleted, and it says why; also on a phone', async ({
  visitor,
  installation,
}) => {
  const { engineer, guest, at, deletions } = await site(
    visitor,
    installation,
    ['Ela Örnek', 'Ege Deneme'],
    'project_manager',
  )
  const { page } = engineer
  const drawings = page.getByRole('grid', { name: 'Isometrics', exact: true })
  const first = rowOf(page, 0, drawings)

  await test.step('which records keep it, with nothing to press but "Kapat"', async () => {
    await page.goto(at('isometrics'))
    await expect(first).toContainText('ISO-01001')
    engineer.expectRefusal('409 POST /api/projects/:id/records/isometric/:id/delete')
    await deleteRow(page, first.locator('[data-column="1"]'), 'ISO-01001')
    const why = refused(page, 'ISO-01001')
    await expect(why).toContainText('Ona bağlı kayıtlar var.')
    await expect(why).toContainText('Spool: SP-01, SP-02.')
    await expect(why).toContainText('Weld: W01, W02, W03, W04, W05 ve başkaları.')
    await expect(why.getByRole('button')).toHaveText(['Kapat'])
    await fits(page)
    await button(why, 'Kapat').click()
    await expect(why).toBeHidden()
    await expect(first).not.toHaveClass(/is-deleted/)
    expect(deletions).toHaveLength(1)
  })

  await test.step('on a phone the way is the button under the table', async () => {
    const phone = await visitor(PHONE)
    const { page } = phone
    await page.goto('/')
    await signIn(page, guest)
    await expectPage(page, 'Projelerim')
    await page.goto(at('weld_log'))
    await rowOf(page, 1).locator('[data-column]').nth(1).tap()
    await expect(button(page, 'Satır işlemleri')).toBeInViewport()
    await button(page, 'Satır işlemleri').tap()
    await expect(menu(page)).toBeInViewport({ ratio: 1 })
    const [menuBox, buttonBox] = [
      await menu(page).boundingBox(),
      await button(page, 'Satır işlemleri').boundingBox(),
    ]
    expect((menuBox?.y ?? 0) + (menuBox?.height ?? 0)).toBeLessThanOrEqual(
      Math.ceil(buttonBox?.y ?? 0),
    )
    const low = await lowTargetsOf(page)
    expect(low.filter((one) => /Sil|Geçmiş|Satır/.test(one))).toEqual([])
    expect(await overflowOf(page)).toEqual([])
    await act(page, 'Sil').tap()
    const question = asked(page, 'ISO-01001 / SP-01 / W02')
    await expect(question).toBeInViewport({ ratio: 1 })
    expect(await overflowOf(page)).toEqual([])
    // there is no Escape on a phone: the first tap leaves, also at once; `tap` of a button would wait until it is open
    const no = await button(question, 'Vazgeç').boundingBox()
    if (no === null) throw new Error('no button')
    await page.touchscreen.tap(no.x + no.width / 2, no.y + no.height / 2)
    await expect(question).toBeHidden({ timeout: 500 })
    await button(page, 'Satır işlemleri').tap()
    await act(page, 'Sil').tap()
    await button(question, 'Kaydı sil').tap()
    await expect(status(page)).toContainText('W02 silindi.')
    await expect(button(page, 'Geri al, Ctrl+Z')).toBeInViewport()
    expect(await overflowOf(page)).toEqual([])
    await button(page, 'Geri al, Ctrl+Z').tap()
    await expect(status(page)).toContainText('W02 satırı geri geldi.')
  })
})

test('an answer that comes late, or never: which it was, and what "Geri al" does then', async ({
  visitor,
  installation,
}) => {
  test.setTimeout(90_000)
  const { engineer, at } = await site(visitor, installation, ['Eda Örnek', 'Can Uydurma'])
  const { page } = engineer
  engineer.mayBeOffline()
  const weld = (no: string): Locator =>
    table(page).locator('.grid-body > [data-row]').filter({ hasText: no })
  const place = (no: string): Locator => weld(no).locator('[data-column="2"]')
  const nameOf = (no: string): string => `ISO-01001 / SP-01 / ${no}`
  const link = (name: string): Locator => page.getByRole('link', { name, exact: true }).first()
  /** The server does it, and the page is never told. */
  const lose = (times = Infinity): Promise<unknown> => {
    let left = times
    return page.route('**/delete', async (route) => {
      if (left === 0) return route.fallback()
      left -= 1
      await route.fetch()
      return route.abort()
    })
  }
  /** On its way until what this gives is called. */
  const hold = async (): Promise<() => void> => {
    let go = (): void => undefined
    const isGone = new Promise<void>((resolve) => (go = resolve))
    await page.route('**/delete', async (route) => {
      await isGone
      await route.continue()
    })
    return go
  }
  await page.goto(at('isometrics'))
  await link('Weld log').click()
  await expect(weld('W03')).toBeVisible()

  await test.step('Escape again and again does not take the window away while it is on its way', async () => {
    const go = await hold()
    await deleteRow(page, place('W03'), nameOf('W03'))
    await expect(button(asked(page, nameOf('W03')), 'Siliniyor')).toBeVisible()
    // Chrome closes a window itself with the third
    for (let press = 0; press < 6; press += 1) await page.keyboard.press('Escape')
    await expect(asked(page, nameOf('W03'))).toBeVisible()
    go()
    await expect(asked(page, nameOf('W03'))).toBeHidden()
    await expect(status(page)).toContainText('W03 silindi.')
    await place('W04').click({ button: 'right' })
    await act(page, 'Sil').click()
    await expect(asked(page, nameOf('W04'))).toBeVisible()
    await button(asked(page, nameOf('W04')), 'Vazgeç').click()
    await page.unroute('**/delete')
  })

  await test.step('no answer, twice: the record is looked for, and it says that it was deleted', async () => {
    await lose(2)
    engineer.expectRefusal('404 GET /api/projects/:id/records/weld/:id')
    await deleteRow(page, place('W05'), nameOf('W05'))
    await expect(status(page)).toContainText('W05 silindi.')
    await expect(weld('W05')).toHaveClass(/is-deleted/)
    await page.unroute('**/delete')
  })

  await test.step('nor can that be read: the table shows what the server has, and can be read again', async () => {
    await lose()
    const record = /\/records\/weld\/[0-9a-f-]{36}$/
    await page.route(record, (route) => route.abort())
    await deleteRow(page, place('W06'), 'ISO-01001 / SP-02 / W06')
    const lost = page.getByRole('dialog', { name: 'Silinip silinmediği bilinmiyor' })
    await button(lost, 'Kapat').click()
    await expect(status(page)).toContainText(
      'W06 kaydının silinip silinmediği bilinmiyor, tabloya bakın.',
    )
    await expect(weld('W06')).toHaveCount(0)
    await expect(button(page, 'Yenile')).toBeVisible()
    await fits(page)
    await page.unroute(record)
    await page.unroute('**/delete')
  })

  await test.step('they go to another page meanwhile: "Geri al" leaves what was written before', async () => {
    await (await cell(page, 0, 'Diameter')).click()
    await page.keyboard.type('10')
    await page.keyboard.press('Enter')
    await expect(status(page)).toContainText('Kaydedildi')
    await page.keyboard.press('Escape')
    const go = await hold()
    await deleteRow(page, place('W04'), nameOf('W04'))
    await expect(button(asked(page, nameOf('W04')), 'Siliniyor')).toBeVisible()
    await page.goBack()
    await expectPage(page, 'Isometrics')
    await link('Weld log').click()
    // however often: it is on its way, and nothing older is undone instead
    for (let press = 0; press < 3; press += 1) {
      await expect(status(page)).toContainText('W04 siliniyor…')
      await button(page, 'Geri al, Ctrl+Z').click()
    }
    await expect(status(page)).toContainText('W04 siliniyor…')
    await says(page, 0, 'Diameter', '10 in')
    // and the answer that comes after all is told, and can be undone
    go()
    await expect(status(page)).toContainText('W04 silindi.')
    await button(page, 'Geri al, Ctrl+Z').click()
    await expect(status(page)).toContainText('W04 satırı geri geldi.')
    await says(page, 0, 'Diameter', '10 in')
  })
})

test('whoever may not delete is offered nothing of it', async ({ visitor, installation }) => {
  const names = ['Eda Örnek', 'Ela Deneme'] as const
  const { engineer, at } = await site(visitor, installation, names, 'qc_inspector')
  const { page } = engineer
  await page.goto(at('weld_log'))
  await (await cell(page, 1, 'Diameter')).click({ button: 'right' })
  await expect(menu(page).getByRole('menuitem')).toHaveText(['Kartı aç', 'Değiştir', 'Geçmiş'])
  await act(page, 'Geçmiş').click()
  await expect(page.getByRole('complementary', { name: /W02$/ })).toContainText(
    'Burada gösterilecek bir değişiklik yok.',
  )
})
