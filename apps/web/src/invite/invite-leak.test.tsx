import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { messages } from '../messages.ts'
import {
  button,
  click,
  fail,
  mountApp,
  networkDown,
  setupDom,
  user,
  type Handler,
} from '../test/harness.tsx'
import {
  ACCEPT,
  accepted,
  follow,
  openOver,
  OTHER_TOKEN,
  PREVIEW,
  setupInviteLink,
  signIn,
  startAt,
  visitorApi,
} from '../test/invite-support.ts'
import { INVITE_TOKEN } from '../test/people-fixtures.ts'

// Where the key is seen: in the body of two requests and nowhere else (decision 0013, section 5).

const tr = messages.tr
const getContainer = setupDom()
setupInviteLink()

const written: string[] = []

beforeEach(() => {
  written.length = 0
  for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, level).mockImplementation((...args: readonly unknown[]) => {
      written.push(args.map(String).join(' '))
    })
  }
})

afterEach(() => {
  vi.restoreAllMocks()
})

const carriesKey = (value: string): boolean =>
  value.includes(INVITE_TOKEN) || value.includes(OTHER_TOKEN)

/** Everything a person, an extension or a screenshot could read off the page. */
const page = (): string =>
  [
    getContainer().innerHTML,
    document.title,
    window.location.href,
    JSON.stringify(window.history.state),
    document.cookie,
    JSON.stringify(window.localStorage),
  ].join('\n')

const WAYS = [
  ['#', '/invite#'],
  ['%23', '/invite%23'],
] as const

const ANSWERS: readonly (readonly [string, Handler])[] = [
  ['accepted', accepted[ACCEPT]],
  ['another address', fail(403, 'invitation_email_mismatch')],
  ['no connection', networkDown],
  ['used', fail(409, 'invitation_used')],
]

describe('the key from the link to the answer', () => {
  it.each(
    WAYS.flatMap(([sign, link]) => ANSWERS.map(([name, h]) => [sign, name, link, h] as const)),
  )('written with %s, then %s', async (_sign, _name, link, answer) => {
    const replaced = vi.spyOn(window.history, 'replaceState')
    const pushed = vi.spyOn(window.history, 'pushState')
    // Every title written, not only the last.
    const titles = vi.spyOn(Document.prototype, 'title', 'set')
    const pages: string[] = []

    startAt(`${link}${INVITE_TOKEN}`)
    const api = visitorApi({ ...accepted, [ACCEPT]: answer })
    await mountApp(api, { path: '/invite' })
    pages.push(page())
    await openOver(`/invite#${OTHER_TOKEN}`)
    pages.push(page())
    await follow(tr.login_heading)
    pages.push(page())
    await signIn(user.email)
    pages.push(page())
    await click(button(tr.invite_page_accept))
    pages.push(page())

    // The test puts the two links there; everything written after that is the app's own.
    const moves = [...replaced.mock.calls, ...pushed.mock.calls].filter(
      ([, , to]) => to !== `${link}${INVITE_TOKEN}` && to !== `/invite#${OTHER_TOKEN}`,
    )
    expect(moves.length).toBeGreaterThan(3)
    expect(carriesKey(JSON.stringify(moves))).toBe(false)
    expect(titles).toHaveBeenCalled()
    expect(carriesKey(JSON.stringify(titles.mock.calls))).toBe(false)
    for (const seen of pages) expect(carriesKey(seen)).toBe(false)
    expect(carriesKey(written.join('\n'))).toBe(false)

    const carriers = api.calls.filter((call) => carriesKey(JSON.stringify(call)))
    expect(new Set(carriers.map(({ key }) => key))).toEqual(new Set([PREVIEW, ACCEPT]))
    for (const { key, body } of carriers) {
      expect(carriesKey(key)).toBe(false)
      expect(Object.keys(body as object)).toEqual(['token'])
    }
  })
})
