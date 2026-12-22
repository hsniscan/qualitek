import { describe, expect, it } from 'vitest'
import type { ProjectPeople } from '../api/project-people-client.ts'
import { format, messages } from '../messages.ts'
import { PERF } from '../perf.ts'
import { PROJECT_1, installedAnswer, projectDetail } from '../test/fixtures.ts'
import {
  alertText,
  button,
  click,
  describedBy,
  fail,
  focusedAlertText,
  gate,
  heading,
  link,
  networkDown,
  ok,
  setupDom,
  user,
} from '../test/harness.tsx'
import { invitation, member } from '../test/people-fixtures.ts'
import {
  buttonIn,
  DEACTIVATE,
  dialog,
  expand,
  focusedText,
  hasButton,
  INVITE,
  LEAD,
  LINK,
  openDialog,
  openProjectPeople,
  owner,
  people,
  PEOPLE,
  PROJECT,
  ROLES,
  row,
  said,
  second,
  section,
  bodies,
} from './test-support.ts'

// Members of a project: the lists, who may do what, removing someone (decision 0013, §7 and §13).

const tr = messages.tr
const en = messages.en
const getContainer = setupDom()
const text = (): string => getContainer().textContent

const gone = member({
  ...second,
  id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3',
  userId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3',
  displayName: 'Üçüncü Kişi',
  email: 'ucuncu@ornek.test',
  active: false,
})
const created = ok({ invitation: invitation(), link: LINK, replaced: false }, 201)
const inactiveTitle = (n: number): string => format('tr', 'people_inactive_heading', { n })

/** The same project as a manager sees it: what the server closes for them is closed. */
const asManager = (overrides: Partial<ProjectPeople> = {}): ProjectPeople =>
  people({
    level: 'manager',
    members: [
      { ...owner, userId: gone.userId, displayName: 'Hesap Sahibi', canChange: false },
      { ...owner, id: 'm-self', isAccountOwner: false, canChange: false },
      second,
    ],
    roles: ROLES.map((role) => ({ ...role, assignable: role.key !== LEAD.key })),
    ...overrides,
  })

describe('the page', () => {
  it('names the project, and leads back to it', async () => {
    performance.clearMarks(PERF.peopleLoaded)
    await openProjectPeople()

    expect(heading()).toBe(tr.project_people_heading)
    expect(getContainer().querySelector('.people-of')?.textContent).toBe(projectDetail().name)
    expect(link(tr.people_back_to_project)?.getAttribute('href')).toBe(`/projects/${PROJECT_1}`)
    expect(performance.getEntriesByName(PERF.peopleLoaded)).toHaveLength(1)
  })

  it('keeps the heading and the way back while loading', async () => {
    const held = gate()
    await openProjectPeople({ routes: { [PEOPLE]: held.handler } })
    const h1 = getContainer().querySelector('h1')
    expect(heading()).toBe(tr.project_people_heading)
    expect(getContainer().querySelector('[aria-busy="true"]')).not.toBeNull()
    expect(hasButton(getContainer(), tr.invite_form_open)).toBe(false)

    await held.release(ok(people()))
    expect(getContainer().querySelector('h1')).toBe(h1)
    expect(getContainer().querySelector('[aria-busy="true"]')).toBeNull()
  })

  it('says one thing for a missing project and one without access', async () => {
    await openProjectPeople({ routes: { [PEOPLE]: fail(404, 'not_found') } })
    expect(heading()).toBe(tr.project_people_heading)
    expect(document.title).toBe(`${tr.project_people_heading} – ${tr.app_title}`)
    expect(alertText()).toBe(tr.project_not_found)
    expect(link(tr.back_to_projects)?.getAttribute('href')).toBe('/')
  })

  it('tells a member who may not see the people so, without a retry', async () => {
    await openProjectPeople({ routes: { [PEOPLE]: fail(403, 'forbidden') } })
    expect(alertText()).toBe(tr.error_forbidden)
    expect(hasButton(getContainer(), tr.retry)).toBe(false)
    expect(link(tr.people_back_to_project)).toBeDefined()
  })

  it.each([PEOPLE, PROJECT])('offers a retry when %s fails', async (key) => {
    const api = await openProjectPeople({ routes: { [key]: networkDown } })
    expect(alertText()).toBe(tr.error_network_error)

    api.routes.set(PEOPLE, ok(people()))
    api.routes.set(PROJECT, ok(installedAnswer()))
    await click(button(tr.retry))
    expect(row('İkinci Kişi')).toBeTruthy()
  })
})

