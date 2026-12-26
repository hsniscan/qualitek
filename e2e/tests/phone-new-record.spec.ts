import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import type { Installation } from '../src/installation.ts'
import { lowTargetsOf, overflowOf } from '../src/layout.ts'
import { person } from '../src/people.ts'
import { accept, addParty, invite, openProject, register } from '../src/requests.ts'
import { button } from '../src/screens.ts'
import type { Visitor } from '../src/visitor.ts'
import { offerFilterByDrawing } from '../src/weld-cells.ts'
import { weldLog } from '../src/weld-log.ts'

// New welds typed with a finger on a screen as wide as that of a phone (decision 0024, section 10.7), by the quality
// engineer of the ready packages, with the real server and Chrome. What the back button, a second touch and a page that
// is loaded again leave of what was typed can only be seen here.

test.use({ installationName: 'phone-new-record' })

const WIDE = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
const COMPANY = 'Ana Yüklenici'
const WELDS = 30

interface Site {
  readonly phone: Visitor
  readonly address: string
  /** What the server has: the numbers of the welds that were added, each as often as it is there. */
  readonly added: () => Promise<readonly string[]>
}
async function site(
  visitor: (options?: object) => Promise<Visitor>,
  installation: Installation,
  name: string,
): Promise<Site> {
  const owner = await visitor(WIDE)
  await register(owner, person(`${name} Kurucu`))
  const project = await openProject(owner, { account: 'Örnek Montaj', project: 'Deneme Sahası' })
  const company = await addParty(owner, project, COMPANY, 'main_contractor')
  const { projectId } = project
  const companies = [{ id: company, welder: 'K-014' }]
  await installation.addRecords(weldLog({ projectId, companies, welds: WELDS }))
  const [phone, guest] = [await visitor(PHONE), person(`${name} Kalite`)]
  await register(phone, guest)
  const choice = { partyId: company, roleKeys: ['qc_engineer'] }
  await accept(phone, await invite(owner, project, guest.email, choice))
  const address = `/projects/${projectId}/m/weld_log`
  await phone.page.goto(address)
  await expect(button(phone.page, 'Yeni Weld')).toBeEnabled()
  const added = async (): Promise<readonly string[]> => {
    const { origin } = new URL(phone.page.url())
    const answer = await phone.context.request.post(
      `${origin}/api/projects/${projectId}/records/weld/query`,
      {
        headers: { origin },
        data: { offset: 0, limit: 100, view: 'weld_log_grid', columns: ['weld_no'] },
      },
    )
    const { data } = (await answer.json()) as {
      readonly data: { readonly rows: readonly { readonly values: { weld_no: string } }[] }
    }
    return data.rows
      .map(({ values }) => values.weld_no)
      .filter((no) => Number(no.slice(1)) >= 50)
      .toSorted()
  }
  return { phone, address, added }
}

const page_ = (page: Page): Locator => page.locator('dialog:has(> .filter-panel-body .row-page)')
const sheet = (page: Page): Locator => page.locator('dialog.edit-sheet')
const box = (page: Page): Locator => page.locator('.cell-box')
const field = (page: Page, name: string): Locator =>
  page
    .locator('[data-field]')
    .filter({ has: page.locator('.row-field-name').getByText(name, { exact: true }) })
    .locator('.row-field-line')
const value = (page: Page, name: string): Locator => field(page, name).locator('.row-field-value')
/** Two touches of one finger are never so far apart, and somebody who looks waits longer. */
const LOOKS_MS = 750
const look = (page: Page): Promise<void> => page.waitForTimeout(LOOKS_MS)

