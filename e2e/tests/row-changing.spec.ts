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
  deleteRecord,
  invite,
  openProject,
  register,
  type Project,
} from '../src/requests.ts'
import { button, expectPage, signIn } from '../src/screens.ts'
import type { Visitor } from '../src/visitor.ts'
import { status } from '../src/weld-cells.ts'
import { weldLog } from '../src/weld-log.ts'

// A rule is put right in its window (decision 0023, NK-3 §4 and §6): all of it stands there, one "Geri al" brings all of
// it back, and what somebody else has changed meanwhile, or an answer that never came, is told as it is.

test.use({ installationName: 'row-changing' })

const WIDE = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
const WIDTHS = [390, 768, 1024, 1440] as const
const UPDATE = /\/records\/ndt_rule\/[0-9a-f-]{36}\/update$/

const rules = (page: Page): Locator => page.getByRole('grid', { name: 'NDT rules', exact: true })
const rowOf = (page: Page, row: number): Locator =>
  rules(page).locator(`.grid-body > [data-row="${String(row)}"]`)
const strip = (page: Page): Locator => page.locator('.standing')
const sheet = (page: Page, name = 'NDT-001'): Locator =>
  page.getByRole('dialog', { name: `${name}: değiştir`, exact: true })
const box = (page: Page, name: string): Locator =>
  page.locator('.form-dialog').getByRole('textbox', { name, exact: true })
const chip = (page: Page, name: string): Locator =>
  page.locator('.form-dialog .form-chip').filter({ hasText: new RegExp(`^${name}$`) })
const reads = (page: Page): Locator => page.locator('.form-sentence')
const alert = (page: Page): Locator => page.locator('.form-dialog .form-foot .alert')

async function change(page: Page, row = 0): Promise<void> {
  await rowOf(page, row).locator('[data-column="1"]').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Değiştir', exact: true }).click()
}

interface Site {
  readonly project: Project
  readonly engineer: Visitor
  readonly guest: Person
  /** Somebody else at the same rules. */
  readonly owner: Visitor
  readonly rule: string
  /** The changes of rules the engineer has asked for. */
  readonly asked: object[]
  readonly address: string
}
async function site(
  visitor: (options?: object) => Promise<Visitor>,
  installation: Installation,
  names: readonly [owner: string, engineer: string],
): Promise<Site> {
  const [owner, engineer] = [await visitor(WIDE), await visitor(WIDE)]
  await register(owner, person(names[0]))
  const project = await openProject(owner, { account: 'Örnek Montaj', project: 'Deneme Sahası' })
  const company = await addParty(owner, project, 'Ana Yüklenici', 'main_contractor')
  const guest = person(names[1])
  await register(engineer, guest)
  const choice = { partyId: company, roleKeys: ['qc_engineer'] }
  await accept(engineer, await invite(owner, project, guest.email, choice))
  const made = weldLog({
    projectId: project.projectId,
    companies: [{ id: company, welder: 'K-014' }],
    welds: 12,
  })
  await installation.addRecords({
    ...made,
    records: made.records.map((one) =>
      one.type === 'weld' ? { ...one, data: { ...one.data, ndt: undefined } } : one,
    ),
  })
  const rule = await addRecord(owner, project, 'ndt_rule', {
    ...{ weld_types: ['bw'], size_min: 6, vt_rate: 100, note: 'Müşteri istedi' },
    rates: { rt: { percent: 20 } },
  })
  await addRecord(owner, project, 'ndt_rule', {
    weld_types: ['bw'],
    rates: { rt: { percent: 10 } },
  })
  const asked: object[] = []
  engineer.page.on('request', (request) => {
    if (UPDATE.test(new URL(request.url()).pathname)) asked.push(request.postDataJSON() as object)
  })
  const address = `/projects/${project.projectId}/m/ndt/ndt_rules_grid`
  await engineer.page.goto(address)
  await expect(rowOf(engineer.page, 1)).toContainText('NDT-002')
  return { project, engineer, guest, owner, rule, asked, address }
}

/** At every width nothing reaches over the edge (K16). */
async function fits(page: Page): Promise<void> {
  const { height } = WIDE.viewport
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height })
    // The page hears of its new width a moment after it has it: what it settles at is asked, and soon.
    await expect
      .poll(() => overflowOf(page), { message: `at ${String(width)}`, timeout: 2_000 })
      .toEqual([])
    const body = page.locator('.form-body')
    await expect
      .poll(() => body.evaluate((one) => one.scrollWidth - one.clientWidth), { timeout: 2_000 })
      .toBeLessThanOrEqual(0)
  }
  await page.setViewportSize(WIDE.viewport)
}

