import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { overflowOf } from '../src/layout.ts'
import { button, SUBCONTRACTOR_ROLE } from '../src/screens.ts'
import {
  agree,
  column,
  columns,
  heading,
  isAdded,
  next,
  openPanel,
  openTo,
  panel,
  PHONE,
  row,
  site,
  toEffect,
  writeOptions,
} from '../src/table-design.ts'
import { cell, cellBox, saved, says, status, table, typeAt } from '../src/weld-cells.ts'

// A column with options, people or companies in it, and what other companies get of it (decision 0031, "6b-3'ün
// tarifi", K44 to K46 on the screen). With the real server and Chrome.

test.use({ installationName: 'table-kinds' })

const count = (page: Page, text: string): Promise<void> =>
  expect(page.locator('main .grid-count')).toHaveText(text)
const close = async (page: Page): Promise<void> => {
  await button(panel(page), 'Tabloya dön').click()
  await expect(panel(page)).toHaveCount(0)
}
const write = async (page: Page, at: number, name: string, text: string): Promise<void> => {
  await typeAt(page, at, name, text)
  await page.keyboard.press('Enter')
  await saved(page)
}
/** Narrows the table to one value of a column, and lets go of that again. */
async function filtered(page: Page, name: string, value: string, says: string): Promise<void> {
  await button(page, 'Diğer süzgeçler').click()
  await button(page.getByRole('dialog', { name: 'Diğer süzgeçler' }), name).click()
  await page.getByRole('checkbox', { name: value, exact: true }).check()
  await count(page, says)
  await page.keyboard.press('Escape')
  await button(page, 'Süzgeçleri temizle').first().click()
}
/** The table says that there is no such column. */
async function hasNone(page: Page, name: string): Promise<void> {
  await page.reload()
  await expect(table(page)).toBeVisible()
  await button(page, 'Sütunlar').click()
  await page.getByRole('textbox', { name: 'Sütun ara' }).fill(name)
  await expect(columns(page)).toContainText('Bu adla sütun yok.')
  await page.keyboard.press('Escape')
}
const again = async (page: Page): Promise<void> => {
  await page.reload()
  await expect(table(page)).toBeVisible()
}

test('a column with options of its own is opened to the subcontractor, and to nobody else', async ({
  visitor,
  installation,
}) => {
  const { owner, joins } = await site(visitor, installation, 'Ada Örnek')
  const { page } = owner
  owner.mayBeBusy()
  const subcontractor = await joins('Can Deneme', 'subcon_quality', 'theirs')
  const client = await joins('Eda Deneme', 'client_qc', 'client')

  await test.step('its options are written, and put in order with the keys', async () => {
    await openPanel(page)
    await toEffect(page, 'Shift', 'Seçenek listesi')
    await writeOptions(page, ['Night', 'Day'])
    await button(panel(page), 'Day: sırasını değiştir').press('ArrowUp')
    await expect(panel(page).getByRole('textbox', { name: '1. seçenek' })).toHaveValue('Day')
    await next(page)
    await expect(panel(page)).toContainText('Seçenek listesi: Day, Night. Weld log tablosunda')
  })

  await test.step('the summary has every role of another company closed, and opens one', async () => {
    const boxes = panel(page).getByRole('combobox')
    expect(await boxes.count()).toBeGreaterThan(2)
    for (const box of await boxes.all()) await expect(box).toHaveValue('')
    await openTo(page, SUBCONTRACTOR_ROLE, 'Görür ve yazar')
    await expect(panel(page)).toContainText(
      'Taşeron kalite sorumlusu kendi firmasının kayıtlarında görür ve yazar; ona verilmiş kayıtlarda yalnız görür.',
    )
    // The client reads the records and changes none: it cannot be let write.
    const offered = panel(page).getByRole('combobox', { name: 'İşveren kalite' })
    await expect(offered.getByRole('option')).toHaveText(['Görmez', 'Görür'])
    await agree(page)
    await isAdded(page, 'Shift')
    await close(page)
  })

  await test.step('it is filled in in its cell, filtered by, and named in the history', async () => {
    await (await cell(page, 0, 'Shift')).dblclick()
    await expect(page.getByRole('option')).toHaveText(['Day', 'Night'])
    await page.getByRole('option', { name: 'Night' }).click()
    await saved(page)
    await says(page, 0, 'Shift', 'Night')
    await filtered(page, 'Shift', 'Night', '1 kayıt')
    await (await cell(page, 0, 'Shift')).click()
    await button(status(page), 'Geçmiş').click()
    await expect(page.locator('.history-block').filter({ hasText: 'Shift' }).first()).toContainText(
      'Night',
    )
    await page.keyboard.press('Escape')
  })

  await test.step('the subcontractor sees it and writes in it; the client hears nothing of it', async () => {
    await again(subcontractor)
    await says(subcontractor, 0, 'Shift', 'Night')
    await write(subcontractor, 1, 'Shift', 'Day')
    await again(page)
    await says(page, 1, 'Shift', 'Day')
    await hasNone(client, 'Shift')
  })

  await test.step('it is taken away and comes back with its options and with what was written', async () => {
    await openPanel(page)
    await row(page, 'Shift').click()
    await button(panel(page), 'Sütunu kaldır').click()
    await button(panel(page), 'Herkes için kaldır').click()
    await expect(panel(page)).toContainText('Shift kaldırıldı.')
    await hasNone(subcontractor, 'Shift')
    await button(panel(page), 'Kaldırılmış sütunlar').click()
    await button(panel(page), 'Shift: geri getir').click()
    await button(panel(page), 'Herkes için geri getir').click()
    await expect(panel(page)).toContainText('Shift geri getirildi.')
    await close(page)
    await says(page, 1, 'Shift', 'Day')
    await again(subcontractor)
    await write(subcontractor, 2, 'Shift', 'Night')
  })
})

