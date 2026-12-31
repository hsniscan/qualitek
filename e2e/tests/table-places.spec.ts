import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { overflowOf } from '../src/layout.ts'
import { anyCard, pressCardButton, tab, writeOnCard } from '../src/record-card.ts'
import { button } from '../src/screens.ts'
import { column, heading, next, openPanel, panel, PHONE, row, site } from '../src/table-design.ts'
import { cell, saved, says, typeAt } from '../src/weld-cells.ts'

// The places of a link and a column in a group (decision 0031, "6b-5'in deneme senaryosu", steps 1 to 6): places are
// renamed, added and taken away for everybody, and what is written stays under its number. With the real server and Chrome.

test.use({ installationName: 'table-places' })

const CHANGE = '/api/projects/:id/views/weld_log_grid/columns/places'

/** The two boxes of a place, by the name it has now; the heading is a list of suggestions as well. */
const above = (page: Page, name: string): Locator =>
  panel(page).getByRole('combobox', { name: `${name}: üst başlık`, exact: true })
const named = (page: Page, name: string): Locator =>
  panel(page).getByRole('textbox', { name: `${name}: adı`, exact: true })
const placeRow = (page: Page, name: string): Locator =>
  panel(page)
    .locator('.places-edit > li')
    .filter({
      has: page.getByRole('combobox', { name: `${name}: üst başlık`, exact: true }),
    })
const where = (page: Page): Locator => panel(page).getByRole('combobox', { name: 'Tablodaki yeri' })
const part = (page: Page, title: string): Locator =>
  panel(page)
    .locator('.design-part')
    .filter({ has: page.getByRole('heading', { name: title, exact: true }) })

const toPlaces = async (page: Page, name: string): Promise<void> => {
  await row(page, name).click()
  await expect(heading(page)).toHaveText('Welders yerleri')
  await expect(above(page, name)).toBeVisible()
}
const save = (page: Page): Promise<void> => button(panel(page), 'Herkes için kaydet').click()
const isChanged = (page: Page): Promise<void> =>
  expect(panel(page)).toContainText('“Welders” yerleri değişti.')
const close = async (page: Page): Promise<void> => {
  await button(panel(page), 'Tabloya dön').click()
  await expect(panel(page)).toHaveCount(0)
}
/** Fills in the row of a new place. */
const addPlace = async (page: Page, group: string, label: string): Promise<void> => {
  await button(panel(page), 'Yer ekle').click()
  await expect(above(page, 'Yeni yer 1')).toBeFocused()
  await page.keyboard.type(group)
  await page.keyboard.press('Tab')
  await page.keyboard.type(label)
}
/** The columns the table tells from the others, of those that are drawn. */
const marked = (page: Page): Promise<(string | null)[]> =>
  page
    .locator('.grid-heading.is-added')
    .evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')))

