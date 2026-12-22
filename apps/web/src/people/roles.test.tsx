import { describe, expect, it } from 'vitest'
import type { ProjectPeople } from '../api/project-people-client.ts'
import { messages } from '../messages.ts'
import { UNKNOWN_ID } from '../test/fixtures.ts'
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
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'
import { PARTY_1 } from '../test/people-fixtures.ts'
import {
  bodies,
  buttonIn,
  CHANGE_MEMBER,
  clientParty,
  dialog,
  expand,
  focusedText,
  hasButton,
  JOIN,
  mainParty,
  openDialog,
  openProjectPeople,
  owner,
  PARTY_CLIENT,
  PARTY_SUB,
  people,
  PEOPLE,
  roleBox,
  row,
  said,
  second,
  subParty,
} from './test-support.ts'

// Role and party of a member, coming back to the project, and the owner's own role (decision
// 0013, section 7).

const tr = messages.tr
const getContainer = setupDom()
const text = (): string => getContainer().textContent
const NAME = 'İkinci Kişi'
/** The rows that show for the eye that they were saved. */
const savedRows = (): readonly (string | null | undefined)[] =>
  [...getContainer().querySelectorAll('.person-saved')].map(
    (note) => note.closest('.person-row')?.querySelector('.item-row-name')?.textContent,
  )
const party = (): HTMLSelectElement => select(tr.party_label)

describe('changing role and party', () => {
  const start = async (answer: Handler, name = NAME): Promise<FakeApi> => {
    const api = await openProjectPeople({ routes: { [CHANGE_MEMBER]: answer } })
    await click(buttonIn(row(name), tr.people_change_open))
    return api
  }

  it('starts from what the member has, and gives focus back when it is closed', async () => {
    await start(ok(null))
    expect(party().value).toBe(PARTY_1)
    expect(document.activeElement).toBe(party())
    expect(roleBox('checker').checked).toBe(true)
    expect(roleBox('lead').checked).toBe(false)
    expect(hasButton(row(NAME), tr.people_deactivate_open)).toBe(false)

    await click(buttonIn(row(NAME), tr.cancel))
    expect(form()).toBeNull()
    expect(document.activeElement).toBe(buttonIn(row(NAME), tr.people_change_open))
  })

  it('sends the whole choice, shows the new role and says so', async () => {
    const changed = { ...second, partyId: PARTY_SUB, roleKeys: ['crew'] }
    const api = await start(ok({ member: changed }))
    choose(party(), PARTY_SUB)
    await click(roleBox('crew'))
    api.routes.set(PEOPLE, ok(people({ members: [owner, changed] })))
    await submit(form())

    expect(bodies(api, CHANGE_MEMBER)).toEqual([
      { memberId: second.id, expectActive: true, roleKeys: ['crew'], partyId: PARTY_SUB },
    ])
    expect(row(NAME).textContent).toContain('Ekip başı')
    expect(document.activeElement).toBe(buttonIn(row(NAME), tr.people_change_open))
    expect(said()).toBe(tr.people_saved)
    // For the eye too, beside the button: the change in the list may be a small one.
    expect(savedRows()).toEqual([NAME])
    await click(buttonIn(row(NAME), tr.people_change_open))
    expect(savedRows()).toEqual([])
  })

  it('lets only an account owner be without a party', async () => {
    const api = await start(ok(null))
    expect(party().options[0]?.textContent).toBe(tr.invite_form_party_placeholder)
    choose(party(), '')
    await submit(form())
    expect(describedBy(party())).toBe(tr.field_party_id_required)

    await click(buttonIn(row(user.displayName), tr.people_change_open))
    expect(party().options[0]?.textContent).toBe(tr.people_no_party)
    expect(party().value).toBe('')
    expect(roleBox('crew').getAttribute('aria-disabled')).toBe('true')
    expect(describedBy(roleBox('crew'))).toContain(tr.field_party_id_party_required)
    await click(roleBox('checker'))
    await submit(form())
    expect(bodies(api, CHANGE_MEMBER)).toEqual([
      { memberId: owner.id, expectActive: true, roleKeys: ['lead', 'checker'], partyId: null },
    ])
  })

  it('asks for the tick too when the role sees every party’s records', async () => {
    const api = await start(ok(null))
    choose(party(), PARTY_SUB)
    await click(roleBox('reader'))
    await submit(form())
    expect(document.activeElement).toBe(input(tr.role_sees_all_confirm))
    expect(api.calledWith(CHANGE_MEMBER)).toHaveLength(0)
  })

  it.each([
    ['role_not_allowed', 403],
    ['person_not_found', 404],
    ['person_removed', 403],
    ['internal_error', 500],
  ] as const)('says why it was refused: %s', async (code, status) => {
    await start(fail(status, code))
    await click(roleBox('reader'))
    await submit(form())
    expect(alertText()).toBe(tr[`error_${code}`])
    expect(focusedAlertText()).toBe(alertText())
    expect(roleBox('reader').checked).toBe(true)
  })

  it('shows a mismatch under the party', async () => {
    const fields = [{ field: 'partyId', rule: 'party_mismatch' }]
    await start(fail(400, 'validation_failed', { fields }))
    await submit(form())
    expect(describedBy(party())).toBe(tr.field_party_id_party_mismatch)
    expect(document.activeElement).toBe(party())
  })

  it('takes a lost answer as done only when the member has exactly this choice', async () => {
    const api = await start(networkDown)
    await click(roleBox('reader'))
    await submit(form())
    expect(alertText()).toBe(tr.error_network_error)

    const changed = { ...second, roleKeys: ['reader', 'checker'] }
    api.routes.set(PEOPLE, ok(people({ members: [owner, changed] })))
    await submit(form())
    expect(alertText()).toBe('')
    expect(form()).toBeNull()
  })
})

