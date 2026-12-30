import { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { format, messages, type Locale, type MessageKey } from './messages.ts'
import { projectPath } from './routing/routing.ts'
import {
  PROJECT_1,
  UNKNOWN_ID,
  account,
  installedAnswer,
  pendingAnswer,
  projectDetail,
  projectSummary,
} from './test/fixtures.ts'
import {
  button,
  click,
  fakeApi,
  gate,
  goBack,
  heading,
  input,
  link,
  mountApp,
  ok,
  setupDom,
  form,
  submit,
  type,
  user,
  type FakeApi,
  type Handler,
} from './test/harness.tsx'

// Moving between pages inside the app: focus goes to the new page's heading, and the tab title
// names the page (WCAG 2.4.2, 2.4.3).

const tr = messages.tr
const en = messages.en
setupDom()

const titleOf = (locale: Locale, page: string): string =>
  format(locale, 'title_format', { page, app: messages[locale].app_title })
const pageTitle = (locale: Locale, key: MessageKey): string =>
  titleOf(locale, messages[locale][key])

const focusedHeading = (): string | null => {
  const active = document.activeElement
  return active?.tagName === 'H1' ? active.textContent.trim() : null
}

const signedIn = (locale: Locale = 'tr', extra: Readonly<Record<string, Handler>> = {}): FakeApi =>
  fakeApi({
    'GET /api/auth/me': ok({ user: { ...user, locale } }),
    'GET /api/projects': ok({
      canCreateAccount: true,
      closedAccounts: [],
      deletedProjects: [],
      accounts: [account({ projects: [projectSummary()] })],
    }),
    [`GET /api/projects/${PROJECT_1}`]: ok(installedAnswer()),
    ...extra,
  })

afterEach(() => {
  document.title = ''
})

describe('focus on in-app navigation', () => {
  it.each([
    ['signed out', '/login'],
    ['signed out', '/'],
    ['signed in', '/'],
    ['signed in', '/accounts/new'],
  ] as const)('leaves focus alone on the first page load (%s, %s)', async (who, path) => {
    await mountApp(who === 'signed in' ? signedIn() : fakeApi(), { path })
    expect(heading()).not.toBe('')
    expect(focusedHeading()).toBeNull()
  })

  it('leaves focus alone when a deep link resolves after sign-in on load', async () => {
    const next = encodeURIComponent(projectPath(PROJECT_1))
    await mountApp(signedIn(), { path: `/login?next=${next}` })

    expect(heading()).toBe(tr.settings_heading)
    expect(focusedHeading()).toBeNull()
  })

  it('moves focus to the heading after a link and after the back button', async () => {
    await mountApp(signedIn(), { path: '/' })

    const create = link(tr.selection_account_create)
    if (create === undefined) throw new Error('no create link')
    await click(create)
    expect(focusedHeading()).toBe(tr.account_create)
    expect(document.activeElement?.getAttribute('tabindex')).toBe('-1')

    await goBack()
    expect(focusedHeading()).toBe(tr.projects_heading)
  })

  it('focuses the page a project opens with once the project has loaded', async () => {
    const held = gate()
    await mountApp(signedIn('tr', { [`GET /api/projects/${PROJECT_1}`]: held.handler }), {
      path: '/',
    })

    const row = link(projectDetail().name)
    if (row === undefined) throw new Error('no project link')
    await click(row)
    expect(focusedHeading()).toBeNull()
    await held.release(ok(installedAnswer()))
    expect(focusedHeading()).toBe(tr.settings_heading)
  })

  it('does not take focus from a form field', async () => {
    const held = gate()
    await mountApp(signedIn('tr', { [`GET /api/projects/${PROJECT_1}`]: held.handler }), {
      path: '/',
    })
    const row = link(projectDetail().name)
    if (row === undefined) throw new Error('no project link')
    await click(row)

    const field = document.createElement('input')
    document.body.append(field)
    act(() => {
      field.focus()
    })
    await held.release(ok(installedAnswer()))

    expect(document.activeElement).toBe(field)
    field.remove()
  })

  it('moves focus to the heading after sign-in and after sign-out', async () => {
    const api = fakeApi({
      'POST /api/auth/login': ok({ user }),
      'POST /api/auth/logout': ok(null),
    })
    await mountApp(api, { path: '/login' })
    type(input(tr.email_label), user.email)
    type(input(tr.password_label), 'uzun-bir-deneme-parolasi')
    await submit(form())
    expect(focusedHeading()).toBe(tr.welcome_heading)

    await click(button(tr.sign_out))
    expect(focusedHeading()).toBe(tr.login_heading)
  })
})

describe('tab title', () => {
  it.each(['tr', 'en'] as const)('names the sign-in and register pages in %s', async (locale) => {
    await mountApp(fakeApi(), { path: '/login', languages: [locale] })
    expect(document.title).toBe(pageTitle(locale, 'login_heading'))

    const registerLink = link(messages[locale].login_register_link)
    if (registerLink === undefined) throw new Error('no register link')
    await click(registerLink)
    expect(document.title).toBe(pageTitle(locale, 'register_heading'))
  })

  it.each([
    ['tr', '/', 'projects_heading'],
    ['en', '/', 'projects_heading'],
    ['tr', '/accounts/new', 'account_create'],
    ['en', '/accounts/new', 'account_create'],
    ['tr', `/accounts/${UNKNOWN_ID}/projects/new`, 'project_new'],
    ['en', '/projects/not-a-uuid', 'project_label'],
  ] as const)('names the signed-in page in %s at %s', async (locale, path, key) => {
    await mountApp(signedIn(locale), { path })
    expect(document.title).toBe(pageTitle(locale, key))
  })

  it.each(['tr', 'en'] as const)(
    'names the page of a waiting project by the project in %s',
    async (locale) => {
      const held = gate()
      await mountApp(signedIn(locale, { [`GET /api/projects/${PROJECT_1}`]: held.handler }), {
        path: projectPath(PROJECT_1),
      })
      expect(document.title).toBe(pageTitle(locale, 'project_label'))

      await held.release(ok(pendingAnswer()))
      expect(document.title).toBe(titleOf(locale, projectDetail().name))
    },
  )

  it('uses the product name and separator from the messages', () => {
    expect(pageTitle('tr', 'projects_heading')).toBe('Projelerim – Qualitek')
    expect(pageTitle('tr', 'login_heading')).toBe('Giriş yap – Qualitek')
    expect(pageTitle('en', 'projects_heading')).toBe(`${en.projects_heading} – Qualitek`)
  })

  it('follows a language switch on the sign-in page', async () => {
    await mountApp(fakeApi(), { path: '/login', languages: ['tr-TR'] })
    await click(button(tr.locale_name_en))
    expect(document.title).toBe(pageTitle('en', 'login_heading'))
  })
})
