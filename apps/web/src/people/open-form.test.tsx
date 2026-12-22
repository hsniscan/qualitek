import { describe, expect, it } from 'vitest'
import { messages } from '../messages.ts'
import {
  alertText,
  button,
  choose,
  click,
  fail,
  form,
  gate,
  input,
  ok,
  select,
  setupDom,
  submit,
  type,
} from '../test/harness.tsx'
import { invitation, PARTY_1 } from '../test/people-fixtures.ts'
import {
  buttonIn,
  CHANGE_MEMBER,
  DEACTIVATE,
  expand,
  INVITE,
  LINK,
  openDialog,
  openProjectPeople,
  owner,
  people,
  PEOPLE,
  REVOKE,
  roleBox,
  row,
  said,
  second,
} from './test-support.ts'

// A form that is open keeps what was typed while something else on the page is finished.

const tr = messages.tr
const getContainer = setupDom()
const NAME = 'İkinci Kişi'
const waiting = invitation()
const list = people({ invitations: [waiting] })
const renewed = ok({ invitation: waiting, link: LINK, replaced: true }, 201)
const email = (): HTMLInputElement => input(tr.email_label)

async function startInvitation(): Promise<void> {
  await click(button(tr.invite_form_open))
  type(email(), 'yarim@ornek.test')
  choose(select(tr.party_label), PARTY_1)
  await click(roleBox('checker'))
}
function expectInvitationKept(): void {
  expect(email().value).toBe('yarim@ornek.test')
  expect(select(tr.party_label).value).toBe(PARTY_1)
  expect(roleBox('checker').checked).toBe(true)
}

describe('an open form', () => {
  it('stays while someone is taken out of the project', async () => {
    const api = await openProjectPeople({ people: list, routes: { [DEACTIVATE]: ok(null) } })
    await startInvitation()
    api.routes.set(PEOPLE, ok({ ...list, members: [owner] }))
    await click(buttonIn(row(NAME), tr.people_deactivate_open))
    await click(buttonIn(openDialog(), tr.people_deactivate_open))
    expect(getContainer().textContent).not.toContain(NAME)
    expect(said()).toBe(tr.people_saved)
    expectInvitationKept()
  })

  it('stays while an invitation is taken back', async () => {
    const api = await openProjectPeople({ people: list, routes: { [REVOKE]: ok(null) } })
    await click(buttonIn(row(NAME), tr.people_change_open))
    await click(roleBox('reader'))
    api.routes.set(PEOPLE, ok({ ...list, invitations: [] }))
    await click(button(tr.people_invitation_revoke))
    await click(buttonIn(openDialog(), tr.people_invitation_revoke))
    expect(said()).toBe(tr.people_saved)
    expect(row(NAME).querySelector('form')).not.toBeNull()
    expect(roleBox('reader').checked).toBe(true)
  })

  it('stays, with the cursor in it, while a new link arrives', async () => {
    const held = gate()
    await openProjectPeople({ people: list, routes: { [INVITE]: held.handler } })
    await click(button(tr.people_invitation_renew))
    await startInvitation()
    email().focus()
    await held.release(renewed)
    expect(getContainer().querySelector<HTMLInputElement>('.invite-link input')?.value).toBe(LINK)
    expectInvitationKept()
    expect(document.activeElement).toBe(email())
  })

  it('is not closed by the answer to the one before it', async () => {
    const held = gate()
    await openProjectPeople({ people: list, routes: { [CHANGE_MEMBER]: held.handler } })
    await click(buttonIn(row(NAME), tr.people_change_open))
    await submit(form())
    await startInvitation()
    await held.release(ok({ member: second }))
    expect(said()).toBe(tr.people_saved)
    expectInvitationKept()
  })

  it('leaves an error of the one before it to the page', async () => {
    const held = gate()
    await openProjectPeople({ people: list, routes: { [CHANGE_MEMBER]: held.handler } })
    await click(buttonIn(row(NAME), tr.people_change_open))
    await submit(form())
    await startInvitation()
    email().focus()
    await held.release(fail(500, 'internal_error'))
    // An alert is read out by itself; the cursor stays where the person is typing.
    expect(alertText()).toBe(tr.error_internal_error)
    expect(document.activeElement).toBe(email())
    expectInvitationKept()
  })

  it('does not close a question about someone else when it is answered', async () => {
    const held = gate()
    await openProjectPeople({ people: list, routes: { [CHANGE_MEMBER]: held.handler } })
    await click(buttonIn(row(NAME), tr.people_change_open))
    await submit(form())
    await click(buttonIn(row(owner.displayName), tr.people_deactivate_open))
    await held.release(ok({ member: second }))
    expect(openDialog().textContent).toContain(owner.email)
  })
})

