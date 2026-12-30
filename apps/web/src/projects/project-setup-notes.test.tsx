import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { messages, type Locale } from '../messages.ts'
import {
  ACCOUNT_A,
  CATALOG,
  PROJECT_1,
  account,
  installedAnswer,
  memberAccess,
  pendingAnswer,
} from '../test/fixtures.ts'
import {
  alertText,
  button,
  click,
  describedBy,
  fail,
  fakeApi,
  form,
  gate,
  input,
  mountApp,
  networkDown,
  ok,
  setupDom,
  submit,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'

// What the packages part of the project page explains without being asked: the last installation,
// why something cannot be undone, an empty catalogue, a running undo (decision 0012, section 9).

const tr = messages.tr
const getContainer = setupDom()
const PROJECT = `GET /api/projects/${PROJECT_1}`
const INSTALL = `POST /api/projects/${PROJECT_1}/install`
const REVERT = `POST /api/projects/${PROJECT_1}/install/revert`
const PACKAGES = 'GET /api/packages'

async function open(
  answer: Handler,
  routes: Readonly<Record<string, Handler>> = {},
  locale: Locale = 'tr',
  path = `/projects/${PROJECT_1}`,
): Promise<FakeApi> {
  const api = fakeApi({
    'GET /api/auth/me': ok({ user: { ...user, locale } }),
    'GET /api/projects': ok({
      canCreateAccount: true,
      closedAccounts: [],
      deletedProjects: [],
      accounts: [account()],
    }),
    [PROJECT]: answer,
    ...routes,
  })
  await mountApp(api, { path })
  return api
}

const text = (): string => getContainer().textContent
const dialog = (): HTMLDialogElement | null => getContainer().querySelector('dialog')
const confirmButton = (): HTMLButtonElement => {
  const found = dialog()?.querySelector<HTMLButtonElement>('.button-primary')
  if (found === null || found === undefined) throw new Error('no question')
  return found
}

describe('before the last installation', () => {
  it.each(['tr', 'en'] as const)('warns in the install form in %s', async (locale) => {
    const m = messages[locale]
    await open(ok(pendingAnswer({ remainingInstalls: 1 })), {}, locale)
    expect(text()).toContain(m.install_last_warning)
    expect(describedBy(button(m.install_submit))).toBe(m.install_last_warning)
  })

  it.each(['tr', 'en'] as const)('warns in the question before undoing in %s', async (locale) => {
    const m = messages[locale]
    await open(ok(installedAnswer({ remainingInstalls: 1 })), {}, locale)
    expect(text()).not.toContain(m.install_last_warning)
    await click(button(m.revert_open))
    expect(dialog()?.textContent).toContain(m.install_last_warning)
  })

  it.each(['tr', 'en'] as const)('says nothing with two left in %s', async (locale) => {
    const m = messages[locale]
    const api = await open(ok(pendingAnswer({ remainingInstalls: 2 })), {}, locale)
    expect(text()).not.toContain(m.install_last_warning)
    expect(button(m.install_submit).hasAttribute('aria-describedby')).toBe(false)

    api.routes.set(INSTALL, ok({ install: { id: PROJECT_1 }, project: { id: PROJECT_1 } }, 201))
    api.routes.set(PROJECT, ok(installedAnswer({ remainingInstalls: 2 })))
    await submit(form())
    await click(button(m.revert_open))
    expect(dialog()).not.toBeNull()
    expect(dialog()?.textContent).not.toContain(m.install_last_warning)
  })
})

describe('why there is no undo button', () => {
  it.each(['tr', 'en'] as const)('names the likely reasons to the owner in %s', async (locale) => {
    await open(ok(installedAnswer({ canRevert: false })), {}, locale)
    expect(text()).toContain(messages[locale].revert_unavailable)
  })

  it('names the archive when the project is archived', async () => {
    await open(ok(installedAnswer({ canRevert: false }, { status: 'archived' })))
    expect(text()).toContain(tr.error_project_archived)
    expect(text()).not.toContain(tr.revert_unavailable)
  })

  it.each([
    ['the installation can be undone', installedAnswer()],
    ['no installation is left', installedAnswer({ canRevert: false, remainingInstalls: 0 })],
    [
      'the person is not the owner',
      { ...installedAnswer({ canRevert: false }), access: memberAccess },
    ],
  ])('does not when %s', async (_name, answer) => {
    await open(ok(answer))
    expect(text()).not.toContain(tr.revert_unavailable)
  })
})

describe('the package list', () => {
  it.each([
    ['the project page', `/projects/${PROJECT_1}`, 'install_submit'],
    ['the new project form', `/accounts/${ACCOUNT_A}/projects/new`, 'project_create_submit'],
  ] as const)('says so when there is nothing to choose, on %s', async (_name, path, submitKey) => {
    const api = await open(ok(pendingAnswer()), { [PACKAGES]: ok({ packages: [] }) }, 'tr', path)
    expect(alertText()).toBe(tr.packages_none)
    expect(button(tr[submitKey]).disabled).toBe(true)

    const before = api.calls.length
    await submit(form())
    expect(api.calls).toHaveLength(before)
    expect(text()).not.toContain(tr.field_packages_required)
  })

  it('shows that it is loading again after a retry', async () => {
    const api = await open(ok(pendingAnswer()), { [PACKAGES]: networkDown })
    const held = gate()
    api.routes.set(PACKAGES, held.handler)
    await click(button(tr.retry))

    expect(getContainer().querySelector('fieldset [aria-busy="true"]')).not.toBeNull()
    expect(alertText()).toBe('')
    await held.release(ok({ packages: CATALOG }))
    expect(input('Zemin').checked).toBe(true)
  })

  it('drops the message under the packages once the choice changes', async () => {
    await open(ok(pendingAnswer()))
    for (const name of ['Çatı', 'Duvar', 'Zemin']) await click(input(name))
    await submit(form())
    expect(text()).toContain(tr.field_packages_required)
    await click(input('Zemin'))
    expect(text()).not.toContain(tr.field_packages_required)
  })
})

describe('too many requests', () => {
  it.each([
    ['tr', 60, 'Çok sık denediniz. 1 dakika sonra yeniden deneyin.'],
    ['tr', 1500, 'Çok sık denediniz. 25 dakika sonra yeniden deneyin.'],
    ['en', 60, 'Too many attempts. Please try again in 1 minute.'],
    ['en', 61, 'Too many attempts. Please try again in 2 minutes.'],
  ] as const)('says in %s how long to wait (%i s)', async (locale, retryAfterSeconds, expected) => {
    await open(
      ok(pendingAnswer()),
      { [INSTALL]: fail(429, 'rate_limited', { retryAfterSeconds }) },
      locale,
    )
    await submit(form())
    expect(alertText()).toBe(expected)
  })
})

describe('while an undo is running', () => {
  it('keeps focus on the pressed button, announces the work and ignores further presses', async () => {
    const held = gate()
    const api = await open(ok(installedAnswer()), { [REVERT]: held.handler })
    await click(button(tr.revert_open))
    const confirm = confirmButton()
    confirm.focus()
    await click(confirm)

    expect(confirm.textContent).toBe(tr.revert_pending)
    expect(confirm.getAttribute('aria-disabled')).toBe('true')
    expect(confirm.disabled).toBe(false)
    expect(document.activeElement).toBe(confirm)
    expect(dialog()?.querySelector('[role="status"]')?.textContent).toBe(tr.revert_pending)

    await click(confirm)
    const cancel = [...(dialog()?.querySelectorAll('button') ?? [])].at(-1)
    if (cancel === undefined) throw new Error('no cancel button')
    await click(cancel)
    expect(dialog()).not.toBeNull()
    expect(api.calledWith(REVERT)).toHaveLength(1)
  })

  it('still shows the work when the browser closed the question by itself', async () => {
    const held = gate()
    const api = await open(ok(installedAnswer()), { [REVERT]: held.handler })
    const opener = button(tr.revert_open)
    opener.focus()
    await click(opener)
    await click(confirmButton())
    act(() => {
      dialog()?.close()
      dialog()?.dispatchEvent(new Event('close'))
    })

    expect(dialog()).toBeNull()
    expect(opener.textContent).toBe(tr.revert_pending)
    expect(opener.getAttribute('aria-disabled')).toBe('true')
    expect(document.activeElement).toBe(opener)
    await click(opener)
    expect(dialog()).toBeNull()

    api.routes.set(PROJECT, ok(pendingAnswer()))
    await held.release(ok({ project: { id: PROJECT_1 } }, 201))
    expect(text()).toContain(tr.project_setup_pending)
  })
})
