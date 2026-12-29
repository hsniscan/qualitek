import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { overflowOf } from '../src/layout.ts'
import { button } from '../src/screens.ts'
import {
  agree,
  column,
  heading,
  isAdded,
  next,
  openPanel,
  panel,
  PHONE,
  row,
  site,
  toEffect,
} from '../src/table-design.ts'
import { cell, saved, says, table, typeAt } from '../src/weld-cells.ts'

// A column is taken away and comes back (decision 0031, "6b-2'nin tarifi", Adım 7 and K33), in "Tabloyu düzenle": for
// everybody, with what is written in it left where it is. With the real server and Chrome.

test.use({ installationName: 'table-removal' })

const openColumn = async (page: Page, name: string): Promise<void> => {
  await row(page, name).click()
  await expect(heading(page)).toHaveText(name)
}
const close = async (page: Page): Promise<void> => {
  await button(panel(page), 'Tabloya dön').click()
  await expect(panel(page)).toHaveCount(0)
}

test('a column is renamed, taken away and brought back, with what was written in it', async ({
  visitor,
  installation,
}) => {
  const { owner, joins } = await site(visitor, installation, 'Nur Örnek')
  const { page } = owner
  owner.mayBeBusy()
  const other = await joins('Naz Deneme', 'qc_engineer')

  await test.step('it is called something else first', async () => {
    for (const [at, day] of [
      [0, '6.12.2026'],
      [1, '7.12.2026'],
    ] as const) {
      await typeAt(page, at, 'NOI date', day)
      await page.keyboard.press('Enter')
      await saved(page)
    }
    await openPanel(page)
    await expect(button(panel(page), 'Kaldırılmış sütunlar')).toHaveCount(0)
    await openColumn(page, 'NOI date')
    await panel(page).getByRole('textbox', { name: 'Sütunun adı' }).fill('Notice date')
    await next(page)
    await button(panel(page), 'Herkes için değiştir').click()
    await expect(panel(page)).toContainText('NOI date adı Notice date oldu.')
  })

  await test.step('what comes of it is read first; pressed twice it is only read', async () => {
    await openColumn(page, 'Notice date')
    await button(panel(page), 'Sütunu kaldır').dblclick()
    await expect(heading(page)).toHaveText('Notice date kaldırılsın mı?')
    await expect(panel(page)).toContainText('2 kayıtta dolu')
    await expect(panel(page)).toContainText('Weld log tablosu')
    await expect(column(page, 'Notice date')).toHaveCount(1)
    await button(panel(page), 'Vazgeç').click()
    await expect(heading(page)).toHaveText('Notice date')
  })

  await test.step('then it is gone for everybody', async () => {
    await button(panel(page), 'Sütunu kaldır').click()
    await button(panel(page), 'Herkes için kaldır').click()
    await expect(panel(page)).toContainText('Notice date kaldırıldı.')
    await expect(row(page, 'Notice date')).toHaveCount(0)
    await expect(column(page, 'Notice date')).toHaveCount(0)
    await other.reload()
    await expect(table(other)).toBeVisible()
    // Only what is in sight is drawn: they are led to the one that stood beside it, and the next is there too.
    await cell(other, 0, 'NOI no')
    await expect(column(other, 'NOI result')).toHaveCount(1)
    await expect(column(other, 'Notice date')).toHaveCount(0)
  })

  await test.step('one that the project uses cannot go: its page says where', async () => {
    await openColumn(page, 'Diameter')
    await expect(panel(page)).toContainText('Bu sütun kaldırılamaz.')
    await expect(panel(page).locator('.design-removal li').first()).toBeVisible()
    await expect(button(panel(page), 'Sütunu kaldır')).toHaveCount(0)
    await button(panel(page), 'Vazgeç').click()
  })

  await test.step('it comes back from the list, where it was, with both days in it', async () => {
    await button(panel(page), 'Kaldırılmış sütunlar').click()
    await expect(heading(page)).toHaveText('Kaldırılmış sütunlar')
    await expect(panel(page)).toContainText('Tarih, 2 kayıtta dolu')
    await expect(panel(page)).toContainText('Nur Örnek kaldırdı,')
    await button(panel(page), 'Notice date: geri getir').click()
    await expect(heading(page)).toHaveText('Kaydetmeden önce')
    await expect(panel(page)).toContainText('Eski yerine döner: Weld log tablosu')
    await expect(panel(page)).toContainText('Kalite mühendisi')
    await button(panel(page), 'Herkes için geri getir').click()
    await expect(panel(page)).toContainText('Notice date geri getirildi.')
    await expect(row(page, 'Notice date')).toHaveCount(1)
    await expect(button(panel(page), 'Kaldırılmış sütunlar')).toHaveCount(0)
    await close(page)
    await says(page, 0, 'Notice date', '06.12.2026')
    await says(page, 1, 'Notice date', '07.12.2026')
  })

  await test.step('a removal is taken back from the band', async () => {
    await openPanel(page)
    await expect(panel(page)).toContainText('Son değişiklik: Notice date geri getirildi.')
    await button(panel(page), 'Geri al').click()
    await expect(panel(page)).toContainText('Sütun yeniden kaldırıldı, içindekiler arşivde.')
    await expect(row(page, 'Notice date')).toHaveCount(0)
    await expect(button(panel(page), 'Kaldırılmış sütunlar')).toHaveCount(1)
  })

  await test.step('its name was given to another one: it comes back under a new one', async () => {
    await toEffect(page, 'Notice date', 'Metin')
    await next(page)
    await agree(page)
    await isAdded(page, 'Notice date')
    await button(panel(page), 'Kaldırılmış sütunlar').click()
    await button(panel(page), 'Notice date: geri getir').click()
    await expect(heading(page)).toHaveText('Sütunun yeni adı')
    const box = panel(page).getByRole('textbox', { name: 'Sütunun yeni adı' })
    await expect(box).toBeFocused()
    await page.keyboard.type('First notice')
    await next(page)
    await button(panel(page), 'Herkes için geri getir').click()
    await expect(panel(page)).toContainText('First notice geri getirildi.')
    await close(page)
    await says(page, 0, 'First notice', '06.12.2026')
  })

  await test.step('one that was added and written in goes from the band', async () => {
    await openPanel(page)
    await toEffect(page, 'Paint note', 'Metin')
    await next(page)
    await agree(page)
    await isAdded(page, 'Paint note')
    await close(page)
    await typeAt(page, 0, 'Paint note', 'red')
    // What the status says may still be of the write before: the panel is opened once this one is in the column.
    const written = page.waitForResponse((answer) => answer.url().endsWith('/update'))
    await page.keyboard.press('Enter')
    expect((await written).ok()).toBe(true)
    await saved(page)
    await openPanel(page)
    await expect(button(panel(page), 'Geri al')).toHaveCount(0)
    await button(panel(page), 'Sütunu kaldır').click()
    await expect(heading(page)).toHaveText('Paint note kaldırılsın mı?')
    await expect(panel(page)).toContainText('1 kayıtta dolu')
    await button(panel(page), 'Herkes için kaldır').click()
    await expect(panel(page)).toContainText('Paint note kaldırıldı.')
    await expect(column(page, 'Paint note')).toHaveCount(0)
  })
})

