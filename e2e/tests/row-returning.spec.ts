import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import type { Installation } from '../src/installation.ts'
import { lowTargetsOf, overflowOf } from '../src/layout.ts'
import { person, type Person } from '../src/people.ts'
import {
  accept,
  addParty,
  addRecord,
  deleteRecord,
  invite,
  openProject,
  register,
  type Project,
} from '../src/requests.ts'
import { button, expectPage, signIn } from '../src/screens.ts'
import type { Visitor } from '../src/visitor.ts'
import { cell, cellBox, status, typeAt } from '../src/weld-cells.ts'
import { weldLog } from '../src/weld-log.ts'

// "Silinenler" (decision 0023, NK-3 §3): what somebody else has deleted is found and brought back, or it is said why it
// does not come back; "Undo" is about that then.

test.use({ installationName: 'row-returning' })

const WIDE = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
const WIDTHS = [390, 768, 1024, 1440] as const

interface Site {
  readonly project: Project
  /** Who deletes from somewhere else. */
  readonly owner: Visitor
  readonly guest: Visitor
  readonly who: Person
  readonly company: string
  readonly welds: readonly string[]
  readonly at: (section: string) => string
}
async function site(
  visitor: (options?: object) => Promise<Visitor>,
  installation: Installation,
  names: readonly [owner: string, guest: string],
  role = 'qc_engineer',
): Promise<Site> {
  const [owner, guest] = [await visitor(WIDE), await visitor(WIDE)]
  await register(owner, person(names[0]))
  const project = await openProject(owner, { account: 'Örnek Montaj', project: 'Deneme Sahası' })
  const company = await addParty(owner, project, 'Ana Yüklenici', 'main_contractor')
  const who = person(names[1])
  await register(guest, who)
  await accept(
    guest,
    await invite(owner, project, who.email, { partyId: company, roleKeys: [role] }),
  )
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
  return {
    ...{ project, owner, guest, who, company },
    welds: made.records.filter(({ type }) => type === 'weld').map(({ id }) => id),
    at: (section) => `/projects/${project.projectId}/m/${section}`,
  }
}

const bin = (page: Page): Locator => page.getByRole('dialog', { name: 'Silinenler', exact: true })
/** By its number; there may be another one of the same number. */
const rowOf = (page: Page, name: string): Locator =>
  bin(page).getByRole('listitem').filter({ hasText: name })
/** Its name goes on with what tells it from another one of that number. */
const back = (page: Page, name: string): Locator =>
  rowOf(page, name).getByRole('button', { name: new RegExp(`^Geri getir: ${name}(,|$)`) })
const strip = (page: Page): Locator => page.locator('.standing')
const BACK = /\/restore$/

async function fits(page: Page): Promise<void> {
  const { height } = WIDE.viewport
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height })
    expect(await overflowOf(page), `at ${String(width)}`).toEqual([])
  }
  await page.setViewportSize(WIDE.viewport)
}

