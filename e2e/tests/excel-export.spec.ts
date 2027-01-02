import type { Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { readBack } from '../../apps/web/src/export/test-export.ts'
import { expect, test } from '../src/fixtures.ts'
import { button } from '../src/screens.ts'
import { PHONE, site, WIDE } from '../src/table-design.ts'
import { table } from '../src/weld-cells.ts'

// "Excel'e aktar" in Chrome, with the real server and a Worker (decision 0035, 6-6b): the file comes down whole, and an
// upload by the usual way finds every record of it again and nothing to change.

test.use({ installationName: 'excel-export' })

const NARROW = { viewport: { width: 1024, height: 768 } }

async function exported(page: Page, columns: RegExp): Promise<string> {
  await button(page, 'Excel’e aktar').click()
  const dialog = page.getByRole('dialog', { name: 'Excel’e aktar' })
  await expect(dialog).toContainText('20 kayıt aktarılacak')
  await expect(dialog.getByRole('radio', { name: /^Ekranda gördüğüm sütunlar/u })).toBeChecked()
  await dialog.getByRole('radio', { name: columns }).check()
  const coming = page.waitForEvent('download')
  await button(dialog, 'Aktar').click()
  const file = await coming
  expect(file.suggestedFilename()).toMatch(/Weld log \d{4}-\d{2}-\d{2}\.xlsx$/u)
  await expect(dialog).toContainText('Dosya indi: 20 kayıt.')
  await button(dialog, 'Kapat').click()
  await expect(dialog).toHaveCount(0)
  return file.path()
}

test('the records of the table come down as a file, and the file is known again', async ({
  visitor,
  installation,
}) => {
  const { owner, joins, address } = await site(visitor, installation, 'Nil Örnek')
  const { page } = owner
  owner.mayBeBusy()

  await test.step('nobody takes a table out with a phone', async () => {
    const phone = await joins('Can Deneme', 'qc_engineer', 'ours', PHONE)
    await phone.goto(address)
    await expect(table(phone)).toBeVisible()
    await expect(button(phone, 'Excel’e aktar')).toHaveCount(0)
  })

  await test.step('the window fits a narrow and a wide page', async () => {
    for (const [name, { viewport }] of Object.entries({ dar: NARROW, genis: WIDE })) {
      await page.setViewportSize(viewport)
      await button(page, 'Excel’e aktar').click()
      const dialog = page.getByRole('dialog')
      await expect(dialog).toContainText('20 kayıt aktarılacak')
      await page.screenshot({ path: test.info().outputPath(`aktar-${name}.png`) })
      await button(dialog, 'Vazgeç').click()
    }
  })

  let path = ''
  let columns = 0
  await test.step('every record is in the file once', async () => {
    path = await exported(page, /^Tablonun bütün sütunları/u)
    const { rows, end } = await readBack(new Blob([new Uint8Array(await readFile(path))]))
    expect(rows).toHaveLength(3 + 20)
    expect(rows[0]).toMatchObject({ number: 1, hidden: true })
    expect(end.hiddenColumns).toEqual([{ from: 1, to: 1 }])
    columns =
      rows[0]?.cells.filter((cell) => typeof cell === 'string' && cell.startsWith('qk:')).length ??
      0
    // Each column of the table has its name over it.
    expect(rows[2]?.cells.slice(1).filter((cell) => cell !== null)).toHaveLength(columns)
    expect(columns).toBeGreaterThan(50)
    const marks = rows.slice(3).map(({ cells }) => cells[0])
    expect(new Set(marks).size).toBe(20)
  })

  await test.step('by the usual way nothing of it is new and nothing differs', async () => {
    await button(page, 'Excel yükle').click()
    const dialog = page.getByRole('dialog')
    await dialog.locator('input[type="file"]').setInputFiles(path)
    const title = dialog.getByRole('heading', { level: 2 })
    await expect(title).toHaveText('Hangi sütun nereye yazılsın?')
    await expect(dialog).toContainText('Bu dosya bu tablodan aktarılmış.')
    // Every column of the file is there, and none of them waits for an answer.
    const places = dialog.getByRole('table').getByRole('combobox')
    await expect(places).toHaveCount(columns)
    const values = await places.evaluateAll((all) =>
      all.map((one) => (one as HTMLSelectElement).value),
    )
    expect(values.filter((value) => value === '')).toEqual([])
    const closed = values.filter((value) => value === '-').length
    await expect(dialog).toContainText(`${String(closed)} sütun geri yüklenmez`)
    await page.screenshot({ path: test.info().outputPath('geri-yukle-sutunlar.png') })
    await button(dialog, 'Karşılaştır').click()
    await expect(title).toHaveText('Karşılaştırma')
    // Nobody has touched it: not one row is asked about.
    await expect(dialog).toContainText('Hiçbir hücre değiştirilmemiş; 20 kayda dokunulmamış.')
    await expect(dialog).toContainText('0 aynı, atlanacak')
    await page.screenshot({ path: test.info().outputPath('geri-yukle-dokunulmamis.png') })
  })
})
