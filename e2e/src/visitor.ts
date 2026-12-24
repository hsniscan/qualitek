import type { BrowserContext, Page, Request } from '@playwright/test'
import { followRequests } from './rest.ts'

// One person at one computer: a browser context of their own, watched for what must never
// happen on any page: an error in the console, an exception, an answer of 500 or more, and any
// refusal (4xx) that the test did not say it expects.

/** Chrome's own line for an answer of 400 or more; the answer itself is judged below. */
const STATUS_LINE = 'Failed to load resource: the server responded with a status of'
/** The same for a request without an answer. */
const NO_ANSWER = 'Failed to load resource: net::ERR_'

/** Asking who is signed in is answered with 401 to a visitor: every first page does it. */
const NOBODY_YET = '401 GET /api/auth/me'

export interface Visitor {
  readonly page: Page
  readonly context: BrowserContext
  /**
   * Lets one refusal through, "404 GET /api/projects/:id", and asks for it: the whole name is
   * compared, and one that never came is a problem too.
   */
  readonly expectRefusal: (name: string) => void
  /** Lets answers of "busy" (503) through: the page is to deal with them without a word. */
  readonly mayBeBusy: () => void
  /** Lets requests through that have no answer: the test takes the connection away. */
  readonly mayBeOffline: () => void
  /** Waits for the answers that are still on their way, then says what went wrong. */
  readonly problems: () => Promise<readonly string[]>
  /** Everything the pages wrote to the console, of any kind. It may hold a secret: never show it. */
  readonly said: () => readonly string[]
  /** The full address of every request of the pages. The same holds. */
  readonly asked: () => readonly string[]
}

const ID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi

/** Method and path only: a query or a body could hold what does not belong in a message. */
const nameOf = (request: Request): string =>
  `${request.method()} ${new URL(request.url()).pathname.replace(ID, ':id')}`

export async function watch(context: BrowserContext): Promise<Visitor> {
  const page = await context.newPage()
  const expected: string[] = []
  const refusals: string[] = []
  const faults: string[] = []
  let isBusyAllowed = false
  let isOfflineAllowed = false
  const said: string[] = []
  const asked: string[] = []
  const rest = followRequests(context, page, nameOf)
  context.on('request', (request) => asked.push(request.url()))
  context.on('response', (response) => {
    const name = `${String(response.status())} ${nameOf(response.request())}`
    if (response.status() === 503 && isBusyAllowed) return
    if (response.status() >= 500) faults.push(name)
    else if (response.status() >= 400) refusals.push(name)
  })
  context.on('console', (message) => {
    said.push(message.text())
    if (message.type() !== 'error' || message.text().startsWith(STATUS_LINE)) return
    if (isOfflineAllowed && message.text().startsWith(NO_ANSWER)) return
    faults.push(`console: ${message.text()}`)
  })
  context.on('weberror', (error) => {
    faults.push(`exception: ${error.error().message}`)
  })
  return {
    page,
    context,
    expectRefusal: (name) => {
      expected.push(name)
    },
    mayBeBusy: () => {
      isBusyAllowed = true
    },
    mayBeOffline: () => {
      isOfflineAllowed = true
    },
    problems: async () => {
      const unanswered = await rest()
      return [
        ...faults,
        ...unanswered,
        ...refusals.filter((name) => name !== NOBODY_YET && !expected.includes(name)),
        ...expected
          .filter((name) => !refusals.includes(name))
          .map((name) => `expected, but it did not come: ${name}`),
      ]
    },
    said: () => said,
    asked: () => asked,
  }
}