test('a rule that somebody else has deleted comes back, and "Undo" asks before it deletes it again', async ({
  visitor,
  installation,
}) => {
  const { owner, guest, project, at } = await site(visitor, installation, [
    'Ece Örnek',
    'Can Deneme',
  ])
  const { page } = guest
  const rules = page.getByRole('grid', { name: 'NDT rules', exact: true })
  const second = rules.locator('.grid-body > [data-row="1"]')
  await page.goto(at('ndt/ndt_rules_grid'))
  await expect(rules).toBeVisible()
  await fits(page)
  await addRecord(guest, project, 'ndt_rule', {
    weld_types: ['bw'],
    rates: { rt: { percent: 10 } },
  })
  const larger = await addRecord(guest, project, 'ndt_rule', {
    ...{ weld_types: ['bw'], size_min: 6, vt_rate: 100 },
    rates: { rt: { percent: 20 } },
  })
  await page.reload()
  await button(strip(page), 'Uygula').click()
  await expect(strip(page)).toContainText('12 kayıt değişti.')

  await test.step('nothing is deleted yet, and that is said', async () => {
    await button(page, 'Silinenler').click()
    await expect(bin(page)).toContainText('Silinmiş kayıt yok.')
    await fits(page)
    await page.keyboard.press('Escape')
    await expect(bin(page)).toBeHidden()
    await expect(button(page, 'Silinenler')).toBeFocused()
  })

  await owner.page.goto('/')
  await deleteRecord(owner, project, ['ndt_rule', larger])
  await page.reload()
  await expect(strip(page)).toContainText('6 kayıt değişecek (Weld).')
  await expect(second).toHaveCount(0)
  await rules.locator('.grid-body > [data-row="0"] [data-column="1"]').click()

  await test.step('which, what it said, who has deleted it and when', async () => {
    await button(page, 'Silinenler').click()
    const row = rowOf(page, 'NDT-002')
    await expect(row).toContainText('BW kaynaklarında, 6 inç ve üstünde: VT %100, RT %20')
    await expect(row).toContainText(/Ece Örnek sildi, \d\d\.\d\d\.\d{4} \d\d:\d\d/)
    await fits(page)
  })

  await test.step('back: it is in the table with its number, and the strip has nothing left to say', async () => {
    let sent = 0
    page.on('request', (request) => {
      if (BACK.test(new URL(request.url()).pathname)) sent += 1
    })
    await expect(back(page, 'NDT-002')).toBeEnabled()
    await back(page, 'NDT-002').dblclick()
    await expect(rowOf(page, 'NDT-002')).toContainText('Geri getirildi')
    expect(sent).toBe(1)
    await expect(second).toContainText('NDT-002')
    await expect(strip(page)).toHaveText('')
    await fits(page)
    await page.keyboard.press('Escape')
    await expect(bin(page)).toBeHidden()
    await expect(status(page)).toContainText('NDT-002 geri geldi.')
    await expect(rules.locator('.grid-body > [data-row="0"] [data-column="1"]')).toBeFocused()
  })

  await test.step('Ctrl+Z is about that: asked, and left at that it stays', async () => {
    await page.keyboard.press('Control+z')
    const question = page.getByRole('dialog', { name: 'NDT-002 silinsin mi?', exact: true })
    await expect(question).toContainText('silinmiş NDT-002 kaydını geri getirmekti.')
    await expect(button(question, 'Vazgeç')).toBeEnabled()
    await button(question, 'Vazgeç').click()
    await expect(second).not.toHaveClass(/is-deleted/)
    await page.keyboard.press('Control+z')
    await expect(button(question, 'Kaydı sil')).toBeEnabled()
    await button(question, 'Kaydı sil').click()
    await expect(second).toHaveClass(/is-deleted/)
    await expect(strip(page)).toContainText('6 kayıt değişecek (Weld).')
  })

  await test.step('and it is in the list again, as theirs', async () => {
    await button(page, 'Silinenler').click()
    await expect(rowOf(page, 'NDT-002')).toContainText('Can Deneme sildi,')
  })
})