test('places are renamed, added and kept once written; a group takes a column', async ({
  visitor,
  installation,
}) => {
  test.setTimeout(120_000)
  const { owner } = await site(visitor, installation, 'Ada Örnek')
  const { page } = owner
  owner.mayBeBusy()

  await test.step('1: both places under Root get another heading; the summary counts the records', async () => {
    await openPanel(page)
    await toPlaces(page, 'Root, Welder 1')
    // No box is chosen: the next key would write over the first name.
    await expect(heading(page)).toBeFocused()
    await expect(placeRow(page, 'Root, Welder 1')).toContainText('20 kayıtta dolu')
    await expect(placeRow(page, 'Root, Welder 2')).toContainText('Hiçbir kayıtta dolu değil')
    for (const name of ['Root, Welder 1', 'Root, Welder 2'])
      await above(page, name).fill('Root / Hot pass')
    await next(page)
    const renamed = part(page, 'Adı değişenler')
    await expect(renamed).toContainText('Root → Root / Hot pass')
    await expect(renamed).toContainText('Welder 1: 20 kayıtta dolu.')
    await expect(renamed).toContainText('Welder 2: hiçbir kayıtta dolu değil.')
    await expect(panel(page)).toContainText('Girilmiş hiçbir bilgi silinmez ve yer değiştirmez.')
    // The way back from the summary is to the boxes, with what was typed.
    await expect(button(panel(page), 'Geri dön')).toBeEnabled()
    await button(panel(page), 'Welders yerleri').click()
    await expect(above(page, 'Root, Welder 2')).toHaveValue('Root / Hot pass')
    await next(page)
    await save(page)
    await isChanged(page)
    await expect(row(page, 'Root / Hot pass, Welder 1')).toHaveCount(1)
    await expect(row(page, 'Root, Welder 1')).toHaveCount(0)
  })

  await test.step('2: a place is added beside them, and is written in like the others', async () => {
    await toPlaces(page, 'Root / Hot pass, Welder 1')
    await addPlace(page, 'Fill', 'Welder 1')
    await where(page).selectOption({ label: 'Root / Hot pass, Welder 2 sütununun sağında' })
    await next(page)
    await expect(part(page, 'Eklenen')).toContainText('Fill, Welder 1')
    await expect(part(page, 'Eklenen')).toContainText(
      '“Root / Hot pass, Welder 2” sütununun sağında',
    )
    await save(page)
    await isChanged(page)
    await close(page)
    // The table leads to it, and tells it from the others.
    await expect(column(page, 'Fill, Welder 1')).toBeInViewport()
    expect(await marked(page)).toEqual(['Fill, Welder 1'])
    await says(page, 0, 'Root / Hot pass, Welder 1', 'K-014')
    await says(page, 0, 'Fill, Welder 1', '')
    await typeAt(page, 0, 'Fill, Welder 1', 'K-014')
    await page.keyboard.press('Enter')
    await saved(page)
    await says(page, 0, 'Fill, Welder 1', 'K-014')
  })

  await test.step('3: what is filled in cannot be removed, and the last change is not taken back', async () => {
    await openPanel(page)
    await expect(panel(page)).toContainText('Eklediğiniz yere bilgi yazılmış')
    await expect(button(panel(page), 'Geri al')).toHaveCount(0)
    await toPlaces(page, 'Fill, Welder 1')
    await expect(placeRow(page, 'Fill, Welder 1')).toContainText('Kaldırılamaz: 1 kayıtta dolu.')
    const remove = button(panel(page), 'Fill, Welder 1: kaldır')
    await expect(remove).toHaveAttribute('aria-disabled', 'true')
    await remove.click({ force: true })
    await expect(placeRow(page, 'Fill, Welder 1')).not.toContainText('Kaydedince kalkar.')
    await button(panel(page), 'Vazgeç').click()
    await close(page)
  })

  await test.step('4: emptied again it still stays, and the reason is its history', async () => {
    await (await cell(page, 0, 'Fill, Welder 1')).click()
    await page.keyboard.press('Delete')
    await saved(page)
    await says(page, 0, 'Fill, Welder 1', '')
    await openPanel(page)
    await toPlaces(page, 'Fill, Welder 1')
    await expect(placeRow(page, 'Fill, Welder 1')).toContainText(
      'Kaldırılamaz: buraya daha önce yazılmış, geçmişte duruyor.',
    )
    await expect(button(panel(page), 'Fill, Welder 1: kaldır')).toHaveAttribute(
      'aria-disabled',
      'true',
    )
    await button(panel(page), 'Vazgeç').click()
  })

  await test.step('5: Side 1 and Side 2 get a column, each with a value of its own', async () => {
    await row(page, 'NDT and heat treatment').click()
    await expect(panel(page)).toContainText('Bu gruba sütun eklenemez')
    await button(panel(page), 'Geri dön').click()
    await row(page, 'Material').click()
    await button(panel(page), 'Sütun ekle: Side 1 ve Side 2').click()
    await expect(panel(page).getByRole('textbox', { name: 'Sütunun adı' })).toBeFocused()
    await page.keyboard.type('Certificate no')
    await panel(page).getByRole('radio', { name: 'Metin' }).check()
    await next(page)
    await expect(part(page, 'Eklenen 2 sütun')).toContainText('Side 1, Certificate no')
    await expect(part(page, 'Eklenen 2 sütun')).toContainText('Side 2, Certificate no')
    await button(panel(page), 'Herkes için ekle').click()
    await expect(panel(page)).toContainText('Certificate no eklendi.')
    await close(page)
    await expect(column(page, 'Side 1, Certificate no')).toBeInViewport()
    expect(await marked(page)).toEqual(['Side 1, Certificate no', 'Side 2, Certificate no'])
    for (const [side, text] of [
      ['Side 1, Certificate no', 'C-1'],
      ['Side 2, Certificate no', 'C-2'],
    ] as const) {
      await typeAt(page, 0, side, text)
      await page.keyboard.press('Enter')
      await saved(page)
    }
    await says(page, 0, 'Side 1, Certificate no', 'C-1')
    await says(page, 0, 'Side 2, Certificate no', 'C-2')
  })

  await test.step('6: the card has them in the same order, and is written in', async () => {
    await pressCardButton(page, 0)
    await expect(tab(anyCard(page), 'Genel')).toBeVisible()
    const heads = (name: string): Locator =>
      anyCard(page).locator('table').filter({ hasText: name }).first().locator('thead')
    await expect(heads('Fill')).toHaveText(
      /Root \/ Hot pass.*Fill.*Cap.*Welder 1.*Welder 2.*Welder 1.*Welder 1.*Welder 2/s,
    )
    await expect(heads('Heat no')).toHaveText(/Heat no.*Material type.*Certificate no/s)
    await writeOnCard(page, 'Fill, Welder 1', 'K-014')
    await saved(page)
    await says(page, 0, 'Fill, Welder 1', 'K-014')
    await writeOnCard(page, 'Side 2, Certificate no', 'C-22')
    await saved(page)
    await says(page, 0, 'Side 2, Certificate no', 'C-22')
  })
})

