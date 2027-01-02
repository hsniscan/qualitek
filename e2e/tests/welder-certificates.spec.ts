import type { Locator, Page } from '@playwright/test'
import { xlsxOf } from '../../apps/web/src/import/read/xlsx.test-support.ts'
import { expect, test } from '../src/fixtures.ts'
import { addParty, addRecord, changeRecord } from '../src/requests.ts'
import { button } from '../src/screens.ts'
import { PHONE, site } from '../src/table-design.ts'

// Welders and their certificates from the same rows of one file (decision 0034 §6, 8-7f2; X32): one "Yaz", two tables,
// one undoing, and no certificate goes to a welder nobody is sure of. The server, the Worker and Chrome are real.

test.use({ installationName: 'welder-certificates' })

type Rows = Parameters<typeof xlsxOf>[0]
const HEADINGS = ['WELDER NO', 'NAME', 'COMPANY', 'CERTIFICATE NO', 'EXPIRY DATE', 'PROCESS']
const until = (year: number): { readonly date: string } => ({ date: `${String(year)}-05-01` })
const LIST: Rows = [
  HEADINGS,
  ['K-101', 'Deneme Bir', 'Taşeron A', 'C-101', until(2029), 'GTAW'],
  ['K-101', 'Deneme Bir', 'Taşeron A', 'C-102', until(2030), 'SMAW'],
  ['K-102', 'Deneme İki', 'Taşeron A', null, null, null],
  ['K-103', 'Deneme Üç', 'Taşeron B', 'C-103', until(2031), 'Eski usul'],
]
const [WELDER, CERTIFICATE] = ['Welder', 'Qualification (certificate)']

