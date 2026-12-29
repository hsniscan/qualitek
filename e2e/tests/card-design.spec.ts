import type { Page } from '@playwright/test'
import {
  boxOf,
  cardSection,
  choose,
  designer,
  editBox,
  editTab,
  field,
  grip,
  headingsOf,
  holdOver,
  inTab,
  intoNewBox,
  letGo,
  moveTo,
  nameIt,
  onCard,
  openCard,
  openDesigner,
  pageOf,
  saveCard,
  strip,
  summary,
  toSummary,
  where,
} from '../src/card-design.ts'
import { expect, test } from '../src/fixtures.ts'
import { overflowOf } from '../src/layout.ts'
import { person } from '../src/people.ts'
import { anyCard, cardLog, fact, PHONE, tab } from '../src/record-card.ts'
import { accept, addParty, invite, register } from '../src/requests.ts'
import { button, comeBackToTheTab, confirm } from '../src/screens.ts'
import { fingerOf, mouseOf } from '../src/table-layout.ts'
import { cell, status } from '../src/weld-cells.ts'

// The card of a weld arranged for everybody (decision 0032, "7c'nin tarifi": D4, D6, D8, D10 and D11), with the real server
// and Chrome.

test.use({ installationName: 'card-design' })

const LAYOUT = '/api/projects/:id/cards/weld/layout'
const SIZES = ['Weld type', 'Diameter', 'Wall thickness', 'Piping class']
const REST = 'Öteki bilgiler'

test('a box, a tab and what is hidden: read first, saved for everybody, and taken back', async ({
  visitor,
  installation,
}) => {
  const log = await cardLog(visitor, installation, { name: 'Nur Örnek' })
  const { page } = log.owner
  const guest = await visitor()
  await log.joins(guest, person('Ali Taşeron'), 'Taşeron A')
  await openCard(page, log)
  await openDesigner(page)

  await test.step('2: four fields under a new heading of "Genel"', async () => {
    await intoNewBox(page, SIZES, 'Ölçüler')
    for (const name of SIZES) await expect(field(boxOf(page, 'Ölçüler'), name)).toBeVisible()
    await expect(field(boxOf(page, REST), 'Diameter')).toHaveCount(0)
  })

  await test.step('3: a new tab, and three that are hidden', async () => {
    await moveTo(page, ['VT oranı', 'VT rule', 'VT result'], 'Yeni sekme…')
    await nameIt(page, 'Sekmenin adı', 'Kontrol')
    await nameIt(page, 'İlk başlığın adı', 'Gözle kontrol')
    await button(designer(page), 'Tamam').click()
    await expect(field(boxOf(page, 'Gözle kontrol'), 'VT rule')).toBeVisible()
    await choose(page, ['NOI no', 'NOI date', 'VT report no'])
    await button(designer(page), 'Gizle').click()
    await expect(field(boxOf(page, 'Karttan gizlenenler'), 'VT report no')).toBeVisible()
    await toSummary(page)
    for (const text of [
      'Kontrol, NDT sekmesinin yanında. İçinde yeni başlık:Gözle kontrol: VT oranı, VT rule, VT result.',
      'Ölçüler, Genel sekmesinde: Weld type, Diameter, Wall thickness, Piping class.',
      'Kartta gizlenen 3 alanNOI no, NOI date, VT report no.',
      'İçlerindeki bilgi silinmez, tabloda durur; gizlenen alana karttan yazılmaz.',
      'Hiçbir tabloda sütunu olmayanlar: VT report no. Ne tabloda ne kartta görünürler',
      '“Weld” kartını gören herkesin; taşeron ve işveren dahil.',
    ])
      await expect(summary(page)).toContainText(text)
  })

  await test.step('nobody has it before they agree', async () => {
    await openCard(guest.page, log)
    await expect(cardSection(guest.page, 'Ölçüler')).toHaveCount(0)
    await expect(tab(anyCard(guest.page), 'Kontrol')).toHaveCount(0)
  })

  /** As it was saved, on whoever's card. */
  const isArranged = async (one: Page): Promise<void> => {
    const card = anyCard(one)
    await tab(card, 'Genel').click()
    await expect(fact(cardSection(one, 'Ölçüler'), 'Diameter')).toHaveText('2 in')
    await expect(fact(cardSection(one, REST), 'Shop / field')).toBeVisible()
    for (const name of ['NOI no', 'NOI date', 'VT report no'])
      await expect(fact(card, name)).toHaveCount(0)
    await tab(card, 'Kontrol').click()
    await expect(fact(cardSection(one, 'Gözle kontrol'), 'VT result')).toHaveText('Accepted')
  }
  await test.step('4: the card opens on the new tab, for the subcontractor as well', async () => {
    await saveCard(page)
    await expect(strip(page)).toContainText('1 sekme ve 2 başlık eklendi, 3 alan karttan gizlendi.')
    await expect(tab(anyCard(page), 'Kontrol')).toHaveAttribute('aria-selected', 'true')
    await isArranged(page)
    await openCard(guest.page, log)
    await isArranged(guest.page)
    await expect(button(anyCard(guest.page), 'Kartı düzenle')).toHaveCount(0)
  })

  await test.step('the table keeps the column of what is hidden on the card', async () => {
    await button(anyCard(guest.page), 'Kartı kapat').click()
    await expect(anyCard(guest.page)).toHaveCount(0)
    await expect(await cell(guest.page, 0, 'NOI no')).toBeVisible()
  })

  await test.step('taken back, the card is as it was', async () => {
    await button(strip(page), 'Geri al').click()
    await expect(strip(page)).toContainText('Weld kartı eski haline döndü.')
    await expect(tab(anyCard(page), 'Kontrol')).toHaveCount(0)
    await tab(anyCard(page), 'Genel').click()
    for (const name of ['Diameter', 'VT result', 'NOI no', 'VT report no'])
      await expect(fact(cardSection(page, REST), name)).toBeVisible()
    await expect(cardSection(page, 'Ölçüler')).toHaveCount(0)
  })
})