test('a weld whose number somebody else has now, or whose drawing is deleted, does not come back', async ({
  visitor,
  installation,
}) => {
  const { owner, guest, who, company, project, welds, at } = await site(visitor, installation, [
    'Ela Örnek',
    'Efe Deneme',
  ])
  const { page } = guest
  await owner.page.goto('/')
  await page.goto(at('weld_log'))
  await expectPage(page, 'Weld log')
  const [taken, free] = ['ISO-01001 / SP-01 / W03', 'ISO-01001 / SP-01 / W04']

  // A drawing with one weld, and both of them are deleted.
  const iso = await addRecord(owner, project, 'isometric', { iso_no: 'ISO-02001', revision: '0' })
  const lone = await addRecord(owner, project, 'weld', {
    ...{ company, iso: { id: iso }, weld_no: 'W01', weld_type: 'bw' },
  })
  for (const one of [lone, welds[2], welds[3]])
    await deleteRecord(owner, project, ['weld', one ?? ''])
  await deleteRecord(owner, project, ['isometric', iso])
  const numbers = await page.request.post(`/api/projects/${project.projectId}/record-search`, {
    data: { text: 'ISO-01001' },
    headers: { origin: new URL(page.url()).origin },
  })
  const { data } = (await numbers.json()) as {
    data: { rows: { type: string; id: string; key: string }[] }
  }
  const idOf = (type: string, key: string): string =>
    data.rows.find((one) => one.type === type && one.key === key)?.id ?? ''
  await addRecord(owner, project, 'weld', {
    ...{ company, iso: { id: idOf('isometric', 'ISO-01001') } },
    ...{ spool: { id: idOf('spool', 'ISO-01001 / SP-01') }, weld_no: 'W03', weld_type: 'bw' },
  })

  await page.reload()
  await typeAt(page, 0, 'Diameter', '5')
  await page.keyboard.press('Enter')
  await expect(status(page)).toContainText('Kaydedildi')

  await test.step('why, each under its own row; the button stays, and the one after comes back', async () => {
    await button(page, 'Silinenler').click()
    // the one that was deleted last is the first
    const names = bin(page).locator('.bin-number')
    await expect(names).toHaveText([free, taken, 'ISO-02001 / W01'])
    const refusal = '409 POST /api/projects/:id/records/weld/:id/restore'
    guest.expectRefusal(refusal)
    await expect(back(page, taken)).toBeEnabled()
    await back(page, taken).click()
    await expect(rowOf(page, taken)).toContainText(
      'Bu numara bu arada başka bir kayda verilmiş. Geri getirmek için önce o kaydın numarasını değiştirin.',
    )
    await expect(back(page, 'ISO-02001 / W01')).toBeEnabled()
    guest.expectRefusal(refusal)
    await back(page, 'ISO-02001 / W01').click()
    await expect(rowOf(page, 'ISO-02001 / W01')).toContainText(
      'Bağlı olduğu kayıt da silinmiş. Önce onu geri getirin.',
    )
    await fits(page)
    await expect(back(page, free)).toBeEnabled()
    await back(page, free).click()
    await expect(rowOf(page, free)).toContainText('Geri getirildi')
    await expect(back(page, taken)).toHaveText('Geri getir')
    await button(bin(page), 'Silinenleri kapat').click()
  })

  await test.step('they are in the cell they were in, and "Undo" asks about the weld before the cell', async () => {
    await expect(await cell(page, 1, 'Diameter')).toBeFocused()
    await expect(cellBox(page)).toHaveCount(0)
    await page.keyboard.press('Control+z')
    // the whole number: there is a W04 in many drawings
    await expect(
      page.getByRole('dialog', { name: 'ISO-01001 / SP-01 / W04 silinsin mi?', exact: true }),
    ).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(await cell(page, 0, 'Diameter')).toContainText('5 in')
  })

  await test.step('on a phone it is the whole screen', async () => {
    const phone = await visitor(PHONE)
    const { page } = phone
    await page.goto('/')
    await signIn(page, who)
    await expectPage(page, 'Projelerim')
    await page.goto(at('weld_log'))
    await expect(button(page, 'Silinenler')).toBeEnabled()
    // the buttons over the table are in one line: what stands under it stays on the screen
    const over = page.locator('.grid-tools').getByRole('button')
    const tops = (await over.all()).map(async (one) => (await one.boundingBox())?.y)
    expect(new Set(await Promise.all(tops)).size).toBe(1)
    await button(page, 'Silinenler').tap()
    await expect(rowOf(page, taken)).toBeVisible()
    expect(await bin(page).boundingBox()).toMatchObject({ x: 0, y: 0, width: 390, height: 844 })
    expect(await overflowOf(page)).toEqual([])
    const low = await lowTargetsOf(page)
    expect(low.filter((one) => /Geri getir|Silinenler/.test(one))).toEqual([])
  })
})

