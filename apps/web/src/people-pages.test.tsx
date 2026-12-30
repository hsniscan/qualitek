import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { format, messages, type Locale, type MessageKey } from './messages.ts'
import {
  accountPath,
  accountPeoplePath,
  navigate,
  projectPath,
  projectInvitePath,
  projectPeoplePath,
} from './routing/routing.ts'
import {
  ACCOUNT_A,
  PROJECT_1,
  account,
  installedAnswer,
  memberAccess,
  projectSummary,
} from './test/fixtures.ts'
import {
  alertText,
  button,
  click,
  fail,
  fakeApi,
  flush,
  form,
  heading,
  input,
  link,
  mountApp,
  networkDown,
  ok,
  setupDom,
  submit,
  type,
  user,
  type FakeApi,
  type Handler,
} from './test/harness.tsx'
import { accountPeople, INVITE_TOKEN, projectPeople } from './test/people-fixtures.ts'

// The three pages of decision 0013 from outside: address, title, focus, and what leads to them.
// What is on the people pages is tested in people/, the invitation page in invite/.

const tr = messages.tr
const getContainer = setupDom()

const signedIn = (extra: Readonly<Record<string, Handler>> = {}): FakeApi =>
  fakeApi({
    'GET /api/auth/me': ok({ user }),
    'GET /api/projects': ok({
      canCreateAccount: true,
      closedAccounts: [],
      deletedProjects: [],
      accounts: [account({ projects: [projectSummary()] })],
    }),
    [`GET /api/projects/${PROJECT_1}`]: ok(installedAnswer()),
    [`GET /api/projects/${PROJECT_1}/people`]: ok(projectPeople()),
    [`GET /api/accounts/${ACCOUNT_A}/people`]: ok(accountPeople()),
    ...extra,
  })

const focusedHeading = (): string | null => {
  const active = document.activeElement
  return active?.tagName === 'H1' ? active.textContent.trim() : null
}

/** Every address on screen that leads to one of the three pages. */
const peopleLinks = (): readonly (string | null)[] =>
  [...getContainer().querySelectorAll('a')]
    .map((a) => a.getAttribute('href'))
    .filter((href) => /people|\/invite/.test(href ?? ''))

const address = (): string => `${window.location.pathname}${window.location.search}`

const titleOf = (locale: Locale, key: MessageKey): string =>
  format(locale, 'title_format', { page: messages[locale][key], app: messages[locale].app_title })

async function go(path: string): Promise<void> {
  act(() => {
    navigate(path)
  })
  await flush()
}

const PAGES = [
  [projectPeoplePath(PROJECT_1), 'project_people_heading', 'people_members_heading'],
  [accountPeoplePath(ACCOUNT_A), 'account_people_heading', 'account_people_owners_heading'],
  // Opened without a link: its own tests are in invite/.
  ['/invite', 'invite_page_heading', 'invite_page_no_link'],
] as const

describe('the pages', () => {
  it.each(PAGES)(
    '%s has its heading, tab title and text in both languages',
    async (path, key, body) => {
      for (const locale of ['tr', 'en'] as const) {
        await mountApp(signedIn({ 'GET /api/auth/me': ok({ user: { ...user, locale } }) }), {
          path,
        })

        expect(address()).toBe(path)
        expect(getContainer().querySelectorAll('main')).toHaveLength(1)
        expect(getContainer().querySelectorAll('h1')).toHaveLength(1)
        expect(heading()).toBe(messages[locale][key])
        expect(document.title).toBe(titleOf(locale, key))
        expect(getContainer().textContent).toContain(messages[locale][body])
      }
    },
  )

  it.each(PAGES)('%s takes focus on its heading only when moved to', async (path, key) => {
    await mountApp(signedIn(), { path })
    expect(focusedHeading()).toBeNull()

    await go('/')
    await go(path)
    expect(focusedHeading()).toBe(tr[key])
  })

  it('moves focus from one not-found page to another', async () => {
    await mountApp(signedIn(), { path: '/projects/12345/people' })
    expect(heading()).toBe(tr.project_label)
    expect(alertText()).toBe(tr.project_not_found)
    await go('/accounts/xyz/people')
    expect(focusedHeading()).toBe(tr.account_people_heading)
  })

  it('says one thing for a missing company account and one without access', async () => {
    await mountApp(signedIn(), { path: '/accounts/xyz/people' })

    // A name in the tab and the heading; what is wrong is a sentence of its own.
    expect(heading()).toBe(tr.account_people_heading)
    expect(document.title).toBe(titleOf('tr', 'account_people_heading'))
    expect(alertText()).toBe(tr.account_people_not_found)
    expect(link(tr.back_to_projects)?.getAttribute('href')).toBe('/')
  })

  // From "Projelerim" the people of an account are two steps away: its page, then "Kişileri yönet".
  it('are linked for someone who may manage people, the page for a link from the list', async () => {
    for (const [path, expected] of [
      ['/', ['/invite']],
      [accountPath(ACCOUNT_A), [projectInvitePath(PROJECT_1), accountPeoplePath(ACCOUNT_A)]],
      [projectPath(PROJECT_1), [projectPeoplePath(PROJECT_1)]],
    ] as const) {
      await mountApp(signedIn(), { path })
      expect(peopleLinks(), path).toEqual(expected)
    }
  })

  it.each([
    ['a manager', { ...memberAccess, peopleLevel: 'manager' }, [projectPeoplePath(PROJECT_1)]],
    ['a member', memberAccess, []],
  ] as const)('are linked from the project as the server says: %s', async (_who, access, links) => {
    const answer = { ...installedAnswer(), access }
    await mountApp(signedIn({ [`GET /api/projects/${PROJECT_1}`]: ok(answer) }), {
      path: projectPath(PROJECT_1),
    })
    expect(peopleLinks()).toEqual(links)
  })

  it.each(['project_manager', 'member', null] as const)(
    'are not linked from a company account someone is not the owner of: %s',
    async (role) => {
      const accounts = [account({ role, canCreateProject: false, projects: [projectSummary()] })]
      await mountApp(
        signedIn({
          'GET /api/projects': ok({
            canCreateAccount: true,
            closedAccounts: [],
            deletedProjects: [],
            accounts,
          }),
        }),
        {
          path: '/',
        },
      )
      expect(link(projectSummary().name)).toBeDefined()
      expect(link(tr.company_account_label)).toBeUndefined()
      expect(peopleLinks()).toEqual(['/invite'])
    },
  )

  it('are linked from a suspended company account too: people can still be taken out', async () => {
    const accounts = [account({ status: 'suspended', canCreateProject: false })]
    await mountApp(
      signedIn({
        'GET /api/projects': ok({
          canCreateAccount: true,
          closedAccounts: [],
          deletedProjects: [],
          accounts,
        }),
      }),
      {
        path: '/',
      },
    )
    const toAccount = link(tr.company_account_label)
    if (toAccount === undefined) throw new Error('no way to the company account')
    await click(toAccount)
    expect(peopleLinks()).toEqual([accountPeoplePath(ACCOUNT_A)])
  })
})

