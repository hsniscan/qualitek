import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { overflowOf } from '../src/layout.ts'
import { person } from '../src/people.ts'
import {
  anyCard,
  cardBox,
  cardLog,
  fact,
  over,
  PHONE,
  tab,
  tie,
  toChange,
  WIDE,
  type CardLog,
} from '../src/record-card.ts'
import { addParty, addRecord, changeRole } from '../src/requests.ts'
import { button } from '../src/screens.ts'
import { saved, says, status, table } from '../src/weld-cells.ts'
import { numbersOf } from '../src/weld-log.ts'

// Changing the values of a card with a finger, and a field with more links than a box takes (decision 0032, "Parça T":
// Y10 and Y11), with the real server and Chrome. With a mouse and the keys it is in card-writing.spec.ts.

test.use({ installationName: 'card-touch' })

const NAME = numbersOf(0).join(' / ')
const sheet = (page: Page): Locator => anyCard(page).locator('dialog.edit-sheet')
const FIELD = 'Qualified WPSs'
const wpsNo = (n: number): string => `WPS-${String(n).padStart(3, '0')}`

/** A welder with 25 WPSs of the main contractor and one of "Taşeron B"; two more are there that may be added. */
async function welderOf(log: CardLog): Promise<{ readonly welder: string; readonly at: string }> {
  const { owner, project, made } = log
  const main = await addParty(owner, project, 'Ana Yüklenici', 'main_contractor')
  const wpsOf = (no: string, company: string | null): Promise<string> =>
    addRecord(owner, project, 'wps', {
      ...{ wps_no: no, owner: company, process: ['gtaw'], status: 'approved' },
    })
  const [first, second] = made.records
    .filter(({ type }) => type === 'welder')
    .map(({ partyId }) => partyId)
  const ids: string[] = []
  for (let n = 1; n <= 27; n += 1) ids.push(await wpsOf(wpsNo(n), main))
  const add = [...ids.slice(0, 25), await wpsOf('GIZLI-1', second ?? null)].map((id) => ({ id }))
  const welder = await addRecord(owner, project, 'welder', {
    ...{ welder_no: 'K-100', name: 'Örnek Kaynakçı', company: first, status: 'active' },
    qualified_wps: { add },
  })
  const at = `/projects/${project.projectId}/m/welding_resources/welder_grid/r/welder/${welder}`
  return { welder, at }
}
/** Neither is cut off, and what is under the list can be pressed. */
async function expectWhole(page: Page): Promise<void> {
  const [list, card] = [
    await anyCard(page).locator('.cell-popup').boundingBox(),
    await anyCard(page).boundingBox(),
  ]
  if (list === null || card === null) throw new Error('one of them is not drawn')
  const end = Math.min(card.y + card.height, page.viewportSize()?.height ?? 0)
  expect(list.y).toBeGreaterThanOrEqual(card.y)
  expect(list.y + list.height).toBeLessThanOrEqual(end)
  const foot = await anyCard(page).locator('.cell-list-foot').boundingBox()
  expect((foot?.y ?? 0) + (foot?.height ?? 0)).toBeLessThanOrEqual(list.y + list.height)
}
/** Playwright has no keyboard of a phone: the window is told of one, as the browser tells it. */
const openKeyboard = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const view = window.visualViewport
    if (view === null) return
    Object.defineProperty(view, 'height', { configurable: true, get: () => 420 })
    view.dispatchEvent(new Event('resize'))
  })

test('on a phone a value is changed in the sheet, and back closes the sheet before the card', async ({
  visitor,
  installation,
}) => {
  const log = await cardLog(visitor, installation, { name: 'Can Deneme', options: PHONE })
  const { page } = log.owner
  // The name of its WPS is as wide as there is room.
  await tie(log, log.weld(0))
  await page.goto(log.address)
  await page.locator('.grid-body [data-row="0"] [data-column]').nth(1).tap()
  await button(status(page), 'Satır işlemleri').tap()
  await page.getByRole('menuitem', { name: 'Kartı aç', exact: true }).tap()
  const card = over(page, NAME)

  await test.step('the pencil beside a link has its own room, and nothing moves sideways', async () => {
    await expect(toChange(card, 'Isometric')).toBeVisible()
    expect(await overflowOf(page)).toEqual([])
    const beside = await card.evaluate((one) =>
      [...one.querySelectorAll('.record-facts > div')].flatMap((field) => {
        const pencil = field.querySelector('.is-pencil .icon')?.getBoundingClientRect()
        const edge = field.getBoundingClientRect().right
        return pencil === undefined || pencil.right <= edge ? [] : [field.textContent]
      }),
    )
    expect(beside).toEqual([])
  })

  await test.step('the sheet lies over the card, whole, and its arrows go through the card', async () => {
    await toChange(card, 'Fit-up date').tap()
    await expect(sheet(page).getByRole('heading')).toHaveText('W01 · Fit-up date')
    await openKeyboard(page)
    const box = await sheet(page).boundingBox()
    expect(box?.width).toBe(375)
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(420)
    await cardBox(page).fill('4.12.2026')
    await button(sheet(page), 'Sonraki alan').tap()
    await expect(sheet(page).getByRole('heading')).toHaveText('W01 · Weld date')
    await cardBox(page).fill('5.12.2026')
  })

  await test.step('back writes and closes the sheet, back again the card', async () => {
    await page.goBack()
    await expect(sheet(page)).toHaveCount(0)
    await expect(card).toBeVisible()
    await expect(toChange(card, 'Weld date')).toHaveText('05.12.2026')
    await expect(toChange(card, 'Weld date')).toBeFocused()
    await expect(toChange(card, 'Fit-up date')).toHaveText('04.12.2026')
    await expect(card).toContainText('Geri al')
    await page.goBack()
    await expect(anyCard(page)).toHaveCount(0)
    await expect(table(page)).toBeVisible()
    await saved(page)
    await says(page, 0, 'Weld date', '05.12.2026')
  })
})

