import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { overflowOf } from '../src/layout.ts'
import { addRecord } from '../src/requests.ts'
import { button } from '../src/screens.ts'
import { heading, next, openPanel, panel, PHONE, row, site } from '../src/table-design.ts'
import { cell, cellBox, saved, says, table, typeAt } from '../src/weld-cells.ts'

// The options of a list are changed for everybody (decision 0031, "6b-4'ün deneme senaryosu", steps 1 to 6): renamed,
// added, turned off and on again, in every table that uses the list. With the real server and Chrome.

test.use({ installationName: 'table-options' })

const named = (page: Page, name: string): Locator =>
  panel(page).getByRole('textbox', { name: `${name} seçeneğinin adı`, exact: true })
const added = (page: Page, n: number): Locator =>
  panel(page).getByRole('textbox', { name: `Yeni seçenek ${String(n)}`, exact: true })
/** The row of a box, with what is said under it. */
const optionRow = (page: Page, box: string): Locator =>
  panel(page)
    .locator('.option-row')
    .filter({ has: page.getByRole('textbox', { name: box, exact: true }) })
const close = async (page: Page): Promise<void> => {
  await button(panel(page), 'Tabloya dön').click()
  await expect(panel(page)).toHaveCount(0)
}
const toOptions = async (page: Page, name: string): Promise<void> => {
  await row(page, name).click()
  await expect(heading(page)).toHaveText(name)
  await button(panel(page), 'Seçenekleri düzenle').click()
  await expect(heading(page)).toHaveText('Seçenekleri düzenle')
  // No box is chosen: the next key would write over the first name.
  await expect(heading(page)).toBeFocused()
}
/** With the keys; for a moment after a new page no press is taken. */
const enter = async (page: Page, name: string): Promise<void> => {
  await expect(button(panel(page), name)).toBeEnabled()
  await button(panel(page), name).press('Enter')
}
const save = (page: Page): Promise<void> => button(panel(page), 'Herkes için kaydet').click()
const isChanged = (page: Page, name: string): Promise<void> =>
  expect(panel(page)).toContainText(`“${name}” sütununun seçenekleri değişti.`)
/** What an open cell offers. */
const offered = (page: Page): Locator => page.getByRole('option')

