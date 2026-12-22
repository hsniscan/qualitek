import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { messages } from '../messages.ts'
import {
  alertText,
  button,
  choose,
  click,
  describedBy,
  fail,
  focusedAlertText,
  form,
  gate,
  input,
  networkDown,
  ok,
  select,
  setupDom,
  submit,
  type,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'
import { PARTY_1, invitation } from '../test/people-fixtures.ts'
import {
  bodies,
  buttonIn,
  focusedText,
  hasButton,
  INVITE,
  LINK,
  openProjectPeople,
  PARTY_SUB,
  people,
  PEOPLE,
  roleBox,
  ROLES,
  said,
  section,
  subParty,
} from './test-support.ts'

// Inviting someone: the form, its refusals and the id it sends (decision 0013, §2, §3 and §13).

const tr = messages.tr
const getContainer = setupDom()
const text = (): string => getContainer().textContent
const EMAIL = 'yeni@ornek.test'

const created = (overrides: object = {}): Handler =>
  ok({ invitation: invitation({ email: EMAIL }), link: LINK, replaced: false, ...overrides }, 201)

const openForm = async (
  routes: Readonly<Record<string, Handler>> = {},
  list = people(),
): Promise<FakeApi> => {
  const api = await openProjectPeople({ people: list, routes: { [INVITE]: created(), ...routes } })
  await click(button(tr.invite_form_open))
  return api
}

const party = (): HTMLSelectElement => select(tr.party_label)

async function fill(partyId: string = PARTY_1, ...roles: readonly string[]): Promise<void> {
  type(input(tr.email_label), EMAIL)
  choose(party(), partyId)
  for (const key of roles.length === 0 ? ['checker'] : roles) await click(roleBox(key))
}

const linkField = (): HTMLInputElement | null =>
  getContainer().querySelector<HTMLInputElement>('.invite-link input')

describe('the invitation form', () => {
  it('opens on the email and gives focus back when it is closed', async () => {
    await openForm()
    expect(document.activeElement).toBe(input(tr.email_label))
    expect(hasButton(getContainer(), tr.invite_form_open)).toBe(false)

    await click(buttonIn(section(tr.invite_form_heading), tr.cancel))
    expect(form()).toBeNull()
    expect(focusedText()).toBe(tr.invite_form_open)
  })

  it('sends email, party and roles, then shows the link and says so', async () => {
    const api = await openForm()
    type(input(tr.email_label), `  ${EMAIL} `)
    choose(party(), PARTY_1)
    await click(roleBox('checker'))
    await click(roleBox('reader'))
    await submit(form())

    const [body] = bodies(api, INVITE)
    const roleKeys = ['checker', 'reader']
    expect(body).toEqual({ id: body?.id, email: EMAIL, roleKeys, partyId: PARTY_1 })
    expect(body?.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(form()).toBeNull()
    expect(linkField()?.value).toBe(LINK)
    expect(focusedText()).toBe(tr.invite_link_label)
    expect(said()).toBe(tr.invite_link_created)
    expect(getContainer().querySelector('#invite-link-heading + *')?.textContent).toBe(EMAIL)
    expect(api.calledWith(PEOPLE)).toHaveLength(2)
  })

  it('asks for the party first; only then are there roles', async () => {
    await openForm()
    expect(text()).toContain(tr.role_needs_party_first)
    expect(getContainer().querySelector('[data-role]')).toBeNull()

    choose(party(), PARTY_SUB)
    expect(text()).not.toContain(tr.role_needs_party_first)
    const shown = [...getContainer().querySelectorAll('.package-options')].map((list) =>
      [...list.querySelectorAll<HTMLElement>('[data-role]')].map((box) => box.dataset.role),
    )
    // Those for a subcontractor, then the others behind a heading.
    expect(shown).toEqual([
      ['crew', 'reader'],
      ['lead', 'checker', 'inspector'],
    ])
    expect(text()).toContain('Bu tarafın türüne verilemeyen roller (3)')
    expect(getContainer().querySelector<HTMLDetailsElement>('.other-roles')?.open).toBe(false)
    expect(party().options[2]?.textContent).toBe('Deneme Taşeron (Taşeron)')
  })

  it('keeps its own words without a party in the project: one is added right there', async () => {
    await openForm({}, people({ parties: [] }))
    expect(text()).toContain(tr.role_needs_party_first)
    expect(text()).not.toContain(tr.role_no_party_yet)
    expect(hasButton(form() ?? document, tr.party_add)).toBe(true)
  })

  it('opens the list of the others when no role goes with the party', async () => {
    const roles = ROLES.filter((role) => role.key === 'crew')
    await openForm({}, people({ roles }))
    await fill(PARTY_1, 'crew')
    expect(getContainer().querySelector<HTMLDetailsElement>('.other-roles')?.open).toBe(true)
    await submit(form())
    expect(document.activeElement).toBe(roleBox('crew'))
  })

  it('keeps a role that cannot be given in the list, closed, with the reason', async () => {
    const roles = ROLES.map((role) => ({ ...role, assignable: role.key !== 'lead' }))
    await openForm({}, people({ level: 'manager', roles }))
    choose(party(), PARTY_1)
    for (const [key, reason] of [
      ['lead', tr.role_blocked_restricted],
      ['crew', tr.role_blocked_party_kind],
    ] as const) {
      expect(roleBox(key).getAttribute('aria-disabled'), key).toBe('true')
      expect(describedBy(roleBox(key)), key).toContain(reason)
      await click(roleBox(key))
      expect(roleBox(key).checked, key).toBe(false)
    }
    expect(describedBy(roleBox('reader'))).toBe(tr.role_sees_all)
    expect(roleBox('checker').hasAttribute('aria-describedby')).toBe(false)
  })

  it('drops a chosen role that does not go with a new party', async () => {
    const api = await openForm()
    await fill(PARTY_1, 'checker', 'reader')
    choose(party(), PARTY_SUB)
    expect(roleBox('checker').checked).toBe(false)
    expect(roleBox('reader').checked).toBe(true)
    await click(input(tr.role_sees_all_confirm))
    await submit(form())
    expect(bodies(api, INVITE)[0]?.roleKeys).toEqual(['reader'])
  })

  it('marks what is missing and moves focus to the first of it', async () => {
    const api = await openForm()
    await submit(form())
    expect(describedBy(input(tr.email_label))).toBe(tr.invite_form_email_required)
    expect(describedBy(party())).toBe(tr.field_party_id_required)
    expect(document.activeElement).toBe(input(tr.email_label))

    type(input(tr.email_label), 'adres-degil')
    await submit(form())
    expect(describedBy(input(tr.email_label))).toBe(tr.field_email_invalid)

    type(input(tr.email_label), EMAIL)
    await submit(form())
    expect(document.activeElement).toBe(party())

    choose(party(), PARTY_1)
    expect(party().getAttribute('aria-invalid')).toBe('false')
    await submit(form())
    expect(describedBy(roleBox('lead'))).toContain(tr.field_role_keys_required)
    expect(document.activeElement).toBe(roleBox('lead'))
    expect(api.calledWith(INVITE)).toHaveLength(0)
  })

  it.each([
    ['email', 'invalid', () => input(tr.email_label), tr.field_email_invalid],
    ['partyId', 'party_mismatch', party, tr.field_party_id_party_mismatch],
    ['partyId', 'party_unknown', party, tr.field_party_id_party_unknown],
    ['roleKeys', 'role_unknown', () => roleBox('lead'), tr.field_role_keys_role_unknown],
  ] as const)('shows what the server says about %s (%s) there', async (field, rule, at, words) => {
    await openForm({ [INVITE]: fail(400, 'validation_failed', { fields: [{ field, rule }] }) })
    await fill()
    await submit(form())
    expect(describedBy(at())).toContain(words)
    expect(document.activeElement).toBe(at())
  })

  it.each([
    ['already_member', 409, tr.error_already_member],
    ['person_removed', 403, tr.error_person_removed],
    ['role_not_allowed', 403, tr.error_role_not_allowed],
    ['forbidden', 403, tr.error_forbidden],
    ['limit_reached', 409, tr.invite_form_limit_reached],
    ['setup_pending', 409, tr.error_setup_pending],
    ['project_archived', 409, tr.people_project_archived],
    ['conflict', 409, tr.install_conflict],
    ['internal_error', 500, tr.error_internal_error],
  ] as const)('says why it was refused: %s', async (code, status, words) => {
    const api = await openForm({ [INVITE]: fail(status, code) })
    await fill()
    await submit(form())
    expect(alertText()).toBe(words)
    expect(focusedAlertText()).toBe(words)
    expect(input(tr.email_label).value).toBe(EMAIL)
    expect(roleBox('checker').checked).toBe(true)
    // The list may be out of date: it is read again.
    expect(api.calledWith(PEOPLE)).toHaveLength(2)
  })

  it('sends one request for two quick presses', async () => {
    const held = gate()
    const api = await openForm({ [INVITE]: held.handler })
    await fill()
    act(() => {
      form()?.requestSubmit()
      form()?.requestSubmit()
    })
    expect(button(tr.invite_form_pending).getAttribute('aria-disabled')).toBe('true')
    await held.release(created())
    expect(bodies(api, INVITE)).toHaveLength(1)
  })
})

describe('a role that sees the records of all parties', () => {
  const box = (): HTMLInputElement => input(tr.role_sees_all_confirm)

  it('needs a tick when the party is a subcontractor', async () => {
    const api = await openForm()
    await fill(PARTY_SUB, 'reader')
    await submit(form())
    expect(document.activeElement).toBe(box())
    expect(describedBy(box())).toBe(tr.role_sees_all_confirm_required)
    expect(api.calledWith(INVITE)).toHaveLength(0)

    await click(box())
    expect(box().getAttribute('aria-invalid')).toBe('false')
    await submit(form())
    expect(bodies(api, INVITE)[0]?.roleKeys).toEqual(['reader'])
  })

  it('needs none for the main contractor, nor for a role that sees only its own', async () => {
    await openForm()
    await fill(PARTY_1, 'reader')
    expect(text()).toContain(tr.role_sees_all)
    expect(text()).not.toContain(tr.role_sees_all_confirm)
    choose(party(), PARTY_SUB)
    await click(roleBox('reader'))
    await click(roleBox('crew'))
    expect(text()).not.toContain(tr.role_sees_all_confirm)
  })

  it('asks again when the role was taken out and chosen once more', async () => {
    const api = await openForm()
    await fill(PARTY_SUB, 'reader')
    await click(box())
    await click(roleBox('reader'))
    await click(roleBox('reader'))
    expect(box().checked).toBe(false)
    await submit(form())
    expect(api.calledWith(INVITE)).toHaveLength(0)
  })

  it('does not take a tick over to another party', async () => {
    const other = { ...subParty, id: 'third', name: 'Deneme Muayene', kind: 'third_party' as const }
    await openForm({}, people({ parties: [subParty, other] }))
    await fill(PARTY_SUB, 'reader')
    await click(box())
    choose(party(), 'third')
    expect(box().checked).toBe(false)
  })
})

describe('the id of an invitation', () => {
  const idsOf = (api: FakeApi): readonly unknown[] => bodies(api, INVITE).map((body) => body.id)

  it('stays the same when the same form is sent again', async () => {
    const api = await openForm({ [INVITE]: networkDown })
    await fill()
    await submit(form())
    expect(alertText()).toBe(tr.error_network_error)
    await submit(form())
    const [first, again] = bodies(api, INVITE)
    expect(again).toEqual(first)
  })

  it.each([
    [
      'email',
      () => {
        type(input(tr.email_label), 'baska@ornek.test')
      },
    ],
    ['roles', () => click(roleBox('reader'))],
    [
      'party, there and back',
      async () => {
        choose(party(), PARTY_SUB)
        choose(party(), PARTY_1)
        await click(roleBox('checker'))
      },
    ],
  ] as const)('is a new one once this changes: %s', async (_what, change) => {
    const api = await openForm({ [INVITE]: networkDown })
    await fill()
    await submit(form())
    await change()
    await submit(form())
    const [first, second] = idsOf(api)
    expect(second).toMatch(/^[0-9a-f-]{36}$/)
    expect(second).not.toBe(first)
  })

  it('is a new one after a conflict: the old one can never work', async () => {
    const api = await openForm({ [INVITE]: fail(409, 'conflict') })
    await fill()
    await submit(form())
    await submit(form())
    expect(new Set(idsOf(api)).size).toBe(2)
  })
})

describe('an invitation whose link was lost', () => {
  const landed = (api: FakeApi, state: 'open' | 'revoked'): void => {
    api.routes.set(PEOPLE, () => {
      const id = String(bodies(api, INVITE)[0]?.id)
      return ok(people({ invitations: [invitation({ id, email: EMAIL, state })] }))(undefined)
    })
  }

  it('is found in the list after a lost answer; a new link can be made for it', async () => {
    const api = await openForm({ [INVITE]: networkDown })
    await fill()
    landed(api, 'open')
    await submit(form())
    expect(alertText()).toBe('')
    expect(text()).toContain(tr.invite_link_missing)
    expect(linkField()).toBeNull()

    api.routes.set(INVITE, created())
    await click(
      buttonIn(
        getContainer().querySelector('#invite-link-heading')?.closest('section') ?? document,
        tr.people_invitation_renew,
      ),
    )
    expect(linkField()?.value).toBe(LINK)
    const [first, second] = bodies(api, INVITE)
    expect(second?.email).toBe(EMAIL)
    expect(second?.id).not.toBe(first?.id)
  })

  it('says so when the server knows the request but cannot show the link again', async () => {
    await openForm({ [INVITE]: created({ link: null }) })
    await fill()
    await submit(form())
    expect(text()).toContain(tr.invite_link_missing)
  })

  it('is not taken for one that was withdrawn in the meantime', async () => {
    const api = await openForm({ [INVITE]: networkDown })
    await fill()
    landed(api, 'revoked')
    await submit(form())
    expect(alertText()).toBe(tr.error_network_error)
  })
})
