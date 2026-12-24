import type { BrowserContext, Page, Request } from '@playwright/test'

/** An answer that takes longer than this is a fault of its own. */
const REST_LIMIT_MS = 10_000
/** How long the page is asked whether it is idle. */
const IDLE_LIMIT = 2_000

/**
 * Follows the requests of a browser from now on. The function it gives back waits until none is
 * on its way and the page has done what the last answer led to, so that a fault that arrives
 * after the last look of a test is still seen. It gives back what is wrong when that never comes.
 */
export function followRequests(
  context: BrowserContext,
  page: Page,
  nameOf: (request: Request) => string,
): () => Promise<readonly string[]> {
  const open = new Set<Request>()
  let wake = (): void => undefined
  const end = (request: Request): void => {
    open.delete(request)
    wake()
  }
  context.on('request', (request) => open.add(request))
  // The answer, not its end: Chrome reports no end for one whose body the page does not read.
  context.on('response', (response) => {
    end(response.request())
  })
  context.on('requestfailed', end)

  const nextEnd = (): Promise<void> =>
    new Promise((resolve) => {
      wake = resolve
    })

  async function rest(): Promise<void> {
    for (;;) {
      while (open.size > 0) await nextEnd()
      // An answer can lead to the next request; the page is idle only after it has sent that.
      const idle = await page
        .evaluate(
          (limit) =>
            new Promise((resolve) => {
              // Asked for on a page that draws nothing any more, Chrome may never call back: its
              // main thread rests and the callback waits. One frame gets it going, and on a busy
              // machine not even that always does. By then what an answer leads to has long been sent.
              requestAnimationFrame(() => requestIdleCallback(resolve))
              setTimeout(resolve, limit)
            }),
          IDLE_LIMIT,
        )
        .then(
          () => true,
          () => page.isClosed(), // It went to another address meanwhile: ask that one.
        )
      if (idle && open.size === 0) return
    }
  }

  return async () => {
    let timer: NodeJS.Timeout | undefined
    const limit = new Promise<readonly string[]>((resolve) => {
      timer = setTimeout(() => {
        const names = [...open].map((request) => `no answer: ${nameOf(request)}`)
        resolve(names.length > 0 ? names : ['the page did not come to rest'])
      }, REST_LIMIT_MS)
    })
    try {
      return await Promise.race([rest().then(() => []), limit])
    } finally {
      clearTimeout(timer)
    }
  }
}
