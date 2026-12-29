import type { Locator } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { overflowOf } from '../src/layout.ts'
import { person } from '../src/people.ts'
import { changeRole, registerElsewhere } from '../src/requests.ts'
import { button, comeBackToTheTab } from '../src/screens.ts'
import {
  PHONE,
  columns,
  panel,
  heading,
  listed,
  row,
  column,
  site,
  openPanel,
  toEffect,
  next,
  agree,
  isAdded,
} from '../src/table-design.ts'
import { cell, cellBox, saved, says, status, table, typeAt } from '../src/weld-cells.ts'
import { gate } from '../src/weld-writing.ts'

// "Tabloyu düzenle" (decision 0031): the manager of a project adds a column for everybody, without a line of code, and
// takes one back that is still empty. With the real server and Chrome. Ten people register here, as many as one
// installation takes: another name for a column is in table-names.spec.ts.

test.use({ installationName: 'table-design' })

test('a column is added for everybody, filled in, and is not shown to another company', async ({
  visitor,
  installation,
}) => {
  const { owner, joins } = await site(visitor, installation, 'Ada Örnek')
  const { page } = owner
  owner.mayBeBusy()
  const engineer = await joins('Alp Deneme', 'qc_engineer')
  const subcontractor = await joins('Can Deneme', 'subcon_quality', 'theirs')
  const countBefore = await subcontractor.locator('.grid-aside').innerText()

  await test.step('from the column they are at, with what is typed in its cell', async () => {
    await typeAt(page, 0, 'Weld date', '5.12.2026')
    await openPanel(page)
    await expect(panel(page)).toContainText('Projedeki herkes için')
    await toEffect(page, 'Paint date', 'Tarih')
    await expect(panel(page).getByLabel('Tablodaki yeri')).toHaveValue('weld_date')
    await expect(panel(page).getByLabel('Yapılmış bir işin tarihi')).toBeChecked()
  })

  await test.step('what it does is read first, and pressed twice "Devam" adds nothing', async () => {
    await button(panel(page), 'Devam').dblclick()
    await expect(heading(page)).toHaveText('Kaydetmeden önce')
    await expect(heading(page)).toBeFocused()
    await expect(panel(page)).toContainText(
      'Tarih. Weld log tablosunda, Weld date sütununun sağında durur.',
    )
    const part = (name: string): Locator =>
      panel(page).locator('.design-part').filter({ hasText: name })
    await expect(part('Kendi firmanızda görür ve yazar')).toContainText('Kalite mühendisi')
    // Nobody opens it to them here (table-kinds.spec.ts): it stays closed.
    for (const role of ['Taşeron kalite sorumlusu', 'Salt okunur'])
      await expect(
        part('Dış firmaların rolleri').getByRole('combobox', { name: role }),
      ).toHaveValue('')
    await expect(panel(page)).toContainText('paket kurulumu artık geri alınamaz')
    await expect(button(panel(page), 'Herkes için ekle')).toBeEnabled()
    await comeBackToTheTab(engineer)
    await expect(column(engineer, 'Paint date')).toHaveCount(0)
  })

  await test.step('it stands where they said, they are led to it, and what they typed is saved', async () => {
    await agree(page)
    await isAdded(page, 'Paint date')
    await expect(column(page, 'Paint date')).toHaveCount(1)
    // The second press on the button of the summary does not close the panel.
    await button(panel(page), 'Tabloya dön').click()
    await expect(panel(page)).toHaveCount(0)
    const at = await column(page, 'Paint date').getAttribute('aria-colindex')
    expect(at).toBe(
      String(Number(await column(page, 'Weld date').getAttribute('aria-colindex')) + 1),
    )
    await expect(table(page).locator(':focus')).toHaveAttribute('aria-colindex', at ?? '')
    await expect(column(page, 'Paint date')).toBeInViewport()
    await says(page, 0, 'Weld date', '05.12.2026')
  })

  await test.step('three more, each of its kind: all of them are typed into, and stay', async () => {
    await openPanel(page)
    await expect(panel(page)).toContainText('Son değişiklik: Paint date eklendi.')
    await toEffect(page, 'Heat no', 'Metin')
    await next(page)
    await expect(panel(page)).not.toContainText('paket kurulumu')
    await agree(page)
    await isAdded(page, 'Heat no')
    await toEffect(page, 'Preheat', 'Sayı')
    await panel(page).getByLabel('Birim', { exact: true }).selectOption('°C')
    await panel(page).getByLabel('Virgülden sonra').selectOption('1')
    await next(page)
    await expect(panel(page)).toContainText('Sayı, °C.')
    await agree(page)
    await isAdded(page, 'Preheat')
    await toEffect(page, 'Painted', 'Evet / hayır')
    await next(page)
    await agree(page)
    await isAdded(page, 'Painted')
    await page.keyboard.press('Escape')
    await expect(panel(page)).toHaveCount(0)
    await expect(page.locator('main .grid-count')).toHaveText('20 kayıt')
    await typeAt(page, 0, 'Paint date', '6.12.2026')
    await typeAt(page, 0, 'Heat no', 'H-77')
    await typeAt(page, 0, 'Preheat', '120,5')
    await typeAt(page, 0, 'Painted', 'Evet')
    await page.keyboard.press('Enter')
    await saved(page)
    await page.reload()
    await says(page, 0, 'Paint date', '06.12.2026')
    await says(page, 0, 'Heat no', 'H-77')
    await says(page, 0, 'Preheat', '120,5 °C')
    await says(page, 0, 'Painted', 'Evet')
  })

  await test.step('it is filtered by, and the history of the row names it', async () => {
    await (await cell(page, 0, 'Heat no')).click()
    await button(status(page), 'Geçmiş').click()
    const history = page.locator('.history-block')
    for (const [name, text] of [
      ['Paint date', '06.12.2026'],
      ['Heat no', 'H-77'],
      ['Preheat', '120,5'],
      ['Painted', 'Evet'],
    ] as const)
      await expect(history.filter({ hasText: name }).first()).toContainText(text)
    await page.keyboard.press('Escape')
    await button(page, 'Diğer süzgeçler').click()
    const more = page.getByRole('dialog', { name: 'Diğer süzgeçler' })
    for (const name of ['Paint date', 'Heat no', 'Preheat', 'Painted'])
      await expect(more.getByText(name, { exact: true })).toBeVisible()
    const ways = [
      ['Heat no', () => page.getByRole('textbox', { name: 'İçinde geçen' }).fill('H-7')],
      ['Preheat', () => page.getByLabel('En az').fill('120')],
      ['Paint date', () => page.getByLabel('İlk gün').fill('2026-12-06')],
      ['Painted', () => page.getByRole('checkbox', { name: 'Evet' }).check()],
    ] as const
    for (const [at, [name, narrow]] of ways.entries()) {
      if (at > 0) await button(page, 'Diğer süzgeçler').click()
      await button(more, name).click()
      await narrow()
      await expect(page.locator('main .grid-count')).toHaveText('1 kayıt')
      await page.keyboard.press('Escape')
      await button(page, 'Süzgeçleri temizle').first().click()
      await expect(page.locator('main .grid-count')).toHaveText('20 kayıt')
    }
  })

  await test.step('the engineer fills it in as well, what they were typing when it came among it', async () => {
    await typeAt(engineer, 1, 'Weld date', '7.12.2026')
    // They hear of the new columns as they press the key, never before: a cell that is still open when the table is drawn
    // anew goes to the list of what was not saved, with its text.
    const heard = gate()
    await engineer.route('**/api/projects/*', heard.hold)
    await comeBackToTheTab(engineer)
    await engineer.keyboard.press('Enter')
    heard.open()
    // Drawn anew it begins at its first columns again: the new ones are counted, not seen.
    await expect(engineer.locator('.grid-status')).toContainText('/ 61 sütun')
    await saved(engineer)
    await says(engineer, 1, 'Weld date', '07.12.2026')
    // The rows may have been read before that was saved: the next one would be refused once, and sent again by itself
    // (docs/bekleme-listesi.md). That is not what is asked here.
    await engineer.reload()
    await expect(engineer.locator('main .grid-count')).toHaveText('20 kayıt')
    await typeAt(engineer, 1, 'Paint date', '8.12.2026')
    await engineer.keyboard.press('Enter')
    await saved(engineer)
    // Whoever changes no roles sees no way to it.
    await button(engineer, 'Sütunlar').click()
    await expect(columns(engineer)).toContainText('Yalnız sizin ekranınız')
    await expect(columns(engineer)).not.toContainText('Projedeki herkes için')
  })

  await test.step('the other company sees none of it', async () => {
    await subcontractor.reload()
    await expect(table(subcontractor)).toBeVisible()
    expect(await subcontractor.locator('.grid-aside').innerText()).toBe(countBefore)
    await button(subcontractor, 'Sütunlar').click()
    await subcontractor.getByRole('textbox', { name: 'Sütun ara' }).fill('Paint')
    await expect(columns(subcontractor)).toContainText('Bu adla sütun yok.')
  })
})