test('5: a box that is there is closed, opened, edited and removed for everybody', async ({
  visitor,
  installation,
}) => {
  const log = await cardLog(visitor, installation, { name: 'Selin Örnek' })
  const { page } = log.owner
  const guest = await visitor()
  await log.joins(guest, person('Efe Taşeron'), 'Taşeron A')
  await openCard(page, log)
  await expect(cardSection(page, 'Material')).toBeVisible()
  const before = await headingsOf(page)

  await test.step('Material is closed: nobody has it on the card', async () => {
    await openDesigner(page)
    await onCard(page, 'Material').click()
    await expect(boxOf(page, 'Material')).toContainText('tablo, herkes için kapalı')
    await toSummary(page)
    await expect(summary(page)).toContainText(
      'Herkes için kapatılan başlıkMaterial. Başlık da altındakiler de kimsenin kartında görünmez.',
    )
    await saveCard(page)
    await expect(strip(page)).toContainText('1 başlık kapatıldı.')
    await openCard(guest.page, log)
    for (const one of [page, guest.page]) {
      await expect(cardSection(one, 'Fabrication')).toBeVisible()
      await expect(cardSection(one, 'Material')).toHaveCount(0)
    }
  })

  await test.step('opened again it is in its place, with the keyboard alone', async () => {
    await openDesigner(page)
    await expect(onCard(page, 'Material')).not.toBeChecked()
    await onCard(page, 'Material').focus()
    await page.keyboard.press('Space')
    await expect(onCard(page, 'Material')).toBeChecked()
    await toSummary(page)
    await expect(summary(page)).toContainText('Herkes için açılan başlıkMaterial.')
    await saveCard(page)
    await expect(cardSection(page, 'Material')).toBeVisible()
    expect(await headingsOf(page)).toEqual(before)
  })

  await test.step('WPS is let go of in Fabrication: it is among the rest', async () => {
    await openDesigner(page)
    await editBox(page, 'Fabrication')
    await expect(field(boxOf(page, 'Fabrication'), 'WPS')).toBeChecked()
    await field(designer(page), 'WPS').uncheck()
    await button(designer(page), 'Tamam').click()
    await expect(field(boxOf(page, REST), 'WPS')).toBeVisible()
    await toSummary(page)
    await saveCard(page)
    await expect(fact(cardSection(page, REST), 'WPS')).toBeVisible()
    await expect(fact(cardSection(page, 'Fabrication'), 'WPS')).toHaveCount(0)
    await expect(fact(cardSection(page, 'Fabrication'), 'Weld date')).toBeVisible()
  })

  await test.step('Fabrication is removed: what was left in it goes there too', async () => {
    await openDesigner(page)
    await editBox(page, 'Fabrication')
    await button(designer(page), 'Başlığı kaldır').click()
    await expect(boxOf(page, 'Fabrication')).toHaveCount(0)
    await toSummary(page)
    await expect(summary(page)).toContainText(
      'Kaldırılan başlıkFabrication. İçindeki 3 bilgi “Öteki bilgiler”e geçer.',
    )
    await saveCard(page)
    await expect(strip(page)).toContainText('1 başlık kaldırıldı')
    await openCard(guest.page, log)
    for (const one of [page, guest.page]) {
      for (const name of ['Weld date', 'WPS'])
        await expect(fact(cardSection(one, REST), name)).toBeVisible()
      await expect(cardSection(one, 'Fabrication')).toHaveCount(0)
    }
  })

  await test.step('a box takes another name, another tab and another place', async () => {
    await openDesigner(page)
    await editBox(page, 'Yeri')
    await nameIt(page, 'Başlığın adı', 'Konum')
    await designer(page).getByLabel('Hangi sekmede').selectOption({ label: 'NDT' })
    await designer(page).getByLabel('Sırası').selectOption({ label: 'En üstte' })
    await button(designer(page), 'Tamam').click()
    await toSummary(page)
    await expect(summary(page)).toContainText('“Yeri” başlığının yeni adı: “Konum”.')
    await expect(summary(page)).toContainText(
      '“Konum” başlığı NDT sekmesine geçer, en üstte durur.',
    )
    await saveCard(page)
    await expect(cardSection(page, 'Konum')).toHaveCount(0)
    await tab(anyCard(page), 'NDT').click()
    await expect(fact(cardSection(page, 'Konum'), 'Line')).toBeVisible()
  })
})

