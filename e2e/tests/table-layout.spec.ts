import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { overflowOf } from '../src/layout.ts'
import { button, comeBackToTheTab } from '../src/screens.ts'
import {
  column,
  columns,
  heading,
  openPanel,
  panel,
  PHONE,
  row,
  site,
} from '../src/table-design.ts'
import {
  backToTable,
  dragUnder,
  expectInDraft,
  expectInTable,
  fingerOf,
  holdAtTheEnd,
  holdAtTheTop,
  mouseOf,
  openLayout,
  own,
  place,
  READY,
  saveForAll,
  scroller,
  shownBox,
  toSummary,
} from '../src/table-layout.ts'
import { cell, table } from '../src/weld-cells.ts'

// The order of the columns for everybody, and which of them start hidden (decision 0031, "6b-6'nın tarifi", K34 to K37
// and K43), with the real server and Chrome.

test.use({ installationName: 'table-layout' })

/** The ready order, with WPS at the right of Diameter. */
const MOVED = READY.toSpliced(READY.indexOf('Diameter') + 1, 0, 'WPS')
const without = (names: readonly string[], name: string): readonly string[] =>
  names.filter((one) => one !== name)
/** What tells somebody that their own arrangement has gone. */
const news = (page: Page): Locator => page.getByText('Bu tablonun ortak düzeni değişti.')

test('the order is changed for everybody, saved after it was read, and taken back', async ({
  visitor,
  installation,
}) => {
  const { owner, joins } = await site(visitor, installation, 'Nur Örnek')
  const { page } = owner
  const other = await joins('Can Deneme', 'qc_engineer')

  await test.step('1: two columns change places on their own screen', async () => {
    await expectInTable(page, READY)
    await own.open(page)
    await own.kept(page, () => own.up(page, 'Area'))
    await own.kept(page, () => own.up(page, 'Shop / field'))
    await page.keyboard.press('Escape')
    await expectInTable(page, [
      ...['Area', 'Firma', 'Line', 'Isometric, Revision', 'Shop / field', 'Weld type', 'Diameter'],
    ])
  })

  await test.step('2: WPS is dragged, Fluid code is hidden, and what comes of it is read', async () => {
    await openLayout(page)
    // The arrangement for everybody, and not their own.
    await expectInDraft(page, READY)
    await dragUnder(page, mouseOf(page), 'WPS', 'Diameter')
    await expectInDraft(page, MOVED)
    await expect(place(page, 'WPS')).toContainText('taşındı')
    await shownBox(page, 'Fluid code').uncheck()
    await expect(place(page, 'Fluid code')).toContainText('herkes için gizli')
    await toSummary(page)
    const says = panel(page).locator('.design-effect')
    await expect(says).toContainText('WPS, Diameter sütununun sağına geçer.')
    // Of the one that was moved, and not of those it went past.
    await expect(says.getByText(/ geçer\.$/)).toHaveCount(1)
    await expect(says).toContainText('Herkes için gizlenenFluid code')
    await expect(says).toContainText('İçindeki bilgi silinmez')
    await expect(says).toContainText('dolan değer tabloda görünmez')
    await expect(says).toContainText('Weld log tablosunu gören herkesin; taşeron ve işveren dahil.')
    await expect(says).toContainText('kişilerin kendi ekranında yaptığı sıra ve gizlemeler kalkar')
    await expect(says).toContainText('“Roller” sayfasındaki gibi kalır')
    // Nothing is saved before they agree.
    await other.reload()
    await expectInTable(other, READY)
    await saveForAll(page)
    await expect(panel(page)).toContainText('1 sütun taşındı, 1 sütun herkes için gizlendi.')
    await expect(row(page, 'Fluid code')).toContainText('herkes için gizli')
  })

  await test.step('3: the table has the new order, without the two changes of their own', async () => {
    await backToTable(page)
    await expectInTable(page, without(MOVED, 'Fluid code'))
    await expect(column(page, 'Fluid code')).toHaveCount(0)
    // They have changed it themselves: nobody has to tell them.
    await expect(news(page)).toHaveCount(0)
  })

  await test.step('4: opened again on their own screen', async () => {
    await own.open(page)
    await expect(columns(page).getByText('Fluid codeherkes için gizli')).toBeVisible()
    await own.kept(page, () => own.box(page, 'Fluid code').check())
    await page.keyboard.press('Escape')
    await expectInTable(page, MOVED)
    // Somebody who has arranged nothing has it as everybody, and nothing of theirs has gone.
    await other.reload()
    await expectInTable(other, without(MOVED, 'Fluid code'))
    await expect(news(other)).toHaveCount(0)
  })

  await test.step('5: taken back, the old order is there', async () => {
    await openPanel(page)
    await expect(panel(page)).toContainText('Ortak düzen değişti.')
    await button(panel(page), 'Geri al').click()
    await expect(panel(page)).toContainText('Ortak düzen eski haline döndü.')
    await expect(row(page, 'Fluid code')).not.toContainText('herkes için gizli')
    await backToTable(page)
    await expectInTable(page, READY)
    await expect(news(page)).toHaveCount(0)
  })
})

