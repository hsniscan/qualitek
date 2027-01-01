import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { person } from '../src/people.ts'
import { accept, addParty, invite, openProject, register, type Project } from '../src/requests.ts'
import { button, card, expectPage, expectPath, link, menu } from '../src/screens.ts'
import { numbersOf, weldLog } from '../src/weld-log.ts'

// The first table of records (decision 0021, 6-1c-1): a made-up weld log of two companies, read by the
// owner of the account and by somebody of one of them.

test.use({ installationName: 'weld-log' })

const [OURS, THEIRS] = ['Taşeron Bir', 'Taşeron İki']
/** 23 drawings of ten welds, one to a company in turn. */
const WELDS = 230
/** The request for how many there are. */
const COUNT = /\/records\/weld\/count$/

const table = (page: Page, name = 'Weld log'): Locator =>
  page.getByRole('grid', { name, exact: true })
/** What the first cells of a row say: the drawing, the spool, the number and the company. */
const rowAt = (page: Page, row: number): Promise<readonly string[]> =>
  table(page)
    .locator(`[data-row="${String(row)}"]`)
    .getByRole('gridcell')
    .allInnerTexts()
    .then((texts) => texts.slice(0, 4))
const expectRow = (page: Page, row: number, says: readonly string[]): Promise<void> =>
  expect.poll(() => rowAt(page, row)).toEqual(says)
const count = (page: Page, text: string): Promise<void> =>
  expect(page.locator('main .grid-count')).toHaveText(text)
const toTheStart = (page: Page): Promise<void> =>
  table(page)
    .locator('..')
    .evaluate((one) => {
      one.scrollTop = 0
    })
const toTheEnd = (page: Page): Promise<void> =>
  table(page)
    .locator('..')
    .evaluate((one) => {
      one.scrollTop = one.scrollHeight
    })