test('a new weld takes an added column, also on the page of a phone', async ({
  visitor,
  installation,
}) => {
  const { owner, address, joins } = await site(visitor, installation, 'Eda Örnek')
  const { page } = owner
  owner.mayBeBusy()
  await openPanel(page)
  for (const [name, kind] of [
    ['Heat no', 'Metin'],
    ['Preheat', 'Sayı'],
    ['Paint date', 'Tarih'],
    ['Painted', 'Evet / hayır'],
  ] as const) {
    await toEffect(page, name, kind)
    await next(page)
    await agree(page)
    await isAdded(page, name)
  }

  const phone = await joins('Efe Deneme', 'qc_engineer', 'ours', PHONE)
  await button(phone, 'Yeni Weld').tap()
  await phone.waitForTimeout(750)
  await phone.getByRole('button', { name: /^Öteki alanlar/ }).tap()
  const fill = async (name: string, text: string): Promise<void> => {
    await phone
      .locator('[data-field]')
      .filter({ has: phone.locator('.row-field-name').getByText(name, { exact: true }) })
      .locator('.row-field-line')
      .tap()
    await expect(cellBox(phone)).toBeFocused()
    await cellBox(phone).fill(text)
    await button(phone.locator('dialog.edit-sheet'), 'Tamam').tap()
    await expect(phone.locator('dialog.edit-sheet')).toHaveCount(0)
  }
  await fill('Isometric', 'ISO-01001')
  await fill('Spool', 'SP-01')
  await fill('Weld no', 'W50')
  await fill('Firma', 'Taşeron A')
  await fill('Weld type', 'BW')
  await fill('Shop / field', 'Shop')
  await fill('Diameter', '6')
  await fill('Heat no', 'H-78')
  await fill('Preheat', '95')
  await fill('Paint date', '8.12.2026')
  await fill('Painted', 'Evet')
  await button(phone, 'Kaydet').tap()
  await expect(phone.locator('main .grid-count')).toContainText('21 kayıt')
  await page.goto(address)
  await button(page, 'Diğer süzgeçler').click()
  await button(page.getByRole('dialog', { name: 'Diğer süzgeçler' }), 'Heat no').click()
  await page.getByRole('textbox', { name: 'İçinde geçen' }).fill('H-78')
  await expect(page.locator('main .grid-count')).toHaveText('1 kayıt')
  await page.keyboard.press('Escape')
  await says(page, 0, 'Preheat', '95')
  await says(page, 0, 'Paint date', '08.12.2026')
  await says(page, 0, 'Painted', 'Evet')
})

