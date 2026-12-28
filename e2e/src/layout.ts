import type { Page } from '@playwright/test'

// What only a browser can say about a page: what does not fit, and what is too small to press.

/**
 * What reaches over the right edge, and by how much the page can be moved sideways. What a box that
 * scrolls by itself has in it, as the record table and one in the card of a record, is moved there and not with the page.
 */
export const overflowOf = (page: Page): Promise<readonly string[]> =>
  page.evaluate(() => {
    const width = document.documentElement.clientWidth
    const scrollers = [...document.querySelectorAll('.grid-scroller, .record-table')]
    const wide = [...document.querySelectorAll('main *, header *')].filter((element) => {
      if (scrollers.some((one) => one !== element && one.contains(element))) return false
      const { right, width: own } = element.getBoundingClientRect()
      return own > 1 && right > width + 1
    })
    const moves = document.documentElement.scrollWidth - width
    return [
      ...(moves > 0 ? [`the page moves sideways by ${String(moves)} px`] : []),
      ...wide.map((element) => `${element.tagName} ${element.textContent.slice(0, 40)}`),
    ]
  })

const FINGER = 44

/** What a finger could miss of what is seen: lower than 44 pixels, counting the area a link is stretched over. */
export const lowTargetsOf = (page: Page): Promise<readonly string[]> =>
  page.evaluate((least) => {
    const heightOf = (element: Element): number => {
      const cover = getComputedStyle(element, '::after')
      const stretched = cover.position === 'absolute' && cover.content !== 'none'
      return stretched ? Number.parseFloat(cover.height) : element.getBoundingClientRect().height
    }
    return [...document.querySelectorAll('a, button, summary, input, textarea')]
      .filter((element) => element.checkVisibility({ visibilityProperty: true }))
      .filter((element) => heightOf(element) < least)
      .map((element) => `${element.tagName} ${element.textContent.slice(0, 40)}`)
  }, FINGER)
