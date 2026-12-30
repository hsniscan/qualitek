import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { messages } from '../messages.ts'
import { navigate, projectSettingsPath } from '../routing/routing.ts'
import { account, installedAnswer, PROJECT_1, projectSummary } from '../test/fixtures.ts'
import {
  alertText,
  button,
  click,
  fail,
  flush,
  focusedAlertText,
  form,
  goBack,
  heading,
  input,
  link,
  menuProject,
  mountApp,
  networkDown,
  ok,
  setupDom,
  submit,
  type,
  user,
} from '../test/harness.tsx'
import {
  ACCEPT,
  accepted,
  address,
  closed,
  follow,
  memberApi,
  open,
  openLink,
  openOver,
  OTHER_TOKEN,
  PREVIEW,
  setupInviteLink,
  signIn,
  startAt,
  storedKey,
  userB,
  visitorApi,
} from '../test/invite-support.ts'
import { INVITE_TOKEN } from '../test/people-fixtures.ts'

// The invitation across sign-in, sign-out, reload, the back button and other tabs.

const tr = messages.tr
const getContainer = setupDom()
setupInviteLink()

const text = (): string => getContainer().textContent

const focusedHeading = (): string | null =>
  document.activeElement?.tagName === 'H1' ? document.activeElement.textContent : null

async function go(path: string): Promise<void> {
  act(() => {
    navigate(path)
  })
  await flush()
}

/** The page's own sign-out, not the one in the frame. */
function pageSignOut(): HTMLButtonElement {
  const found = getContainer().querySelector<HTMLButtonElement>('.invite-actions button')
  if (found?.textContent !== tr.sign_out) throw new Error('no sign-out on the page')
  return found
}

describe('from the link to the project', () => {
  it('by signing in', async () => {
    const api = visitorApi(accepted)
    await openLink(api)
    await follow(tr.login_heading)
    expect(address()).toBe('/login?next=%2Finvite')
    await signIn(user.email)

    expect(address()).toBe('/invite')
    expect(focusedHeading()).toBe(tr.invite_page_heading)
    expect(api.calledWith(ACCEPT)).toHaveLength(0)
    await click(button(tr.invite_page_accept))

    expect(address()).toBe(projectSettingsPath(PROJECT_1))
    expect(menuProject()).toBe(installedAnswer().project.name)
    expect(focusedHeading()).toBe(tr.settings_heading)
    expect(storedKey()).toBeNull()
  })

  it.each(['this page', 'sign-in'] as const)(
    'by creating an account, reached from %s',
    async (from) => {
      const api = visitorApi({ ...accepted, 'POST /api/auth/register': ok({ user }, 201) })
      await openLink(api)
      if (from === 'sign-in') await follow(tr.login_heading)
      await follow(tr.register_heading)
      expect(address()).toBe('/register?next=%2Finvite')
      type(input(tr.display_name_label), user.displayName)
      type(input(tr.email_label), user.email)
      type(input(tr.password_label), 'uzun-bir-deneme-parolasi')
      await submit(form())

      expect(address()).toBe('/invite')
      await click(button(tr.invite_page_accept))
      expect(address()).toBe(projectSettingsPath(PROJECT_1))
    },
  )

  it('loads the project list again, which was loaded before the invitation', async () => {
    const api = memberApi({
      ...accepted,
      'GET /api/projects': ok({
        canCreateAccount: true,
        closedAccounts: [],
        deletedProjects: [],
        accounts: [],
      }),
    })
    startAt(`/invite#${INVITE_TOKEN}`)
    await mountApp(api, { path: '/' })
    expect(api.calledWith('GET /api/projects')).toHaveLength(1)
    await go('/invite')
    const joined = account({ name: 'Yeni Gelinen Hesap', projects: [projectSummary()] })
    api.routes.set(
      'GET /api/projects',
      ok({ canCreateAccount: true, closedAccounts: [], deletedProjects: [], accounts: [joined] }),
    )
    await click(button(tr.invite_page_accept))
    await go('/')
    expect(api.calledWith('GET /api/projects')).toHaveLength(2)
    expect(text()).toContain('Yeni Gelinen Hesap')
  })

  it('does the same for someone who is already in the project', async () => {
    const api = memberApi({ [ACCEPT]: fail(409, 'already_member', { projectId: PROJECT_1 }) })
    startAt(`/invite#${INVITE_TOKEN}`)
    await mountApp(api, { path: '/' })
    await go('/invite')
    await click(button(tr.invite_page_accept))
    await go('/')
    expect(api.calledWith('GET /api/projects')).toHaveLength(2)
  })
})