test('an empty column is taken back; one that was written into is not', async ({
  visitor,
  installation,
}) => {
  const { owner } = await site(visitor, installation, 'Ece Örnek')
  const { page } = owner
  owner.mayBeBusy()

  await test.step('at once, and it is gone from the table', async () => {
    await openPanel(page)
    await toEffect(page, 'Paint date', 'Tarih')
    await next(page)
    await agree(page)
    await isAdded(page, 'Paint date')
    await button(panel(page), 'Geri al').click()
    await expect(panel(page)).toContainText('Paint date geri alındı.')
    await expect(listed(page).filter({ hasText: 'Paint date' })).toHaveCount(0)
    await button(panel(page), 'Tabloya dön').click()
    await expect(panel(page)).toHaveCount(0)
    await expect(button(page, 'Sütunlar')).toBeFocused()
    await expect(column(page, 'Paint date')).toHaveCount(0)
  })

  await test.step('added again it is another one; written into, it can only be taken away, and that says why', async () => {
    await openPanel(page)
    await toEffect(page, 'Paint date', 'Tarih')
    await next(page)
    await agree(page)
    await isAdded(page, 'Paint date')
    await button(panel(page), 'Tabloya dön').click()
    // They stand in it: what they type goes there.
    await expect(table(page).locator(':focus')).toBeVisible()
    await page.keyboard.type('6.12.2026')
    await page.keyboard.press('Enter')
    await saved(page)
    await openPanel(page)
    await expect(panel(page)).toContainText('Bu sütuna bilgi yazılmış, bu yüzden geri alınamaz.')
    await expect(button(panel(page), 'Geri al')).toHaveCount(0)
    await expect(button(panel(page), 'Sütunu kaldır')).toBeEnabled()
  })

  await test.step('somebody else signs in in another tab: nothing is done in their name', async () => {
    const path = '/api/projects/:id/views/weld_log_grid/columns'
    await toEffect(page, 'Heat no', 'Metin')
    await registerElsewhere(owner, person('Ela Örnek'))
    owner.expectRefusal(`409 POST ${path}`)
    // Whoever is here now is not in the project.
    owner.expectRefusal('404 GET /api/projects/:id')
    await button(panel(page), 'Devam').click()
    await expect(panel(page)).toHaveCount(0)
    await expect(table(page)).toHaveCount(0)
    await expect(page.getByText('Ela Örnek')).toBeVisible()
  })
})