test('those in the team are told once that theirs has gone, and open a hidden column for themselves', async ({
  visitor,
  installation,
}) => {
  const { owner, joins } = await site(visitor, installation, 'Ela Örnek')
  const { page } = owner
  owner.mayBeBusy()
  const naz = await joins('Naz Deneme', 'qc_engineer')
  const ali = await joins('Ali Taşeron', 'subcon_quality', 'theirs')
  const HIDDEN = without(READY, 'Fluid code')
  const SWAPPED = ['Area', 'Firma', ...READY.slice(2)]
  const isLow = async (one: Page): Promise<void> => {
    await expect
      .poll(async () => (await table(one).locator('[data-row="1"]').boundingBox())?.height)
      .toBe(32)
  }

  await test.step('two have a table of their own, and it is changed for everybody', async () => {
    await own.open(naz)
    await own.kept(naz, () => own.box(naz, 'Line').uncheck())
    await own.kept(naz, () => own.box(naz, 'Sık satır').check())
    await naz.keyboard.press('Escape')
    await own.open(ali)
    await own.kept(ali, () => own.up(ali, 'Area'))
    await ali.keyboard.press('Escape')
    await expectInTable(ali, SWAPPED)
    await openLayout(page)
    await shownBox(page, 'Fluid code').uncheck()
    await toSummary(page)
    await saveForAll(page)
    await backToTable(page)
  })

  await test.step('the page that is open says it once; low rows stay', async () => {
    await comeBackToTheTab(naz)
    await expect(news(naz)).toHaveCount(1)
    await expect(naz.getByText('Kendi yaptığınız sıra ve gizlemeler kalktı.')).toBeVisible()
    await expectInTable(naz, HIDDEN)
    await isLow(naz)
    await own.kept(naz, () => button(naz, 'Tamam').click())
    await expect(news(naz)).toHaveCount(0)
    await expect(button(naz, 'Sütunlar')).toBeFocused()
    await naz.reload()
    await expectInTable(naz, HIDDEN)
    await expect(news(naz)).toHaveCount(0)
    await isLow(naz)
  })

  await test.step('a hidden column is opened on one screen, and on no other', async () => {
    await own.open(naz)
    await own.kept(naz, () => own.box(naz, 'Fluid code').check())
    await naz.keyboard.press('Escape')
    await naz.reload()
    await expectInTable(naz, READY)
    await page.reload()
    await expectInTable(page, HIDDEN)
    await ali.reload()
    await expect(news(ali)).toHaveCount(1)
    await expectInTable(ali, HIDDEN)
  })

  await test.step('taken back, whoever has not touched theirs since has it again (K37)', async () => {
    await openPanel(page)
    await button(panel(page), 'Geri al').click()
    await expect(panel(page)).toContainText('Ortak düzen eski haline döndü.')
    await ali.reload()
    await expectInTable(ali, SWAPPED)
    await expect(news(ali)).toHaveCount(0)
  })
})

