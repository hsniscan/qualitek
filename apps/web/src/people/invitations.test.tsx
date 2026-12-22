import { afterEach, describe, expect, it, vi } from 'vitest'
import { messages } from '../messages.ts'
import { projectPeoplePath } from '../routing/routing.ts'
import { PROJECT_1 } from '../test/fixtures.ts'
import {
  alertText,
  button,
  click,
  describedBy,
  fail,
  focusedAlertText,
  gate,
  networkDown,
  ok,
  setupDom,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'
import { INVITATION_1, INVITE_TOKEN, PARTY_1, invitation } from '../test/people-fixtures.ts'
import {
  bodies,
  buttonIn,
  dialog,
  expand,
  focusedText,
  hasButton,
  INVITE,
  openDialog,
  openProjectPeople,
  people,
  PEOPLE,
  REVOKE,
  row,
  said,
  section,
} from './test-support.ts'

// Open invitations: a new link, taking one back; and the box that shows a link once.

const tr = messages.tr
const getContainer = setupDom()
const text = (): string => getContainer().textContent
const LINK = `http://localhost:4700/invite#${INVITE_TOKEN}`
const EMAIL = 'davetli@ornek.test'

const DAY = 24 * 60 * 60 * 1000
const inDays = (days: number): string => new Date(Date.now() + days * DAY).toISOString()
const waiting = invitation({ expiresAt: inDays(4.5) })
const renewed = (overrides: object = {}): Handler =>
  ok({ invitation: waiting, link: LINK, replaced: true, ...overrides }, 201)

const open = (
  routes: Readonly<Record<string, Handler>> = {},
  ...invitations: readonly (typeof waiting)[]
): Promise<FakeApi> =>
  openProjectPeople({
    people: people({ invitations: invitations.length === 0 ? [waiting] : [...invitations] }),
    routes: { [INVITE]: renewed(), [REVOKE]: ok(null), ...routes },
  })
const renew = (): Promise<void> => click(button(tr.people_invitation_renew))

const clipboard = (writeText: ((text: string) => Promise<void>) | undefined): void => {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: writeText === undefined ? undefined : { writeText },
  })
}

afterEach(() => {
  Reflect.deleteProperty(navigator, 'clipboard')
  vi.restoreAllMocks()
})

const linkField = (): HTMLInputElement => {
  const field = getContainer().querySelector<HTMLInputElement>('.invite-link input')
  if (field === null) throw new Error('no link on screen')
  return field
}
const copyStatus = (): string =>
  getContainer().querySelector('.invite-copied[role="status"]')?.textContent ?? ''

describe('the list of invitations', () => {
  it('shows address, role, party and the days left', async () => {
    const last = invitation({ id: 'last', email: 'son@ornek.test', expiresAt: inDays(0.2) })
    await open({}, { ...waiting, roleKeys: ['crew'] }, last)
    const item = row(EMAIL).textContent
    expect(item).toContain('5 gün kaldı')
    expect(item).toContain('Ekip başı')
    expect(item).toContain('Deneme Ana Yüklenici')
    expect(row('son@ornek.test').textContent).toContain('1 gün kaldı')
  })

  it('keeps an expired one among the open ones: it can still be renewed', async () => {
    await open({}, invitation({ state: 'expired', expiresAt: inDays(-3) }))
    const item = row(EMAIL)
    expect(item.textContent).toContain(tr.people_invitation_state_expired)
    expect(item.textContent).not.toContain('gün kaldı')
    expect(buttonIn(item, tr.people_invitation_renew).hasAttribute('aria-disabled')).toBe(false)
  })

  it('keeps closed ones behind a heading, with their state and nothing to press', async () => {
    const closed = { canChange: false } as const
    await open(
      {},
      invitation({ ...closed, id: 'a', email: 'kabul@ornek.test', state: 'accepted' }),
      invitation({ ...closed, id: 'b', email: 'geri@ornek.test', state: 'revoked' }),
    )
    expect(text()).toContain(tr.people_invitations_empty)
    expect(text()).not.toContain('kabul@ornek.test')
    expand('Son 30 günde kapanan davetler (2)')
    expect(row('kabul@ornek.test').textContent).toContain(tr.people_invitation_state_accepted)
    expect(row('geri@ornek.test').textContent).toContain(tr.people_invitation_state_revoked)
    for (const name of ['kabul@ornek.test', 'geri@ornek.test']) {
      expect(row(name).querySelector('button')).toBeNull()
      expect(row(name).textContent).not.toContain(tr.error_role_not_allowed)
    }
  })

  it('closes both buttons where the server says so, with the reason', async () => {
    const api = await open({}, { ...waiting, canChange: false })
    for (const label of [tr.people_invitation_renew, tr.people_invitation_revoke]) {
      const closed = buttonIn(row(EMAIL), label)
      expect(closed.getAttribute('aria-disabled')).toBe('true')
      expect(describedBy(closed)).toBe(`${EMAIL} ${tr.error_role_not_allowed}`)
      await click(closed)
    }
    expect(dialog()).toBeNull()
    expect(api.calledWith(INVITE)).toHaveLength(0)
  })

  it('has nothing to press where the address is hidden', async () => {
    await open({}, invitation({ email: null, state: 'expired', canChange: false }))
    const item = row(tr.people_invitation_email_hidden)
    expect(item.querySelector('button')).toBeNull()
    expect(item.textContent).not.toContain(tr.error_role_not_allowed)
  })
})