test('whatever they do while it is on its way, they are told what became of it', async ({
  visitor,
  installation,
}) => {
  const { owner, guest, project, welds, at } = await site(visitor, installation, [
    'Esra Örnek',
    'Eren Deneme',
  ])
  const { page } = guest
  await owner.page.goto('/')
  for (const one of welds.slice(1, 4)) await deleteRecord(owner, project, ['weld', one])
  await page.goto(at('isometrics'))
  await page.getByRole('link', { name: 'Weld log', exact: true }).first().click()
  await typeAt(page, 0, 'Diameter', '5')
  await page.keyboard.press('Enter')
  await expect(status(page)).toContainText('Kaydedildi')
  const [w02, w03, w04] = ['W02', 'W03', 'W04'].map((no) => `ISO-01001 / SP-01 / ${no}`)

  await test.step('closed on the way: it goes at once, and the line says so, and then that it is back', async () => {
    let answer = (): void => undefined
    const isAsked = new Promise<void>((resolve) => {
      answer = resolve
    })
    await page.route(BACK, async (route) => {
      await isAsked
      await route.continue()
    })
    await button(page, 'Silinenler').click()
    await expect(back(page, w02 ?? '')).toBeEnabled()
    await back(page, w02 ?? '').click()
    await expect(rowOf(page, w02 ?? '')).toContainText('Getiriliyor')
    for (let press = 0; press < 3; press += 1) await page.keyboard.press('Escape')
    await expect(bin(page)).toBeHidden()
    await expect(status(page)).toContainText('W02 geri getiriliyor…')
    answer()
    await expect(status(page)).toContainText('W02 geri geldi.')
    await page.unroute(BACK)
    await button(page, 'Silinenler').click()
    await expect(rowOf(page, w03 ?? '')).toBeVisible()
    await expect(rowOf(page, w02 ?? '')).toHaveCount(0)
  })

  await test.step('back in the browser, and the answer is lost: "Undo" does not take the older cell', async () => {
    guest.mayBeOffline()
    // The server does it, and nobody is told; nor can the record be looked at.
    await page.route(BACK, async (route) => {
      await route.fetch()
      await route.abort()
    })
    await page.route(/\/records\/weld\/[0-9a-f-]{36}$/, (route) => route.abort())
    await expect(back(page, w03 ?? '')).toBeEnabled()
    await back(page, w03 ?? '').click()
    await page.goBack()
    await expect(bin(page)).toBeHidden()
    await page.getByRole('link', { name: 'Weld log', exact: true }).first().click()
    await expect(status(page)).toContainText(
      'W03 kaydının geri gelip gelmediği bilinmiyor, tabloya bakın.',
    )
    // and there it is
    await expect(page.locator('.grid-body > [data-row="2"]')).toContainText('W03')
    await (await cell(page, 0, 'Diameter')).click()
    await page.keyboard.press('Control+z')
    await expect(status(page)).toContainText('bilinmiyor')
    await expect(await cell(page, 0, 'Diameter')).toContainText('5 in')
    await page.unrouteAll()
  })

  await test.step('without an answer, but the record can be looked at: it is said to be back', async () => {
    let lost = 2
    await page.route(BACK, async (route) => {
      lost -= 1
      if (lost < 0) {
        await route.continue()
        return
      }
      await route.fetch()
      await route.abort()
    })
    await button(page, 'Silinenler').click()
    await expect(back(page, w04 ?? '')).toBeEnabled()
    await back(page, w04 ?? '').click()
    await expect(rowOf(page, w04 ?? '')).toContainText('Geri getirildi')
    await page.keyboard.press('Escape')
    await expect(status(page)).toContainText('W04 geri geldi.')
    await expect(page.locator('.grid-body > [data-row="3"]')).toContainText('W04')
    await page.keyboard.press('Control+z')
    // the whole number: there is a W04 in many drawings
    await expect(
      page.getByRole('dialog', { name: 'ISO-01001 / SP-01 / W04 silinsin mi?', exact: true }),
    ).toBeVisible()
  })
})