test('the mouse, the keyboard and the ready arrangement: the same order each way', async ({
  visitor,
  installation,
}) => {
  const { owner } = await site(visitor, installation, 'Oya Örnek')
  const { page } = owner
  owner.mayBeBusy()
  const ready = async (): Promise<void> => {
    await button(panel(page), 'Hazır düzene dön').click()
    await expectInDraft(page, READY)
  }
  await openLayout(page)

  await test.step('held at the edge the list moves on by itself, and Escape lets go', async () => {
    const mouse = mouseOf(page)
    await holdAtTheTop(page, mouse, 'Cancellation reason')
    await expect.poll(() => scroller(page).evaluate((one) => one.scrollTop)).toBe(0)
    await expect(place(page, 'Cancellation reason')).toHaveClass(/is-dragged/)
    await page.keyboard.press('Escape')
    await expect(place(page, 'Cancellation reason')).not.toHaveClass(/is-dragged/)
    await mouse.up()
    await expect(heading(page)).toHaveText('Sıra ve görünüm')
    await expectInDraft(page, READY)
  })

  await test.step('held at the lower end the list ends there: the page does not grow', async () => {
    const mouse = mouseOf(page)
    const body = scroller(page)
    const [most, height] = await body.evaluate((one) => [
      ...[one.scrollHeight - one.clientHeight, one.scrollHeight],
    ])
    if (most === undefined || height === undefined) throw new Error('no size')
    await holdAtTheEnd(page, mouse, 'Diameter')
    const at = (): Promise<number> => body.evaluate((one) => one.scrollTop)
    await expect.poll(at).toBeGreaterThanOrEqual(most - 1)
    // Held there for a while, counted in what is drawn.
    const held = await body.evaluate(async (one) => {
      for (let n = 0; n < 60; n += 1) await new Promise(requestAnimationFrame)
      return [one.scrollTop, one.scrollHeight]
    })
    expect(held[0]).toBeLessThanOrEqual(most + 1)
    // The row itself hangs over the end by no more than it is high.
    expect(held[1]).toBeLessThanOrEqual(height + 60)
    await page.keyboard.press('Escape')
    await mouse.up()
    await expect.poll(() => body.evaluate((one) => one.scrollHeight)).toBe(height)
    await expectInDraft(page, READY)
  })

  await test.step('with the mouse', async () => {
    await dragUnder(page, mouseOf(page), 'WPS', 'Diameter')
    await expectInDraft(page, MOVED)
    await expect(button(panel(page), 'WPS: taşı')).toBeFocused()
    await ready()
  })

  await test.step('of two that changed places the one they took is said to be moved', async () => {
    await button(panel(page), 'WPS: taşı').click()
    await button(panel(page), 'Bir yukarı').click()
    await expect(place(page, 'WPS')).toContainText('taşındı')
    await expect(place(page, 'Weld date')).not.toContainText('taşındı')
    await toSummary(page)
    await expect(panel(page).getByText(/ geçer\.$/)).toHaveText([
      'WPS, Fit-up date sütununun sağına geçer.',
    ])
    await button(panel(page), 'Geri dön').click()
    await expect(button(panel(page), 'Devam')).toBeEnabled()
    await ready()
  })

  await test.step('with the keyboard', async () => {
    await button(panel(page), 'WPS: taşı').focus()
    await page.keyboard.press('Enter')
    const [where, up] = [panel(page).getByLabel('Yeni yeri'), button(panel(page), 'Bir yukarı')]
    await up.focus()
    for (let left = READY.length; left > 0; left -= 1) {
      if ((await where.locator('option:checked').innerText()) === 'Diameter sütununun sağında')
        break
      await page.keyboard.press('Enter')
      await expect(up).toBeFocused()
    }
    await expect(up).toBeInViewport()
    await expect(panel(page).getByRole('status').first()).toContainText('içinde 8. sırada')
    await expectInDraft(page, MOVED)
    await button(panel(page), 'WPS: kapat').click()
    await ready()
  })

  await test.step('as it is on their own screen by now', async () => {
    await button(panel(page), 'Vazgeç').click()
    await backToTable(page)
    await own.open(page)
    await own.kept(page, () => own.up(page, 'Area'))
    await own.kept(page, () => own.box(page, 'Line').uncheck())
    await page.keyboard.press('Escape')
    await openLayout(page)
    await button(panel(page), 'Kendi ekranımdaki düzeni al').click()
    await expectInDraft(page, ['Area', 'Firma', ...READY.slice(2)])
    await expect(shownBox(page, 'Line')).not.toBeChecked()
    await toSummary(page)
    await saveForAll(page)
    await backToTable(page)
    await expectInTable(page, ['Area', 'Firma', ...READY.slice(3)])
  })

  await test.step('back to the ready one for everybody: what was their own before does not come back', async () => {
    await openLayout(page)
    await ready()
    await toSummary(page)
    await expect(panel(page)).toContainText('Yeniden görünenLine')
    await saveForAll(page)
    await backToTable(page)
    await expectInTable(page, READY)
    await page.reload()
    await expectInTable(page, READY)
  })
})