async function fill(page: Page, name: string, text: string): Promise<void> {
  await field(page, name).tap()
  await expect(box(page)).toBeFocused()
  await box(page).fill(text)
  await button(sheet(page), 'Tamam').tap()
  await expect(sheet(page)).toHaveCount(0)
}
/** A whole weld of the first spool of the first drawing. */
async function fillWeld(page: Page, no: string): Promise<void> {
  await button(page, 'Yeni Weld').tap()
  await expect(page_(page)).toBeVisible()
  await look(page)
  await fill(page, 'Isometric', 'ISO-01001')
  await fill(page, 'Spool', 'SP-01')
  await fill(page, 'Weld no', no)
  await fill(page, 'Firma', COMPANY)
  await fill(page, 'Weld type', 'BW')
  await fill(page, 'Shop / field', 'Shop')
  await fill(page, 'Diameter', '6')
  await expect(value(page, 'Spool')).toHaveText('SP-01')
}
/** With pages of the program before it: that is where a step back would lead. */
async function comeTo(page: Page, address: string): Promise<void> {
  await page.goto('/')
  await expect(page.getByRole('link', { name: /Deneme Sahası/ }).first()).toBeVisible()
  await page.evaluate((to) => {
    for (const path of [to.replace(/\/m\/.*$/, ''), to]) {
      window.history.pushState(null, '', path)
      window.dispatchEvent(new PopStateEvent('popstate'))
    }
  }, address)
  await expect(button(page, 'Yeni Weld')).toBeEnabled()
}
/** Both touches of a finger at the same place, as fast as a finger is. */
async function twice(page: Page, target: Locator): Promise<void> {
  const at = await target.boundingBox()
  if (at === null) throw new Error('not on the page')
  const [x, y] = [at.x + at.width / 2, at.y + at.height / 2]
  await page.touchscreen.tap(x, y)
  await page.waitForTimeout(120)
  await page.touchscreen.tap(x, y)
}

test('ten welds with "Kaydet ve sıradaki", every press a double one: each is saved once', async ({
  visitor,
  installation,
}) => {
  const { phone, added } = await site(visitor, installation, 'Ada')
  const { page } = phone

  await test.step('the page has the fields that count, and fits the screen', async () => {
    await twice(page, button(page, 'Yeni Weld'))
    await expect(page_(page)).toBeVisible()
    await expect(page_(page).getByRole('heading', { name: 'Yeni Weld' })).toBeVisible()
    const names = await page.locator('.row-field-name').allTextContents()
    expect(names.slice(0, 3)).toEqual(['Isometric', 'Spool', 'Weld no'])
    expect(names).toEqual(expect.arrayContaining(['Firma', 'Area', 'Line', 'Diameter']))
    expect(names).not.toContain('Fit-up date')
    expect(await overflowOf(page)).toEqual([])
    expect(await lowTargetsIn(page)).toEqual([])
    await look(page)
    await button(page_(page), 'Kapat').tap()
    await expect(page_(page)).toHaveCount(0)
  })

  await test.step('ten of them', async () => {
    await fillWeld(page, 'W50')
    for (let n = 51; n < 60; n += 1) {
      await look(page)
      await twice(page, button(page_(page), 'Kaydet ve sıradaki'))
      await expect(value(page, 'Weld no')).toHaveText(`W${String(n)}`)
    }
    await expect(page_(page)).toContainText('W58 kaydedildi')
    await expect(page_(page)).toContainText('Eğik yazılanlar hazır geldi')
    await look(page)
    await twice(page, button(page_(page), 'Kaydet'))
    await expect(page_(page)).toHaveCount(0)
  })

  await test.step('they stand in the table, with the sign of what is saved', async () => {
    await expect(page.locator('.grid-status')).toContainText('40 kayıt (10 yeni)')
    await expect(page.locator('.grid-row.is-new .grid-saved').last()).toBeVisible()
    expect(await added()).toEqual(Array.from({ length: 10 }, (_, i) => `W${String(50 + i)}`))
    expect(await overflowOf(page)).toEqual([])
  })
})

/** Only of the page: the table lies under it. */
const lowTargetsIn = async (page: Page): Promise<readonly string[]> => {
  const all = await lowTargetsOf(page)
  const own = await page_(page).locator('button').allTextContents()
  return all.filter((one) => own.some((text) => text !== '' && one.endsWith(text.slice(0, 40))))
}

