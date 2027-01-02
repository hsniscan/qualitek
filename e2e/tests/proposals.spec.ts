import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { person } from '../src/people.ts'
import { cardLog, PHONE, WIDE } from '../src/record-card.ts'
import {
  accept,
  addParty,
  changeRecord,
  invite,
  proposeChange,
  register,
  uploadRows,
} from '../src/requests.ts'
import { button } from '../src/screens.ts'
import { cell, status, table } from '../src/weld-cells.ts'

// What a subcontractor asks for waits for the yes of the main company (decision 0034 §7, 8-9c; X34), with the real server
// and Chrome. No page sends `proposes` yet: here the requests do.

test.use({ installationName: 'proposals' })

const list = (page: Page): Locator => page.locator('dialog.proposals-dialog')
const title = (page: Page, name: string): Locator =>
  list(page).getByRole('heading', { level: 2, name })
const openList = (page: Page): Locator => button(page, 'Onay bekleyen sonuçlar: listeyi aç')
const values = (page: Page): Locator => list(page).locator('.proposals-value')
const SUB_UPLOAD = ['weld', 'subcon_weld_update'] as const
const ready = (press: Locator): Promise<void> =>
  expect(press).toHaveAttribute('aria-disabled', 'false')

test('the main company says yes and no to what a subcontractor asked for, and both are told', async ({
  visitor,
  installation,
}) => {
  const log = await cardLog(visitor, installation, { name: 'Eda Örnek', welds: 20 })
  const { owner, project, address } = log
  const { page } = owner
  const shot = (name: string, on = page): Promise<unknown> =>
    on.screenshot({ path: test.info().outputPath(`${name}.png`) })
  const sub = await visitor(WIDE)
  await log.joins(sub, person('Ada Deneme'), 'Taşeron A')
  await proposeChange(sub, project, ['weld', log.weld(0)], {
    ...{ vt_result: 'rej', vt_report_no: 'VT-77' },
  })
  await proposeChange(sub, project, ['weld', log.weld(1)], { vt_result: 'rej' })
  const rt = (n: number): object => ({
    ...{ id: log.weld(n), changes: { ndt: { rt: { result: 'acc', report: 'RT-0231' } } } },
  })
  await uploadRows(sub, project, SUB_UPLOAD, [rt(2), rt(3)] as never, 4)
  // Since then somebody has written there, or in what is decided together with it.
  await changeRecord(owner, project, ['weld', log.weld(1)], { vt_result: null })
  await changeRecord(owner, project, ['weld', log.weld(0)], { vt_date: '2026-05-20' })

  await page.goto(address)
  await expect(table(page)).toBeVisible()
  const vt = await cell(page, 0, 'VT result')
  await expect(vt).toHaveText('Accepted (Onay bekliyor: Rejected)')

  await test.step('the strip leads to the list, where nothing is chosen', async () => {
    await expect(page.locator('.standing.is-shown')).toContainText(
      'Onay bekleyen sonuçlar: 7 değer, 4 Weld.',
    )
    await shot('serit')
    const from = Date.now()
    await openList(page).press('Enter')
    await expect(values(page)).toHaveCount(7)
    test.info().annotations.push({ type: 'list ms', description: String(Date.now() - from) })
    await expect(title(page, 'Onay bekleyen sonuçlar (7)')).toBeFocused()
    await expect(list(page).getByRole('checkbox', { checked: true })).toHaveCount(0)
    await expect(list(page)).toContainText('Onaylanamaz, reddedebilirsiniz.')
    await expect(list(page)).toContainText('ilgili başka bir bilgi değişti')
    await shot('liste')
  })

  await test.step('all but one are accepted, with the keys alone, and the table shows them', async () => {
    await list(page).getByRole('checkbox', { name: 'Hepsini seç (6)' }).press('Space')
    await values(page).filter({ hasText: 'VT-77' }).getByRole('checkbox').press('Space')
    await shot('secim')
    const go = button(list(page), '5 değeri onayla')
    await ready(go)
    await go.press('Enter')
    await expect(title(page, 'Onay bitti')).toBeFocused()
    await expect(list(page)).toContainText('5 değer yazıldı.')
    await shot('sonuc')
    await ready(button(list(page), 'Listeye dön'))
    await button(list(page), 'Listeye dön').click()
    await expect(values(page)).toHaveCount(2)
  })

  await test.step('the two that are left are rejected with one note', async () => {
    for (const one of await values(page).getByRole('checkbox').all()) await one.check()
    const no = button(list(page), 'Reddet')
    await ready(no)
    await no.click()
    await expect(title(page, '2 öneri reddedilsin mi?')).toBeFocused()
    await list(page).getByLabel('Not (isteğe bağlı)').fill('rapor eklenmemiş')
    await shot('ret')
    await ready(no)
    await no.click()
    await expect(list(page)).toContainText('2 öneri reddedildi.')
    await ready(button(list(page), 'Tabloya dön'))
    await button(list(page), 'Tabloya dön').click()
    await expect(openList(page)).toHaveCount(0)
    await expect(vt).toHaveText('Rejected')
  })

  await test.step('Ctrl+Z says where the yes is undone, and the history who had asked', async () => {
    await vt.click()
    await page.keyboard.press('Control+z')
    await expect(status(page)).toContainText('bekleyen değerlerin onayı')
    await expect(vt).toHaveText('Rejected')
    await page.goto(log.cardOf(log.weld(0)))
    await page.getByRole('tab', { name: /^Geçmiş/u }).click()
    await expect(page.locator('.history')).toContainText('Öneren: Ada Deneme')
    await shot('gecmis')
  })

  await test.step('the subcontractor reads what became of it, and takes back what still waits', async () => {
    await proposeChange(sub, project, ['weld', log.weld(4)], { vt_result: 'rej' })
    await sub.page.goto(address)
    await button(sub.page, 'Önerilerim, 1 değer onay bekliyor').click()
    await expect(list(sub.page).getByRole('row')).toHaveCount(2)
    await shot('onerilerim', sub.page)
    await button(list(sub.page), 'Reddedilen (2)').click()
    await expect(list(sub.page)).toContainText('Reddedildi: rapor eklenmemiş')
    await shot('reddedilen', sub.page)
    await button(list(sub.page), 'Bekleyen (1)').click()
    await list(sub.page)
      .getByRole('button', { name: /öneriyi geri çek$/u })
      .click()
    const question = sub.page.getByRole('dialog', { name: 'Öneri geri çekilsin mi?' })
    await button(question, 'Geri çek').click()
    await expect(list(sub.page)).toContainText('Öneri geri çekildi.')
    await expect(button(list(sub.page), 'Geri çekilen (1)')).toBeVisible()
  })
})