test('somebody else is quicker, and an answer is lost: nothing typed goes, and nothing is there twice', async ({
  visitor,
  installation,
}) => {
  const { owner, project, joins } = await site(visitor, installation, 'Oya Örnek')
  const { page } = owner
  owner.mayBeBusy()
  owner.mayBeOffline()
  const other = await joins('Okan Deneme', 'project_manager')
  const path = '/api/projects/:id/views/weld_log_grid/columns'

  await test.step('two add a column at the same time: the second one reads the summary again (K14)', async () => {
    for (const [one, name] of [
      [page, 'Paint date'],
      [other, 'PWHT date'],
    ] as const) {
      await openPanel(one)
      await toEffect(one, name, 'Tarih')
      await next(one)
    }
    await agree(other)
    await isAdded(other, 'PWHT date')
    owner.expectRefusal(`409 POST ${path}`)
    await agree(page)
    await expect(panel(page).getByRole('alert')).toContainText('Özet yenilendi')
    await expect(heading(page)).toHaveText('Kaydetmeden önce')
    await expect(panel(page)).toContainText('Paint date')
    await agree(page)
    await isAdded(page, 'Paint date')
    await expect(listed(page).filter({ hasText: 'PWHT date' })).toHaveCount(1)
  })

  await test.step('the button takes back what is named beside it, and never what somebody else added', async () => {
    await expect(panel(other)).toContainText('PWHT date eklendi.')
    await comeBackToTheTab(other)
    await expect(panel(other)).toContainText('Son değişiklik: Paint date eklendi.')
    await expect(panel(other)).not.toContainText('PWHT date eklendi.')
    await button(panel(other), 'Geri al').click()
    await expect(panel(other)).toContainText('Paint date geri alındı.')
    await toEffect(other, 'Coat date', 'Tarih')
    await next(other)
    await agree(other)
    await isAdded(other, 'Coat date')
    // The first one has not heard of any of that: what they read is what they ask for, and that is refused.
    await expect(panel(page)).toContainText('Paint date eklendi.')
    owner.expectRefusal(`409 POST ${path}/revert`)
    await button(panel(page), 'Geri al').click()
    await expect(panel(page).getByRole('alert')).toContainText(
      'Yalnız en son değişiklik geri alınabilir.',
    )
    await expect(panel(page)).toContainText('Son değişiklik: Coat date eklendi.')
    await expect(listed(page).filter({ hasText: 'Coat date' })).toHaveCount(1)
  })

  await test.step('a name somebody else has given meanwhile is put right where it was typed', async () => {
    await toEffect(page, 'pwht DATE', 'Tarih')
    owner.expectRefusal(`409 POST ${path}`)
    await button(panel(page), 'Devam').click()
    const box = panel(page).getByRole('textbox', { name: 'Sütunun adı' })
    await expect(panel(page)).toContainText('Weld log tablosunda bu adla bir sütun var.')
    await expect(box).toBeFocused()
    await box.fill('Coating')
  })

  await test.step('the table is read anew while they type: it is all there, with the focus', async () => {
    await changeRole(owner, project, () => ({
      ...{ kind: 'rename', role: 'qc_inspector' },
      label: { tr: 'Saha inspektörü', en: 'Saha inspektörü' },
    }))
    await comeBackToTheTab(page)
    await page.keyboard.type(' date')
    const box = panel(page).getByRole('textbox', { name: 'Sütunun adı' })
    await expect(box).toBeFocused()
    await expect(box).toHaveValue('Coating date')
    owner.expectRefusal(`409 POST ${path}`)
    await next(page)
    await expect(panel(page).getByRole('alert')).toHaveCount(0)
  })

  await test.step('the answers are lost after it was done: pressed again there is still one', async () => {
    await page.route('**/weld_log_grid/columns', async (route) => {
      await route.fetch()
      await route.abort()
    })
    await agree(page)
    await expect(panel(page).getByRole('alert')).toContainText('bilinmiyor')
    await expect(button(panel(page), 'Geri dön')).toBeDisabled()
    await page.unroute('**/weld_log_grid/columns')
    await button(panel(page), 'Yeniden dene').click()
    await isAdded(page, 'Coating date')
    await expect(listed(page).filter({ hasText: 'Coating date' })).toHaveCount(1)
  })
})