test('the back button, a page that is loaded again and a lost connection lose nothing', async ({
  visitor,
  installation,
}) => {
  const { phone, added, address } = await site(visitor, installation, 'Ece')
  const { page, context } = phone
  const question = page.locator('dialog.row-question')
  const BACK = {
    history: () => page.goBack({ waitUntil: 'commit' }).then(() => undefined),
    cancel: () =>
      page.evaluate(() => {
        const top = [...document.querySelectorAll('dialog[open]')].at(-1)
        top?.dispatchEvent(new Event('cancel', { cancelable: true }))
      }),
    close: () =>
      page.evaluate(() => {
        ;[...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].at(-1)?.close()
      }),
  } as const
  await comeTo(page, address)

  await test.step('Y8: in the box of a field it writes what was typed, whichever way it comes', async () => {
    await fillWeld(page, 'W60')
    for (const [i, back] of Object.values(BACK).entries()) {
      await field(page, 'Diameter').tap()
      await expect(box(page)).toBeFocused()
      await box(page).fill(String(8 + 2 * i))
      await back()
      await expect(sheet(page)).toHaveCount(0)
      await expect(value(page, 'Diameter')).toHaveText(`${String(8 + 2 * i)} in`)
      await expect(question).toHaveCount(0)
      expect(new URL(page.url()).pathname).toBe(address)
    }
  })

  await test.step('Y8: on the page it asks, and nothing is saved or lost by going on', async () => {
    for (const back of Object.values(BACK)) {
      await back()
      await expect(question).toContainText('Bu satır kaydedilmedi')
      await look(page)
      await button(question, 'Dön').tap()
      await expect(question).toHaveCount(0)
      await expect(value(page, 'Weld no')).toHaveText('W60')
      expect(new URL(page.url()).pathname).toBe(address)
    }
    expect(await added()).toEqual([])
  })

  await test.step('without a connection the rows wait and it is said; each goes once', async () => {
    phone.mayBeOffline()
    await context.setOffline(true)
    await look(page)
    await button(page_(page), 'Kaydet ve sıradaki').tap()
    await expect(value(page, 'Weld no')).toHaveText('W61')
    await expect(page_(page)).toContainText('Bağlantı yok')
    await look(page)
    await button(page_(page), 'Kaydet ve sıradaki').tap()
    await expect(value(page, 'Weld no')).toHaveText('W62')
    await context.setOffline(false)
    await expect(page_(page)).toContainText('W61 kaydedildi', { timeout: 30_000 })
    expect(await added()).toEqual(['W60', 'W61'])
  })

  await test.step('loaded again with a box open: what was typed is on the page of that row', async () => {
    await fill(page, 'Weld no', 'W7X')
    await fill(page, 'Isometric', 'ISO-01999')
    await expect(value(page, 'Isometric')).toHaveText('ISO-01999?')
    await field(page, 'Wall thickness').tap()
    await box(page).fill('9,5')
    page.on('dialog', (asked) => void asked.accept())
    await page.reload()
    await expect(page.locator('.grid-status')).toContainText('bulunamadı')
    const row = page.locator('.grid-row.is-new [data-column="0"]').last()
    await page.locator('.grid-scroller').evaluate((one) => {
      one.scrollTop = one.scrollHeight
    })
    await expect(row).toContainText('W7X')
    await row.tap()
    await look(page)
    await expect(value(page, 'Weld no')).toHaveText('W7X')
    await expect(value(page, 'Wall thickness')).toContainText('9,5')
    await look(page)
    await button(page_(page), 'Kapat').tap()
    await look(page)
    await button(question, 'Satırdan vazgeç').tap()
    await expect(page_(page)).toHaveCount(0)
    expect(await added()).toEqual(['W60', 'W61'])
  })
})