test('the options of a list are renamed, added, turned off and on again, and taken back', async ({
  visitor,
  installation,
}) => {
  test.setTimeout(120_000)
  const { owner, project, address } = await site(visitor, installation, 'Ada Örnek')
  const { page } = owner
  owner.mayBeBusy()
  await addRecord(owner, project, 'ndt_rule', {
    ...{ weld_types: ['bw'], piping_classes: ['pc_02'] },
    rates: { rt: { percent: 100 } },
  })
  const drawings = page.getByRole('grid', { name: 'Isometrics', exact: true })
  const toDrawings = async (): Promise<void> => {
    await page.getByRole('link', { name: 'Isometrics', exact: true }).click()
    await expect(drawings).toBeVisible()
  }
  const toLog = async (): Promise<void> => {
    await page.goto(address)
    await expect(table(page)).toBeVisible()
  }

  await test.step('a weld and a drawing stand in the area that is turned off', async () => {
    await typeAt(page, 1, 'Area', 'Area 03')
    await page.keyboard.press('Enter')
    await saved(page)
    await toDrawings()
    await (await cell(page, 1, 'Area', drawings)).click()
    await page.keyboard.type('Area 03')
    await page.keyboard.press('Enter')
    await saved(page)
    await toLog()
  })

  await test.step('1: one is renamed, one added and one turned off', async () => {
    await openPanel(page)
    await row(page, 'Area').click()
    await expect(panel(page).locator('.options-part')).toContainText('Area 01, Area 02, Area 03')
    await button(panel(page), 'Seçenekleri düzenle').click()
    await expect(heading(page)).toHaveText('Seçenekleri düzenle')
    await expect(panel(page)).toContainText('tabloda kullanılıyor: Weld log')
    await named(page, 'Area 01').fill('Tank sahası')
    // Enter adds one, at the end.
    await page.keyboard.press('Enter')
    await expect(added(page, 1)).toBeFocused()
    await page.keyboard.type('Boru köprüsü')
    await button(panel(page), 'Area 03: kapat').click()
    await expect(button(panel(page), 'Area 03: aç')).toBeFocused()
    await expect(panel(page).getByRole('list', { name: 'Kapalı seçenekler' })).toHaveText(/Area 03/)
    await next(page)
  })

  await test.step('2: the summary counts the records and names the tables', async () => {
    const part = (title: string): Locator =>
      panel(page)
        .locator('.design-part')
        .filter({ has: page.getByRole('heading', { name: title, exact: true }) })
    await expect(part('Adı değişenler')).toContainText('Area 01 → Tank sahası')
    // Nineteen welds, a drawing and a line.
    await expect(part('Adı değişenler')).toContainText('21 kayıtta yeni adıyla okunur.')
    await expect(part('Eklenen')).toContainText('Boru köprüsü')
    await expect(part('Kapanan')).toContainText('Area 03')
    await expect(part('Kapanan')).toContainText('2 kayıtta yazılı, orada okunmaya devam eder.')
    await expect(part('Değişen tablolar')).toContainText('Isometrics')
    await expect(panel(page)).toContainText('Girilmiş hiçbir bilgi silinmez.')
    await save(page)
    await isChanged(page, 'Area')
    await close(page)
  })

  await test.step('3: both tables show it; the new weld is not offered what is off', async () => {
    await says(page, 0, 'Area', 'Tank sahası')
    await says(page, 1, 'Area', 'Area 03')
    await (await cell(page, 0, 'Area')).dblclick()
    await expect(offered(page)).toHaveText(['Tank sahası', 'Area 02', 'Boru köprüsü'])
    await page.keyboard.press('Escape')
    await button(page, 'Yeni Weld').click()
    await expect(cellBox(page)).toBeFocused()
    // The drawing stands in the area that is off: the weld does not get it from there.
    await page.keyboard.type('ISO-01002')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Escape')
    await says(page, 20, 'Isometric', 'ISO-01002')
    await expect(await cell(page, 20, 'Area')).not.toContainText('Area 03')
    await (await cell(page, 20, 'Area')).dblclick()
    await expect(offered(page)).toHaveText(['Tank sahası', 'Area 02', 'Boru köprüsü'])
    await page.keyboard.press('Escape')
    await button(page, 'Satırdan vazgeç').click()
    // The filter has all of them, what is off as well: old records have it.
    await button(page, 'Area').click()
    await expect(page.getByRole('checkbox', { name: /^(Tank|Area 0|Boru)/ })).toHaveCount(4)
    await expect(page.getByRole('checkbox').last()).toHaveAccessibleName('Boru köprüsü')
    await page.keyboard.press('Escape')
    await toDrawings()
    await expect(await cell(page, 0, 'Area', drawings)).toHaveText('Tank sahası')
    await expect(await cell(page, 1, 'Area', drawings)).toHaveText('Area 03')
    await toLog()
  })

  await test.step('4: it is turned on again and can be chosen, in its old place', async () => {
    await openPanel(page)
    await toOptions(page, 'Area')
    // With the keys alone.
    await enter(page, 'Area 03: aç')
    await expect(button(panel(page), 'Area 03: kapat')).toBeFocused()
    await enter(page, 'Devam')
    await expect(panel(page)).toContainText('Yeni kayıtta yeniden seçilebilir.')
    await enter(page, 'Herkes için kaydet')
    await isChanged(page, 'Area')
    await close(page)
    await (await cell(page, 0, 'Area')).dblclick()
    await expect(offered(page)).toHaveText(['Tank sahası', 'Area 02', 'Area 03', 'Boru köprüsü'])
    await page.keyboard.press('Escape')
  })

  await test.step('5: what a rule or a row of the rules asks for stays on, and says where', async () => {
    await openPanel(page)
    await toOptions(page, 'Weld type')
    for (const name of ['Butt weld (BW)', 'Groove weld (GW)']) {
      await expect(button(panel(page), `${name}: kapat`)).toHaveAttribute('aria-disabled', 'true')
      await expect(optionRow(page, `${name} seçeneğinin adı`)).toContainText(
        'Kapatılamaz, şurada kullanılıyor:',
      )
    }
    await button(panel(page), 'Seçenek ekle').click()
    await page.keyboard.type('Lap weld')
    await expect(optionRow(page, 'Yeni seçenek 1')).toContainText('“NDT rules” tablosuna satır')
    await button(panel(page), 'Vazgeç').click()
    await button(page, 'Sil ve çık').click()
    await expect(heading(page)).toHaveText('Weld type')
    await button(panel(page), 'Vazgeç').click()
    await toOptions(page, 'Piping class')
    await expect(optionRow(page, 'Piping class 02 seçeneğinin adı')).toContainText(
      'NDT rules (1 satır)',
    )
    await expect(button(panel(page), 'Piping class 03: kapat')).toHaveAttribute(
      'aria-disabled',
      'false',
    )
    await button(panel(page), 'Vazgeç').click()
    await button(panel(page), 'Vazgeç').click()
  })

  await test.step('6: the last change is taken back until the option that was added is used', async () => {
    await toOptions(page, 'Area')
    await button(panel(page), 'Seçenek ekle').click()
    await page.keyboard.type('Pompa binası')
    await next(page)
    await save(page)
    await isChanged(page, 'Area')
    await button(panel(page), 'Geri al').click()
    await expect(panel(page)).toContainText('“Area” sütununun seçenekleri eski haline döndü.')
    await toOptions(page, 'Area')
    await expect(named(page, 'Boru köprüsü')).toBeVisible()
    await expect(named(page, 'Pompa binası')).toHaveCount(0)
    await button(panel(page), 'Seçenek ekle').click()
    await page.keyboard.type('Pompa binası')
    await next(page)
    await save(page)
    await isChanged(page, 'Area')
    await close(page)
    await typeAt(page, 2, 'Area', 'Pompa binası')
    await page.keyboard.press('Enter')
    await saved(page)
    await openPanel(page)
    await expect(panel(page)).toContainText('Eklediğiniz seçenek kullanılmış, bu yüzden geri alın')
    await expect(button(panel(page), 'Geri al')).toHaveCount(0)
  })
})