test('on a phone: all of it with a finger, and the way back asks before anything is lost', async ({
  visitor,
  installation,
}) => {
  const { owner, address } = await site(visitor, installation, 'Umut Örnek', PHONE)
  const { page } = owner
  owner.mayBeBusy()
  const fits = async (): Promise<void> => {
    await expect.poll(() => overflowOf(page), { timeout: 2_000 }).toEqual([])
    const inside = await panel(page).evaluate((dialog) => dialog.scrollWidth - dialog.clientWidth)
    expect(inside).toBe(0)
  }
  /** Both touches of a finger at the same place. */
  const twice = async (target: Locator): Promise<void> => {
    await expect(target).toBeEnabled()
    const at = await target.boundingBox()
    if (at === null) throw new Error('not on the page')
    const [x, y] = [at.x + at.width / 2, at.y + at.height / 2]
    await page.touchscreen.tap(x, y)
    await page.waitForTimeout(120)
    await page.touchscreen.tap(x, y)
  }

  // With pages of the program before it: that is where a step back would lead.
  await page.goto('/')
  await expect(page.getByRole('link', { name: /Deneme Sahası/ }).first()).toBeVisible()
  await page.evaluate((to) => {
    for (const path of [to.replace(/\/m\/.*$/, ''), to]) {
      window.history.pushState(null, '', path)
      window.dispatchEvent(new PopStateEvent('popstate'))
    }
  }, address)
  await button(page, 'Sütunlar').tap()
  await twice(button(columns(page), 'Tabloyu düzenle'))
  await expect(listed(page).first()).toBeVisible()
  await fits()
  await twice(button(panel(page), 'Sütun ekle'))
  await panel(page).getByRole('textbox', { name: 'Sütunun adı' }).fill('Paint date')
  await panel(page).getByRole('radio', { name: 'Tarih' }).check()
  await fits()
  const low = await panel(page)
    .locator('button, select, input[type="text"], label:has(input)')
    .evaluateAll((all) =>
      all
        .filter((one) => one.getBoundingClientRect().height < 44)
        .map((one) => one.textContent.slice(0, 40)),
    )
  expect(low).toEqual([])

  await page.goBack()
  await expect(page.getByText('Yazdıklarınız silinsin mi?')).toBeVisible()
  await button(page, 'Burada kal').tap()
  await expect(panel(page).getByRole('textbox', { name: 'Sütunun adı' })).toHaveValue('Paint date')

  await twice(button(panel(page), 'Devam'))
  await expect(heading(page)).toHaveText('Kaydetmeden önce')
  await fits()
  await twice(button(panel(page), 'Herkes için ekle'))
  await isAdded(page, 'Paint date')
  await fits()
  await expect(listed(page).filter({ hasText: 'Paint date' })).toHaveCount(1)

  await row(page, 'Paint date').scrollIntoViewIfNeeded()
  await twice(row(page, 'Paint date'))
  const box = panel(page).getByRole('textbox', { name: 'Sütunun adı' })
  await expect(panel(page)).toContainText('henüz hiçbir kayıtta dolu değil')
  await expect(box).toHaveValue('Paint date')
  await fits()
  await box.fill('Coating date')
  await twice(button(panel(page), 'Devam'))
  await expect(heading(page)).toHaveText('Kaydetmeden önce')
  await fits()
  await twice(button(panel(page), 'Herkes için değiştir'))
  await expect(panel(page)).toContainText('Paint date adı Coating date oldu.')
  await fits()
  await page.goBack()
  await expect(panel(page)).toHaveCount(0)
  await expect(column(page, 'Coating date')).toBeInViewport()
})