test('6: a tab with two boxes is made, edited and removed for everybody', async ({
  visitor,
  installation,
}) => {
  const log = await cardLog(visitor, installation, { name: 'Derya Örnek' })
  const { page } = log.owner
  await openCard(page, log)
  const before = await headingsOf(page)
  const NAME = 'Ölçü ve kontrol'

  await test.step('"Sekme ekle": its first box is on the page, the second one has its own', async () => {
    await openDesigner(page)
    await button(designer(page), 'Sekme ekle').click()
    await expect(pageOf(page)).toHaveText('Yeni sekme')
    await expect(designer(page).getByLabel('Sekmenin adı')).toBeFocused()
    await nameIt(page, 'Sekmenin adı', NAME)
    await designer(page)
      .getByLabel('Sekmenin sırası')
      .selectOption({ label: 'Genel sekmesinin yanında' })
    await nameIt(page, 'İlk başlığın adı', 'Ölçüler')
    await choose(page, SIZES)
    await button(designer(page), 'Bu sekmeye başka başlık ekle').click()
    await expect(pageOf(page)).toHaveText('Yeni başlık')
    await nameIt(page, 'Başlığın adı', 'Gözle kontrol')
    await choose(page, ['VT oranı', 'VT rule', 'VT result'])
    await button(designer(page), 'Başlığı ekle').click()
    await expect(boxOf(page, 'Gözle kontrol')).toContainText('VT oranı, VT rule, VT result')
    await button(designer(page), 'Tamam').click()
    await expect(designer(page).getByRole('heading', { name: `${NAME} sekmesi` })).toBeFocused()
    await toSummary(page)
    await expect(summary(page)).toContainText(
      `${NAME}, Genel sekmesinin yanında. İçinde yeni başlık:Ölçüler: Weld type, Diameter, Wall thickness, Piping class.Gözle kontrol: VT oranı, VT rule, VT result.`,
    )
  })

  await test.step('saved, the card opens on it, with both boxes', async () => {
    await saveCard(page)
    await expect(strip(page)).toContainText('1 sekme ve 2 başlık eklendi.')
    await expect(tab(anyCard(page), NAME)).toHaveAttribute('aria-selected', 'true')
    await expect(fact(cardSection(page, 'Ölçüler'), 'Diameter')).toHaveText('2 in')
    await expect(fact(cardSection(page, 'Gözle kontrol'), 'VT result')).toHaveText('Accepted')
    await expect(anyCard(page).getByRole('tab').nth(1)).toContainText(NAME)
  })

  await test.step('it takes another name and another place', async () => {
    await openDesigner(page)
    await editTab(page, NAME)
    await nameIt(page, 'Sekmenin adı', 'Ölçü')
    await designer(page)
      .getByLabel('Sekmenin sırası')
      .selectOption({ label: 'NDT sekmesinin yanında' })
    await button(designer(page), 'Tamam').click()
    await toSummary(page)
    await expect(summary(page)).toContainText(`“${NAME}” sekmesinin yeni adı: “Ölçü”.`)
    await expect(summary(page)).toContainText('“Ölçü” sekmesi NDT sekmesinin yanına geçer.')
    await saveCard(page)
    await expect(anyCard(page).getByRole('tab').nth(1)).toContainText('NDT')
    await expect(anyCard(page).getByRole('tab').nth(2)).toContainText('Ölçü')
  })

  await test.step('removed, its boxes are the last ones of "Genel"', async () => {
    await openDesigner(page)
    await editTab(page, 'Ölçü')
    await expect(designer(page)).toContainText(
      'Kaldırırsanız başlıkları Genel sekmesine geçer; hiçbir bilgi silinmez.',
    )
    await button(designer(page), 'Sekmeyi kaldır').click()
    await expect(boxOf(page, 'Ölçüler')).toBeFocused()
    await toSummary(page)
    await expect(summary(page)).toContainText(
      'Kaldırılan sekmeÖlçü. Başlıkları Genel sekmesine geçer: Ölçüler, Gözle kontrol.',
    )
    await expect(summary(page)).not.toContainText('Yeri değişen')
    await saveCard(page)
    await expect(tab(anyCard(page), 'Ölçü')).toHaveCount(0)
    await tab(anyCard(page), 'Genel').click()
    await expect(fact(cardSection(page, 'Ölçüler'), 'Diameter')).toHaveText('2 in')
    await expect(fact(cardSection(page, 'Gözle kontrol'), 'VT result')).toHaveText('Accepted')
    expect(await headingsOf(page)).toEqual([...before, 'Ölçüler', 'Gözle kontrol'])
  })
})