describe('the list of members', () => {
  it('shows name, email, roles, party, the first day in the project’s zone, and who is who', async () => {
    const late = { ...second, roleKeys: ['reader', 'checker'], activatedAt: '2026-12-11T21:30:00Z' }
    await openProjectPeople({ people: people({ members: [owner, late] }) })

    const mine = row(user.displayName)
    expect(mine.textContent).toContain(tr.people_you)
    expect(mine.textContent).toContain(tr.account_role_owner)
    expect(mine.textContent).toContain(tr.people_no_party)
    const other = row('İkinci Kişi').textContent
    expect(other).toContain('ikinci@ornek.test')
    expect(other).toContain('Denetçi, Okur')
    expect(other).toContain('Deneme Ana Yüklenici')
    expect(other).toContain('12 Aralık 2026 tarihinden beri üye')
    expect(other).not.toContain(tr.account_role_owner)
    expect(other).not.toContain(tr.people_you)
  })

  it('speaks English to someone who chose it', async () => {
    await openProjectPeople({ locale: 'en', people: people({ members: [owner, second, gone] }) })
    const other = row('İkinci Kişi').textContent
    expect(other).toContain('Denetçi (en)')
    expect(other).toContain('Member since December 3, 2026')
    expect(buttonIn(row('İkinci Kişi'), en.people_deactivate_open)).toBeTruthy()
    for (const key of [
      'people_members_heading',
      'people_invitations_empty',
      'party_list_heading',
      'invite_form_open',
    ] as const) {
      expect(text(), key).toContain(en[key])
    }
    expect(text()).toContain('Inactive members (1)')
  })

  it('keeps those who left behind a heading', async () => {
    await openProjectPeople({ people: people({ members: [owner, second, gone] }) })
    expect(text()).toContain(inactiveTitle(1))
    expect(text()).not.toContain('Üçüncü Kişi')

    expand(inactiveTitle(1))
    const last = row('Üçüncü Kişi')
    expect(last.textContent).not.toContain('tarihinden beri')
    expect(hasButton(last, tr.people_deactivate_open)).toBe(false)
    expect(buttonIn(last, tr.people_reactivate_open)).toBeTruthy()
  })

  it('has words for a project without members, invitations and parties', async () => {
    await openProjectPeople({ people: people({ members: [], parties: [] }) })
    for (const key of [
      'people_members_empty',
      'people_invitations_empty',
      'party_list_empty',
      'party_hint',
      'people_join_hint',
    ] as const) {
      expect(text(), key).toContain(tr[key])
    }
    expect(text()).not.toContain('Pasif üyeler')
    expect(text()).not.toContain('Son 30 günde')
  })

  it('never writes a dash for something missing', async () => {
    await openProjectPeople({ people: people({ invitations: [invitation({ email: null })] }) })
    expect(getContainer().querySelector('main')?.textContent).not.toMatch(/[—–]/)
  })
})

