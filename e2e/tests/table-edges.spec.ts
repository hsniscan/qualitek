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
  /** Of "Excel'e aktar". */
  readonly isExportWord: boolean
  readonly height: number
}
/** Once nothing in it changes any more; it is an error when it goes on changing. */
const barOf = (page: Page): Promise<Bar> =>
  page.evaluate(async () => {
    const isWordOf = (button: string): boolean =>
      (document.querySelector(`${button} > .icon`)?.getClientRects().length ?? 0) === 0
    const read = (): Bar => ({
      filters: [...document.querySelectorAll('.filter-row .filter-button-text')].map(
        (one) => one.textContent,
      ),
      isWord: isWordOf('.gives-word'),
      isExportWord: isWordOf('.gives-word-first'),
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
  /** As many filters in as many lines as if it were not there, or those of the files were not; where it has its word. */
  const wordsAt = async (
    what: string,
  ): Promise<Readonly<Record<'words' | 'exportWords', readonly number[]>>> => {
    const [words, exportWords]: [number[], number[]] = [[], []]
    for (const width of [...PHONES, ...WIDTHS]) {
      const at = `${what}, at ${String(width)}`
      await page.setViewportSize({ width, height })
      const { isWord, isExportWord, ...now } = await barOf(page)
      for (const gone of ['.gives-word-first', '.gives-word', '.keeps-word']) {
        const style = await page.addStyleTag({ content: `${gone} { display: none !important }` })
        const { filters, height: least } = await barOf(page)
        await style.evaluate((one) => {
          ;(one as Element).remove()
        })
        expect(now, `${at}, without ${gone}`).toEqual({ filters, height: least })
      }
      // what it was does not hang on where it comes from
      expect(await barOf(page), at).toEqual({ isWord, isExportWord, ...now })
      expect(await overflowOf(page), at).toEqual([])
      // The word of "Excel'e aktar" is the first to go; on a phone there is no such button.
      const isPhone = width < 700
      if (!isPhone && !isWord) expect(isExportWord, at).toBe(false)
      if (isWord) words.push(width)
      if (!isPhone && isExportWord) exportWords.push(width)
    }
    return { words, exportWords }
  }
  expect(await wordsAt('no filter')).toEqual({ words: [1024, 1920], exportWords: [1024, 1920] })
  await test.step('it comes to rest however narrow it is, as beside an open card', async () => {
    await page.setViewportSize({ width: 1440, height })
    const setWidth = (width: string): Promise<void> =>
      page.evaluate((to) => {
        const around = document.querySelector('.grid-tools')?.parentElement
        if (around == null) throw new Error('no bar')
        around.style.width = to
      }, width)
    for (let width = 360; width <= 1180; width += 20) {
      await setWidth(`${String(width)}px`)
      const now = await barOf(page)
      // one line for the search, one for the filters and two for the buttons at the most
      expect(now.height, `a bar of ${String(width)}`).toBeLessThanOrEqual(4 * 40 + 3 * 8)
    }
    await setWidth('')
  })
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
    await expect(button(page, 'Weld date')).toBeVisible()
    for (const name of ['Excel’e aktar', 'Silinenler', 'Sütunlar']) {
      await expect(button(page, name)).toHaveAttribute('title', name)
      await expect(button(page, name).locator('.icon')).toBeVisible()
    }
  })
  await test.step('the search gives way, but not so far that what it is called is cut', async () => {
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height })
      await barOf(page)
      const box = page.getByRole('textbox', { name: 'Numarayla ara' })
      const room = await box.evaluate((one) => {
        const style = getComputedStyle(one)
        const around = [
          ...[style.paddingLeft, style.paddingRight],
          ...[style.borderLeftWidth, style.borderRightWidth],
        ]
        const pen = document.createElement('canvas').getContext('2d')
        if (pen === null) throw new Error('no canvas')
        pen.font = style.font
        const words = pen.measureText((one as HTMLInputElement).placeholder).width
        const { width: whole } = one.getBoundingClientRect()
        return around.reduce((left, by) => left - parseFloat(by), whole) - words
      })
      expect(room, `at ${String(width)}`).toBeGreaterThanOrEqual(0)
    }
  })

  await test.step('nor when one is set, which takes more room', async () => {
    await page.setViewportSize({ width: 1440, height })
    await button(page, 'Firma').click()
    await page.getByRole('checkbox').first().check()
    await page.keyboard.press('Escape')
    await wordsAt('a filter')
  })

  await test.step('where there are no filters the word stays, but on a narrow page with "Excel yükle"', async () => {
    await page.goto(at('ndt/ndt_rules_grid'))
    await expect(button(page, 'Silinenler')).toBeEnabled()
    await expect(button(page, 'Excel yükle')).toBeVisible()
    const words: number[] = []
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height })
      if ((await barOf(page)).isWord) words.push(width)
    }
    expect(words).toEqual(WIDTHS.filter((width) => width > 1024))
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