test('7: a box is dragged into another tab with the mouse, and everybody has it there', async ({
  visitor,
  installation,
}) => {
  const log = await cardLog(visitor, installation, { name: 'Ece Örnek' })
  const { page } = log.owner
  await openCard(page, log)
  await openDesigner(page)
  const mouse = mouseOf(page)
  const before = await inTab(page, 'NDT')

  await test.step('Escape lets go of it, and closes nothing', async () => {
    const body = designer(page).locator('.filter-panel-body')
    const height = (): Promise<number> => body.evaluate((one) => one.scrollHeight)
    const all = await height()
    await holdOver(page, mouse, 'Fabrication', 'NDT')
    // What is dragged past the end makes the page no longer: it would scroll on for ever.
    expect(await height()).toBe(all)
    await page.keyboard.press('Escape')
    await expect(boxOf(page, 'Fabrication')).not.toHaveClass(/is-dragged/)
    await mouse.up()
    expect(await inTab(page, 'NDT')).toEqual(before)
    await expect(button(designer(page), 'Bir yukarı')).toHaveCount(0)
  })

  await test.step('it goes where the line was, and the page stays where it is', async () => {
    await holdOver(page, mouse, 'Fabrication', 'NDT')
    await letGo(page, mouse, 'Fabrication', 'NDT')
    expect(await inTab(page, 'NDT')).toEqual(['Fabrication', ...before])
    await expect(designer(page)).toContainText('Fabrication, NDT sekmesinde 1 / 2.')
    // The end of a drag is no press on the grip.
    await expect(button(designer(page), 'Bir yukarı')).toHaveCount(0)
  })

  await test.step('"Öteki bilgiler" stays in its own tab', async () => {
    const rest = await grip(page, REST).boundingBox()
    const there = await boxOf(page, 'NDT').boundingBox()
    if (rest === null || there === null) throw new Error('not on the page')
    await mouse.down(rest.x + 8, rest.y + rest.height / 2)
    await mouse.move(rest.x + 8, there.y + there.height - 4)
    await expect(boxOf(page, 'NDT')).not.toHaveClass(/is-line/)
    await mouse.up()
    expect((await inTab(page, 'Genel')).at(-1)).toBe(REST)
    expect(await inTab(page, 'NDT')).toEqual(['Fabrication', ...before])
  })

  await test.step('saved, it is in that tab', async () => {
    await toSummary(page)
    await expect(summary(page)).toContainText(
      '“Fabrication” başlığı NDT sekmesine geçer, en üstte durur.',
    )
    await saveCard(page)
    await expect(cardSection(page, 'Fabrication')).toHaveCount(0)
    await tab(anyCard(page), 'NDT').click()
    await expect(cardSection(page, 'Fabrication')).toBeVisible()
  })
})