describe('an open form whose person is not in that list any more', () => {
  const LOST = `${NAME} adlı kişinin durumu siz bakarken değişti; açık form kapandı. Listeyi denetleyin.`
  const gone = { ...second, active: false }
  const revoke = async (): Promise<void> => {
    await click(button(tr.people_invitation_revoke))
    await click(buttonIn(openDialog(), tr.people_invitation_revoke))
  }

  it('goes, and the page says whose it was; it does not turn into another form', async () => {
    const api = await openProjectPeople({ people: list, routes: { [REVOKE]: ok(null) } })
    await click(buttonIn(row(NAME), tr.people_change_open))
    api.routes.set(PEOPLE, ok({ ...list, members: [owner, gone] }))
    await revoke()
    expect(said()).toBe(tr.people_saved)
    expect(alertText()).toBe(LOST)
    expand('Pasif üyeler (1)')
    expect(row(NAME).querySelector('form')).toBeNull()

    // The next thing someone does ends the message.
    await click(buttonIn(row(NAME), tr.people_reactivate_open))
    expect(alertText()).toBe('')
    expect(row(NAME).querySelector('form')).not.toBeNull()
  })

  it('goes the other way too: the form of someone who has come back', async () => {
    const before = { ...list, members: [owner, gone] }
    const api = await openProjectPeople({ people: before, routes: { [REVOKE]: ok(null) } })
    expand('Pasif üyeler (1)')
    await click(buttonIn(row(NAME), tr.people_reactivate_open))
    api.routes.set(PEOPLE, ok(list))
    await revoke()
    expect(alertText()).toBe(LOST)
    expect(row(NAME).querySelector('form')).toBeNull()
    await click(buttonIn(row(NAME), tr.people_deactivate_open))
    expect(alertText()).toBe('')
  })

  it('is said after a new link too, whose list arrives on its own', async () => {
    const held = gate()
    const api = await openProjectPeople({ people: list, routes: { [INVITE]: held.handler } })
    await click(button(tr.people_invitation_renew))
    await click(buttonIn(row(NAME), tr.people_change_open))
    select(tr.party_label).focus()
    const reading = gate()
    api.routes.set(PEOPLE, reading.handler)
    await held.release(renewed)
    // The link is here and leaves the cursor in the form; the list comes later.
    expect(document.activeElement).toBe(select(tr.party_label))
    await reading.release(ok({ ...list, members: [owner, gone] }))
    expect(alertText()).toBe(LOST)
    // The cursor was in the form that is gone.
    expect(document.activeElement?.textContent).toBe(LOST)

    // Asking for another link is the next thing someone does.
    const next = gate()
    api.routes.set(INVITE, next.handler)
    await click(button(tr.people_invitation_renew))
    expect(alertText()).toBe('')
    await next.release(renewed)
  })

  it('is not said about the form that did it', async () => {
    const before = { ...list, members: [owner, gone] }
    const api = await openProjectPeople({
      people: before,
      routes: { [CHANGE_MEMBER]: ok({ member: second }) },
    })
    expand('Pasif üyeler (1)')
    await click(buttonIn(row(NAME), tr.people_reactivate_open))
    api.routes.set(PEOPLE, ok(list))
    await submit(form())
    expect(alertText()).toBe('')
    expect(said()).toBe(tr.people_saved)
  })
})
