import type { Secret } from './secret.ts'
import { historyOf } from './screens.ts'
import type { Visitor } from './visitor.ts'

/**
 * Where in this browser tab the key of an invitation can be found; names of places only. The
 * console and the addresses of the requests are looked through from the first page on.
 */
export async function placesWithKey(visitor: Visitor, key: Secret): Promise<readonly string[]> {
  const { page, context } = visitor
  const stored = await page.evaluate(() => ({
    'the history state': JSON.stringify(window.history.state),
    'the page title': document.title,
    localStorage: JSON.stringify(Object.entries(window.localStorage)),
    sessionStorage: JSON.stringify(Object.entries(window.sessionStorage)),
    'a field on the page': [...document.querySelectorAll('input, textarea')]
      .map((field) => (field as HTMLInputElement | HTMLTextAreaElement).value)
      .join('\n'),
  }))
  const places: Readonly<Record<string, string>> = {
    ...stored,
    'the address': page.url(),
    'the tab history': await historyOf(visitor),
    cookies: JSON.stringify(await context.cookies()),
    'the console': visitor.said().join('\n'),
    'the address of a request': visitor.asked().join('\n'),
  }
  return Object.keys(places).filter((place) => key.isIn(places[place] ?? ''))
}
