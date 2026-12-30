import type { Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { lowTargetsOf, overflowOf } from '../src/layout.ts'
import { person } from '../src/people.ts'
import { openProject, register } from '../src/requests.ts'
import { alert, button, card, confirm, expectPage, expectPath, link } from '../src/screens.ts'

// Closing a company account and opening it again (decision 0026, section 6), against the real server.

test.use({ installationName: 'account-close' })

// Two spaces, as a name pasted from a spreadsheet has them; the screen shows one.
const ACCOUNT = 'Kapanan  Montaj'
const SHOWN = 'Kapanan Montaj'
const SECOND = 'Yeni Montaj'
const PROJECT = 'Kuzey Rıhtımı'
const CLOSED = 'Kapanan firma hesapları'
const CLOSE = 'Hesabı kapat'
/** A day and the time of day: "29 Ocak 2027 14:20". */
const MOMENT = String.raw`\d{1,2} \p{L}+ \d{4} \d{2}:\d{2}`

/** From the page of the account to "Projelerim", with its name written out. */
async function close(page: Page, name: string): Promise<void> {
  const title = `“${name}” firma hesabı kapatılsın mı?`
  await button(card(page, 'Firma hesabını kapat'), CLOSE).click()
  const dialog = page.getByRole('dialog', { name: title })
  await expect(button(dialog, CLOSE)).toBeDisabled()
  await dialog
    .getByRole('textbox', { name: 'Kapatmak için firma hesabının adını yazın' })
    .fill(name)
  await confirm(page, title, CLOSE)
  await expectPage(page, 'Projelerim')
  await expect(page.getByRole('status').filter({ hasText: `“${name}” kapatıldı.` })).toContainText(
    new RegExp(`Geri açmak için son gün: ${MOMENT}\\.`, 'u'),
  )
  await expect(page.getByRole('heading', { name: CLOSED })).toBeFocused()
}

test('an account is closed on the day its project is deleted, and comes back once the new one is closed', async ({
  visitor,
}) => {
  const owner = await visitor()
  const { page } = owner
  await register(owner, person('Hesap Sahibi'))
  const { accountId } = await openProject(owner, { account: ACCOUNT, project: PROJECT })
  const row = card(page, CLOSED).getByRole('listitem').filter({ hasText: SHOWN })

  await test.step('with a project in it there is no button, and the page says why', async () => {
    await page.goto(`/accounts/${accountId}`)
    await expectPage(page, SHOWN)
    const part = card(page, 'Firma hesabını kapat')
    await expect(part).toContainText('Kapatmak için önce bu hesaptaki 1 projeyi silin.')
    await expect(part).toContainText('silinen projelerin 30 günü beklenmez')
    await expect(part.getByRole('button')).toHaveCount(0)
  })

  await test.step('the project is deleted, and the account is closed right after it', async () => {
    const title = `“${PROJECT}” projesi silinsin mi?`
    await button(card(page, 'Projeler'), 'Sil').click()
    await page
      .getByRole('dialog', { name: title })
      .getByRole('textbox', { name: 'Silmek için projenin adını yazın' })
      .fill(PROJECT)
    await confirm(page, title, 'Projeyi sil')
    await close(page, SHOWN)
    await expect(row).toBeVisible()
    const deleted = card(page, 'Silinen projeler')
    await expect(deleted).toContainText('Geri açmak için önce firma hesabını geri açın.')
    await expect(deleted.getByRole('button')).toHaveCount(0)
  })

  await test.step('its own page says that it is closed', async () => {
    await page.goto(`/accounts/${accountId}`)
    await expect(alert(page, 'Bu firma hesabı kapatıldı.')).toBeVisible()
    await link(page, 'Projelerime dön').click()
    await expectPage(page, 'Projelerim')
  })

  await test.step('a new account is opened in its place', async () => {
    await expect(page.getByText('Açık bir firma hesabınız yok.')).toBeVisible()
    await link(page, 'Firma hesabı oluştur').click()
    await page.getByRole('textbox', { name: 'Firma hesabı adı' }).fill(SECOND)
    await button(page, 'Firma hesabı oluştur').click()
    await expectPage(page, 'Projelerim')
    await expect(card(page, SECOND)).toBeVisible()
  })

  await test.step('the old one does not come back beside it', async () => {
    owner.expectRefusal('409 POST /api/accounts/:id/reopen')
    await button(row, 'Geri aç').click()
    await expect(alert(page, 'önce yeni hesabınızı kapatın')).toBeFocused()
    await expect(row).toBeVisible()
  })

  await test.step('it does once the new one is closed', async () => {
    await link(card(page, SECOND), 'Firma hesabı').click()
    await expectPage(page, SECOND)
    await close(page, SECOND)
    await button(row, 'Geri aç').click()
    await expect(
      page.getByRole('status').filter({ hasText: `“${SHOWN}” geri açıldı.` }),
    ).toBeVisible()
    await expect(page.getByRole('heading', { name: SHOWN })).toBeFocused()
    await expect(row).toHaveCount(0)
    await expect(card(page, SHOWN)).toContainText('Bu firma hesabında henüz proje yok.')
  })

  await test.step('its project is opened again by itself', async () => {
    await button(card(page, 'Silinen projeler'), 'Geri aç').click()
    await expect(
      page.getByRole('status').filter({ hasText: `“${PROJECT}” geri açıldı.` }),
    ).toBeVisible()
    await expect(link(card(page, SHOWN), PROJECT)).toBeVisible()
  })
})

test('on a phone nothing is cut off and every button can be pressed', async ({ visitor }) => {
  const owner = await visitor({
    viewport: { width: 375, height: 740 },
    hasTouch: true,
    isMobile: true,
  })
  const { page } = owner
  await register(owner, person('Telefondaki Sahip'))
  const { accountId } = await openProject(owner, { account: ACCOUNT, project: PROJECT })
  const looksRight = async (): Promise<void> => {
    expect(await overflowOf(page)).toEqual([])
    expect(await lowTargetsOf(page)).toEqual([])
  }
  await page.goto(`/accounts/${accountId}`)
  await expect(card(page, 'Firma hesabını kapat')).toBeVisible()
  await looksRight()
  const title = `“${PROJECT}” projesi silinsin mi?`
  await button(card(page, 'Projeler'), 'Sil').click()
  await page.getByRole('dialog', { name: title }).getByRole('textbox').fill(PROJECT)
  await confirm(page, title, 'Projeyi sil')
  await expect(button(card(page, 'Firma hesabını kapat'), CLOSE)).toBeVisible()
  await looksRight()
  await close(page, SHOWN)
  await expectPath(page, '/')
  await looksRight()
})