describe('what the server closes', () => {
  it('closes both buttons of a member a manager may not change, with the reason', async () => {
    const api = await openProjectPeople({ people: asManager() })
    for (const name of ['Hesap Sahibi', user.displayName]) {
      const item = row(name)
      expect(item.textContent).toContain(tr.people_change_owner_only)
      for (const label of [tr.people_change_open, tr.people_deactivate_open]) {
        const closed = buttonIn(item, label)
        expect(closed.getAttribute('aria-disabled')).toBe('true')
        expect(describedBy(closed)).toBe(`${name} ${user.email} ${tr.people_change_owner_only}`)
        await click(closed)
      }
      expect(item.querySelector('form')).toBeNull()
    }
    expect(dialog()).toBeNull()
    const before = api.calls.length
    expect(api.calledWith(DEACTIVATE)).toHaveLength(0)
    expect(api.calls).toHaveLength(before)

    const open = buttonIn(row('İkinci Kişi'), tr.people_change_open)
    expect(open.hasAttribute('aria-disabled')).toBe(false)
    expect(describedBy(open)).toBe('İkinci Kişi ikinci@ornek.test')
  })

  it('goes by canChange alone, not by what the member looks like', async () => {
    const odd = { ...second, canChange: false }
    const lead = { ...owner, canChange: true }
    await openProjectPeople({ people: asManager({ members: [lead, odd] }) })
    expect(buttonIn(row('İkinci Kişi'), tr.people_change_open).getAttribute('aria-disabled')).toBe(
      'true',
    )
    expect(
      buttonIn(row(user.displayName), tr.people_change_open).hasAttribute('aria-disabled'),
    ).toBe(false)
  })

  // canChange says nothing about it: true for both here, as the server sends it.
  it('marks someone removed from the company account; only an owner can bring them back', async () => {
    const removed = { ...gone, personRemoved: true, canChange: true }
    await openProjectPeople({ people: asManager({ members: [second, removed] }) })
    expand(inactiveTitle(1))
    const item = row('Üçüncü Kişi')
    expect(item.textContent).toContain(tr.people_removed_tag)
    const back = buttonIn(item, tr.people_reactivate_open)
    expect(back.getAttribute('aria-disabled')).toBe('true')
    expect(describedBy(back)).toContain(tr.error_person_removed)
    await click(back)
    expect(item.querySelector('form')).toBeNull()

    await openProjectPeople({
      people: people({ members: [owner, removed] }),
    })
    expand(inactiveTitle(1))
    expect(
      buttonIn(row('Üçüncü Kişi'), tr.people_reactivate_open).hasAttribute('aria-disabled'),
    ).toBe(false)
  })

  it.each([
    [{ status: 'archived' }, 'people_project_archived'],
    [{ setupPending: true }, 'error_setup_pending'],
  ] as const)(
    'closes what lets people in when the project is %o, and says why',
    async (project, key) => {
      await openProjectPeople({
        project,
        people: people({ members: [second, gone], invitations: [invitation()] }),
      })
      expand(inactiveTitle(1))
      const letsIn = [
        button(tr.invite_form_open),
        button(tr.people_join_open),
        button(tr.party_add),
        buttonIn(row('Deneme Taşeron'), tr.party_change_open),
        buttonIn(row('İkinci Kişi'), tr.people_change_open),
        buttonIn(row('Üçüncü Kişi'), tr.people_reactivate_open),
        button(tr.people_invitation_renew),
      ]
      for (const closed of letsIn) {
        expect(closed.getAttribute('aria-disabled'), closed.textContent).toBe('true')
        expect(describedBy(closed), closed.textContent).toContain(tr[key])
        await click(closed)
      }
      expect(getContainer().querySelector('form')).toBeNull()
      // Taking away only narrows access: still possible.
      for (const open of [
        buttonIn(row('İkinci Kişi'), tr.people_deactivate_open),
        button(tr.people_invitation_revoke),
      ]) {
        expect(open.hasAttribute('aria-disabled'), open.textContent).toBe(false)
      }
    },
  )
})

