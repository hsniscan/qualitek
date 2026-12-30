import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { messages } from '../messages.ts'
import { accountPath, navigate, projectInvitePath, projectPeoplePath } from '../routing/routing.ts'
import { comeBackToTheTab } from '../shell/test-support.ts'
import {
  ACCOUNT_A,
  account,
  installedAnswer,
  pendingAnswer,
  PROJECT_1,
  projectSummary,
} from '../test/fixtures.ts'
import {
  alertText,
  button,
  choose,
  click,
  fail,
  fakeApi,
  flush,
  form,
  gate,
  goBack,
  heading,
  input,
  link,
  mountApp,
  ok,
  select,
  setupDom,
  submit,
  type,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'
import { accountPeople, invitation, PARTY_1 } from '../test/people-fixtures.ts'
import {
  buttonIn,
  focusedText,
  INVITE,
  LINK,
  people,
  PEOPLE,
  PROJECT,
  roleBox,
} from './test-support.ts'

// "Kişiler ve davet" with the invitation form open is an address (decision 0017, sections 2 and 9).

const tr = messages.tr
const getContainer = setupDom()
const FORM = projectInvitePath(PROJECT_1)
const PAGE = projectPeoplePath(PROJECT_1)
const path = (): string => window.location.pathname
const email = (): HTMLInputElement => input(tr.email_label)

async function open(at = FORM, routes: Readonly<Record<string, Handler>> = {}): Promise<FakeApi> {
  const accounts = [account({ projects: [projectSummary()] })]
  const api = fakeApi({
    'GET /api/auth/me': ok({ user }),
    'GET /api/projects': ok({
      canCreateAccount: false,
      closedAccounts: [],
      deletedProjects: [],
      accounts,
    }),
    [`GET /api/accounts/${ACCOUNT_A}/people`]: ok(accountPeople()),
    [PROJECT]: ok(installedAnswer()),
    [PEOPLE]: ok(people()),
    [INVITE]: ok({ invitation: invitation(), link: LINK, replaced: false }, 201),
    ...routes,
  })
  await mountApp(api, { path: at })
  return api
}
const cancel = (): Promise<void> => click(buttonIn(form() ?? document, tr.cancel))
async function send(): Promise<void> {
  type(email(), 'davetli@ornek.test')
  choose(select(tr.party_label), PARTY_1)
  await click(roleBox('checker'))
  await submit(form())
}
async function follow(name: string): Promise<void> {
  const found = link(name)
  if (found === undefined) throw new Error(`no link "${name}"`)
  await click(found)
}

describe('the address with the form', () => {
  it('opens it, with the cursor in it, on the page it belongs to', async () => {
    await open()
    expect(path()).toBe(FORM)
    expect(heading()).toBe(tr.project_people_heading)
    expect(document.title).toBe(`${tr.project_people_heading} – Qualitek`)
    expect(document.activeElement).toBe(email())
    expect(getContainer().querySelector('.frame [aria-current]')?.textContent).toBe(
      tr.project_people_heading,
    )
  })

  it('is left without a step when the form is given up', async () => {
    await open()
    const steps = window.history.length
    await cancel()
    expect(form()).toBeNull()
    expect(path()).toBe(PAGE)
    expect(window.history.length).toBe(steps)
    expect(focusedText()).toBe(tr.invite_form_open)
  })

  it('is left without a step when the invitation is made; its link stays in sight', async () => {
    const api = await open()
    const steps = window.history.length
    await send()
    expect(path()).toBe(PAGE)
    expect(window.history.length).toBe(steps)
    expect(getContainer().querySelector<HTMLInputElement>('.invite-link input')?.value).toBe(LINK)
    expect(focusedText()).toBe(tr.invite_link_label)
    expect(api.calledWith(INVITE)).toHaveLength(1)
  })

  it('stays, with what was typed, when the invitation is refused', async () => {
    await open(FORM, { [INVITE]: fail(429, 'rate_limited') })
    await send()
    expect(path()).toBe(FORM)
    expect(email().value).toBe('davetli@ornek.test')
    expect(alertText()).toBe(tr.error_rate_limited)
  })

  it('is left when another form takes the place of this one', async () => {
    await open()
    await click(button(tr.people_change_open))
    expect(path()).toBe(PAGE)
  })

  it('opens the form over the page that is open already, and keeps it on the way back', async () => {
    await open(PAGE)
    expect(form()).toBeNull()
    const title = getContainer().querySelector('h1')
    act(() => {
      navigate(FORM)
    })
    await flush()
    expect(document.activeElement).toBe(email())
    type(email(), 'yarim@')
    await goBack()
    expect(path()).toBe(PAGE)
    // One page: nothing typed is lost with the address.
    expect(getContainer().querySelector('h1')).toBe(title)
    expect(email().value).toBe('yarim@')
    await cancel()
    expect(path()).toBe(PAGE)
  })

  it('waits for the people; then the form opens, once', async () => {
    const held = gate()
    const api = await open(FORM, { [PEOPLE]: held.handler })
    expect(form()).toBeNull()
    await held.release(ok(people()))
    expect(document.activeElement).toBe(email())
    type(email(), 'yarim@')
    await comeBackToTheTab()
    expect(email().value).toBe('yarim@')
    expect(api.calledWith(PEOPLE)).toHaveLength(1)
  })
})

describe('where nobody can be invited', () => {
  it.each([
    [
      'an archived project',
      installedAnswer({}, { status: 'archived' }),
      tr.people_project_archived,
    ],
    ['a project without packages', pendingAnswer(), tr.error_setup_pending],
  ])('there is no form but the reason: %s', async (_what, answer, reason) => {
    await open(FORM, { [PROJECT]: ok(answer) })
    expect(form()).toBeNull()
    expect(getContainer().textContent).toContain(reason)
    expect(path()).toBe(FORM)
  })

  it.each([FORM, PAGE])(
    'the form goes when the project was archived meanwhile, and the reason comes: from %s',
    async (at) => {
      const api = await open(at)
      if (at === PAGE) await click(button(tr.invite_form_open))
      const steps = window.history.length
      type(email(), 'yarim@ornek.test')
      api.routes.set(PROJECT, ok(installedAnswer({}, { status: 'archived' })))
      await comeBackToTheTab()
      expect(form()).toBeNull()
      expect(getContainer().textContent).toContain(tr.people_project_archived)
      // On the button that says why it is closed, not at the top of the document.
      expect(focusedText()).toBe(tr.invite_form_open)
      expect(path()).toBe(PAGE)
      expect(window.history.length).toBe(steps)
      expect(api.calledWith(INVITE)).toHaveLength(0)
    },
  )

  it('somebody who may not see the people reads that', async () => {
    await open(FORM, { [PEOPLE]: fail(403, 'forbidden') })
    expect(form()).toBeNull()
    expect(alertText()).toBe(tr.error_forbidden)
  })
})

describe('the way there', () => {
  it.each(['given up', 'sent'])(
    'is on the page of the company account; back leads there from a form that was %s',
    async (end) => {
      await open(accountPath(ACCOUNT_A))
      expect(link(tr.invite_form_open)?.getAttribute('href')).toBe(FORM)
      await follow(tr.invite_form_open)
      expect(document.activeElement).toBe(email())
      if (end === 'sent') await send()
      else await cancel()
      await goBack()
      expect(path()).toBe(accountPath(ACCOUNT_A))
      expect(heading()).toBe(account().name)
    },
  )

  it('is an address signing in leads back to', async () => {
    await open(FORM, { 'GET /api/auth/me': fail(401, 'not_authenticated') })
    expect(new URLSearchParams(window.location.search).get('next')).toBe(FORM)
  })
})
