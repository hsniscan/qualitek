import type { Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { person } from '../src/people.ts'
import {
  alert,
  box,
  button,
  card,
  confirm,
  expectPage,
  expectPath,
  expectSignedInAs,
  heading,
  link,
  menu,
  press,
  registerOnScreen,
  row,
} from '../src/screens.ts'

test.use({ installationName: 'setup' })

const PACKAGES = ['Ortak', 'Welding', 'Piping'] as const

/** Starts from nothing selected, then selects "Piping" alone: what it needs must come with it. */
async function choosePipingOnly(page: Page): Promise<void> {
  for (const name of ['Piping', 'Welding', 'Ortak']) await press(page, name)
  for (const name of PACKAGES) await expect(box(page, name)).not.toBeChecked()
  await press(page, 'Piping')
  for (const name of PACKAGES) await expect(box(page, name)).toBeChecked()
  // Held by the package that needs it, and the page says by which.
  await expect(box(page, 'Welding')).toBeDisabled()
  await expect(box(page, 'Welding')).toHaveAccessibleDescription(/Kaldırılamaz.*Piping/)
}

const INSTALLED = 'Paketler kuruldu. Projenin bölümleri menüde.'

/** Whoever installs the packages is brought to them, is told so, and goes on from there. */
async function expectAtSettings(page: Page): Promise<void> {
  await expectPage(page, 'Proje ayarları')
  expect(new URL(page.url()).pathname).toMatch(/^\/projects\/[0-9a-f-]{36}\/settings$/)
  await expect(page.getByRole('status').filter({ hasText: INSTALLED })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Kurulu paketler' })).toBeFocused()
}

async function expectInstalled(page: Page, left: number): Promise<void> {
  const installed = card(page, 'Kurulu paketler')
  await expect(installed.getByRole('listitem')).toHaveCount(PACKAGES.length)
  for (const name of PACKAGES) await expect(row(installed, name)).toContainText('Sürüm')
  await expect(installed).toContainText(`Kalan kurulum hakkı: ${String(left)}`)
}

test('a new person opens a company account and a project, and undoes and repeats the installation', async ({
  visitor,
}) => {
  const { page } = await visitor()
  const owner = person('Deneme Sahibi')

  await test.step('register', async () => {
    await page.goto('/')
    await expectPage(page, 'Giriş yap')
    await expectPath(page, '/login')
    await link(page, 'Hesap oluştur').click()
    await registerOnScreen(page, owner, owner.email)
    await expectPage(page, 'Hoş geldiniz. Nasıl başlıyorsunuz?')
    await expectPath(page, '/')
    await expectSignedInAs(page, owner)
  })

  await test.step('company account', async () => {
    await expect(heading(page, 'Hoş geldiniz. Nasıl başlıyorsunuz?')).toBeVisible()
    await link(page, 'Firma hesabı oluştur').click()
    await expectPage(page, 'Firma hesabı oluştur')
    await page.getByRole('textbox', { name: 'Firma hesabı adı' }).fill('Örnek Yapı')
    await button(page, 'Firma hesabı oluştur').click()
    await expect(card(page, 'Örnek Yapı')).toContainText('Hesap sahibi')
  })

  await test.step('no second company account, and the pages say why', async () => {
    const reason = 'Bir kişi en çok bir firma hesabı açabilir'
    await expect(page.getByText(reason)).toBeVisible()
    await expect(link(page, 'Firma hesabı oluştur')).toBeHidden()
    await page.goto('/accounts/new')
    await expectPage(page, 'Firma hesabı oluştur')
    await expect(page.getByText(reason)).toBeVisible()
    await expect(page.getByRole('textbox')).toHaveCount(0)
    await link(page, 'Projelerime dön').click()
    await expectPage(page, 'Projelerim')
  })

  await test.step('project with the ready packages', async () => {
    await link(card(page, 'Örnek Yapı'), 'Yeni proje').click()
    await expectPage(page, 'Yeni proje')
    await page.getByRole('textbox', { name: 'Proje adı' }).fill('Boru Hattı')
    await page.getByRole('textbox', { name: 'Proje kodu' }).fill('bh-01')
    await expect(page.getByRole('combobox', { name: 'Saat dilimi' })).toHaveValue('Europe/Istanbul')
    await choosePipingOnly(page)
    await button(page, 'Proje oluştur').click()
    await expectAtSettings(page)
    await expect(page.getByText('BH-01', { exact: true })).toBeVisible()
    await expectInstalled(page, 4)
    // The form is no step to come back to: sent again, it would open a second project.
    await page.goBack()
    await expectPage(page, 'Projelerim')
    await link(card(page, 'Örnek Yapı'), 'Boru Hattı').click()
    await expectPage(page, 'Weld log')
    await link(menu(page), 'Proje ayarları').click()
    await expectPage(page, 'Proje ayarları')
    // Said once, to whoever was brought here by the installation.
    await expect(page.getByText(INSTALLED)).toBeHidden()
  })

  await test.step('undo the installation', async () => {
    await button(page, 'Kurulumu geri al').click()
    await confirm(page, 'Kurulum geri alınsın mı?', 'Kurulumu geri al')
    await expect(card(page, 'Kurulum bekliyor')).toContainText('Kalan kurulum hakkı: 4')
    await expect(card(page, 'Kurulu paketler')).toBeHidden()
    await expectPage(page, 'Boru Hattı')
    expect(new URL(page.url()).pathname).toMatch(/^\/projects\/[0-9a-f-]{36}$/)
    await expect(page.getByRole('status').filter({ hasText: 'Kurulum geri alındı.' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Kurulum bekliyor' })).toBeFocused()
    await expect(menu(page)).toContainText('Projenin bölümleri, hazır paket kurulunca gelir.')
  })

  await test.step('without packages a module leads here, the settings and the people stay open', async () => {
    const { pathname } = new URL(page.url())
    await page.goto(`${pathname}/m/weld_log`)
    await expectPath(page, pathname)
    await expectPage(page, 'Boru Hattı')
    await link(menu(page), 'Kişiler ve davet').click()
    await expect(page.getByText('Önce projeye hazır paket kurulmalı.')).toBeVisible()
    await link(menu(page), 'Proje ayarları').click()
    await link(card(page, 'Kurulum bekliyor'), 'Paketleri kur').click()
    await expectPath(page, pathname)
  })

  await test.step('install again', async () => {
    await choosePipingOnly(page)
    await button(page, 'Paketleri kur').click()
    await expectAtSettings(page)
    await expect(link(menu(page), 'Weld log')).toBeVisible()
    await expectInstalled(page, 3)
    await page.reload()
    await expectInstalled(page, 3)
  })

  await test.step('the list knows it', async () => {
    await link(page, 'Qualitek').click()
    const project = row(card(page, 'Örnek Yapı'), 'Boru Hattı')
    await expect(project).toContainText('Etkin')
    await expect(project).not.toContainText('Kurulum bekliyor')
  })
})

test('a project that does not exist is said in the page, not in its heading or title', async ({
  visitor,
}) => {
  const { page, expectRefusal } = await visitor()
  const someone = person('Deneme Kişisi')
  expectRefusal('404 GET /api/projects/:id')
  await page.goto('/register')
  await registerOnScreen(page, someone, someone.email)
  await expectPage(page, 'Hoş geldiniz. Nasıl başlıyorsunuz?')

  await page.goto('/projects/00000000-0000-4000-8000-000000000000')

  await expect(alert(page, 'Proje bulunamadı ya da bu projeye erişiminiz yok.')).toBeVisible()
  await expectPage(page, 'Proje')
  await expect(page.getByRole('heading')).toHaveCount(1)
})