test('a rule is put right in its window, and one "Geri al" brings all of it back', async ({
  visitor,
  installation,
}) => {
  const { engineer, asked } = await site(visitor, installation, ['Ayşe Örnek', 'Can Deneme'])
  const { page } = engineer

  await test.step('it has all of the rule, with what the table folds away (K11)', async () => {
    await change(page)
    await expect(sheet(page)).toBeVisible()
    await expect(box(page, 'Diameter En az')).toHaveValue('6')
    await expect(box(page, 'VT')).toHaveValue('100')
    await expect(box(page, 'RT')).toHaveValue('20')
    await expect(box(page, 'Not')).toHaveValue('Müşteri istedi')
    await expect(chip(page, 'BW').getByRole('checkbox')).toBeChecked()
    await expect(reads(page)).toHaveText('BW kaynaklarında, 6 inç ve üstünde: VT %100, RT %20')
    await expect(sheet(page)).not.toContainText('Kaydet ve yenisini ekle')
    // the other rule fits some of its welds; it does not meet itself
    await expect(page.locator('.form-overlap')).toContainText('NDT-002 ile ortak')
    await fits(page)
  })

  await test.step('left without a change it goes at once, and with one it is asked about', async () => {
    await page.keyboard.press('Escape')
    await expect(sheet(page)).toBeHidden()
    await expect(rowOf(page, 0).locator('[data-column="1"]')).toBeFocused()
    await change(page)
    await box(page, 'RT').fill('30')
    await page.keyboard.press('Escape')
    const question = page.getByRole('dialog', { name: 'Kaydetmeden kapatılsın mı?' })
    await button(question, 'Yazmaya dön').click()
    await expect(box(page, 'RT')).toHaveValue('30')
    expect(asked).toEqual([])
  })

  await test.step('only what is another value goes, once however fast they press', async () => {
    await box(page, 'Diameter En az').fill('8')
    await box(page, 'Not').fill('')
    await expect(sheet(page)).toContainText(
      'Önce: BW kaynaklarında, 6 inç ve üstünde: VT %100, RT %20',
    )
    await button(sheet(page), 'Kaydet').dblclick()
    await expect(sheet(page)).toBeHidden()
    expect(asked).toMatchObject([
      { changes: { size_min: 8, note: null, rates: { rt: { percent: 30 } } } },
    ])
    expect(Object.keys((asked[0] as { changes: object }).changes)).toHaveLength(3)
    await expect(rowOf(page, 0)).toContainText('8 in')
    await expect(rowOf(page, 0)).toContainText('%30')
    await expect(strip(page)).toContainText('kayıt değişecek (Weld).')
  })

  await test.step('it is one step (K13)', async () => {
    await page.keyboard.press('Control+z')
    await expect(status(page)).toContainText('Geri alındı. NDT-001, 3 değer')
    await expect(rowOf(page, 0)).toContainText('6 in')
    await expect(rowOf(page, 0)).toContainText('%20')
    await page.keyboard.press('Control+y')
    await expect(rowOf(page, 0)).toContainText('8 in')
    await button(page, 'Satır işlemleri').click()
    await page.getByRole('menuitem', { name: 'Geçmiş', exact: true }).click()
    await expect(page.locator('.record-card .history-block').first()).toContainText(
      'Müşteri istedi',
    )
  })
})

