import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { messages, type MessageKey } from '../messages.ts'
import { navigate } from '../routing/routing.ts'
import { PROJECT_1 } from '../test/fixtures.ts'
import {
  alertText,
  button,
  click,
  fail,
  flush,
  focusedAlertText,
  gate,
  hang,
  heading,
  link,
  mountApp,
  networkDown,
  ok,
  setupDom,
  user,
  type Handler,
} from '../test/harness.tsx'
import {
  ACCEPT,
  address,
  closed,
  memberApi,
  open,
  openLink,
  openOver,
  OTHER_TOKEN,
  PREVIEW,
  setupInviteLink,
  storedKey,
  visitorApi,
} from '../test/invite-support.ts'
import { INVITE_TOKEN } from '../test/people-fixtures.ts'

// Every state of the invitation page, for a visitor and for someone signed in.

const tr = messages.tr
const en = messages.en
const getContainer = setupDom()
setupInviteLink()

const LANGUAGES = { tr: ['tr-TR'], en: ['en-GB'] } as const
const LOCALES = ['tr', 'en'] as const
/** One mounted app a test: every case is written once for each language. */
const inBoth = <T extends readonly unknown[]>(
  cases: readonly T[],
): readonly (readonly ['tr' | 'en', ...T])[] =>
  LOCALES.flatMap((locale) => cases.map((item) => [locale, ...item] as const))

const text = (): string => getContainer().textContent
const status = (): HTMLElement | null => getContainer().querySelector('[role="status"]')
const facts = (): readonly (readonly [string, string])[] =>
  [...getContainer().querySelectorAll('.invite-facts > div')].map((row) => [
    row.querySelector('dt')?.textContent ?? '',
    row.querySelector('dd')?.textContent ?? '',
  ])
const actions = (): readonly string[] =>
  [...getContainer().querySelectorAll('.invite-actions > *')].map((item) => item.textContent)
const signedInAs = (locale: 'tr' | 'en'): Readonly<Record<string, Handler>> => ({
  'GET /api/auth/me': ok({ user: { ...user, locale } }),
})

describe('an open invitation', () => {
  it.each(LOCALES)('shows a visitor what it is and both ways in: %s', async (locale) => {
    const table = messages[locale]
    const api = visitorApi()
    await openLink(api, { languages: LANGUAGES[locale] })

    expect(heading()).toBe(table.invite_page_heading)
    expect(status()?.textContent).toBe(table.invite_page_intro)
    expect(alertText()).toBe('')
    expect(facts()).toEqual([
      [table.project_label, 'Deneme Sahası'],
      [table.company_account_label, 'Örnek Yapı'],
      [table.role_label, locale === 'tr' ? 'Saha sorumlusu' : 'Site lead'],
      [table.party_label, 'Deneme Ana Yüklenici'],
      [table.invite_page_email_label, 'd•••@o•••'],
      [table.invite_page_expires_label, locale === 'tr' ? '11 Aralık 2026' : 'December 11, 2026'],
    ])
    expect(text()).toContain(table.invite_page_sign_in_hint)
    expect(link(table.login_heading)?.getAttribute('href')).toBe('/login?next=%2Finvite')
    expect(link(table.register_heading)?.getAttribute('href')).toBe('/register?next=%2Finvite')
    expect(actions()).toEqual([table.login_heading, table.register_heading])
    expect(api.calledWith(PREVIEW).map(({ body }) => body)).toEqual([{ token: INVITE_TOKEN }])
    expect(api.calledWith(ACCEPT)).toHaveLength(0)
  })

  it('stands in the sign-in card for a visitor', async () => {
    await openLink(visitorApi())
    expect(getContainer().querySelector('.auth-card .invite-facts')).not.toBeNull()
    expect(getContainer().querySelector('.invite-card')).toBeNull()
  })

  it('stands in one card of the page for a member', async () => {
    await openLink(memberApi())
    expect(getContainer().querySelectorAll('main .card')).toHaveLength(1)
    expect(getContainer().querySelector('.invite-card h1')).not.toBeNull()
  })

  it.each([
    ['Europe/Istanbul', '11 Aralık 2026'],
    ['America/New_York', '10 Aralık 2026'],
  ])('writes the last day in the zone of the project: %s', async (timezone, day) => {
    const expiresAt = '2026-12-10T21:30:00.000Z'
    await openLink(visitorApi({ [PREVIEW]: open({ expiresAt, timezone }) }))
    expect(facts()[5]?.[1]).toBe(day)
  })

  it('names every role', async () => {
    const roleLabels = [
      { tr: 'Saha sorumlusu', en: 'Site lead' },
      { tr: 'Denetçi', en: 'Inspector' },
    ]
    await openLink(visitorApi({ [PREVIEW]: open({ roleLabels }) }))
    expect(facts()[2]).toEqual([tr.role_label, 'Saha sorumlusu, Denetçi'])
  })

  it.each(LOCALES)('says it where no account can be created: %s', async (locale) => {
    const table = messages[locale]
    const api = visitorApi({ 'GET /api/auth/options': ok({ registrationEnabled: false }) })
    await openLink(api, { languages: LANGUAGES[locale] })
    expect(text()).toContain(table.invite_page_registration_disabled)
    expect(text()).not.toContain(table.invite_page_sign_in_hint)
    expect(actions()).toEqual([table.login_heading])
  })

  it.each(LOCALES)('shows a member their address and accepts nothing: %s', async (locale) => {
    const table = messages[locale]
    const api = memberApi(signedInAs(locale))
    await openLink(api)
    expect(text()).toContain(table.invite_page_signed_in_as.replace('{email}', user.email))
    expect(actions()).toEqual([table.invite_page_accept])
    expect(text()).not.toContain(table.invite_page_sign_in_hint)
    expect(api.calledWith(ACCEPT)).toHaveLength(0)
    expect(address()).toBe('/invite')
  })
})