describe('a new link', () => {
  it('is a new invitation with the same values and a new id', async () => {
    const api = await open()
    await renew()
    const [body] = bodies(api, INVITE)
    const roleKeys = ['site_lead']
    expect(body).toEqual({ id: body?.id, email: EMAIL, roleKeys, partyId: PARTY_1 })
    expect(body?.id).not.toBe(INVITATION_1)
    expect(linkField().value).toBe(LINK)
    expect(text()).toContain(tr.invite_link_replaced)
    expect(said()).toBe(tr.invite_link_created)
    expect(focusedText()).toBe(tr.invite_link_label)

    await renew()
    expect(bodies(api, INVITE)[1]?.id).not.toBe(body?.id)
  })

  it('repeats the same request after a lost answer, and says what went wrong', async () => {
    const api = await open({ [INVITE]: networkDown })
    await renew()
    expect(alertText()).toBe(tr.error_network_error)
    expect(focusedAlertText()).toBe(alertText())
    await renew()
    const [first, second] = bodies(api, INVITE)
    expect(second).toEqual(first)
  })

  it('takes a new id after a conflict: the old one can never work', async () => {
    const api = await open({ [INVITE]: fail(409, 'conflict') })
    await renew()
    await renew()
    const [first, second] = bodies(api, INVITE)
    expect(second?.id).not.toBe(first?.id)
  })

  const roleGone = { fields: [{ field: 'roleKeys', rule: 'role_unknown' }] }
  it.each([
    [fail(400, 'validation_failed', roleGone), tr.field_role_keys_role_unknown],
    [fail(409, 'limit_reached'), tr.invite_form_limit_reached],
    [fail(409, 'already_member'), tr.error_already_member],
    [fail(409, 'project_archived'), tr.people_project_archived],
    [fail(403, 'role_not_allowed'), tr.error_role_not_allowed],
  ] as const)('says why it was refused (%#)', async (answer, words) => {
    await open({ [INVITE]: answer })
    await renew()
    expect(alertText()).toBe(words)
    expect(getContainer().querySelector('.invite-link')).toBeNull()
  })

  it('shows on its own row that it is being made', async () => {
    const held = gate()
    const other = invitation({ id: 'other', email: 'oteki@ornek.test', expiresAt: inDays(3) })
    const api = await open({ [INVITE]: held.handler }, waiting, other)
    await click(buttonIn(row(EMAIL), tr.people_invitation_renew))
    expect(hasButton(row(EMAIL), tr.invite_form_pending)).toBe(true)
    // Another one can be pressed only once this one has its answer.
    await click(buttonIn(row('oteki@ornek.test'), tr.people_invitation_renew))
    expect(api.calledWith(INVITE)).toHaveLength(1)
    expect(hasButton(row(EMAIL), tr.invite_form_pending)).toBe(true)
    await held.release(renewed())
    expect(hasButton(row(EMAIL), tr.people_invitation_renew)).toBe(true)
  })
})

