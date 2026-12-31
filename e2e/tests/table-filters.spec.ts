import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { person } from '../src/people.ts'
import { accept, addParty, invite, openProject, register } from '../src/requests.ts'
import {
  button,
  comeBackToTheTab,
  expectPage,
  expectPath,
  expectSignedInAs,
  historyOf,
  link,
  menu,
} from '../src/screens.ts'
import { numbersOf, weldLog } from '../src/weld-log.ts'

// Asking the table of records (decision 0021, 6-1c-2): a made-up weld log of two companies, filtered,
// searched and put in order; what of it stays with the page, and what the next person sees of it.

test.use({ installationName: 'table-filters' })

const [OURS, THEIRS] = ['Taşeron Bir', 'Taşeron İki']
/** 23 drawings of ten welds, one to a company in turn; the tenth of each is not welded yet. */
const WELDS = 230

const table = (page: Page): Locator => page.getByRole('grid', { name: 'Weld log', exact: true })
const rowAt = (page: Page, row: number): Promise<readonly string[]> =>
  table(page)
    .locator(`[data-row="${String(row)}"]`)
    .getByRole('gridcell')
    .allInnerTexts()
    .then((texts) => texts.slice(0, 4))
const expectRow = (page: Page, row: number, says: readonly string[]): Promise<void> =>
  expect.poll(() => rowAt(page, row)).toEqual(says)
const expectNumber = (page: Page, row: number, no: string): Promise<void> =>
  expect.poll(async () => (await rowAt(page, row))[2]).toBe(no)
const count = (page: Page, n: number): Promise<void> =>
  expect(page.locator('main .grid-count')).toHaveText(`${String(n)} kayıt`)
const search = (page: Page): Locator => page.getByRole('textbox', { name: 'Numarayla ara' })
/** All the filters of the weld log stand in the row here (the owner of the project, 24 December 2026). */
const DESK = { viewport: { width: 1440, height: 900 } }
const heading = (page: Page, name: string): Locator =>
  page.getByRole('columnheader', { name, exact: true })