test('a drawing that is not there is opened from the page, and the weld is linked to it', async ({
  visitor,
  installation,
}) => {
  const { phone, added } = await site(visitor, installation, 'Can')
  const { page } = phone
  const window_ = page.locator('dialog.form-dialog')
  await fillWeld(page, 'W90')
  // The two that are those of the drawing: they go with it, and another one has its own.
  const given = (): Promise<readonly string[]> =>
    Promise.all(['Area', 'Line'].map((name) => value(page, name).innerText()))
  expect(await given()).toEqual(['Area 01', 'L-100'])
  await fill(page, 'Isometric', 'ISO-01002')
  await expect.poll(given).toEqual(['Area 02', 'L-100'])
  await fill(page, 'Isometric', 'ISO-09031')
  await expect(page_(page)).toContainText('ISO-09031 bulunamadı. 1 satır onu bekliyor.')
  await look(page)
  await button(page_(page), 'Yeni Isometric aç').tap()
  await expect(window_).toBeVisible()
  const covers = await window_.boundingBox()
  expect([covers?.width, covers?.x]).toEqual([390, 0])
  await window_.getByRole('textbox', { name: 'Revision' }).fill('1')
  await window_.getByRole('combobox', { name: 'Area' }).selectOption({ label: 'Area 02' })
  await window_.getByRole('textbox', { name: 'Line' }).fill('L-100')
  expect(await overflowOf(page)).toEqual([])
  await look(page)
  await twice(page, button(window_, 'Aç'))
  await expect(window_).toHaveCount(0)
  await expect(value(page, 'Isometric')).toHaveText('ISO-09031')
  await expect.poll(given).toEqual(['Area 02', 'L-100'])
  // The spool of the drawing before is not there in this one: it is asked about in turn.
  await expect(page_(page)).toContainText('SP-01 bulunamadı')
  expect(await added()).toEqual([])
  await look(page)
  await button(page_(page), 'Yeni Spool aç').tap()
  await look(page)
  await button(window_, 'Aç').tap()
  await expect(value(page, 'Spool')).toHaveText('SP-01')
  await look(page)
  await button(page_(page), 'Kaydet').tap()
  await expect(page_(page)).toHaveCount(0)
  await expect(page.locator('.grid-row.is-new .grid-saved')).toBeVisible()
  expect(await added()).toEqual(['W90'])

  await test.step('in a table filtered by a drawing the next weld has the spool and the diameter of the one before', async () => {
    await offerFilterByDrawing(page)
    await page.reload()
    await button(page, 'Süzgeçler').tap()
    await button(page, 'Isometric').tap()
    await page.getByRole('checkbox', { name: 'ISO-01001' }).tap()
    await button(page, 'Kayıtları göster').last().tap()
    await expect(page.locator('.grid-status')).toContainText('10 kayıt')

    await fillWeld(page, 'W80')
    await look(page)
    await button(page_(page), 'Kaydet').tap()
    await expect(page_(page)).toHaveCount(0)
    // The button again, and the one that goes on from there.
    await button(page, 'Yeni Weld').tap()
    for (const no of ['W81', 'W82']) {
      await expect(value(page, 'Weld no')).toHaveText(no)
      const said = ['Isometric', 'Spool', 'Diameter', 'Area'].map((name) => value(page, name))
      expect(await Promise.all(said.map((one) => one.innerText()))).toEqual([
        ...['ISO-01001', 'SP-01', '6 in', 'Area 01'],
      ])
      await look(page)
      await button(page_(page), no === 'W81' ? 'Kaydet ve sıradaki' : 'Kaydet').tap()
    }
    await expect(page_(page)).toHaveCount(0)
    await expect.poll(added).toEqual(['W80', 'W81', 'W82', 'W90'])
  })
})

test('three welds as fast as the buttons let them, and one with a field that is wrong', async ({
  visitor,
  installation,
}) => {
  const { phone, added, address } = await site(visitor, installation, 'Efe')
  const { page } = phone
  const next = button(page_(page), 'Kaydet ve sıradaki')
  const question = page.locator('dialog.row-question')
  await comeTo(page, address)

  await test.step('each is saved: a press on a button that looks ready is never lost', async () => {
    await fillWeld(page, 'W50')
    for (const [i, no] of ['W70', 'W75', 'W80'].entries()) {
      await field(page, 'Weld no').tap()
      await box(page).fill(no)
      const done = button(sheet(page), 'Tamam')
      // The second touch of "Tamam" falls on the button that lies there then, and is not one of it.
      if (i === 1) {
        await twice(page, done)
        await expect(value(page, 'Weld no')).toHaveText(no)
      } else await done.tap()
      if (i === 2) await page.waitForTimeout(650)
      // Playwright waits until it is not `aria-disabled` any more, as the eye does, and no longer.
      await next.tap()
      await expect(value(page, 'Weld no')).toHaveText(`W${String(Number(no.slice(1)) + 1)}`)
    }
    await expect(page_(page)).toContainText('W80 kaydedildi')
    expect(await added()).toEqual(['W70', 'W75', 'W80'])
  })

  await test.step('two steps back at once ask once, and take no page out of the history', async () => {
    await fill(page, 'Diameter', 'altı')
    const lengthOf = (): Promise<number> => page.evaluate(() => window.history.length)
    const before = await lengthOf()
    await page.evaluate(() => {
      window.history.go(-2)
    })
    await expect(question).toContainText('Bu satır kaydedilmedi')
    expect(new URL(page.url()).pathname).toBe(address)
    expect(await lengthOf()).toBe(before)
  })

  await test.step('left in the table it is not saved, nor when the page is loaded again', async () => {
    await look(page)
    await button(question, 'Tabloda dursun').tap()
    await expect(page_(page)).toHaveCount(0)
    const row = page.locator('.grid-row.is-new [data-column="0"]').last()
    const scrollDown = (): Promise<void> =>
      page.locator('.grid-scroller').evaluate((one) => {
        one.scrollTop = one.scrollHeight
      })
    await scrollDown()
    await expect(row).toContainText('Bekliyor: Diameter')
    await expect(page.locator('.write-problems')).toHaveText('1 satır kaydedilmedi')
    page.once('dialog', (asked) => void asked.accept())
    await page.reload()
    await expect(page.locator('.write-problems')).toHaveText('1 satır kaydedilmedi')
    await scrollDown()
    await expect(row).toContainText('Bekliyor: Diameter')
    expect(await added()).toEqual(['W70', 'W75', 'W80'])
    await row.tap()
    await look(page)
    await fill(page, 'Diameter', '6')
    await button(page_(page), 'Kaydet').tap()
    await expect(page.locator('.write-problems')).toHaveCount(0)
    await expect.poll(added).toEqual(['W70', 'W75', 'W80', 'W81'])
  })

  await test.step('from the first page of the tab a step back leads out of the site: it is asked before', async () => {
    const other = await phone.context.newPage()
    await other.goto(address)
    await button(other, 'Yeni Weld').tap()
    await look(other)
    await fill(other, 'Weld no', 'W90')
    const asked: string[] = []
    other.on('dialog', (dialog) => {
      asked.push(dialog.type())
      void dialog.dismiss()
    })
    await other.goBack({ timeout: 3_000 }).catch(() => null)
    expect(asked).toEqual(['beforeunload'])
    await expect(value(other, 'Weld no')).toHaveText('W90')
  })
})