describe('the box with the link', () => {
  it('warns that it is shown once, and copies the whole link', async () => {
    const copied: string[] = []
    clipboard((value) => {
      copied.push(value)
      return Promise.resolve()
    })
    await open()
    await renew()
    expect(describedBy(linkField())).toBe(tr.invite_link_note)
    expect(linkField().readOnly).toBe(true)
    expect(text()).toContain(tr.invite_link_send_hint)
    expect(copyStatus()).toBe('')

    await click(button(tr.invite_link_copy))
    expect(copied).toEqual([LINK])
    expect(copyStatus()).toBe(tr.invite_link_copied)
  })

  it('does not call another link copied', async () => {
    clipboard(() => Promise.resolve())
    const api = await open()
    await renew()
    await click(button(tr.invite_link_copy))
    api.routes.set(INVITE, renewed({ link: `${LINK}2` }))
    await renew()
    expect(linkField().value).toBe(`${LINK}2`)
    expect(copyStatus()).toBe('')
  })

  it.each(['revoked', 'accepted', 'expired'] as const)(
    'goes when the invitation is %s: the link no longer works',
    async (state) => {
      const api = await open({ [REVOKE]: ok(null) })
      await renew()
      expect(linkField().value).toBe(LINK)
      api.routes.set(PEOPLE, ok(people({ invitations: [{ ...waiting, state }] })))
      await click(button(tr.people_invitation_revoke))
      await click(buttonIn(openDialog(), tr.people_invitation_revoke))
      expect(getContainer().innerHTML).not.toContain(INVITE_TOKEN)
      expect(button(tr.invite_form_open).className).toContain('button-primary')
    },
  )

  it.each([
    ['there is no clipboard', undefined],
    ['the browser refuses', () => Promise.reject(new Error('denied'))],
  ] as const)('selects the link when %s', async (_why, writeText) => {
    clipboard(writeText)
    await open()
    await renew()
    await click(button(tr.invite_link_copy))
    expect(copyStatus()).toBe(tr.invite_link_copy_failed)
    expect(document.activeElement).toBe(linkField())
    expect([linkField().selectionStart, linkField().selectionEnd]).toEqual([0, LINK.length])
  })

  it('says nothing about a replaced link when there was none', async () => {
    await open({ [INVITE]: renewed({ replaced: false }) })
    await renew()
    expect(text()).not.toContain(tr.invite_link_replaced)
  })

  it('goes for good when closed; focus moves to the invite button', async () => {
    await open()
    await renew()
    await click(button(tr.invite_link_close))
    expect(getContainer().innerHTML).not.toContain(INVITE_TOKEN)
    expect(focusedText()).toBe(tr.invite_form_open)
  })

  it('stays while the list cannot be read again', async () => {
    const api = await open()
    api.routes.set(PEOPLE, networkDown)
    await renew()
    expect(linkField().value).toBe(LINK)
  })

  it('is in memory only: not in the address, storage, title, history or a log', async () => {
    const written: unknown[] = []
    for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, level).mockImplementation((...args: readonly unknown[]) => {
        written.push(...args)
      })
    }
    const stored = vi.spyOn(Storage.prototype, 'setItem')
    const moves = [vi.spyOn(history, 'pushState'), vi.spyOn(history, 'replaceState')]
    clipboard(() => Promise.resolve())
    const api = await open()
    await renew()
    await click(button(tr.invite_link_copy))

    expect(stored).not.toHaveBeenCalled()
    expect(JSON.stringify(moves.flatMap((spy) => spy.mock.calls))).not.toContain(INVITE_TOKEN)
    expect(window.location.href).toContain(projectPeoplePath(PROJECT_1))
    expect(window.location.href).not.toContain(INVITE_TOKEN)
    expect(document.title).not.toContain(INVITE_TOKEN)
    expect(JSON.stringify(api.calls)).not.toContain(INVITE_TOKEN)
    expect(written.map(String).join()).not.toContain(INVITE_TOKEN)
    // Browsers keep form data for "back" and after a restart, except where it is turned off.
    expect(linkField().autocomplete).toBe('off')
    expect(linkField().name).toBe('')
  })
})

describe('taking an invitation back', () => {
  const ask = (): Promise<void> => click(button(tr.people_invitation_revoke))
  const confirm = (): Promise<void> => click(buttonIn(openDialog(), tr.people_invitation_revoke))

  it('asks first, names the address, then takes it back', async () => {
    const api = await open()
    await ask()
    expect(openDialog().textContent).toContain(`${EMAIL} adresine yapılan davetin bağlantısı`)
    api.routes.set(PEOPLE, ok(people({ invitations: [{ ...waiting, state: 'revoked' }] })))
    await confirm()
    expect(bodies(api, REVOKE)).toEqual([{ invitationId: INVITATION_1 }])
    expect(dialog()).toBeNull()
    expect(said()).toBe(tr.people_saved)
    expect(focusedText()).toBe(tr.people_invitations_heading)
    expect(section(tr.people_invitations_heading).textContent).toContain(
      tr.people_invitations_empty,
    )
  })

  it('says that an accepted one cannot be taken back, and shows it as accepted', async () => {
    const api = await open({ [REVOKE]: fail(409, 'invitation_closed') })
    await ask()
    api.routes.set(PEOPLE, ok(people({ invitations: [{ ...waiting, state: 'accepted' }] })))
    await confirm()
    expect(alertText()).toBe(tr.error_invitation_closed)
    expect(text()).toContain('Son 30 günde kapanan davetler (1)')
  })

  it('does not call it taken back when it was accepted while the answer was lost', async () => {
    const api = await open({ [REVOKE]: networkDown })
    await ask()
    api.routes.set(PEOPLE, ok(people({ invitations: [{ ...waiting, state: 'accepted' }] })))
    await confirm()
    expect(alertText()).toBe(tr.error_network_error)
    expect(said()).toBe('')
  })

  it('takes a lost answer as done when the list says so, and only then', async () => {
    const api = await open({ [REVOKE]: networkDown })
    await ask()
    await confirm()
    expect(alertText()).toBe(tr.error_network_error)
    api.routes.set(PEOPLE, ok(people({ invitations: [{ ...waiting, state: 'revoked' }] })))
    await ask()
    await confirm()
    expect(alertText()).toBe('')
    expect(said()).toBe(tr.people_saved)
  })
})
