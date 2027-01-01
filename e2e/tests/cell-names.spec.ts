import type { Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import type { Installation } from '../src/installation.ts'
import { lowTargetsOf, overflowOf } from '../src/layout.ts'
import { person } from '../src/people.ts'
import { addParty, addRecord, changeRecord, openProject, register } from '../src/requests.ts'
import { button } from '../src/screens.ts'
import type { Visitor } from '../src/visitor.ts'
import { cell, cellBox, problems, saved, says, status, table, typeAt } from '../src/weld-cells.ts'
import { weldLog } from '../src/weld-log.ts'

// Cells of the weld log that name a record: the drawing, the spool, the WPS and the welders (decision 0024,
// section 3). A made-up weld log, the real server and Chrome.

test.use({ installationName: 'cell-names' })

const WIDE = { viewport: { width: 1440, height: 900 } }
const PHONE = {
  ...{ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
  deviceScaleFactor: 2,
}
const UPDATE = 'POST /api/projects/:id/records/weld/:id/update'

interface Site {
  readonly owner: Visitor
  readonly page: Page
  readonly address: string
  readonly projectId: string
  /** The WPS of the subcontractor, and a company that has none. */
  readonly wps: string
  readonly other: string
  readonly third: string
}
/** Forty welds on four drawings, two welders, and a WPS of the same number of each of two companies. */
async function site(
  visitor: (options?: object) => Promise<Visitor>,
  installation: Installation,
  name: string,
  options: object = WIDE,
): Promise<Site> {
  const owner = await visitor(options)
  await register(owner, person(name))
  const names = { account: 'Örnek Montaj', project: 'Deneme Terminali' }
  const project = await openProject(owner, names)
  const main = await addParty(owner, project, 'Ana Yüklenici', 'main_contractor')
  const other = await addParty(owner, project, 'Taşeron A', 'subcontractor')
  const { projectId } = project
  const companies = [
    { id: main, welder: 'K-014' },
    { id: other, welder: 'K-015' },
  ]
  await installation.addRecords(weldLog({ projectId, companies, welds: 40 }))
  const third = await addParty(owner, project, 'Taşeron B', 'subcontractor')
  const values = { wps_no: 'WPS-01', process: ['gtaw'], status: 'approved' }
  await addRecord(owner, project, 'wps', { ...values, owner: main })
  const wps = await addRecord(owner, project, 'wps', { ...values, owner: other })
  const { page } = owner
  const address = `/projects/${projectId}/m/weld_log`
  await page.goto(address)
  await expect(table(page).locator('[data-row="0"]').last()).toContainText('W01')
  return { owner, page, address, projectId, wps, other, third }
}
const options = (page: Page): ReturnType<Page['locator']> => page.locator('.cell-list li')
const line = (page: Page, text: string): ReturnType<Page['locator']> =>
  page.locator('.problem-line').filter({ hasText: text })
/** Welders by their numbers, as the list of the cell has them. */
async function optionIds(page: Page, projectId: string, search: string): Promise<string[]> {
  const { origin } = new URL(page.url())
  const response = await page.request.post(
    `${origin}/api/projects/${projectId}/records/weld/options`,
    { headers: { origin }, data: { for: 'write', field: 'welders[1]', search } },
  )
  const { data } = (await response.json()) as {
    readonly data: { readonly options: readonly { readonly id: string }[] }
  }
  return data.options.map(({ id }) => id)
}
/**
 * On to the cell below, and out of its box. Not in the last row: there Enter stays in the cell, and Escape lets go of
 * what the server has refused or asks about by then.
 */
const leaveBox = async (page: Page): Promise<void> => {
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
}

test('numbers are typed and looked up; what does not fit is asked or said, and nothing is guessed', async ({
  visitor,
  installation,
}) => {
  const { owner, page } = await site(visitor, installation, 'Ada Deneme')

  await test.step('another drawing: the spool of the old one is emptied when they say so', async () => {
    owner.expectRefusal(`400 ${UPDATE}`)
    await typeAt(page, 1, 'Isometric', 'iso-01002')
    await page.keyboard.press('Tab')
    // Nobody waits for the first: the spool is looked for on the new drawing once that is there.
    await expect(cellBox(page)).toHaveAttribute('aria-label', 'Spool')
    await page.keyboard.type('SP-02')
    await leaveBox(page)
    await problems(page, 1).click()
    await expect(line(page, 'iso-01002')).toContainText(
      'Spool: SP-01, yazdığınız Isometric altında değil. Spool boşaltılsın mı?',
    )
    await expect(await cell(page, 1, 'Spool')).toHaveClass(/is-waiting/)
    await expect(status(page)).toContainText('1 hücre, bağlı olduğu hücre düzeltilince')
    await button(line(page, 'iso-01002'), 'Boşalt').click()
    await saved(page)
    await says(page, 1, 'Isometric', 'ISO-01002')
    await says(page, 1, 'Spool', 'SP-02')
    await expect(page.locator('.write-problems')).toHaveCount(0)
  })

  await test.step('a spool by its short number and by the whole of it', async () => {
    await typeAt(page, 7, 'Spool', 'sp-01')
    await page.keyboard.press('Enter')
    await expect(cellBox(page)).toBeFocused()
    await page.keyboard.type('ISO-01001 /SP-01')
    await leaveBox(page)
    await says(page, 7, 'Spool', 'SP-01')
    await says(page, 8, 'Spool', 'SP-01')
    await saved(page)
  })

  await test.step('one there is not, and one of another drawing: both stay, each with its reason', async () => {
    await typeAt(page, 5, 'Spool', 'SP-77')
    await page.keyboard.press('Enter')
    await page.keyboard.type('ISO-01003/SP-01')
    await leaveBox(page)
    // the first can be opened from here, and is a question
    await problems(page, 1).click()
    await expect(line(page, 'SP-77')).toContainText('SP-77 bulunamadı. 1 satır onu bekliyor.')
    await expect(line(page, 'ISO-01003/SP-01')).toContainText(
      'Bu numara başka bir kaydın altında; satırdaki Isometric ile uyuşmuyor.',
    )
    for (const text of ['SP-77', 'ISO-01003/SP-01'])
      await button(line(page, text), 'Vazgeç').click()
    await says(page, 5, 'Spool', 'SP-02')
  })

  await test.step('K-01 is not K-014, whether the list has come or not; the arrows choose', async () => {
    await typeAt(page, 2, 'Root, Welder 2', 'K-01')
    await expect(options(page)).toHaveCount(2)
    await expect(options(page).first()).toContainText('Deneme Kaynakçı')
    await expect(page.locator('.cell-list .is-marked')).toHaveCount(0)
    await leaveBox(page)
    await problems(page, 1).click()
    await expect(line(page, 'K-01')).toContainText('bu numarada kayıt yok')
    await button(line(page, 'K-01'), 'Hücreye git').click()
    await expect(options(page)).toHaveCount(2)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Tab')
    await expect(cellBox(page)).toHaveAttribute('aria-label', 'Cap, Welder 1')
    await page.keyboard.type('k-014')
    await leaveBox(page)
    await says(page, 2, 'Root, Welder 2', 'K-015')
    await says(page, 2, 'Cap, Welder 1', 'K-014')
    await saved(page)
  })

  await test.step('two companies have the number: the program does not choose', async () => {
    await typeAt(page, 3, 'WPS', 'WPS-01')
    await leaveBox(page)
    await problems(page, 1).click()
    await expect(line(page, 'WPS-01')).toContainText('yazdığınıza birden çok kayıt uyuyor')
    await button(line(page, 'WPS-01'), 'Hücreye git').click()
    await expect(options(page)).toHaveCount(2)
    await options(page).filter({ hasText: 'Taşeron A' }).click()
    await saved(page)
    await expect(await cell(page, 3, 'WPS')).toContainText('WPS-01')
  })

  await test.step('a day to come: marked where something was done, not where it is planned', async () => {
    const [done, planned] = ['Weld date', 'NOI date']
    await typeAt(page, 3, done, '15.01.2099')
    await leaveBox(page)
    await expect(await cell(page, 3, done)).toHaveClass(/is-warned/)
    await (await cell(page, 3, done)).click()
    await expect(status(page)).toContainText('Bu tarih bugünden sonra.')
    await typeAt(page, 3, planned, '15.01.2099')
    await leaveBox(page)
    await saved(page)
    await expect(await cell(page, 3, planned)).not.toHaveClass(/is-warned/)
  })

  await test.step('all of it is there after a reload, in the order of the numbers', async () => {
    await page.reload()
    const moved = [
      [6, 'ISO-01001', 'SP-01', 'W08'],
      [7, 'ISO-01001', 'SP-01', 'W09'],
    ] as const
    for (const [row, iso, spool, weld] of moved) {
      await says(page, row, 'Isometric', iso)
      await says(page, row, 'Spool', spool)
      await says(page, row, 'Weld no', weld)
    }
    // Beside the W02 that was on that drawing before: which of the two stands first nobody can say.
    const both = table(page)
      .locator('.grid-row')
      .filter({ hasText: /ISO-01002SP-0[12]W02/ })
    await expect(both).toHaveCount(2)
    await expect(both.filter({ hasText: 'SP-02' })).toHaveCount(1)
    await says(page, 1, 'Root, Welder 2', 'K-015')
    // The table says it by itself now, and only of what was done.
    await says(page, 2, 'Weld date', '15.01.2099 (Kontrol edin: Bu tarih bugünden sonra.)')
    await says(page, 2, 'NOI date', '15.01.2099')
    await expect(await cell(page, 2, 'WPS')).toContainText('WPS-01')
  })
})

test('on a slow network a column is filled in without a stop; a reload in between loses nothing', async ({
  visitor,
  installation,
}) => {
  const { owner, page } = await site(visitor, installation, 'Can Deneme')
  const written: unknown[] = []
  page.on('request', (request) => {
    if (request.url().endsWith('/update')) written.push(request.postDataJSON())
  })
  await page.route('**/records/weld/options', async (route) => {
    await new Promise((done) => setTimeout(done, 700))
    await route.continue()
  })
  const at = 'Cap, Welder 2'
  const FILLED = 10
  const nameAt = (row: number): string => (row % 2 === 0 ? 'K-014' : 'K-015')
  await typeAt(page, 0, at, nameAt(0))
  for (let row = 1; row < FILLED; row += 1) {
    await page.keyboard.press('Enter')
    await page.keyboard.type(nameAt(row))
  }
  await leaveBox(page)
  for (let row = 0; row < FILLED; row += 1) await says(page, row, at, nameAt(row))
  await expect.poll(() => written.length, { timeout: 20_000 }).toBe(FILLED)
  await saved(page)

  await test.step('the page is loaded again while a name is looked up', async () => {
    owner.mayBeOffline()
    await typeAt(page, 11, at, 'K-014')
    await page.keyboard.press('Enter')
    await page.keyboard.type('K-0')
    page.once('dialog', (dialog) => void dialog.accept())
    await page.reload()
    await says(page, 11, at, 'K-014')
    await expect.poll(() => written.length, { timeout: 20_000 }).toBe(FILLED + 1)
    await says(page, 12, at, 'K-0')
    await problems(page, 1).click()
    await expect(page.locator('.problem-line')).toContainText('yarıda kaldınız')
    await button(page, 'Vazgeç').click()
  })

  await test.step('without a connection a name waits like any other value', async () => {
    await owner.context.setOffline(true)
    await typeAt(page, 13, at, 'K-015')
    await leaveBox(page)
    await expect(status(page)).toContainText('Bağlantı yok: 1 hücre bekliyor')
    await says(page, 13, at, 'K-015')
    await owner.context.setOffline(false)
    await expect.poll(() => written.length, { timeout: 20_000 }).toBeGreaterThan(FILLED + 1)
    await saved(page)
  })
  await page.reload()
  for (let row = 0; row < FILLED; row += 1) await says(page, row, at, nameAt(row))
  await says(page, 11, at, 'K-014')
  await says(page, 13, at, 'K-015')
})

test('a question is asked about what stands there now, by the number that will be written', async ({
  visitor,
  installation,
}) => {
  const all = await site(visitor, installation, 'Derya Deneme')
  const { owner, page, projectId, wps, other, third } = all
  const at = 'Root, Welder 2'
  let weld = ''
  let first = ''
  page.on('dialog', (dialog) => void dialog.accept())

  await test.step('K-01 is typed and K-015 chosen: after a reload no other number is said', async () => {
    owner.mayBeOffline()
    await page.route('**/update', (route) => {
      weld = new URL(route.request().url()).pathname.split('/').at(-2) ?? ''
      return route.abort()
    })
    await typeAt(page, 2, at, 'K-01')
    await expect(options(page)).toHaveCount(2)
    first = (await optionIds(page, projectId, 'K-014'))[0] ?? ''
    await options(page).filter({ hasText: 'K-015' }).click()
    await says(page, 2, at, 'K-015')
    await expect.poll(() => weld).not.toBe('')
    await page.reload()
    await expect(await cell(page, 2, at)).toHaveText(/^(K-015|Listeden seçtiğiniz kayıt)$/)
    await says(page, 2, at, 'K-015')

    await changeRecord(owner, all, ['weld', weld], { welders: { set: [{ slot: 1, id: first }] } })
    owner.expectRefusal(`409 ${UPDATE}`)
    await page.unroute('**/update')
    await problems(page, 1).click({ timeout: 30_000 })
    const question = line(page, 'K-015')
    await expect(question).toContainText('Siz yazarken bir başkası burayı K-014 yaptı.')
    await expect(button(question, 'K-014 kalsın')).toBeVisible()
    await button(question, 'K-015 yazılsın').click()
    await saved(page)
    await says(page, 2, at, 'K-015')
  })

  await test.step('it is emptied while somebody else writes there: both can be read, and the page stays', async () => {
    await changeRecord(owner, all, ['weld', weld], { welders: { set: [{ slot: 1, id: first }] } })
    owner.expectRefusal(`409 ${UPDATE}`)
    await (await cell(page, 2, at)).click()
    await page.keyboard.press('Delete')
    await problems(page, 1).click()
    const question = page.locator('.problem-line')
    await expect(button(question, 'K-014 kalsın')).toBeVisible()
    await button(question, 'Boşaltılsın').click()
    await saved(page)
    await says(page, 2, at, '')
  })

  await test.step('the rest of a number is typed and the arrow pressed at once: not one of the list before', async () => {
    await typeAt(page, 2, at, 'K-0')
    await expect(options(page)).toHaveCount(2)
    await page.keyboard.type('15')
    await page.keyboard.press('ArrowDown')
    await leaveBox(page)
    await says(page, 2, at, 'K-015')
    await saved(page)
    await page.reload()
    await says(page, 2, at, 'K-015')
  })

  await test.step('a yes to "others will see it" does not write over a company that came meanwhile', async () => {
    // Of this record alone: what the step before typed may still be on its way.
    const written: unknown[] = []
    page.on('request', (request) => {
      if (request.url().endsWith(`/${wps}/update`)) written.push(request.postDataJSON())
    })
    await page.goto(`/projects/${projectId}/m/welding_resources/wps_grid`)
    const grid = page.getByRole('grid', { name: 'WPS management', exact: true })
    const row = grid.locator('[data-row]').filter({ hasText: 'Taşeron A' })
    await expect(row.first()).toBeVisible()
    const place = Number(await row.first().getAttribute('data-row'))
    await (await cell(page, place, 'Sahibi', grid)).click()
    await page.keyboard.type('Ana Yüklenici')
    // Of the two rows this may be the last one: the ids say which of them comes first.
    await page.keyboard.press('Enter')
    await expect(problems(page, 1)).toBeVisible()
    await changeRecord(owner, all, ['wps', wps], { owner: third })
    await page.reload()
    await problems(page, 1).click()
    await button(page, 'Bütün taraflar görsün').click()
    await expect(line(page, 'Ana Yüklenici')).toContainText(
      'Siz yazarken bir başkası burayı Taşeron B yaptı.',
    )
    expect(written).toHaveLength(0)
    await button(page, 'Taşeron B kalsın').click()
    await expect(page.locator('.write-problems')).toHaveCount(0)

    // Whoever writes there again, over the question, sees what they write over.
    const theirs = grid.locator('[data-row]').filter({ hasText: 'Taşeron B' }).first()
    const now = Number(await theirs.getAttribute('data-row'))
    await (await cell(page, now, 'Sahibi', grid)).click()
    await page.keyboard.type('Ana Yüklenici')
    await page.keyboard.press('Enter')
    await expect(problems(page, 1)).toBeVisible()
    await changeRecord(owner, all, ['wps', wps], { owner: other })
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await grid.locator('.is-refused').click()
    await expect(page.locator('.cell-tip')).toContainText('Eski değer duruyor: Taşeron A.')
    await expect(page.locator('.cell-tip')).toContainText('Karar vermek için')
  })
})

test('a phone: the second touch opens a sheet that stays over the keyboard and inside the screen', async ({
  visitor,
  installation,
}) => {
  const { page } = await site(visitor, installation, 'Ece Örnek', PHONE)
  const sheet = page.locator('dialog.edit-sheet')
  const open = async (row: number, column: string): Promise<void> => {
    const target = await cell(page, row, column)
    await target.tap()
    await target.tap()
    await expect(sheet).toBeVisible()
  }

  await test.step('it says where it is; a touch in the list writes', async () => {
    await open(2, 'Root, Welder 2')
    await expect(sheet.getByRole('heading')).toHaveText('W03 · Root, Welder 2')
    await expect(sheet).toContainText('ISO-01001 / SP-01')
    await expect(cellBox(page)).toBeFocused()
    await page.keyboard.type('K-01')
    await expect(options(page)).toHaveCount(2)
    await options(page).filter({ hasText: 'K-015' }).tap()
    await expect(sheet).toBeHidden()
    await says(page, 2, 'Root, Welder 2', 'K-015')
    await saved(page)
  })

  await test.step('its arrows write and go on; "Vazgeç" writes nothing', async () => {
    await open(3, 'Diameter')
    await page.keyboard.type('4')
    await button(sheet, 'Sonraki hücre').tap()
    await expect(sheet.getByRole('heading')).toHaveText('W04 · Wall thickness')
    await expect(cellBox(page)).toBeFocused()
    await cellBox(page).fill('9')
    await button(sheet, 'Vazgeç').tap()
    await expect(sheet).toBeHidden()
    await says(page, 3, 'Diameter', '84 in (Kontrol edin: Çap 0 ile 60 inch arasında değil.)')
    await says(page, 3, 'Wall thickness', '7,1 mm')
  })

  await test.step('with the keyboard on the screen, and on the narrowest phone', async () => {
    for (const size of [
      { width: 390, height: 420 },
      { width: 320, height: 420 },
    ]) {
      await page.setViewportSize(size)
      await open(4, 'Root, Welder 2')
      await expect(options(page).first()).toBeVisible()
      for (const part of [cellBox(page), button(sheet, 'Kaydet'), button(sheet, 'Vazgeç')])
        await expect(part).toBeInViewport({ ratio: 1 })
      expect(await overflowOf(page)).toEqual([])
      const low = await lowTargetsOf(page)
      expect(low.filter((name) => /Kaydet|Vazgeç|INPUT/.test(name))).toEqual([])
      await button(sheet, 'Vazgeç').tap()
    }
  })

  await test.step('with hardly any room: the buttons stay, the rest is moved under the finger', async () => {
    await page.setViewportSize({ width: 390, height: 844 })
    await open(5, 'Root, Welder 2')
    await page.keyboard.type('K-01')
    await button(sheet, 'Kaydet').tap()
    await expect(problems(page, 1)).toBeVisible()
    for (const size of [
      { width: 320, height: 300 },
      { width: 320, height: 260 },
      { width: 667, height: 200 },
    ]) {
      // The keyboard comes when the sheet is there.
      await page.setViewportSize({ width: size.width, height: 844 })
      await open(5, 'Root, Welder 2')
      await expect(sheet).toContainText('bu numarada kayıt yok')
      await page.setViewportSize(size)
      const buttons = ['Önceki hücre', 'Sonraki hücre', 'Vazgeç', 'Kaydet']
      for (const name of buttons) await expect(button(sheet, name)).toBeInViewport({ ratio: 1 })
      await expect(cellBox(page)).toBeInViewport({ ratio: 0.9 })
      const last = options(page).last()
      await last.scrollIntoViewIfNeeded()
      await expect(last).toBeInViewport({ ratio: 0.5 })
      for (const name of buttons) await expect(button(sheet, name)).toBeInViewport({ ratio: 1 })
      expect(await overflowOf(page)).toEqual([])
      if (size.height > 200) await button(sheet, 'Sonraki hücre').tap()
      await expect(sheet).toBeVisible()
      await button(sheet, 'Vazgeç').tap()
      await expect(sheet).toBeHidden()
    }
  })

  await test.step('two quick touches on the cell they stand on open it, and it stays open', async () => {
    await page.setViewportSize({ width: 390, height: 844 })
    for (const row of [1, 9]) {
      const target = await cell(page, row, 'Root, Welder 2')
      await target.tap()
      const box = await target.boundingBox()
      const [x, y] = [(box?.x ?? 0) + 20, (box?.y ?? 0) + 15]
      await page.touchscreen.tap(x, y)
      await page.touchscreen.tap(x, y)
      await expect(sheet).toBeVisible()
      await expect(cellBox(page)).toBeFocused()
      await button(sheet, 'Vazgeç').tap()
      await expect(sheet).toBeHidden()
    }
  })

  await test.step('two quick touches on "Hücreye git" lead to that cell, and not to the one beside it', async () => {
    await open(6, 'Diameter')
    await cellBox(page).fill('geniş')
    await button(sheet, 'Kaydet').tap()
    await problems(page, 1).tap()
    const way = await button(page, 'Hücreye git').boundingBox()
    if (way === null) throw new Error('not on the page')
    // By their place, as a finger does it: `tap` of a button waits until that can be pressed.
    const [x, y] = [way.x + way.width / 2, way.y + way.height / 2]
    await page.touchscreen.tap(x, y)
    await page.touchscreen.tap(x, y)
    const under = await page.evaluate(
      (at) => document.elementFromPoint(at.x, at.y)?.closest('button')?.ariaLabel,
      { x, y },
    )
    expect(under, 'the arrow of the sheet lies where the button was').toBe('Sonraki hücre')
    await expect(sheet.getByRole('heading')).toHaveText('W07 · Diameter')
    await expect(cellBox(page)).toBeFocused()
    await expect(cellBox(page)).toHaveValue('geniş')
    // What is typed right away is written right away, and the arrows go on as fast as they are pressed.
    await cellBox(page).fill('9')
    const next = await button(sheet, 'Sonraki hücre').boundingBox()
    if (next === null) throw new Error('no arrow')
    for (let i = 0; i < 2; i += 1)
      await page.touchscreen.tap(next.x + next.width / 2, next.y + next.height / 2)
    await expect(sheet.getByRole('heading')).toContainText('W07 · ')
    await expect(sheet.getByRole('heading')).not.toHaveText(/Diameter|Wall thickness/)
    await button(sheet, 'Vazgeç').tap()
    await says(page, 6, 'Diameter', '9 in')
    await saved(page)
  })
})