describe('someone whose place changed while the form was open', () => {
  const REFUSED = fail(409, 'state_changed')
  const gone = { ...second, active: false, personRemoved: true }

  it('is not let in again by saving a role: the list is shown, and why', async () => {
    const api = await openProjectPeople({ routes: { [CHANGE_MEMBER]: REFUSED } })
    await click(buttonIn(row(NAME), tr.people_change_open))
    await click(roleBox('reader'))
    api.routes.set(PEOPLE, ok(people({ members: [owner, gone] })))
    await submit(form())

    expect(bodies(api, CHANGE_MEMBER)[0]?.expectActive).toBe(true)
    expect(form()).toBeNull()
    expect(alertText()).toBe(tr.people_state_changed)
    expect(focusedAlertText()).toBe(alertText())
    expect(said()).toBe('')
    expand('Pasif üyeler (1)')
    expect(row(NAME).querySelector('form')).toBeNull()
    // Opening it now is a new decision, about someone who has left.
    await click(buttonIn(row(NAME), tr.people_reactivate_open))
    expect(alertText()).toBe('')
    await submit(form())
    expect(bodies(api, CHANGE_MEMBER)[1]?.expectActive).toBe(false)
  })

  it('is said on the page to a manager, whose form went with the row', async () => {
    const list = people({ level: 'manager', members: [second] })
    const api = await openProjectPeople({
      people: list,
      routes: { [CHANGE_MEMBER]: fail(403, 'person_removed') },
    })
    await click(buttonIn(row(NAME), tr.people_change_open))
    api.routes.set(PEOPLE, ok({ ...list, members: [gone] }))
    await submit(form())
    expect(form()).toBeNull()
    expect(alertText()).toBe(tr.error_person_removed)
    expect(focusedAlertText()).toBe(alertText())
  })

  it('is saved all the same when they came back with exactly this role', async () => {
    const back = { ...second, active: false }
    const api = await openProjectPeople({
      people: people({ members: [owner, back] }),
      routes: { [CHANGE_MEMBER]: REFUSED },
    })
    expand('Pasif üyeler (1)')
    await click(buttonIn(row(NAME), tr.people_reactivate_open))
    api.routes.set(PEOPLE, ok(people({ members: [owner, second] })))
    await submit(form())
    expect(alertText()).toBe('')
    expect(said()).toBe(tr.people_saved)
    expect(savedRows()).toEqual([NAME])
  })

  it('who came back meanwhile keeps the role the other one gave', async () => {
    const api = await openProjectPeople({
      people: people({ members: [owner, { ...second, active: false }] }),
      routes: { [CHANGE_MEMBER]: REFUSED },
    })
    expand('Pasif üyeler (1)')
    await click(buttonIn(row(NAME), tr.people_reactivate_open))
    api.routes.set(PEOPLE, ok(people({ members: [owner, { ...second, roleKeys: ['reader'] }] })))
    await submit(form())
    expect(form()).toBeNull()
    expect(alertText()).toBe(tr.people_state_changed)
    expect(row(NAME).textContent).toContain('Okur')
  })

  it('closes the form and does not show an old list when it cannot be read again', async () => {
    const api = await openProjectPeople({ routes: { [CHANGE_MEMBER]: REFUSED } })
    await click(buttonIn(row(NAME), tr.people_change_open))
    api.routes.set(PEOPLE, networkDown)
    await submit(form())
    expect(text()).not.toContain(NAME)
    api.routes.set(PEOPLE, ok(people({ members: [owner, gone] })))
    await click(button(tr.retry))
    expect(form()).toBeNull()
    expect(alertText()).toBe(tr.people_state_changed)
  })
})