test('somebody else has changed the rule, or deleted it, while it was open', async ({
  visitor,
  installation,
}) => {
  const { engineer, owner, project, rule, asked } = await site(visitor, installation, [
    'Ece Örnek',
    'Efe Deneme',
  ])
  const { page } = engineer

  await test.step('nothing is written; both values are there, and what is new is marked (K12)', async () => {
    await change(page)
    await box(page, 'RT').fill('30')
    await changeRecord(owner, project, ['ndt_rule', rule], {
      size_min: 4,
      rates: { rt: { percent: 50 }, ut: { percent: 5 } },
    })
    engineer.expectRefusal('409 POST /api/projects/:id/records/ndt_rule/:id/update')
    await button(sheet(page), 'Kaydet').dblclick()
    await expect(alert(page)).toHaveText(
      'Siz yazarken bu kayıtta 3 alan değişti. Kontrol edip yeniden kaydedin.',
    )
    await expect(alert(page)).toBeFocused()
    await expect(box(page, 'Diameter En az')).toHaveValue('4')
    await expect(sheet(page)).toContainText('En az: değişti, önce 6 idi')
    await expect(box(page, 'RT')).toHaveValue('30')
    await expect(sheet(page)).toContainText('Şimdi kayıtta: 50')
    await expect(box(page, 'UT')).toHaveValue('5')
    await expect(sheet(page)).toContainText('değişti, önce boştu')
    await expect(sheet(page)).toContainText(
      'Şimdi kayıtta: BW kaynaklarında, 4 inç ve üstünde: VT %100, RT %50, UT %5',
    )
    await expect(reads(page)).toHaveText(
      'BW kaynaklarında, 4 inç ve üstünde: VT %100, RT %30, UT %5',
    )
    await fits(page)
    expect(asked).toHaveLength(1)
  })

  await test.step('the next press writes what they see', async () => {
    await expect(button(sheet(page), 'Kaydet')).toBeEnabled()
    await button(sheet(page), 'Kaydet').click()
    await expect(sheet(page)).toBeHidden()
    expect(asked[1]).toMatchObject({ changes: { rates: { rt: { percent: 30 } } } })
    await expect(rowOf(page, 0)).toContainText('4 in')
    await expect(rowOf(page, 0)).toContainText('%30')
    // theirs is not theirs to undo
    await page.keyboard.press('Control+z')
    await expect(status(page)).toContainText('Geri alındı.')
    await expect(rowOf(page, 0)).toContainText('%50')
    await expect(rowOf(page, 0)).toContainText('4 in')
  })

  await test.step('deleted: what was typed stays, and "Kaydet" is closed (K14)', async () => {
    await change(page)
    await box(page, 'RT').fill('70')
    await deleteRecord(owner, project, ['ndt_rule', rule])
    engineer.expectRefusal('409 POST /api/projects/:id/records/ndt_rule/:id/update')
    await button(sheet(page), 'Kaydet').click()
    await expect(alert(page)).toHaveText('Bu kayıt silinmiş ya da size artık açık değil.')
    await expect(box(page, 'RT')).toHaveValue('70')
    await expect(button(sheet(page), 'Kaydet')).toBeDisabled()
    await button(sheet(page), 'Vazgeç').click()
    await button(page, 'Kaydetmeden kapat').click()
    await expect(sheet(page)).toBeHidden()
    await expect(rowOf(page, 0)).toHaveClass(/is-deleted/)
  })
})