describe('while it is being read', () => {
  it('says so, and offers nothing yet', async () => {
    await openLink(memberApi({ [PREVIEW]: hang }))
    expect(status()?.textContent).toBe(tr.loading)
    expect(actions()).toEqual([])
    expect(alertText()).toBe('')
  })

  it('is not moved by the answer about a link opened before', async () => {
    const first = gate()
    const api = memberApi({ [PREVIEW]: first.handler })
    await openLink(api)
    api.routes.set(PREVIEW, open({ projectName: 'İkinci Bağlantının Sahası' }))
    await openOver(`/invite#${OTHER_TOKEN}`)
    expect(facts()[0]?.[1]).toBe('İkinci Bağlantının Sahası')

    await first.release(closed('used'))
    expect(facts()[0]?.[1]).toBe('İkinci Bağlantının Sahası')
    expect(storedKey()).toBe(OTHER_TOKEN)
    expect(api.calledWith(PREVIEW).at(-1)?.body).toEqual({ token: OTHER_TOKEN })
  })
})

const CLOSED: readonly (readonly [string, MessageKey, 'dropped' | 'kept'])[] = [
  ['expired', 'error_invitation_expired', 'dropped'],
  ['revoked', 'error_invitation_revoked', 'dropped'],
  ['used', 'error_invitation_used', 'dropped'],
  ['not_found', 'invite_page_not_found', 'dropped'],
  ['unavailable', 'error_invitation_unavailable', 'kept'],
  ['project_archived', 'error_invitation_unavailable', 'kept'],
]

describe('an invitation that cannot be accepted', () => {
  const check = (locale: 'tr' | 'en', key: MessageKey, fate: string, wayOn: MessageKey): void => {
    const table = messages[locale]
    const kept = fate === 'kept'
    expect(alertText()).toBe(table[key])
    expect(facts()).toEqual([])
    expect(status()?.textContent).toBe('')
    expect(storedKey()).toBe(kept ? INVITE_TOKEN : null)
    expect(actions()).toEqual(kept ? [table.retry, table[wayOn]] : [table[wayOn]])
    expect(address()).toBe('/invite')
  }

  it.each(inBoth(CLOSED))(
    'tells a visitor why: %s, %s (%s); the key is %s',
    async (locale, state, key, fate) => {
      await openLink(visitorApi({ [PREVIEW]: closed(state) }), { languages: LANGUAGES[locale] })
      check(locale, key, fate, 'login_heading')
    },
  )

  it.each(inBoth(CLOSED))(
    'tells a member why: %s, %s (%s); the key is %s',
    async (locale, state, key, fate) => {
      await openLink(memberApi({ ...signedInAs(locale), [PREVIEW]: closed(state) }))
      check(locale, key, fate, 'back_to_projects')
    },
  )

  it('leads a visitor to a plain sign-in, not back to a link of no use', async () => {
    await openLink(visitorApi({ [PREVIEW]: closed('used') }))
    expect(link(tr.login_heading)?.getAttribute('href')).toBe('/login')
  })

  it('reads one that may come back again when asked, with focus on what comes', async () => {
    const api = memberApi({ [PREVIEW]: closed('unavailable') })
    await openLink(api)
    expect(focusedAlertText()).toBeNull()
    await click(button(tr.retry))
    expect(focusedAlertText()).toBe(tr.error_invitation_unavailable)

    const waiting = gate()
    api.routes.set(PREVIEW, waiting.handler)
    await click(button(tr.retry))
    expect(document.activeElement).toBe(status())
    expect(status()?.textContent).toBe(tr.loading)

    await waiting.release(open())
    expect(document.activeElement).toBe(status())
    expect(status()?.textContent).toBe(tr.invite_page_intro)
    expect(actions()).toEqual([tr.invite_page_accept])
    expect(storedKey()).toBe(INVITE_TOKEN)
  })
})