test('a ready list, a company and a person: each is chosen in its cell, and only by whom it is open to', async ({
  visitor,
  installation,
}) => {
  const { owner, joins } = await site(visitor, installation, 'Ece Örnek')
  const { page } = owner
  owner.mayBeBusy()
  const subcontractor = await joins('Cem Deneme', 'subcon_quality', 'theirs')

  await test.step('the list is found by one of its options; the role sees it and cannot write', async () => {
    await openPanel(page)
    await toEffect(page, 'Coating result', 'Seçenek listesi')
    await button(panel(page), 'Liste seçin').click()
    await expect(heading(page)).toHaveText('Hangi listeden seçilsin?')
    const all = await panel(page).getByRole('radio').count()
    expect(all).toBeGreaterThan(20)
    await panel(page)
      .getByRole('textbox', { name: 'Listenin ya da seçeneğin adı' })
      .fill('REJECTED')
    expect(await panel(page).getByRole('radio').count()).toBeLessThan(all)
    await panel(page)
      .getByRole('radio', { name: /^Accept \/ reject/ })
      .check()
    await button(panel(page), 'Bu listeyi kullan').click()
    await expect(button(panel(page), 'Listeyi değiştir')).toBeFocused()
    await expect(panel(page).getByRole('textbox', { name: 'Sütunun adı' })).toHaveValue(
      'Coating result',
    )
    await next(page)
    await expect(panel(page)).toContainText('Seçenek listesi: Accepted, Rejected.')
    await openTo(page, SUBCONTRACTOR_ROLE, 'Görür')
    // Back and forth: the choice is there.
    await button(panel(page), 'Geri dön').click()
    await next(page)
    await expect(panel(page).getByRole('combobox', { name: SUBCONTRACTOR_ROLE })).toHaveValue('see')
    await agree(page)
    await isAdded(page, 'Coating result')
  })

  await test.step('a company and a person, both open to the subcontractor', async () => {
    await toEffect(page, 'Coating company', 'Firma')
    await next(page)
    await expect(panel(page)).toContainText('Kaydı o firmaya açmaz, yalnız bilgidir.')
    await openTo(page, SUBCONTRACTOR_ROLE, 'Görür ve yazar')
    await expect(panel(page)).toContainText(
      'Firma seçerken projedeki bütün firmaların adını görür.',
    )
    await agree(page)
    await isAdded(page, 'Coating company')
    await toEffect(page, 'Coating inspector', 'Kişi')
    await next(page)
    await openTo(page, SUBCONTRACTOR_ROLE, 'Görür ve yazar')
    await expect(panel(page)).toContainText(
      'Kişi seçerken yalnız kendi firmasının kişilerini görür.',
    )
    await agree(page)
    await isAdded(page, 'Coating inspector')
    await close(page)
  })

  await test.step('they are written in the cells', async () => {
    await write(page, 0, 'Coating result', 'Rejected')
    await write(page, 0, 'Coating company', 'Ana Yüklenici')
    await write(page, 0, 'Coating inspector', 'Ece Örnek')
    await again(page)
    await says(page, 0, 'Coating result', 'Rejected')
    await says(page, 0, 'Coating company', 'Ana Yüklenici')
    await says(page, 0, 'Coating inspector', 'Ece Örnek')
    await filtered(page, 'Coating company', 'Ana Yüklenici', '1 kayıt')
  })

  await test.step('by the subcontractor too, but for the one it only sees', async () => {
    await again(subcontractor)
    await says(subcontractor, 0, 'Coating result', 'Rejected')
    await typeAt(subcontractor, 1, 'Coating result', 'Accepted')
    await expect(cellBox(subcontractor)).toHaveCount(0)
    await subcontractor.keyboard.press('Escape')
    await write(subcontractor, 1, 'Coating company', 'Ana Yüklenici')
    await write(subcontractor, 1, 'Coating inspector', 'Cem Deneme')
    await again(page)
    await says(page, 1, 'Coating result', '')
    await says(page, 1, 'Coating company', 'Ana Yüklenici')
    await says(page, 1, 'Coating inspector', 'Cem Deneme')
    // A company in it opens the record to nobody: the table is as long as it was.
    await count(subcontractor, '20 kayıt')
  })

  await test.step('one that is still empty is undone, with the options written for it', async () => {
    await openPanel(page)
    await toEffect(page, 'Weather', 'Seçenek listesi')
    await writeOptions(page, ['Dry', 'Wet'])
    await next(page)
    await agree(page)
    await isAdded(page, 'Weather')
    await button(panel(page), 'Geri al').click()
    await expect(panel(page)).toContainText('Weather geri alındı.')
    await close(page)
    await expect(column(page, 'Weather')).toHaveCount(0)
  })
})

