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
const heading = (page: Page, name: string): Locator =>
  page.getByRole('columnheader', { name, exact: true })

test('what is asked of the weld log holds at once, stays with the page, and is nobody else’s', async ({
  visitor,
  installation,
}) => {
  const owner = await visitor({ viewport: { width: 1440, height: 900 } })
  const guest = await visitor({ viewport: { width: 1440, height: 900 } })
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
    await button(page, 'Sütuna git').click()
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
    const addresses = [...owner.asked(), await historyOf(owner)].join('\n')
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
