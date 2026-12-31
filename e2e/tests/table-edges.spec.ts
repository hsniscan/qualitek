import type { Page } from '@playwright/test'
import { back, BACK, bin, site } from '../src/deleted-welds.ts'
import { expect, test } from '../src/fixtures.ts'
import { overflowOf } from '../src/layout.ts'
import { deleteRecord } from '../src/requests.ts'
import { button, expectPage } from '../src/screens.ts'
import { cell, saved, status, typeAt } from '../src/weld-cells.ts'

// What stands over the table and under it has room at every width: the word of "Silinenler" is not worth a filter, and a
// long sentence does not break what the cell says into letters.

test.use({ installationName: 'table-edges' })

const PHONES = [360, 375, 390] as const
const WIDTHS = [1024, 1280, 1366, 1440, 1600, 1920] as const
const height = 900

interface Bar {
  readonly filters: readonly string[]
  readonly isWord: boolean
  readonly height: number
}
/** Once nothing in it changes any more; it is an error when it goes on changing. */
const barOf = (page: Page): Promise<Bar> =>
  page.evaluate(async () => {
    const read = (): Bar => ({
      filters: [...document.querySelectorAll('.filter-row .filter-button-text')].map(
        (one) => one.textContent,
      ),
      isWord: (document.querySelector('.gives-word > .icon')?.getClientRects().length ?? 0) === 0,
      height: document.querySelector('.grid-tools')?.clientHeight ?? 0,
    })
    const frame = (): Promise<unknown> => new Promise((done) => requestAnimationFrame(done))
    let now = read()
    let still = 0
    for (let frames = 0; still < 10; frames += 1) {
      if (frames > 200) throw new Error('the bar does not come to rest')
      await frame()
      const next = read()
      still = JSON.stringify(next) === JSON.stringify(now) ? still + 1 : 0
      now = next
    }
    return now
  })

test('the button of the deleted records takes no filter from the bar', async ({
  visitor,
  installation,
}) => {
  const { guest, at } = await site(visitor, installation, ['Ece Örnek', 'Can Deneme'])
  const { page } = guest
  await page.goto(at('weld_log'))
  await expectPage(page, 'Weld log')
  await expect(button(page, 'Silinenler')).toBeEnabled()
  const split: number[] = []
  const fieldsIn = (filters: readonly string[]): readonly string[] =>
    filters.filter((name) => name !== 'Diğer süzgeçler')
  /**
   * As many filters in as many lines as if it were not there; where it has its word. Where not even its icon has room
   * beside "Excel yükle", the filters have a line of their own: none of them goes, and the word is there.
   */
  const wordsAt = async (what: string): Promise<readonly number[]> => {
    const words: number[] = []
    for (const width of [...PHONES, ...WIDTHS]) {
      const at = `${what}, at ${String(width)}`
      await page.setViewportSize({ width, height })
      const { isWord, ...now } = await barOf(page)
      const style = await page.addStyleTag({ content: '.gives-word { display: none !important }' })
      const { filters, height: least } = await barOf(page)
      await style.evaluate((one) => {
        ;(one as Element).remove()
      })
      if (what === 'a filter' && now.height > least) {
        expect(now.filters, at).toEqual(expect.arrayContaining([...fieldsIn(filters)]))
        expect(isWord, at).toBe(true)
        split.push(width)
      } else expect(now, at).toEqual({ filters, height: least })
      // what it was does not hang on where it comes from
      expect(await barOf(page), at).toEqual({ isWord, ...now })
      expect(await overflowOf(page), at).toEqual([])
      if (isWord) words.push(width)
    }
    return words
  }
  expect(await wordsAt('no filter')).toEqual([1024, 1920])
  await test.step('what a file is uploaded with is written out at every width', async () => {
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height })
      await barOf(page)
      const word = await button(page, 'Excel yükle').evaluate((one) => {
        const range = document.createRange()
        range.selectNodeContents(one)
        return range.getBoundingClientRect().width
      })
      expect(word, `at ${String(width)}`).toBeGreaterThan(50)
    }
  })
  await test.step('with its icon it is still called so, and says it under the mouse', async () => {
    await page.setViewportSize({ width: 1440, height })
    await expect(button(page, 'Area')).toBeVisible()
    await expect(button(page, 'Silinenler')).toHaveAttribute('title', 'Silinenler')
    await expect(button(page, 'Silinenler').locator('.icon')).toBeVisible()
  })

  await test.step('nor when one is set, which takes more room', async () => {
    await page.setViewportSize({ width: 1440, height })
    await button(page, 'Firma').click()
    await page.getByRole('checkbox').first().check()
    await page.keyboard.press('Escape')
    await wordsAt('a filter')
    expect(split).toEqual([1366])
  })

  await test.step('where there are no filters the word stays', async () => {
    await page.goto(at('ndt/ndt_rules_grid'))
    await expect(button(page, 'Silinenler')).toBeEnabled()
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height })
      expect((await barOf(page)).isWord, `at ${String(width)}`).toBe(true)
    }
  })
})