describe('when nobody would be left to manage the project', () => {
  const start = async (answer: Handler): Promise<FakeApi> => {
    const api = await openProjectPeople({ routes: { [CHANGE_MEMBER]: answer } })
    await click(buttonIn(row(user.displayName), tr.people_change_open))
    await click(roleBox('lead'))
    await click(roleBox('checker'))
    await submit(form())
    return api
  }

  it('asks before sending, and sends nothing when it is not wanted', async () => {
    const api = await start(ok(null))
    expect(openDialog().querySelector('.warning')?.textContent).toBe(tr.people_last_manager_warning)
    expect(openDialog().querySelector('.question-person')?.textContent).toBe(
      `${user.displayName} ${user.email}`,
    )
    await click(buttonIn(openDialog(), tr.cancel))
    expect(dialog()).toBeNull()
    expect(roleBox('checker').checked).toBe(true)
    expect(api.calledWith(CHANGE_MEMBER)).toHaveLength(0)
  })

  it('sends it once it is confirmed, and closes the question before showing an error', async () => {
    const held = gate()
    const api = await start(held.handler)
    await click(buttonIn(openDialog(), tr.people_save))
    expect(buttonIn(openDialog(), tr.people_save_pending)).toBeTruthy()
    await held.release(fail(500, 'internal_error'))
    expect(bodies(api, CHANGE_MEMBER)[0]?.roleKeys).toEqual(['checker'])
    expect(dialog()).toBeNull()
    expect(focusedAlertText()).toBe(tr.error_internal_error)
  })

  it('does not ask when the management role stays', async () => {
    const api = await openProjectPeople({ routes: { [CHANGE_MEMBER]: ok({ member: owner }) } })
    await click(buttonIn(row(user.displayName), tr.people_change_open))
    await click(roleBox('checker'))
    await submit(form())
    expect(dialog()).toBeNull()
    expect(api.calledWith(CHANGE_MEMBER)).toHaveLength(1)
  })
})

describe('making someone a member again', () => {
  const gone = { ...second, active: false, roleKeys: ['old_role', 'checker'] }
  const start = async (answer: Handler, who = gone): Promise<FakeApi> => {
    const api = await openProjectPeople({
      people: people({ members: [owner, who] }),
      routes: { [CHANGE_MEMBER]: answer },
    })
    expand('Pasif üyeler (1)')
    await click(buttonIn(row(NAME), tr.people_reactivate_open))
    return api
  }

  it('starts from the old role and party as far as they are still there', async () => {
    const back = { ...second, active: true }
    const api = await start(ok({ member: back }))
    expect(row(NAME).textContent).toContain(tr.people_reactivate_hint)
    expect(party().value).toBe(PARTY_1)
    expect(roleBox('checker').checked).toBe(true)

    api.routes.set(PEOPLE, ok(people({ members: [owner, back] })))
    await submit(form())
    expect(bodies(api, CHANGE_MEMBER)).toEqual([
      { memberId: second.id, expectActive: false, roleKeys: ['checker'], partyId: PARTY_1 },
    ])
    // The row has moved to the active members, and focus with it.
    expect(document.activeElement).toBe(buttonIn(row(NAME), tr.people_change_open))
    expect(text()).not.toContain('Pasif üyeler')
    expect(said()).toBe(tr.people_saved)
    expect(savedRows()).toEqual([NAME])
  })

  it('starts empty where nothing of it is left', async () => {
    await start(ok(null), { ...gone, partyId: UNKNOWN_ID, roleKeys: ['old_role'] })
    expect(party().value).toBe('')
    expect(text()).toContain(tr.role_needs_party_first)
  })

  it('says when only the account owner can do it', async () => {
    await start(fail(403, 'person_removed'))
    await submit(form())
    expect(alertText()).toBe(tr.error_person_removed)
  })
})