describe('the wrong account', () => {
  const mismatch = fail(403, 'invitation_email_mismatch')

  it('is told the masked address, and signs out without losing the invitation', async () => {
    const api = memberApi({ ...accepted, [ACCEPT]: mismatch })
    await openLink(api)
    await click(button(tr.invite_page_accept))

    expect(focusedAlertText()).toBe(tr.error_invitation_email_mismatch)
    expect(text()).toContain(tr.invite_page_mismatch_hint.replace('{email}', 'd•••@o•••'))
    expect(() => button(tr.invite_page_accept)).toThrow()
    expect(storedKey()).toBe(INVITE_TOKEN)
    await click(pageSignOut())
    expect(address()).toBe('/invite')
    expect(focusedHeading()).toBe(tr.invite_page_heading)
    expect(storedKey()).toBe(INVITE_TOKEN)

    api.routes.set('POST /api/auth/login', ok({ user: userB }))
    api.routes.set(ACCEPT, accepted[ACCEPT])
    await follow(tr.login_heading)
    await signIn(userB.email)
    expect(text()).toContain(userB.email)
    expect(text()).not.toContain(user.email)
    expect(alertText()).toBe('')
    await click(button(tr.invite_page_accept))
    expect(address()).toBe(projectSettingsPath(PROJECT_1))
  })

  it('stays signed in when signing out fails, and is told why', async () => {
    await openLink(memberApi({ [ACCEPT]: mismatch, 'POST /api/auth/logout': networkDown }))
    await click(button(tr.invite_page_accept))
    await click(pageSignOut())
    expect(focusedAlertText()).toBe(tr.error_network_error)
    expect(pageSignOut().disabled).toBe(false)
    expect(storedKey()).toBe(INVITE_TOKEN)
  })

  it('does not carry over when another person appears in this tab', async () => {
    const api = memberApi({ [ACCEPT]: mismatch })
    await openLink(api)
    await click(button(tr.invite_page_accept))
    api.routes.set('GET /api/auth/me', ok({ user: userB }))
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await flush()

    // Not their invitation, as far as anybody knows: not even what it is (invite-guard.test.tsx).
    expect(text()).toContain(userB.displayName)
    expect(text()).toContain(tr.invite_page_no_link)
    expect(alertText()).toBe('')
    expect(api.calledWith(ACCEPT)).toHaveLength(1)
  })
})

it('a session that ends while accepting: the reason is said, the key waits', async () => {
  const api = memberApi({ [ACCEPT]: fail(401, 'not_authenticated') })
  await openLink(api)
  await click(button(tr.invite_page_accept))

  expect(address()).toBe('/invite')
  expect(alertText()).toBe(tr.error_not_authenticated)
  expect(focusedHeading()).toBe(tr.invite_page_heading)
  expect(storedKey()).toBe(INVITE_TOKEN)
  expect(link(tr.login_heading)?.getAttribute('href')).toBe('/login?next=%2Finvite')
})

describe('reload, back and other tabs', () => {
  it('shows the same invitation after a reload', async () => {
    const api = visitorApi()
    await openLink(api)
    startAt('/invite')
    await mountApp(api, { path: '/invite' })
    expect(link(tr.login_heading)?.getAttribute('href')).toBe('/login?next=%2Finvite')
    // The first page is still mounted beside it here, so only what is sent is looked at.
    const sent = api.calledWith(PREVIEW)
    expect(sent.length).toBeGreaterThan(1)
    for (const { body } of sent) expect(body).toEqual({ token: INVITE_TOKEN })
  })

  it('survives a reload on the sign-in page', async () => {
    await openLink(visitorApi())
    await follow(tr.login_heading)
    startAt('/login?next=%2Finvite')
    await mountApp(visitorApi(), { path: '/login?next=%2Finvite' })
    await signIn(user.email)
    expect(button(tr.invite_page_accept)).toBeTruthy()
  })

  it('goes from the link to the project without storage', async () => {
    const blocked = vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError')
    })
    try {
      await openLink(visitorApi(accepted))
      await follow(tr.login_heading)
      await signIn(user.email)
      await click(button(tr.invite_page_accept))
      expect(address()).toBe(projectSettingsPath(PROJECT_1))
      await go('/invite')
      expect(text()).toContain(tr.invite_page_no_link)
    } finally {
      blocked.mockRestore()
    }
  })

  it('shows the invitation again when a person comes back from sign-in', async () => {
    await openLink(visitorApi())
    await follow(tr.login_heading)
    await goBack()
    expect(address()).toBe('/invite')
    expect(heading()).toBe(tr.invite_page_heading)
    expect(link(tr.login_heading)?.getAttribute('href')).toBe('/login?next=%2Finvite')
  })

  it('puts the project in the place of the page: back does not lead to the used link', async () => {
    startAt(`/invite#${INVITE_TOKEN}`)
    await mountApp(memberApi(accepted), { path: '/' })
    await go('/invite')
    await click(button(tr.invite_page_accept))
    await goBack()
    expect(address()).toBe('/')
  })

  it('is not told of a missing link as a fault when they go back after joining', async () => {
    // Sign-in stands between the two /invite entries, so the first one is still there.
    await openLink(visitorApi(accepted))
    await follow(tr.login_heading)
    await signIn(user.email)
    await click(button(tr.invite_page_accept))
    await goBack()
    expect(address()).toBe('/invite')
    expect(text()).toContain(tr.invite_page_no_link)
    expect(alertText()).toBe('')
    expect(link(tr.back_to_projects)?.getAttribute('href')).toBe('/')
  })

  it('keeps the reason on screen after the key is gone, and drops it for a new link', async () => {
    const api = memberApi({ [PREVIEW]: closed('expired') })
    await openLink(api)
    expect(alertText()).toBe(tr.error_invitation_expired)
    expect(storedKey()).toBeNull()

    api.routes.set(PREVIEW, open())
    await openOver(`/invite#${OTHER_TOKEN}`)
    expect(alertText()).toBe('')
    expect(button(tr.invite_page_accept)).toBeTruthy()
  })

  it('says so, with focus on it, when a broken link is opened over the invitation', async () => {
    await openLink(memberApi())
    expect(document.activeElement).toBe(document.body)
    button(tr.invite_page_accept).focus()
    await openOver('/invite#kopuk')
    expect(focusedAlertText()).toBe(tr.invite_page_broken_link)
    expect(text()).not.toContain(tr.invite_page_no_link)
    expect(() => button(tr.invite_page_accept)).toThrow()
    expect(address()).toBe('/invite')
  })

  it('moves focus to the invitation of another link opened over it', async () => {
    await openLink(memberApi())
    button(tr.invite_page_accept).focus()
    await openOver(`/invite#${OTHER_TOKEN}`)
    expect(document.activeElement?.textContent).toBe(tr.invite_page_intro)
  })
})