test('on a phone a yes is said with a finger and taken back, of a list of many pages', async ({
  visitor,
  installation,
}) => {
  const log = await cardLog(visitor, installation, {
    ...{ name: 'Can Örnek', welds: 400, options: PHONE },
  })
  const { owner, project, address } = log
  const { page } = owner
  const sub = await visitor(WIDE)
  await log.joins(sub, person('Ece Deneme'), 'Taşeron A')
  // Of ten welds one company has the first ten, the other the next.
  const own = Array.from({ length: 400 }, (_, n) => n).filter((n) => Math.floor(n / 10) % 2 === 0)
  const changes = { ndt: { rt: { result: 'acc', report: 'RT-1' } } }
  const rows = own.map((n) => ({ id: log.weld(n), changes, version: 1 }))
  await uploadRows(sub, project, SUB_UPLOAD, rows, 400)
  await page.goto(address)
  await expect(openList(page)).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('telefon-serit.png') })
  const from = Date.now()
  await openList(page).tap()
  await expect(values(page)).toHaveCount(200)
  const took = Date.now() - from
  test.info().annotations.push({ type: 'long list ms', description: String(took) })
  await page.screenshot({ path: test.info().outputPath('telefon-liste.png') })
  const wide = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(wide).toBeLessThanOrEqual(375)

  await button(list(page), 'Daha fazla göster').tap()
  await expect(values(page)).toHaveCount(400)
  await list(page).getByRole('checkbox', { name: 'Hepsini seç (400)' }).tap()
  const go = button(list(page), '400 değeri onayla')
  await ready(go)
  await go.tap()
  await expect(list(page)).toContainText('400 değer yazıldı.')
  const undo = button(list(page), 'Geri al')
  await ready(undo)
  await undo.tap()
  await expect(list(page)).toContainText('200 Weld eski değerine döndü.')
  await page.screenshot({ path: test.info().outputPath('telefon-geri.png') })
})

test('a value is called by its name where the table has no column for it', async ({
  visitor,
  installation,
}) => {
  const log = await cardLog(visitor, installation, { name: 'Ela Örnek', welds: 20 })
  const { owner, project, address } = log
  const sub = await visitor(WIDE)
  await log.joins(sub, person('Ali Deneme'), 'Taşeron A')
  const ndt = { rt: { result: 'acc' }, ut: { result: 'rej' } }
  await uploadRows(sub, project, SUB_UPLOAD, [{ id: log.weld(2), changes: { ndt } }], 2)
  const { page } = owner
  const value = (on: Page, name: string): Locator => values(on).filter({ hasText: name })

  await test.step('RT and UT are told apart over a table of the site inspections', async () => {
    await page.goto(`/projects/${project.projectId}/m/inspections/weld_submit_grid`)
    await openList(page).click()
    await expect(values(page)).toHaveCount(2)
    await expect(value(page, 'RT (Radiography), Result')).toContainText('Accepted')
    await expect(value(page, 'UT (Ultrasonic testing), Result')).toContainText('Rejected')
    await page.screenshot({ path: test.info().outputPath('baska-tablo.png') })
  })

  await test.step('who sees the report no of the VT in no column accepts it by its name', async () => {
    await proposeChange(sub, project, ['weld', log.weld(0)], {
      vt_result: 'rej',
      vt_report_no: 'VT-77',
    })
    const inspector = await visitor(WIDE)
    const who = person('Oya Deneme')
    await register(inspector, who)
    const partyId = await addParty(owner, project, 'Örnek Montaj', 'main_contractor')
    const choice = { partyId, roleKeys: ['qc_inspector'] }
    await accept(inspector, await invite(owner, project, who.email, choice))
    await inspector.page.goto(address)
    await openList(inspector.page).click()
    await expect(values(inspector.page)).toHaveCount(2)
    await expect(value(inspector.page, 'VT report no')).toContainText('VT-77')
    await inspector.page.screenshot({ path: test.info().outputPath('inspector.png') })
    await value(inspector.page, 'VT report no').getByRole('checkbox').check()
    const go = button(list(inspector.page), '1 değeri onayla')
    await ready(go)
    await go.click()
    await expect(list(inspector.page)).toContainText('1 değer yazıldı.')
  })

  await test.step('the subcontractor reads the same names', async () => {
    await sub.page.goto(`/projects/${project.projectId}/m/inspections/weld_submit_grid`)
    await button(sub.page, 'Önerilerim, 3 değer onay bekliyor').click()
    await expect(list(sub.page)).toContainText('UT (Ultrasonic testing), Result')
    await expect(list(sub.page)).toContainText('RT (Radiography), Result')
  })
})