test('on a phone: a finger drags by the grip alone, and “Taşı” gives the same order', async ({
  visitor,
  installation,
}) => {
  const { owner } = await site(visitor, installation, 'Umut Örnek', PHONE)
  const { page } = owner
  owner.mayBeBusy()
  /** Nothing runs out of the page, and a finger can hit everything on it. */
  const fits = async (): Promise<void> => {
    await expect.poll(() => overflowOf(page), { timeout: 2_000 }).toEqual([])
    const inside = await panel(page).evaluate((dialog) => dialog.scrollWidth - dialog.clientWidth)
    expect(inside).toBe(0)
    const low = await panel(page)
      .locator('button, select, label:has(input), .layout-grip')
      .evaluateAll((all) =>
        all.filter((one) => one.getBoundingClientRect().height < 44).map((one) => one.textContent),
      )
    expect(low).toEqual([])
  }
  await openLayout(page)
  await fits()

  await test.step('beside the grip a finger moves the list, and no row', async () => {
    const finger = await fingerOf(page)
    const name = await place(page, 'Diameter').locator('.layout-name').boundingBox()
    if (name === null) throw new Error('not on the page')
    await finger.down(name.x + 20, name.y + 10)
    await finger.move(name.x + 20, name.y - 200)
    await finger.up()
    await expect.poll(() => scroller(page).evaluate((one) => one.scrollTop)).toBeGreaterThan(50)
    await expectInDraft(page, READY)
  })

  await test.step('by the grip it takes the row with it', async () => {
    await dragUnder(page, await fingerOf(page), 'WPS', 'Diameter')
    await expectInDraft(page, MOVED)
    await button(panel(page), 'Hazır düzene dön').tap()
    await expectInDraft(page, READY)
  })

  await test.step('“Taşı” puts it at the same place, for everybody', async () => {
    await button(panel(page), 'WPS: taşı').tap()
    await panel(page).getByLabel('Yeni yeri').selectOption('Diameter sütununun sağında')
    await expectInDraft(page, MOVED)
    await fits()
    await toSummary(page)
    await expect(panel(page)).toContainText('WPS, Diameter sütununun sağına geçer.')
    await fits()
    await saveForAll(page)
    await fits()
    await backToTable(page)
    await cell(page, 0, 'Diameter')
    const at = Number(await column(page, 'Diameter').getAttribute('aria-colindex'))
    await expect(column(page, 'WPS')).toHaveAttribute('aria-colindex', String(at + 1))
  })
})

test('a column is hidden for everybody from its own page, and shown again', async ({
  visitor,
  installation,
}) => {
  const { owner } = await site(visitor, installation, 'Nil Örnek')
  const { page } = owner
  owner.mayBeBusy()
  const openColumn = async (name: string): Promise<void> => {
    await row(page, name).click()
    await expect(heading(page)).toHaveText(name)
  }
  await openPanel(page)

  await test.step('one that a new record cannot do without is not hidden', async () => {
    await openColumn('Weld type')
    await expect(panel(page)).toContainText('Bu sütun kaldırılamaz.')
    await expect(button(panel(page), 'Herkes için gizle')).toHaveCount(0)
    await button(panel(page), 'Vazgeç').click()
  })

  await test.step('what comes of it is read first', async () => {
    await openColumn('NOI date')
    await expect(panel(page)).toContainText('Bu sütun tabloda durmasın mı?')
    await button(panel(page), 'Herkes için gizle').click()
    await expect(heading(page)).toHaveText('Kaydetmeden önce')
    await expect(panel(page)).toContainText('Herkes için gizlenenNOI date')
    await expect(panel(page)).not.toContainText('Yeri değişen')
    await saveForAll(page)
    await expect(panel(page)).toContainText('1 sütun herkes için gizlendi.')
    await expect(row(page, 'NOI date')).toContainText('herkes için gizli')
    await backToTable(page)
    await cell(page, 0, 'NOI no')
    await expect(column(page, 'NOI result')).toHaveCount(1)
    await expect(column(page, 'NOI date')).toHaveCount(0)
  })

  await test.step('and shown again from there', async () => {
    await openPanel(page)
    await openColumn('NOI date')
    await expect(panel(page)).toContainText('Herkesin tablosunda gizli durur.')
    await button(panel(page), 'Herkes için göster').click()
    await expect(panel(page)).toContainText('Yeniden görünenNOI date')
    await saveForAll(page)
    await expect(panel(page)).toContainText('1 sütun yeniden göründü.')
    await backToTable(page)
    await expect(column(page, 'NOI date')).toHaveCount(1)
  })
})