describe('without a link', () => {
  // Also what a person who has joined sees on the way back: nothing here may be untrue for them.
  it('says only what is true for everyone', () => {
    expect(tr.invite_page_no_link).toBe(
      'Açık bir davet yok. Davet bağlantınız varsa aşağıya yapıştırın. Projeye zaten katıldıysanız projelerinize gidin.',
    )
    expect(en.invite_page_no_link).toBe(
      'There is no open invitation. If you have an invitation link, paste it below. If you have already joined the project, go to your projects.',
    )
  })

  it.each([
    ['visitor', visitorApi(), tr.login_heading],
    ['member', memberApi(), tr.back_to_projects],
  ] as const)('tells a %s so, asks the server nothing', async (_who, api, wayOn) => {
    await mountApp(api, { path: '/invite' })
    expect(status()?.textContent).toBe(tr.invite_page_no_link)
    expect(alertText()).toBe('')
    expect(actions()).toEqual([wayOn])
    expect(api.calledWith(PREVIEW)).toHaveLength(0)
  })

  it.each(LOCALES)('says of a link cut short that a new one is needed: %s', async (locale) => {
    const api = visitorApi()
    await openLink(api, { token: INVITE_TOKEN.slice(0, 30), languages: LANGUAGES[locale] })
    expect(alertText()).toBe(
      {
        tr: 'Davet bağlantısı eksik. Bağlantının tamamını açın ya da davet eden kişiden yeni bağlantı isteyin.',
        en: 'The invitation link is incomplete. Open the whole link, or ask the person who invited you for a new one.',
      }[locale],
    )
    expect(status()?.textContent).toBe('')
    expect(actions()).toEqual([messages[locale].login_heading])
    expect(api.calledWith(PREVIEW)).toHaveLength(0)
  })
})

describe('when the invitation cannot be read', () => {
  const wait = (table: { readonly error_too_many_attempts_other: string }): string =>
    table.error_too_many_attempts_other.replace('{minutes}', '11')
  const failures: readonly (readonly [string, Handler, string, string])[] = [
    ['no connection', networkDown, tr.error_network_error, en.error_network_error],
    ['server error', fail(500, 'internal_error'), tr.error_internal_error, en.error_internal_error],
    [
      'an unknown answer',
      ok({ state: 'yeni', invitation: null }),
      tr.error_unknown_error,
      en.error_unknown_error,
    ],
    [
      'too many attempts',
      fail(429, 'too_many_attempts', { retryAfterSeconds: 610 }),
      wait(tr),
      wait(en),
    ],
  ]

  it.each(inBoth(failures))(
    '%s: %s keeps the key and lets the person try again',
    async (locale, _what, answer, trText, enText) => {
      const api = visitorApi({ [PREVIEW]: answer })
      await openLink(api, { languages: LANGUAGES[locale] })
      expect(alertText()).toBe(locale === 'tr' ? trText : enText)
      expect(storedKey()).toBe(INVITE_TOKEN)

      api.routes.set(PREVIEW, open())
      await click(button(messages[locale].retry))
      expect(alertText()).toBe('')
      expect(facts()).toHaveLength(6)
    },
  )

  it('says once that the server cannot be reached', async () => {
    await openLink(visitorApi({ 'GET /api/auth/me': networkDown, [PREVIEW]: networkDown }))
    expect(text().split(tr.error_network_error)).toHaveLength(2)
    expect(actions()).toEqual([tr.retry, tr.login_heading])
  })
})