test('what is asked of the weld log holds at once, stays with the page, and is nobody else’s', async ({
  visitor,
  installation,
}) => {
  const owner = await visitor(DESK)
  const guest = await visitor(DESK)
  const [ada, can, eda] = [person('Ada Örnek'), person('Can Deneme'), person('Eda Sonraki')]
  await register(owner, ada)
  await register(guest, can)
  const project = await openProject(owner, { account: 'Örnek Montaj', project: 'Deneme Sahası' })
  const [ours, theirs] = [
    await addParty(owner, project, OURS, 'subcontractor'),
    await addParty(owner, project, THEIRS, 'subcontractor'),
  ]
  const choice = { partyId: theirs, roleKeys: ['subcon_quality'] }
  await accept(guest, await invite(owner, project, can.email, choice))
  const forEda = await invite(owner, project, eda.email, choice)
  await installation.addRecords(
    weldLog({
      projectId: project.projectId,
      companies: [
        { id: ours, welder: 'K-014' },
        { id: theirs, welder: 'K-021' },
      ],
      welds: WELDS,
      isWelded: (n) => n % 10 !== 9,
    }),
  )
  const path = `/projects/${project.projectId}/m/weld_log`
  const { page } = owner
  await page.goto(path)
  await expectPage(page, 'Weld log')
  await count(page, 230)
  for (const name of ['Hazır süzgeçler', 'Firma', 'Area', 'Weld date', 'Diğer süzgeçler']) {
    const words = button(page, name).locator('.filter-button-text')
    await expect(words, name).toBeVisible()
    expect(await words.evaluate((one) => one.scrollWidth <= one.clientWidth), name).toBe(true)
  }

  await test.step('by a company, with the ready filter and by a part of the number', async () => {
    await button(page, 'Firma').click()
    const box = page.getByRole('dialog', { name: 'Firma' })
    await box.getByRole('checkbox', { name: THEIRS }).check()
    await count(page, 110)
    await expectRow(page, 0, [...numbersOf(10), THEIRS])
    await page.keyboard.press('Escape')
    await expect(box).toHaveCount(0)
    await expect(button(page, `Firma: ${THEIRS}`)).toBeFocused()

    await button(page, 'Hazır süzgeçler').click()
    await page.getByRole('radio', { name: 'Welded' }).check()
    await count(page, 99)
    await page.keyboard.press('Escape')

    await search(page).fill('w03')
    await count(page, 11)
    await expectRow(page, 0, [...numbersOf(12), THEIRS])
    await search(page).fill('W0')
    await count(page, 99)
  })

  await test.step('in the order of a heading, with the mouse and with the keyboard', async () => {
    // Far to the right: drawn only once it is come to.
    await button(page, 'Sütunlar').click()
    await page.keyboard.type('weld date')
    await page.keyboard.press('Enter')
    await heading(page, 'Weld date').click()
    await expect(heading(page, 'Weld date')).toHaveAttribute('aria-sort', 'ascending')
    await expectNumber(page, 0, 'W01')
    await page.keyboard.press('Enter')
    await expect(heading(page, 'Weld date')).toHaveAttribute('aria-sort', 'descending')
    await expectNumber(page, 0, 'W09')
    await expect(heading(page, 'Weld date')).toBeFocused()
  })

  const saved = new URL(page.url()).searchParams.get('saved') ?? ''
  const asked = `${path}?sort=-weld_date&saved=${saved}`
  await test.step('the address has ids of the definition alone, and no request has more', async () => {
    expect(saved).toMatch(/^f_[0-9a-f]{12}$/)
    await expectPath(page, asked)
    // The name of a built file ends in a hash, which may have any two letters in it.
    const asks = owner.asked().filter((one) => !one.includes('/assets/'))
    const addresses = [...asks, await historyOf(owner)].join('\n')
    for (const word of ['W0', 'w03', theirs, 'Ta%C5%9Feron']) expect(addresses).not.toContain(word)
  })

  const expectAsked = async (one: Page): Promise<void> => {
    await expect(button(one, `Firma: ${THEIRS}`)).toBeVisible()
    await expect(button(one, 'Welded')).toBeVisible()
    await expect(search(one)).toHaveValue('W0')
    await expect(heading(one, 'Weld date')).toHaveAttribute('aria-sort', 'descending')
    await count(one, 99)
  }
  /** The first row in sight, by the pixels the table is scrolled down. */
  const top = (): Promise<number> =>
    table(page)
      .locator('..')
      .evaluate((one) => one.scrollTop)

  await test.step('a reload and the back button bring all of it back, and the place', async () => {
    await table(page).hover()
    await page.mouse.wheel(0, 1_600)
    await expect.poll(top).toBeGreaterThan(1_500)
    await expect
      .poll(() => page.evaluate(() => JSON.stringify(window.history.state)))
      .toMatch(/"row":(?:3|4)\d/)
    await page.reload()
    await expectAsked(page)
    await expect.poll(top).toBeGreaterThan(1_400)

    await link(menu(page), 'Site inspections').click()
    await expectPage(page, 'Site inspections')
    await page.goBack()
    await expectPage(page, 'Weld log')
    await expectAsked(page)
    await expect.poll(top).toBeGreaterThan(1_400)
  })

  await test.step('coming back to the tab reads the rows again and moves nothing', async () => {
    const before = await top()
    const cell = table(page).locator('[data-row="40"] [data-column="2"]')
    await cell.click()
    const said = await cell.innerText()
    const answered = page.waitForResponse((response) => response.url().endsWith('/weld/query'))
    await comeBackToTheTab(page)
    await answered
    await expect(table(page).locator(':focus')).toHaveText(said)
    expect(Math.abs((await top()) - before)).toBeLessThan(200)
  })

  await test.step('somebody who is sent the address has its order, and nothing that was typed', async () => {
    const { page: other } = guest
    await other.goto(asked)
    await expectPage(other, 'Weld log')
    // Everything they may see but what is not welded: the ready filter is of the definition.
    await count(other, 99)
    await expect(search(other)).toHaveValue('')
    await expect(button(other, 'Firma')).toBeVisible()
    await button(other, 'Firma').click()
    const names = other.getByRole('dialog', { name: 'Firma' }).getByRole('checkbox')
    await expect(names).toHaveCount(2)
    await expect(other.locator('main')).not.toContainText(OURS)
  })

  await test.step('the next person at this computer sees nothing of it, though this window was never left', async () => {
    const next = await owner.context.newPage()
    const tab = { ...owner, page: next }
    await register(tab, eda)
    await accept(tab, forEda)
    // Side by side: only the next question of the first window tells it that the session is another's.
    await expectSignedInAs(page, ada)
    await button(page, 'Yenile').click()
    await expectSignedInAs(page, eda)
    await count(page, 99)
    await expect(search(page)).toHaveValue('')
    await expect(button(page, 'Firma')).toBeVisible()
    await expect(page.locator('main')).not.toContainText(OURS)
    expect(await page.evaluate(() => JSON.stringify(window.history.state))).not.toContain('W0')
  })
})

