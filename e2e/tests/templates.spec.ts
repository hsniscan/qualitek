import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { overflowOf } from '../src/layout.ts'
import { button, card, confirm, expectPage, link, menu, row } from '../src/screens.ts'
import { agree, isAdded, next, openPanel, panel, site, toEffect } from '../src/table-design.ts'
import { table } from '../src/weld-cells.ts'

// A company template from end to end, step by step as the project owner tries it (decision 0033, "Deneme
// senaryosu"): the setup of one project is saved, and the next project starts with it.

test.use({ installationName: 'templates' })

const COLUMN = 'Uydurma vardiya'
const ROLE = 'Uydurma muayeneci'
const FIRST_NAME = 'Uydurma düzen'
const NAME = 'Uydurma boru düzeni'

const status = (page: Page, text: string): Promise<void> =>
  expect(page.getByRole('status').filter({ hasText: text })).toBeVisible()
const roles = (page: Page): Locator =>
  page.getByRole('list', { name: 'Projedeki roller' }).getByRole('button')
const headerOf = (page: Page, name: string): Locator =>
  table(page).getByRole('columnheader', { name })

/** Only the columns in sight are drawn: goes to the right until this one is. */
const hasColumn = (page: Page, name: string): Promise<void> =>
  expect(async () => {
    if (await headerOf(page, name).isVisible()) return
    await page.locator('.grid-scroller').evaluate((one) => {
      const isAtTheEnd = one.scrollLeft + one.clientWidth >= one.scrollWidth - 1
      one.scrollLeft = isAtTheEnd ? 0 : one.scrollLeft + one.clientWidth / 2
    })
    await expect(headerOf(page, name)).toBeVisible({ timeout: 250 })
  }).toPass({ timeout: 15_000 })

/** At the width of a small phone nothing is wider than the page. */
async function fitsPhone(page: Page): Promise<void> {
  const before = page.viewportSize()
  await page.setViewportSize({ width: 375, height: 812 })
  expect(await overflowOf(page)).toEqual([])
  if (before !== null) await page.setViewportSize(before)
}

/** Renames a role on the page of the roles, and agrees to it. */
async function renameRole(page: Page): Promise<void> {
  await link(menu(page), 'Roller').click()
  await expectPage(page, 'Roller')
  await roles(page).filter({ hasText: 'NDT' }).first().click()
  await button(page, 'Adını değiştir').click()
  await page.getByRole('textbox', { name: 'Rolün adı', exact: true }).fill(ROLE)
  await page.keyboard.press('Enter')
  await confirm(page, 'Rolün adı değişsin mi?', 'Onayla ve kaydet')
  await expect(roles(page).filter({ hasText: ROLE })).toHaveCount(1)
}