test('an answer that does not come, and a page that is left before it does', async ({
  visitor,
  installation,
}) => {
  const { engineer, asked, address } = await site(visitor, installation, [
    'Ela Örnek',
    'Ege Deneme',
  ])
  const { page } = engineer
  const real = '**/records/ndt_rule/*/update'
  const values = '**/records/ndt_rule/*'
  engineer.mayBeOffline()

  /** They write 30 into it; the server does it, and says it to nobody; nor can the record be looked at. */
  const loseAnswer = async (): Promise<void> => {
    await change(page)
    await box(page, 'RT').fill('30')
    await page.route(real, async (route) => {
      await route.fetch()
      await route.abort()
    })
    await page.route(values, (route) =>
      route.request().method() === 'GET' ? route.abort() : route.fallback(),
    )
    await button(sheet(page), 'Kaydet').click()
    await expect(alert(page)).toContainText('kaydedilip kaydedilmediği bilinmiyor')
    await page.unroute(real)
    await page.unroute(values)
  }

  await test.step('saved, and nobody was told: typed on, theirs is not called somebody else’s (K14)', async () => {
    await loseAnswer()
    await box(page, 'RT').fill('40')
    await button(sheet(page), 'Kaydet').click()
    await expect(sheet(page)).toBeHidden()
    await expect(rowOf(page, 0)).toContainText('%40')
    expect(new Set(asked.map((one) => (one as { requestId: string }).requestId)).size).toBe(2)
    await page.keyboard.press('Control+z')
    await expect(rowOf(page, 0)).toContainText('%30')
    await page.keyboard.press('Control+z')
    await expect(rowOf(page, 0)).toContainText('%20')
  })

  await test.step('put back and Escape five times: the fifth closes it by the browser, and it is there again', async () => {
    await loseAnswer()
    await box(page, 'RT').fill('20')
    for (let i = 0; i < 5; i += 1) await page.keyboard.press('Escape')
    const question = page.getByRole('dialog', { name: 'Pencere kapatılsın mı?' })
    await expect(question).toBeVisible()
    await expect(box(page, 'RT')).toBeVisible()
    await button(question, 'Yazmaya dön').click()
    await page.keyboard.type('0')
    await expect(box(page, 'RT')).toHaveValue('200')
    await box(page, 'RT').fill('20')
    await button(sheet(page), 'Vazgeç').click()
    await button(question, 'Kapat').click()
    await expect(page.locator('.form-dialog')).toHaveCount(0)
    await expect(status(page)).toContainText('ilk yazdıklarınızın kaydedilip kaydedilmediği')
    await expect(status(page)).toContainText('Sonra yazdıklarınız kaydedilmedi.')
    // the next one opens, with what was saved
    await change(page)
    await expect(box(page, 'RT')).toHaveValue('30')
    await box(page, 'RT').fill('20')
    await button(sheet(page), 'Kaydet').click()
    await expect(rowOf(page, 0)).toContainText('%20')
  })

  await test.step('left on the way: whoever comes back is told, and "Geri al" does not go past it', async () => {
    await page.getByRole('link', { name: 'Weld log', exact: true }).first().click()
    await expectPage(page, 'Weld log')
    await page.getByRole('link', { name: 'NDT', exact: true }).first().click()
    await page.getByRole('link', { name: 'NDT rules', exact: true }).first().click()
    await expect(rowOf(page, 0)).toContainText('%20')
    let open = (): void => undefined
    const isOpen = new Promise<void>((resolve) => {
      open = resolve
    })
    await page.route(real, async (route) => {
      await isOpen
      await route.continue()
    })
    await change(page)
    await box(page, 'RT').fill('60')
    await button(sheet(page), 'Kaydet').click()
    for (let i = 0; i < 4; i += 1) await page.keyboard.press('Escape')
    await expect(sheet(page)).toBeVisible()
    await page.goBack()
    await page.goForward()
    expect(page.url()).toContain(address)
    await expect(status(page)).toContainText('NDT-001 kaydediliyor…')
    await rowOf(page, 1).locator('[data-column="1"]').click()
    await page.keyboard.press('Control+z')
    await expect(status(page)).toContainText('NDT-001 kaydediliyor…')
    open()
    await expect(status(page)).toContainText('NDT-001 kaydedildi.')
    await expect(rowOf(page, 0)).toContainText('%60')
    await page.keyboard.press('Control+z')
    await expect(status(page)).toContainText('Geri alındı.')
    await expect(rowOf(page, 0)).toContainText('%20')
  })
})

test('on a phone the window takes the whole screen', async ({ visitor, installation }) => {
  const { guest, address, owner, project, rule } = await site(visitor, installation, [
    'Eda Örnek',
    'Ali Deneme',
  ])
  const phone = await visitor(PHONE)
  const { page } = phone
  await page.goto('/')
  await signIn(page, guest)
  await expectPage(page, 'Projelerim')
  await page.goto(address)
  const open = async (): Promise<void> => {
    await rowOf(page, 0).locator('[data-column="1"]').tap()
    await button(page, 'Satır işlemleri').tap()
    await page.getByRole('menuitem', { name: 'Değiştir', exact: true }).tap()
    await expect(box(page, 'RT')).not.toHaveValue('')
  }

  await open()
  const dialog = await sheet(page).boundingBox()
  expect(dialog).toMatchObject({ x: 0, y: 0, width: 390, height: 844 })
  await expect(button(sheet(page), 'Kaydet')).toBeInViewport({ ratio: 1 })
  await expect(reads(page)).toBeInViewport({ ratio: 1 })
  expect(await overflowOf(page)).toEqual([])
  const low = await lowTargetsOf(page)
  expect(low.filter((one) => /Kaydet|Vazgeç|^LABEL/.test(one))).toEqual([])

  await box(page, 'Diameter En az').fill('8')
  await changeRecord(owner, project, ['ndt_rule', rule], { rates: { paut: { percent: 5 } } })
  phone.expectRefusal('409 POST /api/projects/:id/records/ndt_rule/:id/update')
  await button(sheet(page), 'Kaydet').tap()
  await expect(alert(page)).toBeInViewport({ ratio: 1 })
  await expect(page.getByText('değişti, önce boştu')).toBeInViewport({ ratio: 1 })
  await expect(button(sheet(page), 'Vazgeç')).toBeInViewport({ ratio: 1 })
  expect(await overflowOf(page)).toEqual([])
  await expect(button(sheet(page), 'Kaydet')).toBeEnabled()
  await button(sheet(page), 'Kaydet').tap()
  await expect(sheet(page)).toBeHidden()
  await button(page, 'Geri al, Ctrl+Z').tap()
  await expect(status(page)).toContainText('Geri alındı.')
})