/** Answers wait until they are let through: what a slow connection does. */
async function slowly(
  page: Page,
  path: RegExp,
): Promise<{ readonly waits: () => Promise<void>; readonly answer: () => void }> {
  let held: (() => void)[] = []
  let isSlow = true
  await page.route(path, async (route) => {
    if (isSlow)
      await new Promise<void>((go) => {
        held.push(go)
      })
    await route.continue()
  })
  return {
    waits: () => expect.poll(() => held.length).toBeGreaterThan(0),
    answer: () => {
      isSlow = false
      for (const go of held) go()
      held = []
    },
  }
}
const OPTIONS = /\/records\/weld\/options$/
const WELD = /\/records\/weld\/create$/
/** Where every field and both buttons are. */
const placesOf = (page: Page): Promise<readonly (readonly [string, number])[]> =>
  page_(page).evaluate((own) =>
    [...own.querySelectorAll<HTMLElement>('[data-field], .filter-panel-foot > button')].map(
      (one): [string, number] => [
        one.dataset['field'] ?? one.textContent,
        Math.round(one.getBoundingClientRect().top),
      ],
    ),
  )

test('what is told late moves no field and no button', async ({ visitor, installation }) => {
  const { phone, address } = await site(visitor, installation, 'Asya')
  const { page } = phone
  const next = button(page_(page), 'Kaydet ve sıradaki')
  const open = button(page_(page), 'Yeni Isometric aç')
  /** At the end of the page, where there would be the least room to give. */
  const down = (): Promise<void> =>
    page_(page)
      .locator('.filter-panel-body')
      .evaluate((one) => {
        one.scrollTop = one.scrollHeight
      })
  await comeTo(page, address)
  await fillWeld(page, 'W50')
  await look(page)
  let before = await placesOf(page)

  await test.step('a row is saved', async () => {
    const save = await slowly(page, WELD)
    await next.tap()
    await expect(value(page, 'Weld no')).toHaveText('W51')
    await look(page)
    await save.waits()
    before = await placesOf(page)
    save.answer()
    await expect(page_(page)).toContainText('W50 kaydedildi')
    expect(await placesOf(page)).toEqual(before)
  })

  await test.step('a number is not found: its button takes no press at once', async () => {
    const names = await slowly(page, OPTIONS)
    await fill(page, 'Isometric', 'ISO-09031')
    await names.waits()
    before = await placesOf(page)
    names.answer()
    await expect(page_(page)).toContainText('ISO-09031 bulunamadı')
    expect(await placesOf(page)).toEqual(before)
    // With a number that just fills its line the sign would go on to a second one.
    const widths = await value(page, 'Isometric').evaluate((one) => {
      const sign = one.querySelector<HTMLElement>('.grid-asks')
      const width = (): number => one.getBoundingClientRect().width
      const withSign = width()
      if (sign !== null) sign.style.display = 'none'
      const without = width()
      if (sign !== null) sign.style.display = ''
      return { hasSign: sign !== null, withSign, without }
    })
    expect(widths).toEqual({ hasSign: true, withSign: widths.without, without: widths.without })
    const at = await open.boundingBox()
    if (at === null) throw new Error('not on the page')
    await page.touchscreen.tap(at.x + at.width / 2, at.y + at.height / 2)
    await look(page)
    await expect(page.locator('dialog.form-dialog')).toHaveCount(0)
    await expect(open).toBeEnabled()
    expect(await placesOf(page)).toEqual(before)
  })

  await test.step('both at once, and they go again', async () => {
    const [save, names] = [await slowly(page, WELD), await slowly(page, OPTIONS)]
    await fill(page, 'Isometric', 'ISO-01001')
    await fill(page, 'Spool', 'SP-01')
    names.answer()
    await expect(page_(page)).not.toContainText('bulunamadı')
    await look(page)
    await next.tap()
    await expect(value(page, 'Weld no')).toHaveText('W52')
    const later = await slowly(page, OPTIONS)
    await fill(page, 'Isometric', 'ISO-09032')
    await later.waits()
    before = await placesOf(page)
    later.answer()
    save.answer()
    await expect(page_(page)).toContainText('ISO-09032 bulunamadı')
    await expect(page_(page)).toContainText('W51 kaydedildi')
    expect(await placesOf(page)).toEqual(before)
    await down()
    const last = await page_(page).locator('.row-page-more').boundingBox()
    const said = await page_(page).locator('.row-page-notes').boundingBox()
    expect((last?.y ?? 0) + (last?.height ?? 0)).toBeLessThanOrEqual((said?.y ?? 0) + 1)
    await fill(page, 'Isometric', 'ISO-01001')
    await expect(page_(page)).not.toContainText('bulunamadı')
  })

  await test.step('a field with a name nobody has, while they are at another one', async () => {
    await page_(page).locator('.row-page-more').tap()
    const names = await slowly(page, OPTIONS)
    await fill(page, 'Root, Welder 1', 'K-999')
    await names.waits()
    before = await placesOf(page)
    names.answer()
    await expect(page_(page)).toContainText(/(?<!: )Root, Welder 1: bu numarada kayıt yok/)
    expect(await placesOf(page)).toEqual(before)
  })

  await test.step('at the end of the page nothing slips down when a message goes', async () => {
    await fill(page, 'Root, Welder 1', '')
    await fill(page, 'Spool', 'SP-01')
    phone.mayBeOffline()
    await phone.context.setOffline(true)
    await next.tap()
    await expect(value(page, 'Weld no')).toHaveText('W53')
    await expect(page_(page)).toContainText('Bağlantı yok')
    await page_(page).locator('.row-page-more').tap()
    await down()
    await look(page)
    before = await placesOf(page)
    await phone.context.setOffline(false)
    await expect(page_(page)).toContainText('W52 kaydedildi', { timeout: 30_000 })
    await expect(page_(page)).not.toContainText('Bağlantı yok')
    expect(await placesOf(page)).toEqual(before)
  })

  await test.step('on a low screen the buttons, both messages and three fields are in sight', async () => {
    await fill(page, 'Isometric', 'ISO-09032')
    await expect(page_(page)).toContainText('ISO-09032 bulunamadı')
    await page.setViewportSize({ width: 390, height: 400 })
    await field(page, 'Isometric').scrollIntoViewIfNeeded()
    const boxOf = async (one: Locator): Promise<{ top: number; bottom: number }> => {
      const at = await one.boundingBox()
      return { top: at?.y ?? NaN, bottom: (at?.y ?? NaN) + (at?.height ?? NaN) }
    }
    const said = await boxOf(page_(page).locator('.row-page-notes'))
    const head = await boxOf(page_(page).locator('.filter-panel-head'))
    for (const name of ['Isometric', 'Spool', 'Weld no']) {
      const at = await boxOf(field(page, name))
      expect(at.top, name).toBeGreaterThanOrEqual(head.bottom - 1)
      expect(at.bottom, name).toBeLessThanOrEqual(said.top + 1)
    }
    for (const one of [page_(page).getByText('W52 kaydedildi'), open]) {
      const at = await boxOf(one)
      expect(at.top).toBeGreaterThanOrEqual(said.top)
      expect(at.bottom).toBeLessThanOrEqual(said.bottom)
    }
    expect((await boxOf(next)).bottom).toBeLessThanOrEqual(400)
    expect((await open.boundingBox())?.height).toBeGreaterThanOrEqual(44)
    expect(await overflowOf(page)).toEqual([])
  })
})
