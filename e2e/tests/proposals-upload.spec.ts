import type { Locator } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { xlsxOf } from '../../apps/web/src/import/read/xlsx.test-support.ts'
import { person } from '../src/people.ts'
import { cardLog, WIDE } from '../src/record-card.ts'
import { uploadRows } from '../src/requests.ts'
import { button } from '../src/screens.ts'
import { table } from '../src/weld-cells.ts'

// The upload of a subcontractor (decision 0034 §7, 8-9d): what waits for a yes is told apart, somebody of the main company
// says yes, the subcontractor sees it, and the undoing takes back what still waits.

test.use({ installationName: 'proposals-upload' })

test('a subcontractor uploads results, the main company accepts one, and the upload is undone', async ({
  visitor,
  installation,
}) => {
  const log = await cardLog(visitor, installation, { name: 'Eda Örnek', welds: 20 })
  const { owner, project, address } = log
  const { page } = owner
  const sub = await visitor(WIDE)
  await log.joins(sub, person('Ada Deneme'), 'Taşeron A')
  const stands = { id: log.weld(2), changes: { ndt: { rt: { result: 'rej' } } } }
  await uploadRows(owner, project, ['weld', 'weld_log_import'], [stands] as never, 0)
  const keys = log.made.records.flatMap(({ type, key }) =>
    type === 'weld' ? [key.split('|')] : [],
  )
  const file = {
    name: 'taseron-aralik.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(
      xlsxOf([
        ['ISO NO', 'SPOOL', 'WELD NO', 'VT RESULT', 'RT RESULT', 'RT REPORT NO'],
        [...(keys[0] ?? []), null, 'Accepted', 'RT-0231'],
        [...(keys[1] ?? []), 'Rejected', null, null],
        [...(keys[2] ?? []), null, 'Accepted', null],
      ]),
    ),
  }
  const on = sub.page
  const dialog = on.locator('dialog.import-dialog, dialog[open]').first()
  const title = (name: string): Locator => dialog.getByRole('heading', { level: 2, name })
  const shot = (name: string): Promise<unknown> =>
    on.screenshot({ path: test.info().outputPath(`${name}.png`) })
  const compare = async (): Promise<void> => {
    await button(on, 'Excel yükle').click()
    await dialog.locator('input[type="file"]').setInputFiles(file)
    await expect(title('Karşılaştırma').or(button(dialog, 'Karşılaştır'))).toBeVisible()
    if (!(await title('Karşılaştırma').isVisible())) await button(dialog, 'Karşılaştır').click()
    await expect(title('Karşılaştırma')).toBeVisible()
  }
  await on.goto(address)
  await expect(table(on)).toBeVisible()

  await test.step('the comparison tells what waits for a yes', async () => {
    await compare()
    await expect(dialog).toContainText('Ana firmanın onayına gidecek (3 değer)')
    await expect(dialog).toContainText('Ana firmanın değeri duruyor, yazılmaz (1 değer)')
    await shot('karsilastirma')
    await button(dialog, '3 değeri onaya gönder').click()
    await expect(dialog).toContainText('3 değer ana firmanın onayını bekliyor.')
    await shot('bitis')
  })

  await test.step('the same file again asks for nothing', async () => {
    await button(dialog, 'Önerilerimi göster').click()
    await expect(on.locator('dialog.proposals-dialog')).toContainText('RT-0231')
    await shot('onerilerim')
    await on.keyboard.press('Escape')
    await compare()
    await expect(dialog).toContainText('Zaten onay bekliyor (3 değer)')
    await expect(button(dialog, '0 kaydı yaz')).toBeDisabled()
    await shot('ayni-dosya')
    await on.goto(address)
  })

  await test.step('the main company says yes to one, and the subcontractor sees it', async () => {
    await page.goto(address)
    await button(page, 'Onay bekleyen sonuçlar: listeyi aç').click()
    const list = page.locator('dialog.proposals-dialog')
    const one = list.locator('.proposals-value').filter({ hasText: 'RT-0231' })
    await one.getByRole('checkbox').check()
    const go = button(list, '1 değeri onayla')
    await expect(go).toHaveAttribute('aria-disabled', 'false')
    await go.click()
    await expect(list).toContainText('1 değer yazıldı.')
    await on.reload()
    await expect(table(on)).toBeVisible()
    await on.getByRole('button', { name: /^Önerilerim/ }).click()
    const own = on.locator('dialog.proposals-dialog')
    await own
      .getByText(/^Onaylanan/)
      .first()
      .click()
    await expect(own).toContainText('RT-0231')
  })

  await test.step('the undoing says what it takes back, and leaves what has its yes', async () => {
    await on.goto(`/projects/${project.projectId}/operations`)
    await button(on, 'Yüklemeyi geri al').first().click()
    const asked = on.getByRole('dialog')
    await expect(asked).toContainText('Onay bekleyen 2 öneri geri çekilir.')
    await expect(asked).toContainText('Ana firmanın onayladığı 1 değer olduğu gibi kalır.')
    await shot('geri-alma')
    await button(asked, 'Yüklemeyi geri al').click()
    await expect(asked).toHaveCount(0)
    await page.reload()
    await expect(table(page)).toBeVisible()
    await expect(button(page, 'Onay bekleyen sonuçlar: listeyi aç')).toHaveCount(0)
  })
})