test('somebody else is quicker while the summary is open; the change is taken back whole', async ({
  visitor,
  installation,
}) => {
  const { owner, joins } = await site(visitor, installation, 'Oya Örnek')
  const { page } = owner
  owner.mayBeBusy()
  const other = await joins('Okan Deneme', 'project_manager')

  await test.step('what was typed stays, the summary is read again, and both changes are there', async () => {
    await openPanel(page)
    await toPlaces(page, 'Cap, Welder 1')
    await above(page, 'Cap, Welder 1').fill('Kapak')
    await named(page, 'Cap, Welder 1').fill('Kaynakçı 1')
    await next(page)
    await openPanel(other)
    await toPlaces(other, 'Cap, Welder 2')
    await addPlace(other, 'Cap', 'Welder 3')
    await next(other)
    await save(other)
    await isChanged(other)
    owner.expectRefusal(`409 POST ${CHANGE}`)
    await save(page)
    await expect(panel(page).getByRole('alert')).toContainText('Özet yenilendi')
    await expect(heading(page)).toHaveText('Kaydetmeden önce')
    await expect(part(page, 'Adı değişenler')).toContainText('Cap, Welder 1 → Kapak, Kaynakçı 1')
    await save(page)
    await isChanged(page)
    for (const name of ['Kapak, Kaynakçı 1', 'Cap, Welder 2', 'Cap, Welder 3'])
      await expect(row(page, name)).toHaveCount(1)
  })

  await test.step('names and a new place go back together', async () => {
    await toPlaces(page, 'Cap, Welder 3')
    await named(page, 'Cap, Welder 2').fill('Son kat')
    await addPlace(page, 'Fill', 'Welder 1')
    await next(page)
    await save(page)
    await isChanged(page)
    await expect(row(page, 'Fill, Welder 1')).toHaveCount(1)
    await expect(row(page, 'Cap, Son kat')).toHaveCount(1)
    await button(panel(page), 'Geri al').click()
    await expect(panel(page)).toContainText('“Welders” yerleri eski haline döndü.')
    await expect(row(page, 'Fill, Welder 1')).toHaveCount(0)
    await expect(row(page, 'Cap, Welder 2')).toHaveCount(1)
  })

  await test.step('the last place goes while nothing was ever written there', async () => {
    await toPlaces(page, 'Cap, Welder 3')
    await button(panel(page), 'Cap, Welder 3: kaldır').click()
    await expect(placeRow(page, 'Cap, Welder 3')).toContainText('Kaydedince kalkar.')
    await next(page)
    await expect(part(page, 'Kaldırılan')).toContainText('Cap, Welder 3')
    await save(page)
    await isChanged(page)
    await expect(row(page, 'Cap, Welder 3')).toHaveCount(0)
  })

  await test.step('somebody writes there after the summary: it stays, and its row says why', async () => {
    await toPlaces(page, 'Cap, Welder 2')
    await button(panel(page), 'Cap, Welder 2: kaldır').click()
    await next(page)
    await close(other)
    await typeAt(other, 0, 'Cap, Welder 2', 'K-014')
    await other.keyboard.press('Enter')
    await saved(other)
    owner.expectRefusal(`409 POST ${CHANGE}`)
    await save(page)
    await expect(heading(page)).toHaveText('Welders yerleri')
    await expect(placeRow(page, 'Cap, Welder 2')).toContainText('Kaldırılamaz: 1 kayıtta dolu.')
    await expect(button(panel(page), 'Cap, Welder 2: kaldır')).toHaveAttribute(
      'aria-disabled',
      'true',
    )
  })
})