describe('a role from before the rule, without the party it needs', () => {
  const old = { ...owner, roleKeys: ['reader', 'inspector'] }
  const parties = [mainParty, subParty, clientParty]
  const note = (names: string): string => tr.role_held_by_party.replace('{roles}', names)
  const start = async (who = old, over: Partial<ProjectPeople> = {}): Promise<FakeApi> => {
    const api = await openProjectPeople({
      people: people({ members: [who, second], parties, ...over }),
      routes: { [CHANGE_MEMBER]: ok({ member: { ...who, partyId: PARTY_CLIENT } }) },
    })
    await click(buttonIn(row(user.displayName), tr.people_change_open))
    return api
  }

  it('is named in the list and in the form, there with why it is not ticked', async () => {
    await start()
    expect(row(user.displayName).textContent).toContain(
      'Taraf yok. Taraf seçilene kadar yetki vermeyen rol: Gözlemci',
    )
    expect(row(NAME).textContent).not.toContain('yetki vermeyen')
    expect(roleBox('reader').checked).toBe(true)
    expect(roleBox('inspector').checked).toBe(false)
    // Focus is on the party when the form opens, so it is read out with it.
    expect(document.activeElement).toBe(party())
    expect(describedBy(party())).toBe(note('Gözlemci'))
  })

  it('is ticked again once its party is chosen, and goes with the rest', async () => {
    const api = await start()
    // Another party does not bring it back, and what the line says stays true.
    choose(party(), PARTY_1)
    expect(roleBox('inspector').checked).toBe(false)
    expect(text()).toContain(note('Gözlemci'))
    choose(party(), PARTY_CLIENT)
    expect(roleBox('inspector').checked).toBe(true)
    expect(roleBox('reader').checked).toBe(true)
    expect(text()).not.toContain(note('Gözlemci'))
    // Back to none: the same as at the start.
    choose(party(), '')
    expect(roleBox('inspector').checked).toBe(false)
    expect(text()).toContain(note('Gözlemci'))
    choose(party(), PARTY_CLIENT)
    await submit(form())
    expect(bodies(api, CHANGE_MEMBER)).toEqual([
      {
        ...{ memberId: old.id, expectActive: true },
        ...{ roleKeys: ['reader', 'inspector'], partyId: PARTY_CLIENT },
      },
    ])
  })

  it('stays out once it was taken out by hand', async () => {
    await start()
    choose(party(), PARTY_CLIENT)
    await click(roleBox('inspector'))
    choose(party(), PARTY_1)
    expect(text()).not.toContain(note('Gözlemci'))
    choose(party(), PARTY_CLIENT)
    expect(roleBox('inspector').checked).toBe(false)
    expect(roleBox('reader').checked).toBe(true)
  })

  it('alone is not saved without a party', async () => {
    const api = await start({ ...old, roleKeys: ['inspector'] })
    await submit(form())
    expect(text()).toContain(tr.field_role_keys_required)
    expect(api.calledWith(CHANGE_MEMBER)).toHaveLength(0)
  })

  it('of someone who no longer owns the account: said before any role is shown', async () => {
    await start({ ...old, isAccountOwner: false })
    expect(text()).toContain(tr.role_needs_party_first)
    expect(describedBy(party())).toBe(note('Gözlemci'))
    // Sent without one: the reason joins the note, it does not take its place.
    await submit(form())
    expect(describedBy(party())).toContain(note('Gözlemci'))
    expect(describedBy(party())).toContain('Bir taraf seçin.')
    choose(party(), PARTY_CLIENT)
    expect(roleBox('inspector').checked).toBe(true)
  })

  it('and no party in the project: says to add one, not to choose', async () => {
    await start({ ...old, isAccountOwner: false }, { parties: [] })
    expect(text()).toContain(tr.role_no_party_yet)
    expect(text()).not.toContain(tr.role_needs_party_first)
  })

  it('says nothing on a member whose roles go with their party', async () => {
    await start()
    await click(buttonIn(row(NAME), tr.people_change_open))
    choose(party(), PARTY_SUB)
    expect(roleBox('checker').checked).toBe(false)
    expect(text()).not.toContain(note('Denetçi'))
  })
})