test('a welder with 26 WPSs: only what is added and taken out goes, and one that is not seen stays', async ({
  visitor,
  installation,
}) => {
  const log = await cardLog(visitor, installation, { name: 'Ada Örnek' })
  const { owner, project, joins } = log
  const { page } = owner
  const { welder, at } = await welderOf(log)
  const sent: unknown[] = []
  const note = (from: Page): void => {
    from.on('request', (request) => {
      if (!request.url().endsWith(`/welder/${welder}/update`)) return
      sent.push((request.postDataJSON() as { readonly changes: unknown }).changes)
    })
  }
  note(page)
  /** Its links, all of them. */
  const linked = async (who: Page): Promise<readonly string[]> => {
    const lines = anyCard(who).locator('.record-lines .record-line')
    await tab(anyCard(who), 'Genel').click()
    await button(anyCard(who), 'Gerisini göster').click()
    await expect(lines.nth(20)).toBeVisible()
    return (await lines.allInnerTexts()).map((text) => text.split(' / ')[0] ?? '')
  }

  await test.step('the list is whole wherever its box stands, also on a low screen', async () => {
    await page.goto(at)
    await toChange(anyCard(page), FIELD).click()
    await page.keyboard.type('WPS-0')
    await expect(anyCard(page).getByRole('option', { name: /^WPS-026.*Ekle$/ })).toBeVisible()
    for (const height of [900, 650, 560]) {
      await page.setViewportSize({ width: 1440, height })
      for (const down of [0, 120, 240]) {
        await anyCard(page)
          .locator('.record-body')
          .evaluate((body, to) => {
            body.scrollTop = to
            body.dispatchEvent(new Event('scroll'))
          }, down)
        await expectWhole(page)
      }
    }
    await page.setViewportSize(WIDE.viewport)
  })

  await test.step('one is added and one taken out', async () => {
    await anyCard(page)
      .getByRole('option', { name: /^WPS-026/ })
      .click()
    await anyCard(page)
      .getByRole('option', { name: /^WPS-002/ })
      .click()
    await expect(anyCard(page)).toContainText('Eklenecek: 1. Çıkarılacak: 1.')
    expect(sent).toEqual([])
    await page.keyboard.press('Enter')
    await expect(cardBox(page)).toHaveCount(0)
    await saved(page)
    expect(sent).toHaveLength(1)
    const [change] = sent as { readonly qualified_wps: Record<string, readonly unknown[]> }[]
    expect(Object.keys(change?.qualified_wps ?? {}).sort()).toEqual(['add', 'remove'])
    expect(change?.qualified_wps['add']).toHaveLength(1)
    expect(change?.qualified_wps['remove']).toHaveLength(1)
    await page.reload()
    const now = await linked(page)
    expect(now).toHaveLength(26)
    expect(now).toContain('WPS-026')
    expect(now).toContain('GIZLI-1')
    expect(now).not.toContain('WPS-002')
  })

  await test.step('undone in one step', async () => {
    await toChange(anyCard(page), FIELD).click()
    await page.keyboard.type('WPS-027')
    await page.keyboard.press('Enter')
    await saved(page)
    await expect(anyCard(page)).toContainText('WPS-027')
    await page.keyboard.press('Control+z')
    await expect(anyCard(page)).not.toContainText('WPS-027')
    await expect(status(page)).toContainText('Geri alındı. K-100')
  })

  await test.step('somebody of another company, who does not see one of them, on a phone', async () => {
    const [other, who] = [await visitor(PHONE), person('Can Deneme')]
    await joins(other, who, 'Taşeron A')
    await changeRole(owner, project, ({ roles }) => {
      const grants = roles.find(({ id }) => id === 'subcon_quality')?.grants
      const records = grants?.['records'] as Record<string, readonly string[]>
      return {
        ...{ kind: 'grants', role: 'subcon_quality' },
        grants: { ...grants, records: { ...records, welder: ['read', 'update'] } },
      }
    })
    const phone = other.page
    note(phone)
    await phone.goto(at)
    await toChange(anyCard(phone), FIELD).tap()
    await expect(sheet(phone)).toContainText('Size açık olmayan bağlar var.')
    await expect(anyCard(phone)).not.toContainText(/GIZLI|26 kayıt/)
    await openKeyboard(phone)
    // Two lines at the least, the box and the buttons, over the keyboard.
    const place = await sheet(phone).boundingBox()
    expect((place?.y ?? 0) + (place?.height ?? 0)).toBeLessThanOrEqual(420)
    await expect(button(sheet(phone), 'Kaydet')).toBeInViewport()
    await expect(sheet(phone).getByRole('option', { name: /^WPS-003/ })).toBeInViewport()
    expect(await overflowOf(phone)).toEqual([])
    // For a moment after it opened nothing in it can be pressed.
    await expect(button(sheet(phone), 'Kaydet')).toBeEnabled()
    await sheet(phone)
      .getByRole('option', { name: /^WPS-001/ })
      .tap()
    await expect(sheet(phone)).toContainText('Eklenecek: 0. Çıkarılacak: 1.')
    await button(sheet(phone), 'Kaydet').tap()
    await expect(sheet(phone)).toHaveCount(0)
    await saved(phone)
    await page.reload()
    const now = await linked(page)
    expect(now).toHaveLength(25)
    expect(now).toContain('GIZLI-1')
    expect(now).not.toContain('WPS-001')
  })
  await expect(fact(anyCard(page), 'Welder no')).toHaveText('K-100')
})