test('with the keys alone: a place is renamed, added, taken out again and saved', async ({
  visitor,
  installation,
}) => {
  const { owner } = await site(visitor, installation, 'Kaan Örnek')
  const { page } = owner
  owner.mayBeBusy()
  const press = async (name: string): Promise<void> => {
    await expect(button(panel(page), name)).toBeEnabled()
    await button(panel(page), name).press('Enter')
  }
  await openPanel(page)
  await expect(row(page, 'Root, Welder 1')).toBeEnabled()
  await row(page, 'Root, Welder 1').press('Enter')
  await expect(heading(page)).toBeFocused()
  await expect(above(page, 'Root, Welder 1')).toBeVisible()
  // Past the button that closes the panel.
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(above(page, 'Root, Welder 1')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(named(page, 'Root, Welder 1')).toBeFocused()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('Kaynakçı 1')
  await press('Yer ekle')
  await expect(above(page, 'Yeni yer 1')).toBeFocused()
  await page.keyboard.type('Fill')
  await press('Yer ekle')
  await expect(above(page, 'Yeni yer 2')).toBeFocused()
  await press('Yeni yer 2: çıkar')
  await expect(button(panel(page), 'Yeni yer 1: çıkar')).toBeFocused()
  // A place needs a name of its own: the box that has none is where the focus goes.
  await press('Devam')
  await expect(panel(page).getByRole('alert')).toHaveText('Yerin adını yazın.')
  await expect(named(page, 'Yeni yer 1')).toBeFocused()
  await page.keyboard.type('Welder 1')
  await page.keyboard.press('Enter')
  await expect(heading(page)).toHaveText('Kaydetmeden önce')
  await press('Herkes için kaydet')
  await isChanged(page)
  await expect(row(page, 'Root, Kaynakçı 1')).toHaveCount(1)
  await expect(row(page, 'Fill, Welder 1')).toHaveCount(1)
})

test('on a phone: places and a column in a group with a finger', async ({
  visitor,
  installation,
}) => {
  const { owner } = await site(visitor, installation, 'Umut Örnek', {
    ...PHONE,
    viewport: { width: 375, height: 812 },
  })
  const { page } = owner
  owner.mayBeBusy()
  /** Nothing is wider than the page, nor too low for a finger. */
  const fits = async (): Promise<void> => {
    await expect.poll(() => overflowOf(page), { timeout: 2_000 }).toEqual([])
    const wrong = await panel(page).evaluate((dialog) => ({
      wide: dialog.scrollWidth - dialog.clientWidth,
      low: [...dialog.querySelectorAll('button, select, input[type="text"]')]
        .filter((one) => one.getBoundingClientRect().height < 44)
        .map((one) => one.textContent.slice(0, 40)),
      cut: [...dialog.querySelectorAll<HTMLInputElement>('.place-line input')]
        .filter((one) => one.scrollWidth > one.clientWidth)
        .map((one) => one.value),
    }))
    expect(wrong).toEqual({ wide: 0, low: [], cut: [] })
  }
  const tap = async (name: string): Promise<void> => {
    await expect(button(panel(page), name)).toBeEnabled()
    await button(panel(page), name).tap()
  }

  await openPanel(page)
  await row(page, 'Root, Welder 1').tap()
  await expect(above(page, 'Root, Welder 1')).toBeVisible()
  await above(page, 'Root, Welder 1').fill('Root / Hot pass')
  await tap('Yer ekle')
  await above(page, 'Yeni yer 1').fill('Fill')
  await named(page, 'Yeni yer 1').fill('Welder 1')
  await fits()
  await tap('Devam')
  await expect(heading(page)).toHaveText('Kaydetmeden önce')
  await fits()
  await tap('Herkes için kaydet')
  await isChanged(page)
  await fits()
  await row(page, 'Material').tap()
  await fits()
  await tap('Sütun ekle: Side 1 ve Side 2')
  await panel(page).getByRole('textbox', { name: 'Sütunun adı' }).fill('Certificate no')
  await panel(page).getByRole('radio', { name: 'Metin' }).check()
  await fits()
  await tap('Devam')
  await expect(heading(page)).toHaveText('Kaydetmeden önce')
  await fits()
  await tap('Herkes için ekle')
  await expect(panel(page)).toContainText('Certificate no eklendi.')
  await fits()
})