test('the setup of a project is saved as a template, and the next project starts with it', async ({
  visitor,
  installation,
}) => {
  const { owner } = await site(visitor, installation, 'Ada Örnek')
  const { page } = owner

  await test.step('a column is added and a role is renamed', async () => {
    await openPanel(page)
    await toEffect(page, COLUMN, 'Metin')
    await next(page)
    await agree(page)
    await isAdded(page, COLUMN)
    await button(panel(page), 'Tabloya dön').click()
    await renameRole(page)
  })

  await test.step('the setup is saved as a template with the keyboard', async () => {
    await link(menu(page), 'Proje ayarları').click()
    await expectPage(page, 'Proje ayarları')
    const part = card(page, 'Firma şablonu')
    await button(part, 'Şablon olarak kaydet').press('Enter')
    const name = page.getByRole('textbox', { name: 'Şablonun adı' })
    await expect(name).toBeFocused()
    await fitsPhone(page)
    await page.keyboard.type(FIRST_NAME)
    await page.keyboard.press('Enter')
    await status(page, 'Şablon kaydedildi.')
    await expect(button(part, 'Şablon olarak kaydet')).toBeFocused()
    await expect(row(part, FIRST_NAME)).toContainText('Ada Örnek')
    await fitsPhone(page)
  })

  await test.step('the same name is refused in the window, and what was written stays', async () => {
    owner.expectRefusal('409 POST /api/projects/:id/templates')
    await button(page, 'Şablon olarak kaydet').click()
    const name = page.getByRole('textbox', { name: 'Şablonun adı' })
    await name.fill(FIRST_NAME)
    await button(page, 'Şablonu kaydet').click()
    await expect(name).toHaveAccessibleDescription(/bu adda bir şablon var/)
    await expect(name).toHaveValue(FIRST_NAME)
    await button(page, 'Vazgeç').click()
  })

  await test.step('it is renamed on the page of the company account', async () => {
    await page.goto('/')
    await link(page, 'Firma hesabı').click()
    await expectPage(page, 'Örnek Montaj')
    const part = card(page, 'Proje şablonları')
    await expect(row(part, FIRST_NAME)).toContainText('Deneme Sahası projesinden')
    await button(row(part, FIRST_NAME), 'Adını değiştir').click()
    await page.getByRole('textbox', { name: 'Şablonun adı' }).fill(NAME)
    await page.keyboard.press('Enter')
    await status(page, 'Şablonun adı değiştirildi.')
    await expect(row(part, NAME)).toBeVisible()
    await fitsPhone(page)
  })

  await test.step('a new project starts with it', async () => {
    await link(page, 'Yeni proje').click()
    await expectPage(page, 'Yeni proje')
    await page.getByRole('textbox', { name: 'Proje adı' }).fill('İkinci Saha')
    await expect(page.getByRole('radio', { name: 'Hazır paketler' })).toBeChecked()
    await page.getByRole('radio', { name: 'Hazır paketler' }).press('ArrowDown')
    await expect(page.getByRole('radio', { name: 'Firma şablonu' })).toBeChecked()
    await expect(
      page.getByRole('combobox', { name: 'Şablon', exact: true }),
    ).toHaveAccessibleDescription(/Deneme Sahası projesinden.*Piping/)
    await fitsPhone(page)
    await button(page, 'Proje oluştur').click()
    await expectPage(page, 'Proje ayarları')
    await status(page, 'Şablon uygulandı. Projenin bölümleri menüde.')
  })

  await test.step('undoing it asks about the template, and giving up leaves it applied', async () => {
    await button(page, 'Kurulumu geri al').click()
    const title = 'Şablonun kurulumu geri alınsın mı?'
    const question = page.getByRole('dialog', { name: title, exact: true })
    await expect(question).toContainText('Proje yeniden paket ya da şablon seçmeyi bekler.')
    await confirm(page, title, 'Vazgeç')
  })

  /** What was set up in the first project is here, and nothing that was written there. */
  const isAsSaved = async (): Promise<void> => {
    await link(menu(page), 'Weld log').click()
    await expectPage(page, 'Weld log')
    await expect(page.getByText('Bu tabloda henüz kayıt yok.')).toBeVisible()
    await hasColumn(page, COLUMN)
    await link(menu(page), 'Roller').click()
    await expect(roles(page).filter({ hasText: ROLE })).toHaveCount(1)
    await link(menu(page), 'Kişiler ve davet').click()
    await expect(page.locator('.person-row')).toHaveCount(1)
    await expect(page.locator('.person-row')).toContainText('Ada Örnek')
  }
  await test.step('it has the column, the role and nobody but its owner', isAsSaved)

  await test.step('the template is removed, and the project stays as it is', async () => {
    const project = page.url()
    await page.goto('/')
    await link(page, 'Firma hesabı').click()
    const part = card(page, 'Proje şablonları')
    await button(row(part, NAME), 'Kaldır').click()
    await confirm(page, `“${NAME}” kaldırılsın mı?`, 'Kaldır')
    await status(page, 'Şablon kaldırıldı.')
    await expect(part).toContainText('Henüz şablon yok.')
    await page.goto(project)
    await isAsSaved()
  })
})