test('each person finds the welds that are theirs to see, and as many as are counted', async ({
  visitor,
  installation,
}) => {
  const owner = await visitor({ viewport: { width: 1440, height: 900 } })
  const guest = await visitor({ viewport: { width: 1440, height: 900 } })
  const someone = person('Can Deneme')
  await register(owner, person('Ayşe Örnek'))
  await register(guest, someone)
  const names = { account: 'Örnek Montaj', project: 'Deneme Terminali' }
  const project: Project = await openProject(owner, names)
  const [ours, theirs] = [
    await addParty(owner, project, OURS, 'subcontractor'),
    await addParty(owner, project, THEIRS, 'subcontractor'),
  ]
  const choice = { partyId: theirs, roleKeys: ['subcon_quality'] }
  await accept(guest, await invite(owner, project, someone.email, choice))
  await installation.addRecords(
    weldLog({
      projectId: project.projectId,
      companies: [
        { id: ours, welder: 'K-014' },
        { id: theirs, welder: 'K-021' },
      ],
      welds: WELDS,
    }),
  )
  const base = `/projects/${project.projectId}`
  const { page } = owner

  await test.step('the project opens with it, all of it for the owner', async () => {
    await page.goto(base)
    await expectPage(page, 'Weld log')
    await expectPath(page, `${base}/m/weld_log`)
    await expectRow(page, 0, [...numbersOf(0), OURS])
    await expectRow(page, 10, [...numbersOf(10), THEIRS])
    await count(page, '230 kayıt')
    await expect(button(page, 'Excel’den yapıştır')).toHaveCount(0)
    await toTheEnd(page)
    await expectRow(page, 229, [...numbersOf(229), OURS])
    // Neither the welds nor what was asked about them stands in an address.
    expect(owner.asked().join('\n')).not.toContain('ISO-')
  })

  await test.step('a column is found by its group, and says why it is empty', async () => {
    await button(page, 'Sütunlar').click()
    await page.keyboard.type('rt result')
    const found = page.getByRole('dialog', { name: 'Sütunlar' }).getByRole('listitem')
    await expect(found).toHaveCount(1)
    await expect(found).toContainText('RT (Radiography), Result')
    await page.keyboard.press('Enter')
    const cell = table(page).locator(':focus')
    await expect(cell).toBeInViewport()
    await page.getByRole('columnheader', { name: /^RT \(Radiography\), Result/ }).click()
    await expect(page.locator('.grid-note')).toContainText('Şimdilik yalnız Excel’den dolar')
  })

  await test.step('somebody of a subcontractor has their own alone, also after a reload', async () => {
    const { page: own } = guest
    const expectTheirs = async (): Promise<void> => {
      await count(own, '110 kayıt')
      await expect(own.locator('main')).not.toContainText(OURS)
    }
    await own.goto(`${base}/m/weld_log`)
    await expectRow(own, 0, [...numbersOf(10), THEIRS])
    await expectTheirs()
    await toTheEnd(own)
    await expectRow(own, 109, [...numbersOf(219), THEIRS])
    await expectTheirs()
    // The table keeps its place once it has come to rest, and begins there again.
    await expect
      .poll(() => own.evaluate(() => JSON.stringify(window.history.state)))
      .toMatch(/"row":[1-9]/)
    // The rows come before their number: the place is in the last screen, longer than what is read by then.
    let answer = (): void => undefined
    const isCounted = new Promise<void>((resolve) => {
      answer = resolve
    })
    await own.route(COUNT, async (route) => {
      await isCounted
      await route.continue()
    })
    await own.reload()
    await expect(table(own).locator('.grid-body > [data-row]').first()).toContainText('W')
    answer()
    await expectRow(own, 109, [...numbersOf(219), THEIRS])
    await own.unroute(COUNT)
    await expectTheirs()
    await toTheStart(own)
    await expectRow(own, 0, [...numbersOf(10), THEIRS])
    await expectTheirs()
  })

  await test.step('a list that leans on what does not run yet, or not on every record, says so, with rows in it', async () => {
    await link(menu(page), 'Site inspections').click()
    const note = page.getByRole('note')
    await expect(note).toHaveText(
      'Bu liste muayene adımlarına göre süzülür. Adımlar henüz programda yok; liste şimdilik doğru ayrılmaz.',
    )
    await count(page, '230 kayıt')
    await page.goto(`${base}/m/ndt/ndt_rules_grid`)
    await count(page, '0 kayıt')
    // This person puts the rules to the records that stand: a strip says how many wait (standing-rules.spec.ts).
    await expect(note).toHaveCount(0)
    await expect(page.locator('main')).toContainText('Bu tabloda henüz kayıt yok.')
  })

  await test.step('what happened at the steps is no table of records: its screen is still to come', async () => {
    await page.goto(`${base}/m/inspections/rejected_inspections_grid`)
    await expect(card(page, 'Bu ekran hazırlanıyor')).toBeVisible()
    await expect(page.getByRole('grid')).toHaveCount(0)
  })
})

test('two tabs of one person fill at the same time, and "busy" is not said', async ({
  visitor,
  installation,
}) => {
  const owner = await visitor()
  await register(owner, person('Deniz Örnek'))
  const names = { account: 'Numune Yapı', project: 'Numune Sahası' }
  const project = await openProject(owner, names)
  const company = await addParty(owner, project, OURS, 'subcontractor')
  const companies = [{ id: company, welder: 'K-014' }]
  await installation.addRecords(weldLog({ projectId: project.projectId, companies, welds: 150 }))
  owner.mayBeBusy()
  const pages = [owner.page, await owner.context.newPage(), await owner.context.newPage()]
  // Three of them ask six questions at once, and the server takes three; the ones it refused come again.
  await Promise.all(pages.map((page) => page.goto(`/projects/${project.projectId}/m/weld_log`)))
  for (const page of pages) {
    await count(page, '150 kayıt')
    await expectRow(page, 0, [...numbersOf(0), OURS])
    await expect(page.getByRole('alert')).toHaveCount(0)
  }
})