describe('a role for the owner', () => {
  const joined = { ...owner, roleKeys: ['checker'] }
  const start = async (answer: Handler): Promise<FakeApi> => {
    const api = await openProjectPeople({
      people: people({ members: [second] }),
      routes: { [JOIN]: answer },
    })
    await click(button(tr.people_join_open))
    return api
  }

  it('is offered only to an account owner without one', async () => {
    await openProjectPeople()
    expect(hasButton(getContainer(), tr.people_join_open)).toBe(false)
    await openProjectPeople({ people: people({ members: [{ ...owner, active: false }] }) })
    expect(hasButton(getContainer(), tr.people_join_open)).toBe(true)
    await openProjectPeople({ people: people({ level: 'manager', members: [second] }) })
    expect(hasButton(getContainer(), tr.people_join_open)).toBe(false)
  })

  it('can be taken without a party, and only for oneself', async () => {
    const api = await start(ok({ member: joined }))
    await submit(form())
    expect(describedBy(roleBox('lead'))).toContain(tr.field_role_keys_required)
    await click(roleBox('checker'))
    api.routes.set(PEOPLE, ok(people({ members: [joined, second] })))
    await submit(form())
    expect(bodies(api, JOIN)).toEqual([{ roleKeys: ['checker'], partyId: null }])
    expect(hasButton(getContainer(), tr.people_join_open)).toBe(false)
    expect(focusedText()).toBe(tr.people_members_heading)
  })

  it.each([
    ['crew', PARTY_SUB],
    ['inspector', PARTY_CLIENT],
  ])('of another side is closed until its party is chosen: %s', async (key, partyId) => {
    const api = await openProjectPeople({
      people: people({ members: [second], parties: [mainParty, subParty, clientParty] }),
      routes: { [JOIN]: ok({ member: { ...owner, roleKeys: [key], partyId } }) },
    })
    await click(button(tr.people_join_open))
    const closed = async (): Promise<void> => {
      expect(party().value).toBe('')
      expect(roleBox(key).getAttribute('aria-disabled')).toBe('true')
      expect(describedBy(roleBox(key))).toContain(tr.field_party_id_party_required)
      await click(roleBox(key))
      expect(roleBox(key).checked).toBe(false)
    }
    await closed()
    await submit(form())
    expect(api.calledWith(JOIN)).toHaveLength(0)

    choose(party(), partyId)
    expect(roleBox(key).getAttribute('aria-disabled')).toBe('false')
    await click(roleBox(key))
    expect(roleBox(key).checked).toBe(true)
    // Without the party the role is gone from the choice again.
    choose(party(), '')
    await closed()
    choose(party(), partyId)
    await click(roleBox(key))
    await submit(form())
    expect(bodies(api, JOIN)).toEqual([{ roleKeys: [key], partyId }])
  })

  it.each([
    ['tr', 'Önce projeye bir taraf ekleyin.'],
    ['en', 'Add a party to the project first.'],
  ] as const)('says to add a party where the project has none (%s)', async (locale, words) => {
    await openProjectPeople({ locale, people: people({ members: [], parties: [] }) })
    await click(button(messages[locale].people_join_open))
    for (const key of ['crew', 'inspector']) {
      expect(roleBox(key).getAttribute('aria-disabled')).toBe('true')
      expect(describedBy(roleBox(key)), key).toContain(words)
      expect(describedBy(roleBox(key)), key).not.toContain(
        messages[locale].field_party_id_party_required,
      )
    }
  })

  it.each([
    ['another window was faster', fail(409, 'already_member')],
    ['the answer was lost', networkDown],
  ])('is done when they are a member already: %s', async (_why, answer) => {
    const api = await start(answer)
    await click(roleBox('checker'))
    api.routes.set(PEOPLE, ok(people({ members: [joined, second] })))
    await submit(form())
    expect(alertText()).toBe('')
    expect(row(user.displayName).textContent).toContain('Denetçi')
    expect(said()).toBe(tr.people_saved)
  })

  it('gives focus back when it is not wanted', async () => {
    await start(ok(null))
    await click(buttonIn(form() ?? document, tr.cancel))
    expect(focusedText()).toBe(tr.people_join_open)
  })
})