test('on a phone: the form, the options and the summary with a finger, and a new weld with all three', async ({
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
      low: [...dialog.querySelectorAll('button, select, input[type="text"], label:has(input)')]
        .filter((one) => one.getBoundingClientRect().height < 44)
        .map((one) => one.textContent.slice(0, 40)),
    }))
    expect(wrong).toEqual({ wide: 0, low: [] })
  }
  const tap = async (target: Locator): Promise<void> => {
    await expect(target).toBeEnabled()
    await target.tap()
  }

  await test.step('options are written, dragged by the grip and taken out', async () => {
    await openPanel(page)
    await fits()
    await toEffect(page, 'Shift', 'Seçenek listesi')
    await writeOptions(page, ['Night', 'Day', 'Late'])
    await fits()
    const grip = button(panel(page), 'Night: sırasını değiştir')
    await grip.scrollIntoViewIfNeeded()
    const [from, to] = [
      await grip.boundingBox(),
      await button(panel(page), 'Day: sırasını değiştir').boundingBox(),
    ]
    if (from === null || to === null) throw new Error('not on the page')
    const session = await owner.context.newCDPSession(page)
    const x = from.x + from.width / 2
    const [start, end] = [from.y + from.height / 2, to.y + to.height]
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number): Promise<unknown> =>
      session.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: y === undefined ? [] : [{ x, y }],
      })
    await touch('touchStart', start)
    for (const part of [0.25, 0.5, 0.75, 1]) await touch('touchMove', start + (end - start) * part)
    // A finger that rests before it lets go: a flick would swallow the next touch.
    await page.waitForTimeout(150)
    await touch('touchEnd')
    await expect(panel(page).getByRole('textbox', { name: '1. seçenek' })).toHaveValue('Day')
    await tap(button(panel(page), 'Late: çıkar'))
    await expect(panel(page).getByRole('textbox', { name: /seçenek$/ })).toHaveCount(2)
  })

  await test.step('the ready lists, and back to what was written', async () => {
    await panel(page).getByRole('radio', { name: 'Hazır bir liste' }).check()
    await tap(button(panel(page), 'Liste seçin'))
    await expect(heading(page)).toHaveText('Hangi listeden seçilsin?')
    await expect(heading(page)).toBeFocused()
    await fits()
    await tap(button(panel(page), 'Geri dön'))
    await panel(page).getByRole('radio', { name: 'Kendim yazacağım' }).check()
    await expect(panel(page).getByRole('textbox', { name: '2. seçenek' })).toHaveValue('Night')
  })

  await test.step('the summary', async () => {
    await tap(button(panel(page), 'Devam'))
    await expect(heading(page)).toHaveText('Kaydetmeden önce')
    await openTo(page, SUBCONTRACTOR_ROLE, 'Görür ve yazar')
    await fits()
    // The way back asks first: what was opened would be gone.
    await page.keyboard.press('Escape')
    await expect(page.getByText('Yazdıklarınız silinsin mi?')).toBeVisible()
    await tap(button(page, 'Burada kal'))
    await tap(button(panel(page), 'Herkes için ekle'))
    await isAdded(page, 'Shift')
    for (const [name, kind] of [
      ['Coating company', 'Firma'],
      ['Coating inspector', 'Kişi'],
    ] as const) {
      await toEffect(page, name, kind)
      await next(page)
      await agree(page)
      await isAdded(page, name)
    }
    await close(page)
  })

  await test.step('a new weld takes all three', async () => {
    await tap(button(page, 'Yeni Weld'))
    await page.waitForTimeout(750)
    await page.getByRole('button', { name: /^Öteki alanlar/ }).tap()
    for (const [name, text] of [
      ['Isometric', 'ISO-01001'],
      ['Spool', 'SP-01'],
      ['Weld no', 'W50'],
      ['Firma', 'Taşeron A'],
      ['Weld type', 'BW'],
      ['Shop / field', 'Shop'],
      ['Diameter', '6'],
      ['Shift', 'Night'],
      ['Coating company', 'Ana Yüklenici'],
      ['Coating inspector', 'Umut Örnek'],
    ] as const) {
      await page
        .locator('[data-field]')
        .filter({ has: page.locator('.row-field-name').getByText(name, { exact: true }) })
        .locator('.row-field-line')
        .tap()
      await expect(cellBox(page)).toBeFocused()
      await cellBox(page).fill(text)
      await button(page.locator('dialog.edit-sheet'), 'Tamam').tap()
      await expect(page.locator('dialog.edit-sheet')).toHaveCount(0)
    }
    await button(page, 'Kaydet').tap()
    await expect(page.locator('main .grid-count')).toContainText('21 kayıt')
  })
})
