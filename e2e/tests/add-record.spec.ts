import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { MADE_UP_PACKAGES } from '../src/paths.ts'
import { person } from '../src/people.ts'
import { accept, addParty, invite, openProject, register } from '../src/requests.ts'
import { button, expectPage } from '../src/screens.ts'

// A record added in a window (decision 0023, sections 2 and 3): a table of rules nobody has written yet,
// filled in by a clerk and read by somebody who only reads. The packages are made up, so that what the
// window does follows from the definition.

test.use({ installationName: 'add-record', packagesFolder: MADE_UP_PACKAGES })

const ADD = 'Tarife ekle'
const table = (page: Page): Locator => page.getByRole('grid', { name: 'Tariffs', exact: true })
const rowAt = (page: Page, row: number): Locator =>
  table(page).locator(`[data-row="${String(row)}"]`)
const count = (page: Page, text: string): Promise<void> =>
  expect(page.locator('main .grid-count')).toHaveText(text)
const sheet = (page: Page): Locator => page.getByRole('dialog', { name: ADD, exact: true })
const box = (page: Page, name: string): Locator =>
  sheet(page).getByRole('textbox', { name, exact: true })
const chip = (page: Page, name: string): Locator => sheet(page).locator('label', { hasText: name })
const reads = (page: Page): Locator => sheet(page).locator('.form-sentence')

test('a rule is written in the window, stands in the table and is met by the next one', async ({
  visitor,
}) => {
  const owner = await visitor({ viewport: { width: 1440, height: 900 } })
  const [clerk, reader] = [
    await visitor({ viewport: { width: 1440, height: 900 } }),
    await visitor({ viewport: { width: 390, height: 844 }, hasTouch: true }),
  ]
  const [clerkPerson, readerPerson] = [person('Can Deneme'), person('Ece Deneme')]
  await register(owner, person('Ayşe Örnek'))
  await register(clerk, clerkPerson)
  await register(reader, readerPerson)
  const names = { account: 'Örnek Kargo', project: 'Deneme Hattı' }
  const project = await openProject(owner, names, ['parcels'])
  const partyId = await addParty(owner, project, 'Taraf Bir', 'main_contractor')
  const joins = async (
    who: typeof clerk,
    { email }: typeof clerkPerson,
    role: string,
  ): Promise<void> =>
    accept(who, await invite(owner, project, email, { partyId, roleKeys: [role] }))
  await joins(clerk, clerkPerson, 'parcels_junior')
  await joins(reader, readerPerson, 'parcels_reader')
  const address = `/projects/${project.projectId}/m/parcels`
  const { page } = owner

  await test.step('the empty table says what it is for and offers the first one', async () => {
    await page.goto(address)
    await expectPage(page, 'Parcel')
    const empty = page.locator('.grid-message')
    await expect(empty).toContainText('Bu tabloda henüz kayıt yok.')
    await expect(empty).toContainText('Boş bırakılan ölçüt bütün paketlere uyar.')
    await count(page, '0 kayıt')
    await button(empty, ADD).click()
    await expect(sheet(page)).toBeVisible()
  })

  await test.step('nothing is saved without a value; what is typed is read back as a sentence', async () => {
    await button(sheet(page), 'Kaydet').click()
    await expect(sheet(page)).toContainText('En az bir değer yazın.')
    await chip(page, 'BX').click()
    await box(page, 'Width En az').fill('1 1/2')
    await box(page, 'Road').fill('10')
    await expect(reads(page)).toHaveText('BX paketlerinde, 1 1/2 inç ve üstünde: Road %10')
  })

  await test.step('Escape five times: the browser closes it, and it is there again under its question', async () => {
    for (let i = 0; i < 5; i += 1) await page.keyboard.press('Escape')
    const question = page.getByRole('dialog', { name: 'Kaydetmeden kapatılsın mı?' })
    await button(question, 'Yazmaya dön').click()
    await expect(question).toBeHidden()
    // what is typed on at once goes on where they were
    await page.keyboard.type('0')
    await expect(box(page, 'Road')).toBeFocused()
    await expect(box(page, 'Road')).toHaveValue('100')
    await box(page, 'Road').fill('10')
  })

  await test.step('pressed twice it is there once, with "all" where nothing was chosen', async () => {
    await button(sheet(page), 'Kaydet').dblclick()
    await expect(sheet(page)).toBeHidden()
    await count(page, '1 kayıt')
    const cells = rowAt(page, 0).getByRole('gridcell')
    await expect(cells.nth(0)).toHaveText('T-001')
    await expect(cells.nth(1)).toHaveText('BX')
    await expect(cells.nth(4)).toHaveText('Hepsi')
    await expect(rowAt(page, 0)).toContainText('%10')
    // the button it was opened from went away with the empty table
    await expect(button(page, ADD)).toBeFocused()
  })

  await test.step('the next one says which it can meet; one after the other', async () => {
    await page.keyboard.press('Enter')
    await box(page, 'Air').fill('5')
    const note = sheet(page).locator('.form-overlap')
    await expect(note).toHaveText(
      'T-001 ile ortak kayıtlar olabilir. Böyle bir kayıtta her değerin yükseği geçer.',
    )
    await chip(page, 'TB').click()
    await expect(note).toBeHidden()
    await button(sheet(page), 'Kaydet ve yenisini ekle').click()
    await expect(sheet(page)).toContainText('Kaydedildi. Yenisini yazabilirsiniz.')
    await box(page, 'Air').fill('7')
    await expect(note).toContainText('T-001 ve T-002 ile')
    await button(sheet(page), 'Kaydet').click()
    await count(page, '3 kayıt')
    await page.reload()
    await count(page, '3 kayıt')
    await expect(rowAt(page, 2).getByRole('gridcell').first()).toHaveText('T-003')
  })

  await test.step('who does not see a field is not told of it: no box, no sentence', async () => {
    const own = clerk.page
    await own.goto(address)
    await count(own, '3 kayıt')
    await button(own, ADD).click()
    await expect(box(own, 'Road')).toBeVisible()
    await expect(sheet(own)).not.toContainText(/extra/i)
    await box(own, 'Road').fill('3')
    await expect(sheet(own).locator('.form-reads')).toHaveCount(0)
    await expect(sheet(own).locator('.form-overlap')).toContainText('T-001, T-002 ve T-003 ile')
    await button(sheet(own), 'Kaydet').click()
    await count(own, '4 kayıt')
  })

  await test.step('who only reads has the rows and no button', async () => {
    const own = reader.page
    await own.goto(address)
    await count(own, '4 kayıt')
    await expect(button(own, ADD)).toHaveCount(0)
  })
})