test('what is typed is left to whoever types it, and what cannot be read is said', async ({
  visitor,
  installation,
}) => {
  test.setTimeout(90_000)
  const LONG = 'Uydurma Çelik Konstrüksiyon ve Boru Montaj Taahhüt Anonim Şirketi'
  const owner = await visitor(DESK)
  const { page } = owner
  await register(owner, person('Ece Deneme'))
  const project = await openProject(owner, { account: 'Uydurma Montaj', project: 'İkinci Saha' })
  const long = await addParty(owner, project, LONG, 'subcontractor')
  const companies = [{ id: long, welder: 'K-014' }]
  await installation.addRecords(weldLog({ projectId: project.projectId, companies, welds: WELDS }))
  await page.goto(`/projects/${project.projectId}/m/weld_log`)
  await expectPage(page, 'Weld log')
  await count(page, 230)

  await test.step('a day typed slowly, changed, half gone, pasted and picked', async () => {
    await button(page, 'Weld date').click()
    const [from, to] = [page.getByLabel('İlk gün'), page.getByLabel('Son gün')]
    const clear = button(page.getByRole('dialog', { name: 'Weld date' }), 'Temizle')
    for (const delay of [50, 350, 600]) {
      await from.focus()
      await page.keyboard.type('05122026', { delay })
      await count(page, 194)
      await expect(from).toHaveValue('2026-12-05')
      await clear.click()
      await count(page, 230)
      await expect(from).toHaveValue('')
    }
    const typeAndHalve = async (): Promise<void> => {
      await from.focus()
      await page.keyboard.type('05122026')
      await count(page, 194)
      await from.click({ position: { x: 15, y: 15 } })
      await page.keyboard.press('Backspace')
    }
    const isHalf = (): Promise<boolean> =>
      from.evaluate((one) => (one as HTMLInputElement).validity.badInput)
    await typeAndHalve()
    expect(await isHalf()).toBe(true)
    await clear.click()
    await count(page, 230)
    expect(await isHalf()).toBe(false)
    await typeAndHalve()
    // The day alone is gone: the filter stays until there is another date.
    await to.focus()
    await expect(page.getByRole('alert')).toHaveText('Tarihi tam yazın; yıl dört haneli olsun.')
    await count(page, 194)
    await from.click({ position: { x: 15, y: 15 } })
    await page.keyboard.type('07', { delay: 350 })
    await count(page, 170)
    await expect(page.getByRole('alert')).toHaveCount(0)

    await owner.context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.evaluate(() => navigator.clipboard.writeText('09.12.2026'))
    await page.keyboard.press('Control+v')
    await count(page, 146)
    await expect(from).toHaveValue('2026-12-09')
    // The box of the browser: a day further on.
    await page.keyboard.press('Alt+ArrowDown')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Enter')
    await expect(from).toHaveValue('2026-12-10')
    await count(page, 134)
    await clear.click()
    await count(page, 230)
    await page.keyboard.press('Escape')
  })

  await test.step('equal rows stand in the order of the table', async () => {
    await heading(page, 'Firma').click()
    await expect(heading(page, 'Firma')).toHaveAttribute('aria-sort', 'ascending')
    for (const row of [0, 1, 10, 11]) await expectRow(page, row, [...numbersOf(row), LONG])
  })

  await test.step('the tools have one row, and two where a name would be cut or no filter fits', async () => {
    const tools = page.locator('.grid-tools')
    /** The buttons whose words are not all there; what a filter is set to may be cut, its name not. */
    const cutNames = (): Promise<readonly string[]> =>
      tools.locator('.filter-button').evaluateAll((all) =>
        all.flatMap((one) => {
          const text = one.querySelector('.filter-button-text')
          if (text === null) return []
          const words = text.textContent
          const at = words.indexOf(': ')
          const name = document.createRange()
          name.selectNodeContents(text)
          if (at >= 0) name.setEnd(text.firstChild ?? text, at + 1)
          const { right } = text.getBoundingClientRect()
          return name.getBoundingClientRect().right > right + 0.5 ? [words] : []
        }),
      )
    /** By the width of the window. */
    const expectHeights = async (heights: Readonly<Record<number, number>>): Promise<void> => {
      for (const [width, height] of Object.entries(heights)) {
        await page.setViewportSize({ width: Number(width), height: 900 })
        // The bar is drawn once in the new width before it is measured: that height is nobody's.
        await page.evaluate(async () => {
          for (let n = 0; n < 5; n += 1) await new Promise((drawn) => requestAnimationFrame(drawn))
        })
        const now = async (): Promise<unknown> => (await tools.boundingBox())?.height
        await expect.poll(now, width).toBe(height)
        expect(await cutNames(), width).toEqual([])
      }
    }
    await expectHeights({
      1440: 40,
      1280: 40,
      1024: 88,
      900: 88,
      800: 88,
      740: 88,
      701: 88,
      360: 88,
    })
    // Two rows, and the filters stand in the second by their names.
    for (const width of [1024, 740, 701]) {
      await page.setViewportSize({ width, height: 900 })
      for (const name of ['Hazır süzgeçler', 'Firma', 'Area', 'Weld date']) {
        await expect(button(page, name), `${name}, ${String(width)}`).toBeVisible()
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 })
    await button(page, 'Firma').click()
    await page.getByRole('checkbox', { name: LONG }).check()
    await page.keyboard.press('Escape')
    await expectHeights({ 1440: 40, 1280: 40, 1024: 88, 900: 88, 800: 88, 701: 88, 360: 88 })
    await page.setViewportSize({ width: 1440, height: 900 })
    await button(page, 'Süzgeçleri temizle').click()
    await expect(button(page, 'Firma')).toBeVisible()
  })

  await test.step('rows that cannot be read are not those of the question before', async () => {
    const [rows, number] = ['query', 'count'].map((what) => `**/records/weld/${what}`)
    const refuse = { status: 400, json: { error: { code: 'validation_failed' } } }
    for (const [at, what] of [
      [rows, 'query'],
      [number, 'count'],
    ] as const) {
      await page.route(at ?? '', (route) => route.fulfill(refuse))
      owner.expectRefusal(`400 POST /api/projects/:id/records/weld/${what}`)
    }
    await search(page).fill('W03')
    await expect(page.getByRole('alert')).toContainText('Satırlar okunamadı.')
    await expect(page.locator('main .grid-count')).toHaveText('Kayıt sayısı alınamadı')
    await expect(table(page).getByRole('gridcell')).toHaveCount(0)
    await page.unrouteAll()
    await button(page, 'Yeniden dene').click()
    await count(page, 23)
    await expectNumber(page, 0, 'W03')
  })

  await test.step('records without a number are not looked for by one', async () => {
    await link(menu(page), 'Isometrics').click()
    await expectPage(page, 'Isometrics')
    await expect(search(page)).toBeVisible()
    await link(page.locator('main'), 'Extracted welds').click()
    await expect(page.getByRole('grid', { name: 'Extracted welds', exact: true })).toBeVisible()
    await expect(search(page)).toHaveCount(0)
  })
})