test('on a phone: a column goes and comes back with a finger', async ({
  visitor,
  installation,
}) => {
  const { owner } = await site(visitor, installation, 'Umut Deneme', PHONE)
  const { page } = owner
  owner.mayBeBusy()
  /** Nothing runs out of the page, and a finger can hit everything on it. */
  const fits = async (): Promise<void> => {
    await expect.poll(() => overflowOf(page), { timeout: 2_000 }).toEqual([])
    const inside = await panel(page).evaluate((dialog) => dialog.scrollWidth - dialog.clientWidth)
    expect(inside).toBe(0)
    const low = await panel(page)
      .locator('button, input[type="text"]')
      .evaluateAll((all) =>
        all.filter((one) => one.getBoundingClientRect().height < 44).map((one) => one.textContent),
      )
    expect(low).toEqual([])
  }
  /** Both touches of a finger at the same place. */
  const twice = async (target: Locator): Promise<void> => {
    await expect(target).toBeEnabled()
    await target.scrollIntoViewIfNeeded()
    const at = await target.boundingBox()
    if (at === null) throw new Error('not on the page')
    const [x, y] = [at.x + at.width / 2, at.y + at.height / 2]
    await page.touchscreen.tap(x, y)
    await page.waitForTimeout(120)
    await page.touchscreen.tap(x, y)
  }

  await openPanel(page)
  await twice(row(page, 'NOI date'))
  await expect(heading(page)).toHaveText('NOI date')
  await expect(button(panel(page), 'Sütunu kaldır')).toBeVisible()
  await fits()
  await twice(button(panel(page), 'Sütunu kaldır'))
  await expect(heading(page)).toHaveText('NOI date kaldırılsın mı?')
  await expect(panel(page)).toContainText('Hiçbir kayıtta dolu değil')
  await fits()
  await twice(button(panel(page), 'Herkes için kaldır'))
  await expect(panel(page)).toContainText('NOI date kaldırıldı.')
  await fits()
  await twice(button(panel(page), 'Kaldırılmış sütunlar'))
  await expect(panel(page)).toContainText('Tarih, boş')
  await fits()
  await twice(button(panel(page), 'NOI date: geri getir'))
  await expect(heading(page)).toHaveText('Kaydetmeden önce')
  await fits()
  await twice(button(panel(page), 'Herkes için geri getir'))
  await expect(panel(page)).toContainText('NOI date geri getirildi.')
  await expect(row(page, 'NOI date')).toHaveCount(1)
  await fits()
})
