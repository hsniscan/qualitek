import type { Locator } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { xlsxOf } from '../../apps/web/src/import/read/xlsx.test-support.ts'
import { button } from '../src/screens.ts'
import { PHONE, site } from '../src/table-design.ts'
import { table } from '../src/weld-cells.ts'

// "Excel yükle" from the file to the undoing (decision 0034, 8-1e; X20, X21), with the real server, a Worker and Chrome,
// from a made-up file.

test.use({ installationName: 'excel-upload' })

test('a file is matched, compared, written, uploaded again and undone', async ({
  visitor,
  installation,
}) => {
  const { owner, joins, address } = await site(visitor, installation, 'Nil Örnek')
  const { page } = owner
  owner.mayBeBusy()
  const dialog = page.getByRole('dialog')
  const title = (name: string): Locator => dialog.getByRole('heading', { level: 2, name })
  const write = dialog.getByRole('button', { name: /kaydı yaz$/u })

  await test.step('nobody uploads with a phone', async () => {
    const phone = await joins('Can Deneme', 'qc_engineer', 'ours', PHONE)
    await phone.goto(address)
    await expect(table(phone)).toBeVisible()
    await expect(button(phone, 'Excel yükle')).toHaveCount(0)
  })

  const file = {
    name: 'ornek-weld-log.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(
      xlsxOf([
        ['Company', 'Line', 'ISO No', 'Weld no', 'Weld type', 'Weld date'],
        ...Array.from({ length: 450 }, (_, i) => [
          ...['Taşeron A', 'L-100', 'ISO-01002', `X${String(i + 1)}`, 'Butt weld'],
          { date: '2026-05-14' },
        ]),
        ['Taşeron A', 'L-100', 'ISO-01002', 'X451', 'Butt weld', { error: '#N/A' }],
      ]),
    ),
  }
  const toCompared = async (): Promise<void> => {
    await button(page, 'Excel yükle').click()
    await expect(title('Excel yükle')).toBeFocused()
    await dialog.locator('input[type="file"]').setInputFiles(file)
    await expect(title('Hangi sütun nereye yazılsın?')).toBeFocused()
    // A part of the number the file has no column for is said, not guessed.
    // The tick is drawn once the Worker has answered: `check` would look for it before that.
    const noSpool = dialog.getByRole('checkbox', { name: 'Spool: Excel’de yok' })
    await noSpool.click()
    await expect(noSpool).toBeChecked()
    await button(dialog, 'Karşılaştır').press('Enter')
    await expect(title('Karşılaştırma')).toBeVisible()
    await expect(write).toBeVisible()
  }

  await test.step('the file is compared, and what cannot be written is listed', async () => {
    await toCompared()
    await expect(dialog).toContainText('451 yeni, eklenecek')
    await expect(dialog).toContainText('Yazılmayan hücreler (1)')
    await expect(dialog).toContainText('Excel’de formül hatası var. Yazılmadı.')
  })
  await test.step('it is written in parts', async () => {
    await expect(write).toHaveText('451 kaydı yaz')
    await write.press('Enter')
    await expect(title('Yükleme bitti')).toBeFocused()
    await expect(dialog).toContainText('451 kayıt eklendi')
    await button(dialog, 'Tabloya dön').click()
    await expect(page.locator('.grid-status')).toContainText('471 kayıt')
  })
  await test.step('the same file once more changes nothing', async () => {
    await toCompared()
    await expect(dialog).toContainText('451 aynı, atlanacak')
    await expect(write).toBeDisabled()
    await button(dialog, 'Geri dön').click()
    await button(dialog, 'Vazgeç').click()
    await expect(dialog).toHaveCount(0)
  })
  await test.step('another upload is undone as a whole', async () => {
    file.buffer = Buffer.from(
      xlsxOf([
        ['Company', 'Line', 'ISO No', 'Weld no', 'Weld type', 'Weld date'],
        ['Taşeron A', 'L-100', 'ISO-01002', 'X1', 'Butt weld', { date: '2026-05-15' }],
        ['Taşeron A', 'L-100', 'ISO-01002', 'Y1', 'Butt weld', { date: '2026-05-15' }],
      ]),
    )
    await toCompared()
    await expect(dialog).toContainText('Farklı olanlar (1)')
    await write.click()
    await expect(title('Yükleme bitti')).toBeFocused()
    await button(dialog, 'Yüklemeyi geri al').click()
    await expect(title('Yükleme geri alınsın mı?')).toBeFocused()
    await button(dialog, 'Yüklemeyi geri al').click()
    await expect(title('Yükleme geri alındı')).toBeFocused()
    await button(dialog, 'Tabloya dön').click()
    await expect(page.locator('.grid-status')).toContainText('471 kayıt')
  })
})
