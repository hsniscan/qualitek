import { expect, test } from '../src/fixtures.ts'
import { button } from '../src/screens.ts'
import { panel, heading, row, column, site, openPanel, next } from '../src/table-design.ts'
import { cell, saved, says, status, typeAt } from '../src/weld-cells.ts'

// Another name for a column (decision 0031, "6b-2'nin tarifi", K33), in "Tabloyu düzenle": for everybody, with what is
// written in it left alone. With the real server and Chrome.

test.use({ installationName: 'table-names' })

test('a column is called something else for everybody, and one that cannot be says why', async ({
  visitor,
  installation,
}) => {
  const { owner, joins } = await site(visitor, installation, 'Nil Örnek')
  const { page } = owner
  owner.mayBeBusy()
  const other = await joins('Naz Deneme', 'qc_engineer')
  const path = '/api/projects/:id/views/weld_log_grid/columns/rename'
  const openColumn = async (name: string): Promise<void> => {
    await row(page, name).click()
    await expect(heading(page)).toHaveText(name)
  }
  const box = panel(page).getByRole('textbox', { name: 'Sütunun adı' })
  const change = (): Promise<void> => button(panel(page), 'Herkes için değiştir').click()

  await test.step('what is written in it is counted, and what is read first changes nothing', async () => {
    await typeAt(page, 0, 'NOI no', 'N-7')
    await page.keyboard.press('Enter')
    await saved(page)
    await openPanel(page)
    await openColumn('NOI no')
    await expect(box).toBeFocused()
    await expect(panel(page)).toContainText('Bu sütunda yazılı 1 kayıt olduğu gibi kalır.')
    await expect(panel(page)).toContainText('Kalite mühendisi')
    await expect(panel(page)).not.toContainText(/kaldır/i)
    // Marked: what is typed takes its place.
    await page.keyboard.type('Notice no')
    await button(panel(page), 'Devam').dblclick()
    await expect(heading(page)).toHaveText('Kaydetmeden önce')
    await expect(panel(page)).toContainText('NOI no adı Notice no olacak.')
    await expect(panel(page)).toContainText('paket kurulumu artık geri alınamaz')
    await expect(column(page, 'NOI no')).toHaveCount(1)
  })

  await test.step('it stands in the table, the filter and the history, with what was written', async () => {
    await change()
    await expect(panel(page)).toContainText('NOI no adı Notice no oldu.')
    await expect(row(page, 'Notice no')).toBeFocused()
    await button(panel(page), 'Tabloya dön').click()
    await expect(panel(page)).toHaveCount(0)
    await expect(column(page, 'NOI no')).toHaveCount(0)
    await says(page, 0, 'Notice no', 'N-7')
    await (await cell(page, 0, 'Notice no')).click()
    await button(status(page), 'Geçmiş').click()
    const history = page.locator('.history-block')
    await expect(history.filter({ hasText: 'Notice no' }).first()).toContainText('N-7')
    await page.keyboard.press('Escape')
    // Read anew before a list of columns is opened over it: that closes with the table of before.
    await other.reload()
    await expect(other.locator('main .grid-count')).toHaveText('20 kayıt')
    await says(other, 0, 'Notice no', 'N-7')
  })

  await test.step('the old name comes back, though something is written there', async () => {
    await openPanel(page)
    await expect(panel(page)).toContainText('Son değişiklik: NOI no adı Notice no oldu.')
    await button(panel(page), 'Geri al').click()
    await expect(panel(page)).toContainText('Sütunun adı yeniden NOI no oldu.')
    await expect(row(page, 'NOI no')).toHaveCount(1)
    await button(panel(page), 'Tabloya dön').click()
    await expect(panel(page)).toHaveCount(0)
    await says(page, 0, 'NOI no', 'N-7')
  })

  await test.step('a name that is taken says where; a part of the number is renamed as any other', async () => {
    await openPanel(page)
    await expect(row(page, 'Weld no')).toContainText('Metin, kaydın numarasında')
    await openColumn('Weld no')
    await box.fill('weld DATE')
    owner.expectRefusal(`409 POST ${path}`)
    await button(panel(page), 'Devam').click()
    await expect(panel(page).getByRole('alert')).toHaveText(
      'Weld log tablosunda bu adla bir sütun var. Başka bir ad verin.',
    )
    await expect(box).toBeFocused()
    await box.fill('Joint no')
    await next(page)
    await change()
    await expect(panel(page)).toContainText('Weld no adı Joint no oldu.')
    await expect(column(page, 'Joint no')).toHaveCount(1)
  })

  await test.step('a group, a place for a welder and a column of another table have a page that says why', async () => {
    for (const [name, why] of [
      ['Material', 'Bu, 8 sütunun ortak başlığı.'],
      ['Root, Welder 1', 'Aynı bilgi birkaç sütunda yer alıyor; bu, onlardan biri.'],
      ['Isometric, Revision', 'Adı Isometrics tablosunda değişir.'],
      ['Fit-up and weld inspection: şu anki hali', 'Bu sütunu program doldurur.'],
    ] as const) {
      await openColumn(name)
      await expect(panel(page)).toContainText('adı şimdilik değiştirilemez.')
      await expect(panel(page)).toContainText(why)
      await expect(panel(page).getByRole('textbox')).toHaveCount(0)
      await button(panel(page), 'Geri dön').click()
      await expect(row(page, name)).toBeFocused()
    }
  })
})