test('welders and their certificates are written, are the same the second time, and are undone at once', async ({
  visitor,
  installation,
}) => {
  const { owner, project, address, joins } = await site(visitor, installation, 'Nil Örnek')
  const { page } = owner
  owner.mayBeBusy()
  await addParty(owner, project, 'Taşeron B', 'subcontractor')
  const dialog = page.getByRole('dialog')
  const title = (name: string): Locator => dialog.getByRole('heading', { level: 2, name })
  const part = (name: string): Locator => dialog.getByRole('region', { name, exact: true })
  const write = dialog.getByRole('button', { name: /kaydı yaz$/u })
  const shot = (name: string, of: Page = page): Promise<Buffer> =>
    of.screenshot({ path: test.info().outputPath(`${name}.png`) })
  const open = async (view: string, on: Page = page): Promise<number> => {
    await on.goto(address.replace(/\/m\/.*$/u, `/m/${view}`))
    const count = on.locator('.grid-status')
    await expect(count).toContainText(/\d+ kayıt/u)
    return Number(/(\d+) kayıt/u.exec((await count.textContent()) ?? '')?.[1])
  }
  const both = async (): Promise<readonly number[]> => [
    await open('wpqt/qualification_grid'),
    await open('welding_resources/welder_grid'),
  ]
  const choose = async (rows: Rows, name = 'ornek-welder-listesi.xlsx'): Promise<void> => {
    await button(page, 'Excel yükle').click()
    await dialog.locator('input[type="file"]').setInputFiles({
      name,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(xlsxOf(rows)),
    })
  }
  const before = await both()

  await test.step('the columns of both are known by their headings, in one list', async () => {
    await choose(LIST)
    await expect(title('Hangi sütun nereye yazılsın?')).toBeFocused()
    const number = dialog.getByRole('combobox', { name: 'CERTIFICATE NO: programdaki sütun' })
    await expect(number.locator('option:checked')).toHaveText('Certificate no')
    await expect(number.locator('optgroup')).toHaveCount(2)
    await shot('1-sutunlar')
    await button(dialog, 'Karşılaştır').press('Enter')
    await expect(title('Karşılaştırma')).toBeVisible()
  })
  await test.step('one button writes both', async () => {
    await expect(part(WELDER)).toContainText('3 yeni, eklenecek')
    await expect(part(CERTIFICATE)).toContainText('3 yeni, eklenecek')
    await expect(part(CERTIFICATE)).toContainText('Yazılacak, kırmızı duracak hücreler (1)')
    await expect(write).toHaveText('6 kaydı yaz')
    await shot('2-karsilastirma')
    await write.click()
    await expect(title('Yükleme bitti')).toBeFocused()
    await expect(part(WELDER)).toContainText('3 kayıt eklendi')
    await expect(part(CERTIFICATE)).toContainText('3 kayıt eklendi')
    await shot('3-bitti')
  })
  await test.step('and one undoes both', async () => {
    await button(dialog, 'Yüklemeyi geri al').click()
    await expect(title('Yükleme geri alınsın mı?')).toBeFocused()
    await button(dialog, 'Yüklemeyi geri al').click()
    await expect(title('Yükleme geri alındı')).toBeFocused()
    await expect(dialog).not.toContainText('olduğu gibi kaldı')
    await button(dialog, 'Tabloya dön').click()
    expect(await both()).toEqual(before)
  })
  await test.step('written again, the same file changes nothing the time after', async () => {
    await choose(LIST)
    await expect(title('Karşılaştırma')).toBeVisible()
    await expect(write).toHaveText('6 kaydı yaz')
    await write.click()
    await expect(title('Yükleme bitti')).toBeFocused()
    await button(dialog, 'Tabloya dön').click()
    await choose(LIST)
    await expect(title('Karşılaştırma')).toBeVisible()
    await expect(part(WELDER)).toContainText('0 yeni, eklenecek')
    await expect(part(CERTIFICATE)).toContainText('3 aynı, atlanacak')
    await expect(write).toBeDisabled()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  })
  await test.step('the red process is listed on the page of the certificates, on a phone as well', async () => {
    expect(await open('wpqt/qualification_grid')).toBe((before[0] ?? 0) + 3)
    const line = (on: Page, no: string): Locator => on.getByRole('row').filter({ hasText: no })
    await expect(line(page, 'C-102')).toContainText('K-101')
    await expect(line(page, 'C-103')).toContainText('K-103')
    await expect(line(page, 'C-103')).toContainText('Eski usul')
    await expect(page.getByText('Yüklemeden kalanlar: 1 sütununa uymayan hücre.')).toBeVisible()
    await shot('4-sertifikalar')
    await button(page, 'Listeyi aç').click()
    await expect(dialog).toContainText('Eski usul')
    await dialog.getByRole('button', { name: /Eski usul.*göster/iu }).click()
    await expect(line(page, 'C-103')).toBeVisible()
    await expect(line(page, 'C-101')).toHaveCount(0)
    const phone = await joins('Can Deneme', 'welding_engineer', 'ours', PHONE)
    await open('wpqt/qualification_grid', phone)
    await expect(phone.getByText(/^Yüklemeden kalanlar: 1/u)).toBeVisible()
    await shot('5-telefon', phone)
  })
  await test.step('nothing is linked to a welder of another company, or to one found by its old number', async () => {
    const old = await addRecord(owner, project, 'welder', {
      ...{ welder_no: 'K-301', name: 'Deneme Dört' },
      company: await addParty(owner, project, 'Taşeron C', 'subcontractor'),
    })
    await changeRecord(owner, project, ['welder', old], { welder_no: 'K-401' })
    await open('welding_resources/welder_grid')
    await choose(
      [
        HEADINGS,
        ['K-014', null, 'Taşeron B', 'C-201', until(2029), 'GTAW'],
        ['K-301', null, 'Taşeron C', 'C-202', until(2029), 'GTAW'],
        ['K-105', 'Deneme Beş', 'Taşeron A', 'C-203', until(2029), 'GTAW'],
      ],
      'ornek-ikinci-liste.xlsx',
    )
    await expect(title('Karşılaştırma')).toBeVisible()
    await expect(part(WELDER)).toContainText('Programda Taşeron A, dosyada Taşeron B')
    await expect(part(WELDER)).toContainText('Numarası değişmiş: dosyada K-301, programda K-401')
    const waiting = part(CERTIFICATE).getByRole('region', {
      name: '“Welder” kaydını bekleyenler (2)',
    })
    await expect(waiting.last()).toContainText('C-201')
    await expect(waiting.last()).toContainText('C-202')
    await expect(write).toHaveText('2 kaydı yaz')
    await shot('6-bekleyenler')
    // Ticked, its certificate is counted at once; then it is left alone after all.
    const elsewhere = dialog.getByRole('region', { name: 'Başka firmada kayıtlı (1)' }).last()
    const all = elsewhere.getByRole('checkbox', { name: 'Hepsini işaretle' })
    await all.click()
    await expect(write).toHaveText('4 kaydı yaz')
    await all.click()
    await expect(write).toHaveText('2 kaydı yaz')
    await write.click()
    await expect(title('Yükleme bitti')).toBeFocused()
    await expect(part(CERTIFICATE)).toContainText('1 kayıt eklendi')
    await expect(part(CERTIFICATE)).toContainText('2 satır yazılmadı')
    const coming = page.waitForEvent('download')
    await button(dialog, 'Yazılmayanları Excel olarak indir').click()
    expect((await coming).suggestedFilename()).toBe('ornek-ikinci-liste - yazılmayanlar.xlsx')
    await button(dialog, 'Tabloya dön').click()
    expect(await open('wpqt/qualification_grid')).toBe((before[0] ?? 0) + 4)
    await expect(page.getByText('C-203')).toBeVisible()
    await expect(page.getByText(/C-20[12]/u)).toHaveCount(0)
  })
})