test('two arrange it at once, and an answer is lost: nothing goes, and nothing is done twice', async ({
  visitor,
  installation,
}) => {
  const log = await cardLog(visitor, installation, { name: 'Oya Örnek' })
  const { owner, project } = log
  const { page } = owner
  owner.mayBeBusy()
  owner.mayBeOffline()
  const second = await visitor({ viewport: { width: 1440, height: 900 } })
  const okan = person('Okan Deneme')
  await register(second, okan)
  const partyId = await addParty(owner, project, 'Ana Yüklenici', 'main_contractor')
  const choice = { partyId, roleKeys: ['project_manager'] }
  await accept(second, await invite(owner, project, okan.email, choice))
  const other = second.page

  await test.step('the second one reads the summary again, with what they have arranged', async () => {
    await openCard(page, log)
    await openDesigner(page)
    await intoNewBox(page, ['Weld type', 'Diameter'], 'Ölçüler')
    await toSummary(page)
    await openCard(other, log)
    await openDesigner(other)
    await choose(other, ['NOI no'])
    await button(designer(other), 'Gizle').click()
    await toSummary(other)
    await saveCard(other)
    owner.expectRefusal(`409 POST ${LAYOUT}`)
    await button(designer(page), 'Herkes için kaydet').click()
    await expect(designer(page).getByRole('alert')).toContainText(
      'Siz bakarken bu kart değişti. Yaptıklarınız yeni karta taşındı.',
    )
    await expect(pageOf(page)).toHaveText('Kaydetmeden önce')
    await expect(summary(page)).toContainText('Ölçüler, Genel sekmesinde: Weld type, Diameter.')
    // What the other one did is not theirs.
    await expect(summary(page)).not.toContainText('NOI no')
    await saveCard(page)
  })

  await test.step('both have what both did', async () => {
    await comeBackToTheTab(other)
    for (const one of [page, other]) {
      await expect(fact(cardSection(one, 'Ölçüler'), 'Diameter')).toHaveText('2 in')
      await expect(fact(anyCard(one), 'NOI no')).toHaveCount(0)
    }
  })

  await test.step('the answer is lost after it was saved: pressed again it is still one', async () => {
    await openDesigner(page)
    await intoNewBox(page, ['Fluid code'], 'Akışkan')
    await toSummary(page)
    await page.route('**/cards/weld/layout', async (route) => {
      await route.fetch()
      await route.abort()
    })
    await button(designer(page), 'Herkes için kaydet').click()
    await expect(designer(page).getByRole('alert')).toContainText('bilinmiyor')
    await expect(button(designer(page), 'Geri dön')).toBeDisabled()
    await button(designer(page), 'Kapat').click()
    await expect(page.getByRole('dialog', { name: 'Pencere kapatılsın mı?' })).toBeVisible()
    await page.keyboard.press('Escape')
    await page.unroute('**/cards/weld/layout')
    await button(designer(page), 'Yeniden dene').click()
    await expect(strip(page)).toContainText('1 başlık eklendi.')
    await expect(cardSection(page, 'Akışkan')).toHaveCount(1)
    // One step back takes all of it away, and nothing of what was there before.
    await button(strip(page), 'Geri al').click()
    await expect(strip(page)).toContainText('Weld kartı eski haline döndü.')
    await expect(cardSection(page, 'Akışkan')).toHaveCount(0)
    await expect(cardSection(page, 'Ölçüler')).toHaveCount(1)
  })
})

