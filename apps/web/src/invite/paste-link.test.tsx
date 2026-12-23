import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { messages } from '../messages.ts'
import { projectSettingsPath } from '../routing/routing.ts'
import { PROJECT_1 } from '../test/fixtures.ts'
import {
  alertText,
  button,
  click,
  describedBy,
  fail,
  flush,
  heading,
  link,
  mountApp,
  setupDom,
  user,
  type FakeApi,
} from '../test/harness.tsx'
import {
  ACCEPT,
  accepted,
  address,
  closed,
  follow,
  memberApi,
  openLink,
  OTHER_TOKEN,
  PREVIEW,
  setupInviteLink,
  signIn,
  startAt,
  storedKey,
  visitorApi,
} from '../test/invite-support.ts'
import { INVITE_TOKEN } from '../test/people-fixtures.ts'

// The box an invitation link is pasted into (decision 0017, section 4): what comes of it, and that
// what was pasted is found nowhere afterwards.

const tr = messages.tr
const en = messages.en
const getContainer = setupDom()
setupInviteLink()

const LINK = `${window.location.origin}/invite#${INVITE_TOKEN}`
const OTHER_SITE = `https://ornek.test/invite#${INVITE_TOKEN}`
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

const text = (): string => getContainer().textContent
const box = (): HTMLTextAreaElement => {
  const found = getContainer().querySelector('textarea')
  if (found === null) throw new Error('no box')
  return found
}
const paste = (words: string): void => {
  act(() => {
    box().value = words
    box().dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const press = async (): Promise<void> => {
  await click(button(tr.invite_page_paste_open))
}
const focused = (): string => document.activeElement?.textContent.trim() ?? ''

/** Every place of the tab a key could be left in; what is in the fields counts too. */
const everywhere = (api: FakeApi): string =>
  [
    getContainer().innerHTML,
    ...[...getContainer().querySelectorAll<HTMLInputElement>('input, textarea')].map(
      ({ value }) => value,
    ),
    document.title,
    window.location.href,
    JSON.stringify(window.history.state),
    document.cookie,
    JSON.stringify(Object.entries(window.localStorage)),
    JSON.stringify(Object.entries(window.sessionStorage)),
    window.name,
    ...written,
    ...api.calls.map(({ key }) => key),
  ].join('\n')

describe('the box', () => {
  it('keeps nothing of its own: no name, no form, and a browser that is asked not to', async () => {
    await mountApp(memberApi(), { path: '/invite' })
    const field = box()
    expect(field.closest('form')).toBeNull()
    expect(field.hasAttribute('name')).toBe(false)
    expect(field.getAttribute('autocomplete')).toBe('off')
    expect(field.getAttribute('autocapitalize')).toBe('off')
    expect(field.getAttribute('spellcheck')).toBe('false')
    expect(field.labels[0]?.textContent).toBe(tr.invite_page_paste_label)
  })

  it.each([
    ['the button', '/invite'],
    ['the button', '/'],
    ['the Enter key', '/'],
  ])('opens the invitation with %s, from %s', async (way, path) => {
    const api = memberApi(accepted)
    await mountApp(api, { path })
    paste(`Merhaba, davetiniz:\n${LINK}\nKolay gelsin`)
    if (way === 'the button') await press()
    else {
      const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
      act(() => {
        box().dispatchEvent(enter)
      })
      await flush()
      // No line end in the box, and nothing else that Enter does.
      expect(enter.defaultPrevented).toBe(true)
    }
    expect(address()).toBe('/invite')
    expect(heading()).toBe(tr.invite_page_heading)
    expect(text()).toContain(tr.invite_page_intro)
    expect(api.calledWith(PREVIEW).map(({ body }) => body)).toEqual([{ token: INVITE_TOKEN }])
    // The box is gone: the focus is on what came of it.
    expect([tr.invite_page_heading, tr.invite_page_intro]).toContain(focused())

    await click(button(tr.invite_page_accept))
    expect(address()).toBe(projectSettingsPath(PROJECT_1))
  })

  it.each([
    ['half a link', LINK.slice(0, -4)],
    ['a link to another site', OTHER_SITE],
    ['nothing', ''],
    ['far too much', `${LINK} `.repeat(1_000)],
  ])('says so of %s, keeps the text and asks nobody', async (_what, words) => {
    startAt(`/invite#${OTHER_TOKEN}`)
    const api = memberApi()
    await mountApp(api, { path: '/' })
    const before = api.calls.length
    const steps = window.history.length
    paste(words)
    await press()

    expect(alertText()).toBe(tr.invite_page_paste_wrong)
    expect(box().value).toBe(words)
    expect(box().getAttribute('aria-invalid')).toBe('true')
    expect(describedBy(box())).toBe(tr.invite_page_paste_wrong)
    expect(document.activeElement).toBe(box())
    expect(address()).toBe('/')
    expect(window.history.length).toBe(steps)
    expect(api.calls).toHaveLength(before)
    // An invitation opened earlier in this tab waits on.
    expect(storedKey()).toBe(OTHER_TOKEN)

    paste('x')
    expect(alertText()).toBe('')
    expect(box().hasAttribute('aria-invalid')).toBe(false)
  })

  it('takes the place of an invitation opened earlier, also for a reload', async () => {
    const api = memberApi({ [PREVIEW]: closed('unavailable') })
    startAt(`/invite#${OTHER_TOKEN}`)
    await mountApp(api, { path: '/' })
    paste(LINK)
    await press()
    expect(api.calledWith(PREVIEW).map(({ body }) => body)).toEqual([{ token: INVITE_TOKEN }])
    // What a reload finds: not the older one, which nobody has just opened.
    expect(storedKey()).toBeNull()
  })
})

describe('where the key of a pasted link is left', () => {
  it.each([
    ['accepted', accepted[ACCEPT]],
    ['another address', fail(403, 'invitation_email_mismatch')],
    ['used', fail(409, 'invitation_used')],
  ])('nowhere, when it is %s: only the body of two requests carries it', async (_what, answer) => {
    const replaced = vi.spyOn(window.history, 'replaceState')
    const pushed = vi.spyOn(window.history, 'pushState')
    const titles = vi.spyOn(Document.prototype, 'title', 'set')
    const stored = vi.spyOn(Storage.prototype, 'setItem')
    const api = memberApi({ ...accepted, [ACCEPT]: answer })
    await mountApp(api, { path: '/' })
    paste(LINK)
    const field = box()
    await press()
    const opened = everywhere(api)
    await click(button(tr.invite_page_accept))

    for (const seen of [opened, everywhere(api)]) expect(seen).not.toContain(INVITE_TOKEN)
    // Also in the field that is no longer on the page: a browser may bring it back.
    expect(field.value).toBe('')
    const moves = [replaced, pushed, titles, stored].map(({ mock }) => JSON.stringify(mock.calls))
    expect(moves.join()).toContain('/invite')
    expect(moves.join()).not.toContain(INVITE_TOKEN)
    const carriers = api.calls.filter((call) => JSON.stringify(call).includes(INVITE_TOKEN))
    expect(carriers.map(({ key }) => key)).toEqual([PREVIEW, ACCEPT])
    for (const { body } of carriers) expect(body).toEqual({ token: INVITE_TOKEN })
  })

  it('nowhere for a visitor either, who signs in on the way', async () => {
    const api = visitorApi(accepted)
    await mountApp(api, { path: '/invite' })
    paste(LINK)
    await press()
    expect(everywhere(api)).not.toContain(INVITE_TOKEN)
    await follow(tr.login_heading)
    expect(address()).toBe('/login?next=%2Finvite')
    expect(everywhere(api)).not.toContain(INVITE_TOKEN)
    await signIn(user.email)
    expect(text()).toContain(tr.invite_page_intro)
    await click(button(tr.invite_page_accept))
    expect(address()).toBe(projectSettingsPath(PROJECT_1))
    expect(everywhere(api)).not.toContain(INVITE_TOKEN)
  })

  it('not in the message about a text without a link', async () => {
    const api = memberApi()
    await mountApp(api, { path: '/' })
    paste(OTHER_SITE)
    await press()
    paste('')
    expect(everywhere(api)).not.toContain(INVITE_TOKEN)
  })
})

describe('the page without a link', () => {
  it('has the box, and for a member the address to be invited at', async () => {
    await mountApp(memberApi(), { path: '/invite' })
    expect(box()).toBeTruthy()
    expect(getContainer().querySelector('.own-address')?.textContent).toContain(user.email)
    expect(link(tr.back_to_projects)?.getAttribute('href')).toBe('/')
  })

  it('has only the box for a visitor, in their language', async () => {
    await mountApp(visitorApi(), { path: '/invite', languages: ['en-GB'] })
    expect(box().labels[0]?.textContent).toBe(en.invite_page_paste_label)
    expect(getContainer().querySelector('.own-address')).toBeNull()
    expect(link(en.login_heading)?.getAttribute('href')).toBe('/login')
  })

  it('has the box after a link cut short, not beside an open invitation', async () => {
    await openLink(memberApi(), { token: INVITE_TOKEN.slice(0, 30) })
    expect(alertText()).toBe(tr.invite_page_broken_link)
    paste(LINK)
    await press()
    expect(text()).toContain(tr.invite_page_intro)
    expect(getContainer().querySelector('textarea')).toBeNull()
    expect(focused()).toBe(tr.invite_page_intro)
  })
})

describe('one’s own address', () => {
  const said = (): string =>
    getContainer().querySelector('.own-address [role="status"]')?.textContent ?? ''
  const withClipboard = (writeText: (words: string) => Promise<void>): void => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  }
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'clipboard')
  })

  it('is copied', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    withClipboard(writeText)
    await mountApp(memberApi(), { path: '/' })
    expect(said()).toBe('')
    await click(button(tr.invite_link_copy))
    expect(writeText).toHaveBeenCalledWith(user.email)
    expect(said()).toBe(tr.invite_page_wait_copied)
  })

  it('is selected where the browser does not let the page copy it', async () => {
    withClipboard(() => Promise.reject(new Error('denied')))
    await mountApp(memberApi(), { path: '/' })
    await click(button(tr.invite_link_copy))
    expect(said()).toBe(tr.invite_page_wait_copy_failed)
    expect(window.getSelection()?.toString()).toBe(user.email)
  })
})
