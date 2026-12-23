import { describe, expect, it } from 'vitest'
import type { AccountPeople, AccountPerson } from '../api/account-people-client.ts'
import { messages } from '../messages.ts'
import { PROJECT_2, UNKNOWN_ID } from '../test/fixtures.ts'
import {
  alertText,
  choose,
  click,
  describedBy,
  fail,
  focusedAlertText,
  gate,
  networkDown,
  ok,
  select,
  setupDom,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'
import {
  accountPeople,
  accountPerson,
  accountPersonProject as project,
} from '../test/people-fixtures.ts'
import {
  ACCOUNT_PEOPLE,
  ADD_OWNER,
  bodies,
  buttonIn,
  dialog,
  expand,
  focusedText,
  openAccountPeople,
  openDialog,
  PERSON_2,
  REMOVE_OWNER,
  REMOVE_PERSON,
  row,
  said,
  section,
} from './test-support.ts'

// Taking someone out of the whole company account, and handing the account over in two steps
// (decision 0013, §1, §8 and §13).

const tr = messages.tr
const getContainer = setupDom()
const text = (): string => getContainer().textContent

const me = accountPerson({ userId: user.id, displayName: user.displayName, email: user.email })
const worker = accountPerson({
  userId: PERSON_2,
  displayName: 'Saha Kişisi',
  isOwner: false,
  openInvitations: 1,
  projects: [
    project(),
    project({ id: PROJECT_2, name: 'Kuzey Sahası', soleManager: true }),
    project({ id: UNKNOWN_ID, name: 'Eski Saha', active: false, soleManager: true }),
  ],
})
const removed: AccountPerson = {
  ...worker,
  active: false,
  personRemoved: true,
  projects: worker.projects.map((one) => ({ ...one, active: false })),
}
const list = (...people: readonly AccountPerson[]): AccountPeople =>
  accountPeople({ people: [...people] })
const open = (
  people: AccountPeople,
  routes: Readonly<Record<string, Handler>> = {},
): Promise<FakeApi> => openAccountPeople({ people, routes })

describe('taking someone out of the company account', () => {
  const label = tr.account_person_remove_open
  const ask = (name = 'Saha Kişisi'): Promise<void> => click(buttonIn(row(name), label))
  const confirm = (): Promise<void> => click(buttonIn(openDialog(), label))

  it('counts what it closes and names the projects left without a manager', async () => {
    await open(list(me, worker))
    await ask()
    const question = openDialog()
    expect(question.querySelector('h2')?.textContent).toBe(
      'Saha Kişisi firma hesabından çıkarılsın mı?',
    )
    expect(question.textContent).toContain('2 projedeki üyeliği kapanacak.')
    expect(question.textContent).toContain('1 davet geri çekilecek.')
    expect(question.textContent).toContain(tr.account_person_remove_confirm_history)
    expect(question.querySelector('.warning')?.textContent).toBe(
      'Şu projelerde rolleri değiştirebilen üye kalmayacak: Kuzey Sahası. Oradaki rolleri yalnız hesap sahipleri değiştirebilecek.',
    )
    expect(question.textContent).not.toContain(tr.account_person_remove_confirm_self)
  })

  it('leaves out what there is nothing of', async () => {
    const quiet = { ...worker, active: false, openInvitations: 0, projects: removed.projects }
    await open(list(me, quiet))
    expand('Hiçbir projede etkin olmayanlar (1)')
    await ask()
    expect(openDialog().textContent).not.toMatch(/üyeliği kapanacak|davet|\b0\b/)
    expect(openDialog().querySelector('.warning')).toBeNull()
  })

  it('writes no sentence about invitations when there are none', async () => {
    await open(list(me, { ...worker, openInvitations: 0 }))
    await ask()
    expect(openDialog().textContent).toContain('2 projedeki üyeliği kapanacak.')
    expect(openDialog().textContent).not.toMatch(/davet/)
  })

  it('counts in English in one and in many', async () => {
    const one = { ...worker, openInvitations: 3, projects: [project()] }
    await openAccountPeople({ people: list(me, one), locale: 'en' })
    await click(buttonIn(row('Saha Kişisi'), messages.en.account_person_remove_open))
    expect(openDialog().textContent).toContain('Their membership in 1 project will end.')
    expect(openDialog().textContent).toContain('3 invitations made to them or by them')
  })

  it('does it, says on the page what was closed, and moves focus to the heading', async () => {
    const held = gate()
    const api = await open(list(me, worker), { [REMOVE_PERSON]: held.handler })
    await ask()
    await confirm()
    expect(buttonIn(openDialog(), tr.account_person_remove_pending)).toBeTruthy()
    api.routes.set(ACCOUNT_PEOPLE, ok(list(me, removed)))
    await held.release(ok({ projects: 2, invitations: 1 }))

    expect(bodies(api, REMOVE_PERSON)).toEqual([{ userId: PERSON_2 }])
    expect(said()).toBe('Kişi çıkarıldı. Kapanan üyelik: 2. Geri çekilen davet: 1.')
    expect(getContainer().querySelector('.selection-page > [role="status"]')?.className).toBe(
      'people-said',
    )
    expect(focusedText()).toBe(tr.account_people_members_heading)
    expect(text()).toContain('Hiçbir projede etkin olmayanlar (1)')
  })

  it('does not count what it does not know after a lost answer', async () => {
    const api = await open(list(me, worker), { [REMOVE_PERSON]: networkDown })
    await ask()
    api.routes.set(ACCOUNT_PEOPLE, ok(list(me, removed)))
    await confirm()
    expect(alertText()).toBe('')
    expect(said()).toBe(tr.people_saved)
  })

  it.each([
    ['last_owner', 409],
    ['service_busy', 503],
  ] as const)('says why it was refused: %s', async (code, status) => {
    await open(list(me, worker), { [REMOVE_PERSON]: fail(status, code) })
    await ask()
    await confirm()
    expect(dialog()).toBeNull()
    expect(alertText()).toBe(tr[`error_${code}`])
    expect(focusedAlertText()).toBe(alertText())
  })

  it('leaves the page when someone else has taken the ownership meanwhile', async () => {
    const api = await open(list(me, worker), { [REMOVE_PERSON]: fail(403, 'forbidden') })
    await ask()
    api.routes.set(ACCOUNT_PEOPLE, fail(403, 'forbidden'))
    await confirm()
    expect(getContainer().querySelector('h1')?.textContent).toBe(tr.account_people_heading)
    expect(alertText()).toBe(tr.account_people_not_found)
    expect(text()).not.toContain('Saha Kişisi')
  })
})

describe('handing the company account over', () => {
  const card = (): HTMLElement => section(tr.account_owner_transfer_heading)
  const person = (): HTMLSelectElement => select(tr.account_owner_transfer_step_add)
  const add = (): Promise<void> => click(buttonIn(card(), tr.account_owner_add_open))

  it('goes in two steps, and there is an owner at every moment', async () => {
    const api = await open(list(me, worker), { [ADD_OWNER]: ok(null), [REMOVE_OWNER]: ok(null) })
    expect(card().textContent).toContain(tr.account_owner_transfer_hint)
    choose(person(), PERSON_2)
    await add()
    expect(openDialog().textContent).toContain(tr.account_owner_add_confirm_text)
    api.routes.set(ACCOUNT_PEOPLE, ok(list(me, { ...worker, isOwner: true })))
    await click(buttonIn(openDialog(), tr.account_owner_add_open))

    // The second step is open now, has the focus, and says who the new owner is.
    const second = buttonIn(card(), tr.account_owner_remove_open)
    expect(document.activeElement).toBe(second)
    expect(second.hasAttribute('aria-disabled')).toBe(false)
    expect(card().textContent).toContain(`${tr.account_people_owners_heading}: Saha Kişisi`)

    await click(second)
    expect(openDialog().querySelector('h2')?.textContent).toContain(user.displayName)
    await click(buttonIn(openDialog(), tr.account_owner_remove_open))
    expect(bodies(api, ADD_OWNER)).toEqual([{ userId: PERSON_2 }])
    expect(bodies(api, REMOVE_OWNER)).toEqual([{ userId: user.id }])
    expect(window.location.pathname).toBe('/')
  })

  it('offers only people who are active in a project', async () => {
    await open(list(me, worker, { ...worker, userId: 'x', displayName: 'Pasif', active: false }))
    expect([...person().options].map((option) => option.textContent)).toEqual([
      tr.account_owner_transfer_choose,
      'Saha Kişisi (birinci@ornek.test)',
    ])
  })

  it('asks for a person before anything else', async () => {
    await open(list(me, worker))
    await add()
    expect(dialog()).toBeNull()
    expect(document.activeElement).toBe(person())
    expect(describedBy(person())).toBe(tr.account_owner_transfer_choose)
    choose(person(), PERSON_2)
    expect(person().getAttribute('aria-invalid')).toBe('false')
  })
})