test('on a phone: the options are changed with a finger', async ({ visitor, installation }) => {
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
      low: [...dialog.querySelectorAll('button, input[type="text"]')]
        .filter((one) => one.getBoundingClientRect().height < 44)
        .map((one) => one.textContent.slice(0, 40)),
    }))
    expect(wrong).toEqual({ wide: 0, low: [] })
  }
  const tap = async (name: string): Promise<void> => {
    await expect(button(panel(page), name)).toBeEnabled()
    await button(panel(page), name).tap()
  }

  await openPanel(page)
  await row(page, 'Area').tap()
  await expect(button(panel(page), 'Seçenekleri düzenle')).toBeVisible()
  await fits()
  await tap('Seçenekleri düzenle')
  await expect(heading(page)).toHaveText('Seçenekleri düzenle')
  await named(page, 'Area 01').fill('Tank sahası')
  await tap('Seçenek ekle')
  await expect(added(page, 1)).toBeFocused()
  await page.keyboard.type('Boru köprüsü')
  await tap('Area 03: kapat')
  await expect(button(panel(page), 'Area 03: aç')).toBeVisible()
  await fits()
  await tap('Devam')
  await expect(heading(page)).toHaveText('Kaydetmeden önce')
  await fits()
  await tap('Herkes için kaydet')
  await isChanged(page, 'Area')
  await fits()
  await toOptions(page, 'Weld type')
  await expect(panel(page).locator('.option-kept').first()).toBeVisible()
  await tap('Seçenek ekle')
  await page.keyboard.type('Lap weld')
  await fits()
  await named(page, 'Butt weld (BW)').scrollIntoViewIfNeeded()
})
