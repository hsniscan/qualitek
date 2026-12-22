import { act } from 'react'
import { describe, expect, it } from 'vitest'
import type { ProjectPeople } from '../api/project-people-client.ts'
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
import { invitation, party } from '../test/people-fixtures.ts'
import {
  ADD_PARTY,
  bodies,
  buttonIn,
  CHANGE_PARTY,
  focusedText,
  INVITE,
  mainParty,
  openProjectPeople,
  owner,
  PARTY_SUB,
  people,
  PEOPLE,
  row,
  said,
  section,
  subParty,
} from './test-support.ts'

// Parties of a project: adding, changing, and adding one from inside the invitation form.

const tr = messages.tr
const getContainer = setupDom()
const NAME = 'Deneme İşveren'

/** Answers with the party as it was sent, and has it in the list from then on. */
const accepting = (api: () => FakeApi, before: ProjectPeople): Handler => {
  return (body) => {
    const { id, name, kind } = body as { id: string; name: string; kind: 'client' }
    const made = party({ id, name, kind })
    api().routes.set(PEOPLE, ok({ ...before, parties: [...before.parties, made] }))
    return ok({ party: made }, 201)(body)
  }
}

const empty = people({ members: [owner], parties: [], invitations: [] })
const fillParty = (name = NAME, kind = 'client'): void => {
  type(input(tr.party_name_label), name)
  choose(select(tr.party_kind_label), kind)
}