test('on a phone: a finger does it, and every way out asks before anything is lost', async ({
  visitor,
  installation,
}) => {
  const log = await cardLog(visitor, installation, { name: 'Umut Örnek', options: PHONE })
  const { page } = log.owner
  log.owner.mayBeBusy()
  /** Nothing runs out of the page, and a finger can hit everything on it. */
  const fits = async (): Promise<void> => {
    await expect.poll(() => overflowOf(page), { timeout: 2_000 }).toEqual([])
    const inside = await designer(page).evaluate((one) => one.scrollWidth - one.clientWidth)
    expect(inside).toBe(0)
    const low = await designer(page)
      .locator('button, select, input[type="text"], label:has(input)')
      .evaluateAll((all) =>
        all.filter((one) => one.getBoundingClientRect().height < 44).map((one) => one.textContent),
      )
    expect(low).toEqual([])
  }
  // From the table: closing the card, and a step back, lead there.
  await page.goto(log.address)
  await page.locator('.grid-body [data-row="0"] [data-column]').nth(1).tap()
  await button(status(page), 'Satır işlemleri').tap()
  await page.getByRole('menuitem', { name: 'Kartı aç', exact: true }).tap()
  await expect(fact(anyCard(page), 'Isometric')).toHaveText('ISO-01001')
  await openDesigner(page)
  await fits()

  await test.step('a finger drags a box by its grip into another tab, and scrolls the page anywhere else', async () => {
    const finger = await fingerOf(page)
    const body = designer(page).locator('.filter-panel-body')
    const down = (): Promise<number> => body.evaluate((one) => one.scrollTop)
    const name = await boxOf(page, 'Fabrication').getByRole('heading').boundingBox()
    if (name === null) throw new Error('not on the page')
    const x = name.x + name.width / 2
    await finger.down(x, name.y + 4)
    await finger.move(x, name.y - 160)
    await finger.up()
    await expect.poll(down).toBeGreaterThan(60)
    await expect(boxOf(page, 'Fabrication')).not.toHaveClass(/is-dragged/)

    await holdOver(page, finger, 'Fabrication', 'NDT')
    await letGo(page, finger, 'Fabrication', 'NDT')
    expect((await inTab(page, 'NDT'))[0]).toBe('Fabrication')
    await fits()
    // Without dragging, back to where it was.
    await grip(page, 'Fabrication').tap()
    await expect(button(designer(page), 'Bir yukarı')).toBeInViewport({ ratio: 1 })
    await fits()
    for (const at of [7, 6, 5, 4, 3]) {
      await button(designer(page), 'Bir yukarı').tap()
      await expect(designer(page)).toContainText(`Fabrication, Genel sekmesinde ${String(at)} / 7.`)
    }
    await expect(button(designer(page), 'Bir yukarı')).toBeInViewport({ ratio: 1 })
    await grip(page, 'Fabrication').tap()
    for (const words of ['Sekme ekle', 'Vazgeç', 'Devam'])
      await expect(button(designer(page), words)).toBeInViewport({ ratio: 1 })
  })

  await test.step('the page of a box fits too, and "Vazgeç" leads back to the box', async () => {
    await button(designer(page), 'Düzenle: Fabrication').tap()
    await expect(pageOf(page)).toHaveText('Başlığı düzenle')
    await expect(button(designer(page), 'Başlığı kaldır')).toBeEnabled()
    await fits()
    for (const name of ['Başlığı kaldır', 'Vazgeç', 'Tamam'])
      await expect(button(designer(page), name)).toBeInViewport({ ratio: 1 })
    await button(designer(page), 'Vazgeç').tap()
    await expect(boxOf(page, 'Fabrication')).toBeFocused()
  })

  await test.step('so does the page of a tab, a new one and one that is there', async () => {
    await expect(button(designer(page), 'Sekme ekle')).toBeInViewport({ ratio: 1 })
    await button(designer(page), 'Sekme ekle').tap()
    await expect(pageOf(page)).toHaveText('Yeni sekme')
    await nameIt(page, 'Sekmenin adı', 'Ölçü ve kontrol')
    await expect(button(designer(page), 'Bu sekmeye başka başlık ekle')).toBeEnabled()
    await fits()
    for (const name of ['Vazgeç', 'Tamam'])
      await expect(button(designer(page), name)).toBeInViewport({ ratio: 1 })
    await button(designer(page), 'Vazgeç').tap()
    await confirm(page, 'Sekmede yaptıklarınız silinsin mi?', 'Sil ve dön')
    await button(designer(page), 'Düzenle: NDT sekmesi').tap()
    await expect(button(designer(page), 'Sekmeyi kaldır')).toBeEnabled()
    await fits()
    await button(designer(page), 'Vazgeç').tap()
    await expect(designer(page).getByRole('heading', { name: 'NDT sekmesi' })).toBeFocused()
  })

  await test.step('with nothing arranged it closes at once', async () => {
    await page.goBack()
    await expect(designer(page)).toHaveCount(0)
    await expect(anyCard(page)).toBeVisible()
    await openDesigner(page)
  })

  await test.step('a second touch on "Taşı" leaves the list open, and a step back closes the list alone', async () => {
    await choose(page, ['Weld type', 'Diameter'])
    const at = await button(designer(page), 'Taşı').boundingBox()
    if (at === null) throw new Error('not on the page')
    const [x, y] = [at.x + at.width / 2, at.y + at.height / 2]
    await page.touchscreen.tap(x, y)
    await page.waitForTimeout(120)
    await page.touchscreen.tap(x, y)
    await expect(where(page).getByRole('menuitem', { name: 'Yeri', exact: true })).toBeEnabled()
    await fits()
    await page.goBack()
    await expect(where(page)).toHaveCount(0)
    await expect(field(designer(page), 'Diameter')).toBeChecked()
    await button(designer(page), 'Taşı').tap()
    await where(page).getByRole('menuitem', { name: 'Yeri', exact: true }).tap()
    await expect(field(boxOf(page, 'Yeri'), 'Diameter')).toBeVisible()
  })

  await test.step('Escape, the back button and the cross ask', async () => {
    const question = page.getByRole('dialog', { name: 'Kart kaydedilmedi', exact: true })
    for (const leave of [
      () => page.keyboard.press('Escape'),
      () => page.goBack(),
      () => button(designer(page), 'Kapat').tap(),
    ]) {
      await leave()
      await expect(question).toBeVisible()
      await button(question, 'Burada kal').tap()
      await expect(question).toHaveCount(0)
      await expect(field(boxOf(page, 'Yeri'), 'Diameter')).toBeVisible()
    }
    await toSummary(page)
    await expect(summary(page)).toContainText(
      '“Yeri” başlığına (Genel sekmesi): Weld type, Diameter.',
    )
    await fits()
    await button(designer(page), 'Kapat').tap()
    await confirm(page, 'Kart kaydedilmedi', 'Sil ve çık')
    await expect(designer(page)).toHaveCount(0)
    await expect(fact(cardSection(page, REST), 'Diameter')).toBeVisible()
  })
})