describe('taking someone out of the project', () => {
  const ask = async (name: string): Promise<void> => {
    await click(buttonIn(row(name), tr.people_deactivate_open))
  }
  const confirm = (): Promise<void> => click(buttonIn(openDialog(), tr.people_deactivate_open))

  it('asks first, and gives focus back when it is not wanted', async () => {
    const api = await openProjectPeople()
    const opener = buttonIn(row('İkinci Kişi'), tr.people_deactivate_open)
    opener.focus()
    await ask('İkinci Kişi')
    const question = openDialog()
    expect(question.querySelector('h2')?.textContent).toBe('İkinci Kişi projeden çıkarılsın mı?')
    expect(question.textContent).toContain(tr.people_deactivate_confirm_text)
    expect(question.textContent).not.toContain(tr.people_deactivate_confirm_owner)
    expect(question.textContent).not.toContain(tr.people_last_manager_warning)
    expect(focusedText()).toBe(tr.cancel)

    await click(buttonIn(question, tr.cancel))
    expect(dialog()).toBeNull()
    expect(document.activeElement).toBe(opener)
    expect(api.calledWith(DEACTIVATE)).toHaveLength(0)
  })

  it('takes them out, reads the list again, says so and moves focus to the heading', async () => {
    const held = gate()
    const api = await openProjectPeople({ routes: { [DEACTIVATE]: held.handler } })
    await ask('İkinci Kişi')
    await confirm()
    expect(buttonIn(openDialog(), tr.people_deactivate_pending).getAttribute('aria-disabled')).toBe(
      'true',
    )
    expect(bodies(api, DEACTIVATE)).toEqual([{ memberId: second.id }])

    api.routes.set(PEOPLE, ok(people({ members: [owner, { ...second, active: false }] })))
    await held.release(ok(null))
    expect(dialog()).toBeNull()
    expect(section(tr.people_members_heading).textContent).toContain(inactiveTitle(1))
    expect(focusedText()).toBe(tr.people_members_heading)
    expect(said()).toBe(tr.people_saved)
    expect(alertText()).toBe('')
  })

  it('tells an owner that they go on managing, and that nobody else with that right is left', async () => {
    await openProjectPeople()
    await ask(user.displayName)
    expect(openDialog().textContent).toContain(tr.people_deactivate_confirm_owner)
    expect(openDialog().querySelector('.warning')?.textContent).toBe(tr.people_last_manager_warning)

    const other = { ...second, roleKeys: ['lead'] }
    await openProjectPeople({ people: people({ members: [owner, other] }) })
    await ask(user.displayName)
    expect(openDialog().querySelector('.warning')).toBeNull()
  })

  it.each([
    ['forbidden', 403],
    ['role_not_allowed', 403],
    ['person_not_found', 404],
    ['internal_error', 500],
  ] as const)('shows why it was refused: %s', async (code, status) => {
    await openProjectPeople({ routes: { [DEACTIVATE]: fail(status, code) } })
    await ask('İkinci Kişi')
    await confirm()
    expect(dialog()).toBeNull()
    expect(alertText()).toBe(tr[`error_${code}`])
    expect(focusedAlertText()).toBe(alertText())
    expect(said()).toBe('')
  })

  it.each([
    ['a lost answer', networkDown],
    ['someone who is gone already', fail(404, 'person_not_found')],
  ])('takes %s as done when the list says so', async (_what, answer) => {
    const api = await openProjectPeople({ routes: { [DEACTIVATE]: answer } })
    await ask('İkinci Kişi')
    api.routes.set(PEOPLE, ok(people({ members: [owner] })))
    await confirm()
    expect(alertText()).toBe('')
    expect(said()).toBe(tr.people_saved)
    expect(focusedText()).toBe(tr.people_members_heading)
  })

  it('does not take a definite refusal for done, whatever the list says', async () => {
    const api = await openProjectPeople({ routes: { [DEACTIVATE]: fail(403, 'role_not_allowed') } })
    await ask('İkinci Kişi')
    api.routes.set(PEOPLE, ok(people({ members: [owner, { ...second, active: false }] })))
    await confirm()
    expect(alertText()).toBe(tr.error_role_not_allowed)
    expect(said()).toBe('')
  })

  it('leaves the page when the project is not theirs any more', async () => {
    const api = await openProjectPeople({ routes: { [DEACTIVATE]: fail(404, 'not_found') } })
    await ask('İkinci Kişi')
    api.routes.set(PEOPLE, fail(404, 'not_found'))
    await confirm()
    expect(heading()).toBe(tr.project_people_heading)
    expect(alertText()).toBe(tr.project_not_found)
    expect(text()).not.toContain('İkinci Kişi')
    expect(dialog()).toBeNull()
  })

  it('shows the error instead of an old list when reading after a success fails', async () => {
    const api = await openProjectPeople({ routes: { [DEACTIVATE]: ok(null) } })
    await ask('İkinci Kişi')
    api.routes.set(PEOPLE, networkDown)
    await confirm()
    expect(text()).not.toContain('İkinci Kişi')
    expect(alertText()).toBe(tr.error_network_error)
    expect(button(tr.retry)).toBeTruthy()
  })

  it('sends one request for two quick presses', async () => {
    const held = gate()
    const api = await openProjectPeople({ routes: { [DEACTIVATE]: held.handler } })
    await ask('İkinci Kişi')
    await confirm()
    await click(buttonIn(openDialog(), tr.people_deactivate_pending))
    expect(api.calledWith(DEACTIVATE)).toHaveLength(1)
    await held.release(ok(null))
  })

  it('tells two people of the same name apart, in the row and in the question', async () => {
    const twin = { ...gone, active: true, displayName: second.displayName }
    await openProjectPeople({ people: people({ members: [owner, second, twin] }) })
    const [first, other] = [...getContainer().querySelectorAll('.person-row')]
      .filter((item) => item.textContent.includes(second.displayName))
      .map((item) => buttonIn(item, tr.people_deactivate_open))
    if (first === undefined || other === undefined) throw new Error('not two rows')
    expect(describedBy(first)).not.toBe(describedBy(other))

    await click(other)
    expect(openDialog().querySelector('.question-person')?.textContent).toBe(
      'İkinci Kişi ucuncu@ornek.test',
    )
    await click(buttonIn(openDialog(), tr.cancel))
    await click(first)
    expect(openDialog().querySelector('.question-person')?.textContent).toBe(
      'İkinci Kişi ikinci@ornek.test',
    )
  })

  it('does not let an older reading replace a newer one', async () => {
    const old = gate()
    const api = await openProjectPeople({
      people: people({ invitations: [invitation()] }),
      routes: { [INVITE]: created, [DEACTIVATE]: ok(null) },
    })
    // Reading the list after a new link is slow; the one after removing someone is not.
    api.routes.set(PEOPLE, old.handler)
    await click(button(tr.people_invitation_renew))
    await ask('İkinci Kişi')
    api.routes.set(PEOPLE, ok(people({ members: [owner] })))
    await confirm()
    expect(text()).not.toContain('İkinci Kişi')
    await old.release(ok(people({ invitations: [invitation()] })))
    expect(text()).not.toContain('İkinci Kişi')
    expect(alertText()).toBe('')
  })
})
