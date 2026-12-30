import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { messages } from '../messages.ts'
import { navigate, projectSettingsPath } from '../routing/routing.ts'
import { comeBackToTheTab } from '../shell/test-support.ts'
import { account, installedAnswer, PROJECT_1, projectSummary } from '../test/fixtures.ts'
import {
  button,
  click,
  fail,
  flush,
  gate,
  goBack,
  mountApp,
  networkDown,
  ok,
  setupDom,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'
import {
  accepted,
  address,
  follow,
  memberApi,
  openLink,
  PREVIEW,
  setupInviteLink,
  signIn,
  startAt,
  storedKey,
  userB,
  visitorApi,
} from '../test/invite-support.ts'
import { INVITE_TOKEN } from '../test/people-fixtures.ts'

// Whether the next person at this computer sees the invitation of the one before (decision 0013,
// section 6). A key that was pasted is in memory only, one that was followed is in the tab too.

const tr = messages.tr
const getContainer = setupDom()
setupInviteLink()

const text = (): string => getContainer().textContent
const LINK = `${window.location.origin}/invite#${INVITE_TOKEN}`

async function go(path: string): Promise<void> {
  act(() => {
    navigate(path)
  })
  await flush()
}

const WAYS = ['followed', 'pasted'] as const
type Way = (typeof WAYS)[number]

/** The first person has the invitation open. */
async function open(way: Way, extra: Readonly<Record<string, Handler>> = {}): Promise<FakeApi> {
  const api = memberApi({
    'GET /api/projects': ok({
      canCreateAccount: true,
      closedAccounts: [],
      deletedProjects: [],
      accounts: [account({ projects: [projectSummary()] })],
    }),
    [`GET /api/projects/${PROJECT_1}`]: ok(installedAnswer()),
    ...extra,
  })
  if (way === 'followed') await openLink(api)
  else {
    await mountApp(api, { path: '/invite' })
    const box = getContainer().querySelector('textarea')
    if (box === null) throw new Error('no box')
    box.value = LINK
    await click(button(tr.invite_page_paste_open))
  }
  expect(text()).toContain(tr.invite_page_intro)
  return api
}

const endSession = async (api: FakeApi): Promise<void> => {
  api.routes.set('GET /api/auth/me', fail(401, 'not_authenticated'))
  await comeBackToTheTab()
}
const signInAsB = async (api: FakeApi): Promise<void> => {
  api.routes.set('POST /api/auth/login', ok({ user: userB }))
  await signIn(userB.email)
  expect(text()).toContain(userB.displayName)
}

async function expectGone(api: FakeApi): Promise<void> {
  const asked = api.calledWith(PREVIEW).length
  expect(storedKey()).toBeNull()
  await go('/invite')
  expect(text()).toContain(tr.invite_page_no_link)
  expect(text()).not.toContain('Deneme Sahası')
  expect(api.calledWith(PREVIEW)).toHaveLength(asked)
}

describe.each(WAYS)('the next person, after an invitation that was %s', (way) => {
  it.each(['/', projectSettingsPath(PROJECT_1), '/accounts/new'])(
    'does not see it when the one before signed out from %s',
    async (place) => {
      const api = await open(way, { 'POST /api/auth/logout': ok(null) })
      await go(place)
      await click(button(tr.sign_out))
      expect(address()).toBe('/login')
      await goBack()
      expect(text()).not.toContain(tr.invite_page_intro)
      await go('/login')
      await signInAsB(api)
      await expectGone(api)
    },
  )

  it('does not see it when another answer says first that the session is over', async () => {
    const held = gate()
    const api = await open(way, { 'POST /api/auth/logout': held.handler })
    await go('/')
    await click(button(tr.sign_out))
    await endSession(api)
    await held.release(ok(null))
    await signInAsB(api)
    await expectGone(api)
  })

  it('does not see it when the session ended by itself on another page', async () => {
    const api = await open(way)
    await go('/')
    await endSession(api)
    expect(address()).toBe('/login')
    await signInAsB(api)
    await expectGone(api)
  })

  it('does not see it by leaving the page of the invitation after the sign-out there', async () => {
    const api = await open(way)
    await click(button(tr.sign_out))
    expect(address()).toBe('/invite')
    await go('/')
    expect(address()).toBe('/login')
    await signInAsB(api)
    await expectGone(api)
  })

  it.each(['/invite', '/'])(
    'does not see it when they are signed in from another tab, on %s',
    async (place) => {
      const api = await open(way)
      await go(place)
      api.routes.set('GET /api/auth/me', ok({ user: userB }))
      await comeBackToTheTab()
      expect(text()).toContain(userB.displayName)
      expect(text()).not.toContain(tr.invite_page_intro)
      expect(storedKey()).toBeNull()
      await go('/')
      await go('/invite')
      expect(text()).toContain(tr.invite_page_no_link)
    },
  )

  it('sees it after the sign-out on its page: they may be the right account', async () => {
    const api = await open(way, accepted)
    await click(button(tr.sign_out))
    expect(address()).toBe('/invite')
    expect(text()).toContain(tr.invite_page_intro)
    await follow(tr.login_heading)
    await signInAsB(api)
    expect(address()).toBe('/invite')
    expect(text()).toContain(tr.invite_page_intro)

    // Theirs now: gone with them as well.
    await go('/')
    await click(button(tr.sign_out))
    await signIn(user.email)
    await expectGone(api)
  })

  it('keeps it for the same person, on another page and after a failed sign-out', async () => {
    const api = await open(way, { 'POST /api/auth/logout': networkDown })
    await go('/')
    await click(button(tr.sign_out))
    await comeBackToTheTab()
    await go('/invite')
    expect(text()).toContain(tr.invite_page_intro)
    expect(api.calledWith(PREVIEW).length).toBeGreaterThan(1)
  })
})

it('is on the way to it while signing in or creating an account', async () => {
  await openLink(visitorApi())
  await follow(tr.login_heading)
  await follow(tr.login_register_link)
  expect(address()).toBe('/register?next=%2Finvite')
  expect(storedKey()).toBe(INVITE_TOKEN)
})

it('is dropped from the tab when a reload finds nobody signed in, away from its page', async () => {
  startAt(`/invite#${INVITE_TOKEN}`)
  startAt('/login')
  await mountApp(visitorApi(), { path: '/login' })
  expect(storedKey()).toBeNull()
})