describe('/invite and the session', () => {
  it('stays where it is instead of asking a visitor to sign in', async () => {
    await mountApp(fakeApi(), { path: '/invite' })

    expect(address()).toBe('/invite')
    expect(heading()).toBe(tr.invite_page_heading)
    expect(form()).toBeNull()
  })

  it('says so when the server cannot be reached', async () => {
    await mountApp(fakeApi({ 'GET /api/auth/me': networkDown }), { path: '/invite' })
    expect(heading()).toBe(tr.invite_page_heading)
    expect(alertText()).toBe(tr.error_network_error)
  })

  it('comes back after sign-in, with focus on the heading', async () => {
    await mountApp(fakeApi({ 'POST /api/auth/login': ok({ user }) }), {
      path: '/login?next=/invite',
    })
    type(input(tr.email_label), user.email)
    type(input(tr.password_label), 'correct horse battery')
    await submit(form())

    expect(address()).toBe('/invite')
    expect(focusedHeading()).toBe(tr.invite_page_heading)
    expect(button(tr.sign_out)).toBeTruthy()
  })

  it('comes back after registration, reached from the sign-in page', async () => {
    await mountApp(fakeApi({ 'POST /api/auth/register': ok({ user }, 201) }), {
      path: '/login?next=/invite',
    })
    const registerLink = link(tr.login_register_link)
    if (registerLink === undefined) throw new Error('no register link')
    await click(registerLink)
    expect(address()).toBe('/register?next=/invite')

    type(input(tr.display_name_label), user.displayName)
    type(input(tr.email_label), user.email)
    type(input(tr.password_label), 'correct horse battery')
    await submit(form())
    expect(address()).toBe('/invite')
    expect(heading()).toBe(tr.invite_page_heading)
  })

  it('keeps the page after sign-out and moves focus to its heading', async () => {
    await mountApp(signedIn({ 'POST /api/auth/logout': ok(null) }), { path: '/invite' })
    await click(button(tr.sign_out))

    expect(address()).toBe('/invite')
    expect(focusedHeading()).toBe(tr.invite_page_heading)
  })

  it('keeps the page and says so when the session ends elsewhere', async () => {
    const api = signedIn()
    await mountApp(api, { path: '/invite' })
    api.routes.set('GET /api/auth/me', fail(401, 'not_authenticated'))
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await flush()

    expect(address()).toBe('/invite')
    expect(alertText()).toBe(tr.error_not_authenticated)
  })
})

describe('the part after # in the running app', () => {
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

  it.each([
    ['/invite', 'signed out', fakeApi],
    ['/invite', 'signed in', signedIn],
    [projectPeoplePath(PROJECT_1), 'signed out', fakeApi],
    ['/no/such/page', 'signed in', signedIn],
  ] as const)('is not copied anywhere: %s, %s', async (path, _who, apiFor) => {
    const api = apiFor()
    const started = `${path}#${INVITE_TOKEN}`
    const replaced = vi.spyOn(window.history, 'replaceState')
    const pushed = vi.spyOn(window.history, 'pushState')
    // Every title written, not only the last: a title replaced at once was still in the tab.
    const titles = vi.spyOn(Document.prototype, 'title', 'set')
    await mountApp(api, { path: started })

    // The harness puts the address there; everything written after that is the app's own.
    const moves = [...replaced.mock.calls, ...pushed.mock.calls].filter(
      ([, , to]) => to !== started,
    )
    expect(JSON.stringify(moves)).not.toContain(INVITE_TOKEN)
    expect(address()).not.toContain(INVITE_TOKEN)
    expect(titles).toHaveBeenCalled()
    expect(JSON.stringify(titles.mock.calls)).not.toContain(INVITE_TOKEN)
    expect(document.title).not.toContain(INVITE_TOKEN)
    expect(document.title).not.toBe('')
    expect(JSON.stringify(window.history.state)).not.toContain(INVITE_TOKEN)
    expect(JSON.stringify(api.calls)).not.toContain(INVITE_TOKEN)
    expect(getContainer().innerHTML).not.toContain(INVITE_TOKEN)
    expect(written.join('\n')).not.toContain(INVITE_TOKEN)
  })
})