test('two of one number are told apart, and one that comes late is not passed over by "Undo"', async ({
  visitor,
  installation,
}) => {
  const { owner, guest, company, project, welds, at } = await site(visitor, installation, [
    'Eylül Örnek',
    'Emre Deneme',
  ])
  const { page } = guest
  guest.mayBeOffline()
  await owner.page.goto('/')
  const [w02, w03, w05] = ['W02', 'W03', 'W05'].map((no) => `ISO-01001 / SP-01 / ${no}`)
  await page.goto(at('isometrics'))
  await page.getByRole('link', { name: 'Weld log', exact: true }).first().click()
  await typeAt(page, 0, 'Diameter', '5')
  await page.keyboard.press('Enter')
  await expect(status(page)).toContainText('Kaydedildi')

  await test.step('two of one number: by what stands in the table', async () => {
    const read = await page.request.get(
      `/api/projects/${project.projectId}/records/weld/${welds[4] ?? ''}`,
    )
    const { data } = (await read.json()) as {
      data: { values: Record<'iso' | 'spool', { items: { id: string }[] }> }
    }
    const linkOf = (name: 'iso' | 'spool'): object => ({ id: data.values[name].items[0]?.id })
    await deleteRecord(owner, project, ['weld', welds[4] ?? ''])
    const twin = await addRecord(owner, project, 'weld', {
      ...{ company, iso: linkOf('iso'), spool: linkOf('spool'), weld_no: 'W05' },
      ...{ weld_type: 'fw', size_inch: 24 },
    })
    await deleteRecord(owner, project, ['weld', twin])
    await button(page, 'Silinenler').click()
    const rows = rowOf(page, w05 ?? '')
    await expect(rows).toHaveCount(2)
    await expect(rows.nth(0)).toContainText('Fillet weld (FW), 24 in')
    await expect(rows.nth(1)).not.toContainText('24 in')
    const names = await rows
      .getByRole('button')
      .evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')))
    expect(new Set(names).size).toBe(2)
    await fits(page)
    await page.keyboard.press('Escape')
  })

  for (const one of welds.slice(1, 3)) await deleteRecord(owner, project, ['weld', one])
  /** What the server has not heard of, it does when this is called. */
  let comes: (() => Promise<unknown>) | null = null
  const lose = async (): Promise<void> => {
    comes = null
    await page.route(BACK, async (route) => {
      const request = route.request()
      const headers = { origin: new URL(page.url()).origin }
      const data = request.postDataJSON() as object
      comes ??= () => page.request.post(request.url(), { data, headers })
      await route.abort()
    })
  }
  const late = async (): Promise<void> => {
    expect(((await comes?.()) as { ok(): boolean } | undefined)?.ok()).toBe(true)
    await page.unrouteAll()
  }
  const olderStays = async (): Promise<void> => {
    await (await cell(page, 0, 'Diameter')).click()
    await page.keyboard.press('Control+z')
    await expect(status(page)).toContainText('bilinmiyor')
    await expect(await cell(page, 0, 'Diameter')).toContainText('5 in')
  }
  const NOT_YET = 'henüz geri gelmedi: cevap gelmedi, az önce bakıldığında silinmişler arasındaydı.'

  await test.step('the window is closed, and then it comes', async () => {
    await lose()
    guest.expectRefusal('404 GET /api/projects/:id/records/weld/:id')
    await button(page, 'Silinenler').click()
    await expect(back(page, w02 ?? '')).toBeEnabled()
    await back(page, w02 ?? '').click()
    await expect(rowOf(page, w02 ?? '')).toContainText('hâlâ silinmişler arasında')
    await button(bin(page), 'Silinenleri kapat').click()
    await expect(status(page)).toContainText(`W02 ${NOT_YET}`)
    await late()
    await button(page, 'Yenile').click()
    await expect(page.locator('.grid-body > [data-row="1"]')).toContainText('W02')
    await olderStays()
  })

  await test.step('the page is left, and then it comes', async () => {
    await lose()
    guest.expectRefusal('404 GET /api/projects/:id/records/weld/:id')
    await button(page, 'Silinenler').click()
    await expect(back(page, w03 ?? '')).toBeEnabled()
    const looked = page.waitForResponse((answer) => answer.status() === 404)
    await back(page, w03 ?? '').click()
    await page.goBack()
    await looked
    await late()
    await page.getByRole('link', { name: 'Weld log', exact: true }).first().click()
    await expect(status(page)).toContainText(`W03 ${NOT_YET}`)
    await expect(page.locator('.grid-body > [data-row="2"]')).toContainText('W03')
    await olderStays()
  })
})

test('whoever may not delete has no such button, and the server says no', async ({
  visitor,
  installation,
}) => {
  const names = ['Eda Örnek', 'Ege Deneme'] as const
  const { guest, project, at } = await site(visitor, installation, names, 'qc_inspector')
  const { page } = guest
  await page.goto(at('weld_log'))
  await cell(page, 1, 'Diameter')
  await expect(button(page, 'Sütunlar')).toBeVisible()
  await expect(button(page, 'Silinenler')).toHaveCount(0)
  const answer = await page.request.post(`/api/projects/${project.projectId}/records/weld/query`, {
    data: { deleted: true },
    headers: { origin: new URL(page.url()).origin },
  })
  expect(answer.status()).toBe(403)
})