test('what the cell says stays in one line, and a long sentence has two at the most', async ({
  visitor,
  installation,
}) => {
  const { owner, guest, project, welds, at } = await site(visitor, installation, [
    'Ela Örnek',
    'Efe Deneme',
  ])
  const { page } = guest
  await owner.page.goto('/')
  await deleteRecord(owner, project, ['weld', welds[1] ?? ''])
  await page.goto(at('weld_log'))
  const [HEAT, NUMBER] = ['Side 1, Heat no', 'HT-2026-000123456789-KALIN-CIDARLI-BORU']
  await typeAt(page, 0, HEAT, NUMBER)
  await page.keyboard.press('Enter')
  await saved(page)
  await typeAt(page, 0, 'Diameter', '12,5')
  await page.keyboard.press('Enter')
  await expect(await cell(page, 0, 'Diameter')).toHaveText('12,5 in')
  await saved(page)

  guest.mayBeOffline()
  guest.expectRefusal('404 GET /api/projects/:id/records/weld/:id')
  await page.route(BACK, (route) => route.abort())
  const name = 'ISO-01001 / SP-01 / W02'
  await button(page, 'Silinenler').click()
  await expect(back(page, name)).toBeEnabled()
  await back(page, name).click()
  await expect(bin(page)).toContainText('hâlâ silinmişler arasında')
  await button(bin(page), 'Silinenleri kapat').click()
  await expect(status(page)).toContainText('W02 henüz geri gelmedi')
  await (await cell(page, 0, 'Diameter')).click()

  const LINE = 20
  const fits = async (what: string): Promise<void> => {
    for (const width of [390, ...WIDTHS]) {
      await page.setViewportSize({ width, height })
      const line = await status(page).evaluate((all) => {
        const box = (selector: string): DOMRect | undefined =>
          all.querySelector(selector)?.getBoundingClientRect()
        return {
          cell: [box('.grid-active')?.width ?? 0, box('.grid-active')?.height ?? 0] as const,
          said: box('.undo-said')?.height ?? 0,
        }
      })
      const at = `${what} at ${String(width)}`
      expect(line.cell[0], at).toBeGreaterThan(70)
      expect(line.cell[1], at).toBeLessThanOrEqual(LINE + 1)
      expect(line.said, `the sentence at ${String(width)}`).toBeLessThanOrEqual(2 * LINE + 1)
      expect(await overflowOf(page), at).toEqual([])
    }
  }
  const says = status(page).locator('.grid-active')
  await fits('the cell')
  await expect(says).toHaveAttribute('title', 'Diameter: 12,5 in')

  await test.step('and what is longer than the room: it is cut, and the whole of it comes with the mouse', async () => {
    await page.setViewportSize({ width: 1440, height })
    await (await cell(page, 0, HEAT)).click()
    await expect(says).toHaveAttribute('title', `${HEAT}: ${NUMBER}`)
    await fits('a long one')
  })
})