describe('accepting', () => {
  it('sends one request for a double click', async () => {
    const waiting = gate()
    const api = memberApi({ [ACCEPT]: waiting.handler })
    await openLink(api)
    const accept = button(tr.invite_page_accept)
    act(() => {
      accept.click()
      accept.click()
    })
    await flush()
    expect(button(tr.invite_page_accept_pending).disabled).toBe(true)
    expect(api.calledWith(ACCEPT).map(({ body }) => body)).toEqual([{ token: INVITE_TOKEN }])

    await waiting.release(ok({ projectId: PROJECT_1 }, 201))
    expect(address()).toBe(`/projects/${PROJECT_1}`)
    expect(api.calledWith(ACCEPT)).toHaveLength(1)
  })

  const ENDS: readonly (readonly [string, number, MessageKey, 'dropped' | 'kept', boolean])[] = [
    ['invitation_expired', 409, 'error_invitation_expired', 'dropped', false],
    ['invitation_revoked', 409, 'error_invitation_revoked', 'dropped', false],
    ['invitation_used', 409, 'error_invitation_used', 'dropped', false],
    ['not_found', 404, 'invite_page_not_found', 'dropped', false],
    ['invitation_unavailable', 409, 'error_invitation_unavailable', 'kept', true],
    ['project_archived', 409, 'error_invitation_unavailable', 'kept', true],
    ['invitation_outdated', 409, 'error_invitation_outdated', 'kept', false],
  ]

  it.each(inBoth(ENDS))(
    '%s: %s (%i) ends it with %s; the key is %s',
    async (locale, code, http, key, fate, retry) => {
      const table = messages[locale]
      await openLink(memberApi({ ...signedInAs(locale), [ACCEPT]: fail(http, code) }))
      await click(button(table.invite_page_accept))

      expect(focusedAlertText()).toBe(table[key])
      expect(facts()).toEqual([])
      expect(actions()).toEqual(
        retry ? [table.retry, table.back_to_projects] : [table.back_to_projects],
      )
      expect(storedKey()).toBe(fate === 'kept' ? INVITE_TOKEN : null)
      expect(address()).toBe('/invite')
    },
  )

  it.each([
    ['no connection', networkDown, tr.error_network_error],
    ['a server error', fail(500, 'internal_error'), tr.error_internal_error],
    [
      'too many attempts',
      fail(429, 'too_many_attempts', { retryAfterSeconds: 60 }),
      tr.error_too_many_attempts_one.replace('{minutes}', '1'),
    ],
  ] as const)('%s leaves the invitation and the button', async (_what, answer, said) => {
    const api = memberApi({ [ACCEPT]: answer })
    await openLink(api)
    await click(button(tr.invite_page_accept))
    expect(focusedAlertText()).toBe(said)
    expect(facts()).toHaveLength(6)
    expect(storedKey()).toBe(INVITE_TOKEN)

    // The first one may have gone through: the server then answers the same person 200.
    api.routes.set(ACCEPT, ok({ projectId: PROJECT_1 }))
    await click(button(tr.invite_page_accept))
    expect(address()).toBe(`/projects/${PROJECT_1}`)
    expect(storedKey()).toBeNull()
  })

  it.each(LOCALES)('tells someone already in the project, and leads there: %s', async (locale) => {
    const table = messages[locale]
    const already = fail(409, 'already_member', { projectId: PROJECT_1 })
    await openLink(memberApi({ ...signedInAs(locale), [ACCEPT]: already }))
    await click(button(table.invite_page_accept))

    expect(status()?.textContent).toBe(table.invite_page_already_member)
    expect(document.activeElement).toBe(status())
    expect(alertText()).toBe('')
    expect(actions()).toEqual([table.invite_page_open_project])
    const target = link(table.invite_page_open_project)?.getAttribute('href')
    expect(target).toBe(`/projects/${PROJECT_1}`)
    expect(storedKey()).toBeNull()
    expect(address()).toBe('/invite')
  })

  it.each([[undefined], [{ projectId: '../../login' }]])(
    'leads to the list when the answer names no project: %j',
    async (answer) => {
      await openLink(memberApi({ [ACCEPT]: fail(409, 'already_member', answer) }))
      await click(button(tr.invite_page_accept))
      expect(status()?.textContent).toBe(tr.invite_page_already_member)
      expect(actions()).toEqual([tr.back_to_projects])
      expect(link(tr.back_to_projects)?.getAttribute('href')).toBe('/')
    },
  )

  it('does not pull a person back who went to another page meanwhile', async () => {
    const waiting = gate()
    await openLink(memberApi({ [ACCEPT]: waiting.handler }))
    await click(button(tr.invite_page_accept))
    act(() => {
      navigate('/')
    })
    await flush()
    await waiting.release(ok({ projectId: PROJECT_1 }, 201))
    expect(address()).toBe('/')
    expect(storedKey()).toBeNull()
  })
})