describe('adding a party', () => {
  const start = async (answer: Handler, list = people()): Promise<FakeApi> => {
    const api = await openProjectPeople({ people: list, routes: { [ADD_PARTY]: answer } })
    await click(button(tr.party_add))
    return api
  }

  it('sends name and kind, shows the party, says so and gives focus back', async () => {
    let api: FakeApi | null = null
    const list = people()
    const answer = accepting(() => {
      if (api === null) throw new Error('no api yet')
      return api
    }, list)
    api = await start(answer, list)
    expect(document.activeElement).toBe(input(tr.party_name_label))
    fillParty()
    await submit(form())

    const [body] = bodies(api, ADD_PARTY)
    expect(body).toEqual({ id: body?.id, name: NAME, kind: 'client' })
    expect(body?.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(row(NAME).textContent).toContain(tr.party_kind_client)
    expect(form()).toBeNull()
    expect(focusedText()).toBe(tr.party_add)
    expect(said()).toBe(tr.people_saved)
  })

  it.each([
    ['nothing there yet', empty, true],
    ['a party', people({ invitations: [] }), false],
    [
      'an old invitation',
      people({ parties: [], invitations: [invitation({ state: 'revoked' })] }),
      false,
    ],
  ] as const)(
    'warns about the package installation only first: %s',
    async (_what, list, warned) => {
      await start(ok(null), list)
      expect(form()?.textContent.includes(tr.party_first_warning)).toBe(warned)
      const button = buttonIn(form() ?? document, tr.party_add)
      expect(describedBy(button)).toBe(warned ? tr.party_first_warning : '')
    },
  )

  it('needs a name and a kind', async () => {
    const api = await start(ok(null))
    await submit(form())
    expect(describedBy(input(tr.party_name_label))).toBe(tr.field_name_required)
    expect(describedBy(select(tr.party_kind_label))).toBe(tr.field_kind_required)
    expect(document.activeElement).toBe(input(tr.party_name_label))

    fillParty('x'.repeat(121))
    await submit(form())
    expect(describedBy(input(tr.party_name_label))).toBe(tr.field_name_too_long)
    expect(api.calledWith(ADD_PARTY)).toHaveLength(0)
  })

  it('shows a taken name under the name', async () => {
    await start(fail(409, 'party_name_taken'))
    fillParty()
    await submit(form())
    expect(describedBy(input(tr.party_name_label))).toBe(tr.error_party_name_taken)
    expect(document.activeElement).toBe(input(tr.party_name_label))
    expect(alertText()).toBe('')

    type(input(tr.party_name_label), 'Başka ad')
    expect(input(tr.party_name_label).getAttribute('aria-invalid')).toBe('false')
  })

  it.each([
    ['limit_reached', 409, tr.party_limit_reached],
    ['setup_pending', 409, tr.error_setup_pending],
    ['project_archived', 409, tr.people_project_archived],
    ['forbidden', 403, tr.error_forbidden],
    ['conflict', 409, tr.install_conflict],
  ] as const)('says why it was refused: %s', async (code, status, words) => {
    await start(fail(status, code))
    fillParty()
    await submit(form())
    expect(alertText()).toBe(words)
    expect(focusedAlertText()).toBe(words)
    expect(input(tr.party_name_label).value).toBe(NAME)
  })

  it('keeps the id for a repeat, and takes a new one once the name or the kind changes', async () => {
    const api = await start(networkDown)
    fillParty()
    await submit(form())
    await submit(form())
    type(input(tr.party_name_label), 'Başka ad')
    await submit(form())
    choose(select(tr.party_kind_label), 'third_party')
    await submit(form())
    const ids = bodies(api, ADD_PARTY).map((body) => body.id)
    expect(ids[1]).toBe(ids[0])
    expect(new Set(ids).size).toBe(3)
  })

  it('takes a lost answer as done when the party is in the list', async () => {
    const api = await start(networkDown)
    fillParty()
    api.routes.set(PEOPLE, () => {
      const id = String(bodies(api, ADD_PARTY)[0]?.id)
      return ok(people({ parties: [mainParty, party({ id, name: NAME })] }))(undefined)
    })
    await submit(form())
    expect(alertText()).toBe('')
    expect(form()).toBeNull()
    expect(said()).toBe(tr.people_saved)
  })

  it('closes without sending', async () => {
    const api = await start(ok(null))
    await click(buttonIn(form() ?? document, tr.cancel))
    expect(form()).toBeNull()
    expect(focusedText()).toBe(tr.party_add)
    expect(api.calledWith(ADD_PARTY)).toHaveLength(0)
  })
})

describe('changing a party', () => {
  const start = async (answer: Handler): Promise<FakeApi> => {
    const api = await openProjectPeople({ routes: { [CHANGE_PARTY]: answer } })
    await click(buttonIn(row(subParty.name), tr.party_change_open))
    return api
  }

  it('starts from what it is, and sends name and kind', async () => {
    const changed = { ...subParty, name: 'Yeni ad' }
    const api = await start(ok({ party: changed }))
    expect(input(tr.party_name_label).value).toBe(subParty.name)
    expect(select(tr.party_kind_label).value).toBe('subcontractor')
    expect(form()?.textContent).not.toContain(tr.party_first_warning)

    type(input(tr.party_name_label), 'Yeni ad')
    api.routes.set(PEOPLE, ok(people({ parties: [mainParty, changed] })))
    await submit(form())
    expect(bodies(api, CHANGE_PARTY)).toEqual([
      { partyId: PARTY_SUB, name: 'Yeni ad', kind: 'subcontractor' },
    ])
    expect(document.activeElement).toBe(buttonIn(row('Yeni ad'), tr.party_change_open))
  })

  it.each([
    ['party_in_use', 409],
    ['person_not_found', 404],
  ] as const)('says why it was refused: %s', async (code, status) => {
    await start(fail(status, code))
    choose(select(tr.party_kind_label), 'client')
    await submit(form())
    expect(alertText()).toBe(tr[`error_${code}`])
    expect(select(tr.party_kind_label).value).toBe('client')
  })

  it('gives every element an id of its own, also with a form open', async () => {
    await start(ok(null))
    const ids = [...document.querySelectorAll('[id]')].map((element) => element.id)
    expect(ids.length).toBeGreaterThan(10)
    expect(ids).toEqual([...new Set(ids)])
  })

  it('opens one form at a time', async () => {
    await start(ok(null))
    await click(buttonIn(row(mainParty.name), tr.party_change_open))
    expect(getContainer().querySelectorAll('form')).toHaveLength(1)
    expect(input(tr.party_name_label).value).toBe(mainParty.name)
  })
})

describe('adding a party inside the invitation', () => {
  const start = async (answer: Handler, list = empty): Promise<FakeApi> => {
    const api = await openProjectPeople({ people: list, routes: { [ADD_PARTY]: answer } })
    await click(button(tr.invite_form_open))
    type(input(tr.email_label), 'yeni@ornek.test')
    await click(buttonIn(section(tr.invite_form_heading), tr.party_add))
    return api
  }
  const inside = (): HTMLElement => {
    const found = getContainer().querySelector<HTMLElement>('.party-inside')
    if (found === null) throw new Error('the party form is not open')
    return found
  }

  it('chooses the new party and keeps what was typed', async () => {
    let api: FakeApi | null = null
    api = await start(
      accepting(() => {
        if (api === null) throw new Error('no api yet')
        return api
      }, empty),
    )
    expect(document.activeElement).toBe(input(tr.party_name_label))
    expect(inside().textContent).toContain(tr.party_first_warning)
    fillParty()
    await click(buttonIn(inside(), tr.party_add))

    expect(getContainer().querySelector('.party-inside')).toBeNull()
    const chosen = select(tr.party_label)
    expect(chosen.selectedOptions[0]?.textContent).toBe(`${NAME} (${tr.party_kind_client})`)
    expect(document.activeElement).toBe(chosen)
    expect(input(tr.email_label).value).toBe('yeni@ornek.test')
    expect(api.calledWith(INVITE)).toHaveLength(0)
  })

  it('adds the party on Enter, and does not send the invitation', async () => {
    const api = await start(fail(409, 'party_name_taken'))
    fillParty()
    const pressed = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    act(() => {
      input(tr.party_name_label).dispatchEvent(pressed)
    })
    // Prevented: otherwise the browser submits the form around it.
    expect(pressed.defaultPrevented).toBe(true)
    await click(input(tr.email_label))
    expect(api.calledWith(ADD_PARTY)).toHaveLength(1)
    expect(api.calledWith(INVITE)).toHaveLength(0)
    expect(describedBy(input(tr.party_name_label))).toBe(tr.error_party_name_taken)
  })

  it('goes back to its button when it is not wanted', async () => {
    await start(ok(null), people())
    expect(inside().textContent).not.toContain(tr.party_first_warning)
    await click(buttonIn(inside(), tr.cancel))
    expect(document.activeElement).toBe(buttonIn(section(tr.invite_form_heading), tr.party_add))
    expect(input(tr.email_label).value).toBe('yeni@ornek.test')
  })
})
