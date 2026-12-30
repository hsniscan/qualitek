import { act } from 'react'
import { describe, expect, it } from 'vitest'
import type {
  AccountPeople,
  AccountPerson,
  AccountPersonProject,
} from '../api/account-people-client.ts'
import { messages } from '../messages.ts'
import {
  navigate,
  projectPath,
  projectPeoplePath,
  projectSettingsPath,
} from '../routing/routing.ts'
import {
  ACCOUNT_A,
  installedAnswer,
  PROJECT_1,
  PROJECT_2,
  projectDetail,
  UNKNOWN_ID,
} from '../test/fixtures.ts'
import {
  alertText,
  button,
  click,
  describedBy,
  fail,
  flush,
  focusedAlertText,
  gate,
  heading,
  link,
  menuProject,
  networkDown,
  ok,
  setupDom,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'
import {
  PERSON_1,
  accountPeople,
  accountPerson,
  accountPersonProject as project,
  party,
} from '../test/people-fixtures.ts'
import {
  ACCOUNT_PEOPLE,
  ADD_OWNER,
  bodies,
  buttonIn,
  dialog,
  expand,
  focusedText,
  hasButton,
  openAccountPeople,
  openDialog,
  PERSON_2,
  REMOVE_OWNER,
  REMOVE_PERSON,
  row,
  said,
  section,
  subParty,
} from './test-support.ts'

// Owners of a company account and everyone in its projects (decision 0013, §1, §8 and §13).

const tr = messages.tr
const en = messages.en
const getContainer = setupDom()
const text = (): string => getContainer().textContent
const HOME = 'GET /api/projects'

const me = accountPerson({
  userId: user.id,
  displayName: user.displayName,
  email: user.email,
  openInvitations: 0,
})
const partner = accountPerson({ displayName: 'Ortak Kişi', openInvitations: 2 })
const worker = accountPerson({
  userId: PERSON_2,
  displayName: 'Saha Kişisi',
  email: 'saha@ornek.test',
  isOwner: false,
  openInvitations: 0,
  projects: [
    project(),
    project({ id: PROJECT_2, name: 'Kuzey Sahası', party: subParty, soleManager: true }),
    project({ id: UNKNOWN_ID, name: 'Eski Saha', active: false, soleManager: false }),
  ],
})
const left: AccountPerson = {
  ...worker,
  userId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3',
  displayName: 'Ayrılan Kişi',
  active: false,
  projects: [project({ active: false })],
}

const list = (...people: readonly AccountPerson[]): AccountPeople =>
  accountPeople({ people: [...people] })

const open = (
  people: AccountPeople,
  routes: Readonly<Record<string, Handler>> = {},
): Promise<FakeApi> => openAccountPeople({ people, routes })

const ask = (name: string, label: string): Promise<void> => click(buttonIn(row(name), label))
const confirm = (label: string): Promise<void> => click(buttonIn(openDialog(), label))

describe('the page', () => {
  it('names the company account and puts everyone in their place', async () => {
    await open(list(me, partner, worker, left))
    expect(heading()).toBe(tr.account_people_heading)
    expect(getContainer().querySelector('.people-of')?.textContent).toBe('Örnek Yapı')
    // One step up, where the person came from (decision 0017, section 9).
    expect(link(tr.account_page_back)?.getAttribute('href')).toBe(`/accounts/${ACCOUNT_A}`)

    const owners = section(tr.account_people_owners_heading)
    expect(owners.contains(row(user.displayName))).toBe(true)
    expect(owners.contains(row('Ortak Kişi'))).toBe(true)
    expect(row(user.displayName).textContent).toContain(tr.people_you)
    expect(section(tr.account_people_members_heading).contains(row('Saha Kişisi'))).toBe(true)
    expect(text()).toContain('Hiçbir projede etkin olmayanlar (1)')
    expect(hasButton(row('Saha Kişisi'), tr.account_owner_remove_open)).toBe(false)
    expect(hasButton(row('Ortak Kişi'), tr.account_owner_add_open)).toBe(false)
  })

  it('shows the projects someone is in, with roles and party, as links to their people', async () => {
    await open(list(me, worker))
    const items = [...row('Saha Kişisi').querySelectorAll('li')].map((item) => item.textContent)
    expect(items).toEqual([
      'Deneme Sahası Saha sorumlusu, Deneme Ana Yüklenici',
      'Kuzey Sahası Saha sorumlusu, Deneme Taşeron',
    ])
    expect(link('Kuzey Sahası')?.getAttribute('href')).toBe(projectPeoplePath(PROJECT_2))
  })

  it('lets those who are in no project be taken out too, unless they are out already', async () => {
    const out = { ...left, userId: 'out', displayName: 'Çıkarılan Kişi', personRemoved: true }
    await open(list(me, left, out))
    expand('Hiçbir projede etkin olmayanlar (2)')
    expect(hasButton(row('Ayrılan Kişi'), tr.account_person_remove_open)).toBe(true)
    expect(hasButton(row('Ayrılan Kişi'), tr.account_owner_add_open)).toBe(false)
    expect(row('Ayrılan Kişi').textContent).toContain('Deneme Sahası')
    expect(row('Çıkarılan Kişi').textContent).toContain(tr.people_removed_tag)
    expect(row('Çıkarılan Kişi').querySelector('button')).toBeNull()
  })

  it('has words for an account with nobody else and nothing done', async () => {
    await open({ people: [{ ...me, projects: [] }], events: [] })
    expect(text()).toContain(tr.account_people_members_empty)
    expect(text()).toContain(tr.account_events_empty)
    expect(text()).toContain(tr.account_owner_add_hint)
  })

  it('tells what was done, by whom and when', async () => {
    const event = { actorName: 'Birinci Kişi', personName: 'İkinci Kişi' }
    const at = '2026-12-05T10:00:00.000Z'
    await open({
      people: [me],
      events: [
        { ...event, id: '1', action: 'person_removed', createdAt: at },
        { ...event, id: '2', action: 'owner_added', createdAt: '2026-11-04T10:00:00.000Z' },
      ],
    })
    const rows = [...section(tr.account_events_heading).querySelectorAll('li')]
    expect(rows.map((item) => item.textContent.trim())).toEqual([
      'Birinci Kişi, şu kişiyi firma hesabından çıkardı: İkinci Kişi  5 Aralık 2026',
      'Birinci Kişi, şu kişiyi hesap sahibi yaptı: İkinci Kişi  4 Kasım 2026',
    ])
  })

  it('speaks English to someone who chose it', async () => {
    await openAccountPeople({ people: list(me, partner, worker, left), locale: 'en' })
    for (const key of [
      'account_people_heading',
      'account_people_owners_heading',
      'account_people_members_heading',
      'account_owner_transfer_heading',
      'account_events_heading',
      'account_person_remove_open',
    ] as const) {
      expect(text(), key).toContain(en[key])
    }
    expect(text()).toContain('Not active in any project (1)')
    expect(row('Saha Kişisi').textContent).toContain('Site lead')
  })

  it.each([
    [404, 'not_found'],
    [403, 'forbidden'],
  ] as const)('is closed to everyone but owners: %d %s', async (status, code) => {
    await open(list(me), { [ACCOUNT_PEOPLE]: fail(status, code) })
    expect(heading()).toBe(tr.account_people_heading)
    expect(document.title).toBe(`${tr.account_people_heading} – ${tr.app_title}`)
    expect(alertText()).toBe(tr.account_people_not_found)
    // The page of the account is as closed to them as this one.
    expect(link(tr.account_page_back)).toBeUndefined()
    expect(link(tr.back_to_projects)?.getAttribute('href')).toBe('/')
  })

  it('offers a retry when it cannot be read', async () => {
    const api = await open(list(me), { [ACCOUNT_PEOPLE]: networkDown })
    expect(alertText()).toBe(tr.error_network_error)
    api.routes.set(ACCOUNT_PEOPLE, ok(list(me)))
    await click(button(tr.retry))
    expect(row(user.displayName)).toBeTruthy()
  })

  it('works without the name of the account', async () => {
    await open(list(me, worker), { [HOME]: networkDown })
    expect(row('Saha Kişisi')).toBeTruthy()
    expect(getContainer().querySelector('.people-of')?.textContent).toBe('')
  })
})

describe('the last owner', () => {
  it('cannot be taken away in any place, and the page says why', async () => {
    const api = await open(list(me, worker))
    const closed = [
      buttonIn(row(user.displayName), tr.account_owner_remove_open),
      buttonIn(row(user.displayName), tr.account_person_remove_open),
      buttonIn(section(tr.account_owner_transfer_heading), tr.account_owner_remove_open),
    ]
    for (const one of closed) {
      expect(one.getAttribute('aria-disabled')).toBe('true')
      expect(describedBy(one)).toContain(tr.error_last_owner)
      await click(one)
    }
    expect(dialog()).toBeNull()
    expect(api.calls.filter(({ key }) => key.startsWith('POST'))).toEqual([])
  })

  it('is no longer the last once there is another', async () => {
    await open(list(me, partner))
    expect(text()).not.toContain(tr.error_last_owner)
    expect(
      buttonIn(row(user.displayName), tr.account_owner_remove_open).hasAttribute('aria-disabled'),
    ).toBe(false)
  })
})

describe('making someone an account owner', () => {
  it('shows who it is, what it means, and warns about someone from another party', async () => {
    await open(list(me, worker))
    await ask('Saha Kişisi', tr.account_owner_add_open)
    const question = openDialog()
    expect(question.querySelector('h2')?.textContent).toBe('Saha Kişisi hesap sahibi yapılsın mı?')
    expect(question.textContent).toContain(
      'E-posta: saha@ornek.test. Taraf: Deneme Ana Yüklenici, Deneme Taşeron.',
    )
    expect(question.textContent).toContain(tr.account_owner_add_confirm_text)
    expect(question.querySelector('.warning')?.textContent).toBe(
      tr.account_owner_add_confirm_outside,
    )
  })

  it('does not warn about the main contractor, and never writes two full stops', async () => {
    const own = party({ name: 'Deneme Yapı Ltd. Şti.' })
    const insider = { ...worker, projects: [project({ party: own })] }
    await open(list(me, insider))
    await ask('Saha Kişisi', tr.account_owner_add_open)
    expect(openDialog().querySelector('.warning')).toBeNull()
    expect(openDialog().textContent).toContain('Taraf: Deneme Yapı Ltd. Şti.Bu kişi')
  })

  it('does it, moves the person to the owners and focus with them', async () => {
    const api = await open(list(me, worker), { [ADD_OWNER]: ok(null) })
    await ask('Saha Kişisi', tr.account_owner_add_open)
    api.routes.set(ACCOUNT_PEOPLE, ok(list(me, { ...worker, isOwner: true })))
    await confirm(tr.account_owner_add_open)
    expect(bodies(api, ADD_OWNER)).toEqual([{ userId: PERSON_2 }])
    expect(section(tr.account_people_owners_heading).contains(row('Saha Kişisi'))).toBe(true)
    expect(document.activeElement).toBe(buttonIn(row('Saha Kişisi'), tr.account_owner_remove_open))
    expect(said()).toBe(tr.people_saved)
  })

  it('says that something has changed when they are not in a project any more', async () => {
    const api = await open(list(me, worker), { [ADD_OWNER]: fail(404, 'person_not_found') })
    await ask('Saha Kişisi', tr.account_owner_add_open)
    api.routes.set(ACCOUNT_PEOPLE, ok(list(me, { ...worker, active: false })))
    await confirm(tr.account_owner_add_open)
    expect(alertText()).toBe(tr.error_person_not_found)
    expect(focusedAlertText()).toBe(alertText())
    expect(text()).toContain('Hiçbir projede etkin olmayanlar (1)')
  })

  it('is closed while the company account is not active; taking away is not', async () => {
    await openAccountPeople({
      people: list(me, partner, worker),
      account: { status: 'suspended', canCreateProject: false },
    })
    const add = buttonIn(row('Saha Kişisi'), tr.account_owner_add_open)
    expect(add.getAttribute('aria-disabled')).toBe('true')
    expect(describedBy(add)).toContain(tr.account_people_blocked)
    const transfer = buttonIn(section(tr.account_owner_transfer_heading), tr.account_owner_add_open)
    expect(transfer.getAttribute('aria-disabled')).toBe('true')
    for (const label of [tr.account_owner_remove_open, tr.account_person_remove_open]) {
      expect(buttonIn(row('Ortak Kişi'), label).hasAttribute('aria-disabled'), label).toBe(false)
    }
  })
})

describe('taking ownership away', () => {
  it.each([tr.account_owner_remove_open, tr.account_person_remove_open])(
    'names the person with the email: %s',
    async (label) => {
      await open(list(me, partner))
      const button = buttonIn(row('Ortak Kişi'), label)
      expect(describedBy(button)).toBe('Ortak Kişi birinci@ornek.test')
      await click(button)
      expect(openDialog().querySelector('.question-person')?.textContent).toBe(
        'Ortak Kişi birinci@ornek.test',
      )
    },
  )

  it('names what stays, and does it', async () => {
    const api = await open(list(me, partner), { [REMOVE_OWNER]: ok(null) })
    await ask('Ortak Kişi', tr.account_owner_remove_open)
    expect(openDialog().textContent).toContain(tr.account_owner_remove_confirm_text)
    expect(openDialog().textContent).toContain('Üyeliği süren projeler: Deneme Sahası.')
    expect(openDialog().textContent).toContain(tr.account_owner_remove_confirm_manager)
    expect(openDialog().textContent).not.toContain(tr.account_owner_remove_confirm_self)

    api.routes.set(ACCOUNT_PEOPLE, ok(list(me, { ...partner, isOwner: false })))
    await confirm(tr.account_owner_remove_open)
    expect(bodies(api, REMOVE_OWNER)).toEqual([{ userId: PERSON_1 }])
    expect(document.activeElement).toBe(buttonIn(row('Ortak Kişi'), tr.account_owner_add_open))
    expect(said()).toBe(tr.people_saved)
  })

  it('says nothing about projects to someone who is in none', async () => {
    await open(list(me, { ...partner, projects: [project({ active: false })] }))
    await ask('Ortak Kişi', tr.account_owner_remove_open)
    expect(openDialog().textContent).not.toContain('Üyeliği süren')
    expect(openDialog().textContent).not.toContain(tr.account_owner_remove_confirm_manager)
  })

  it.each([
    ['it was done before', fail(404, 'person_not_found')],
    ['the answer was lost', networkDown],
  ])('is done when the list says so: %s', async (_why, answer) => {
    const api = await open(list(me, partner), { [REMOVE_OWNER]: answer })
    await ask('Ortak Kişi', tr.account_owner_remove_open)
    api.routes.set(ACCOUNT_PEOPLE, ok(list(me)))
    await confirm(tr.account_owner_remove_open)
    expect(alertText()).toBe('')
    expect(said()).toBe(tr.people_saved)
    expect(focusedText()).toBe(tr.account_people_owners_heading)
  })

  it.each([
    ['last_owner', 409],
    ['person_not_found', 404],
    ['internal_error', 500],
  ] as const)('says why it was refused while they are still an owner: %s', async (code, status) => {
    await open(list(me, partner), { [REMOVE_OWNER]: fail(status, code) })
    await ask('Ortak Kişi', tr.account_owner_remove_open)
    await confirm(tr.account_owner_remove_open)
    expect(dialog()).toBeNull()
    expect(alertText()).toBe(tr[`error_${code}`])
    expect(row('Ortak Kişi')).toBeTruthy()
  })
})

describe('giving up one’s own place', () => {
  const kinds = [
    [tr.account_owner_remove_open, REMOVE_OWNER, tr.account_owner_remove_confirm_self, null],
    [
      tr.account_person_remove_open,
      REMOVE_PERSON,
      tr.account_person_remove_confirm_self,
      { projects: 1, invitations: 0 },
    ],
  ] as const
  const emptyHome = ok({
    canCreateAccount: true,
    closedAccounts: [],
    deletedProjects: [],
    accounts: [],
  })

  it.each(kinds)('%s: warns, then goes home with a fresh list', async (label, key, self, data) => {
    const api = await open(list(me, partner), { [key]: ok(data) })
    await ask(user.displayName, label)
    expect(openDialog().querySelector('.warning')?.textContent).toBe(self)
    api.routes.set(HOME, emptyHome)
    await confirm(label)
    expect(bodies(api, key)).toEqual([{ userId: user.id }])
    expect(window.location.pathname).toBe('/')
    expect(heading()).toBe(tr.welcome_heading)
  })

  it.each(kinds)(
    '%s: does not fetch them home from another page',
    async (label, key, _self, data) => {
      const held = gate()
      const api = await open(list(me, partner), {
        [key]: held.handler,
        [`GET /api/projects/${PROJECT_1}`]: ok(installedAnswer()),
      })
      await ask(user.displayName, label)
      await confirm(label)
      act(() => {
        navigate(projectPath(PROJECT_1))
      })
      await flush()
      const before = api.calledWith(HOME).length
      await held.release(ok(data))
      expect(window.location.pathname).toBe(projectSettingsPath(PROJECT_1))
      expect(menuProject()).toBe(projectDetail().name)

      // The list at home is read again all the same.
      act(() => {
        navigate('/')
      })
      await flush()
      expect(api.calledWith(HOME)).toHaveLength(before + 1)
    },
  )

  const closedToThem = [
    [404, 'not_found'],
    [403, 'forbidden'],
  ] as const

  it.each(closedToThem)('ownership: %d %s is the same as done', async (status, code) => {
    const api = await open(list(me, partner), { [REMOVE_OWNER]: fail(status, code) })
    await ask(user.displayName, tr.account_owner_remove_open)
    api.routes.set(HOME, emptyHome)
    await confirm(tr.account_owner_remove_open)
    expect(window.location.pathname).toBe('/')
    expect(alertText()).toBe('')
  })

  // Another owner may have taken the ownership first: then they are still in their projects.
  it.each(closedToThem)('company account: %d %s is not called done', async (status, code) => {
    const api = await open(list(me, partner), { [REMOVE_PERSON]: fail(status, code) })
    await ask(user.displayName, tr.account_person_remove_open)
    const before = api.calledWith(HOME).length
    await confirm(tr.account_person_remove_open)
    expect(alertText()).toBe(tr.account_people_not_owner_now)
    expect(focusedAlertText()).toBe(alertText())
    expect(heading()).toBe(tr.account_people_heading)
    expect(text()).not.toContain('Ortak Kişi')
    expect(said()).toBe('')
    expect(link(tr.back_to_projects)?.getAttribute('href')).toBe('/')
    expect(api.calledWith(HOME).length).toBe(before + 1)
  })

  it.each(kinds)('%s: a session that ended is not taken for done', async (label, key) => {
    await open(list(me, partner), { [key]: fail(401, 'not_authenticated') })
    await ask(user.displayName, label)
    await confirm(label)
    expect(alertText()).toBe(tr.error_not_authenticated)
    // Signing in leads back here, not home.
    expect(decodeURIComponent(window.location.search)).toContain(`/accounts/${ACCOUNT_A}/people`)
  })

  it.each(kinds)('%s: too many requests leaves the page as it is', async (label, key) => {
    await open(list(me, partner), { [key]: fail(429, 'rate_limited') })
    await ask(user.displayName, label)
    await confirm(label)
    expect(alertText()).toBe(tr.error_rate_limited)
    expect(row('Ortak Kişi')).toBeTruthy()
  })

  it('is done after a lost answer when the page is closed to them', async () => {
    const api = await open(list(me, partner), { [REMOVE_OWNER]: networkDown })
    await ask(user.displayName, tr.account_owner_remove_open)
    api.routes.set(ACCOUNT_PEOPLE, fail(403, 'forbidden'))
    await confirm(tr.account_owner_remove_open)
    expect(window.location.pathname).toBe('/')
    expect(alertText()).toBe('')
  })

  it('stays with the error when it did not go through', async () => {
    await open(list(me, partner), { [REMOVE_OWNER]: fail(409, 'last_owner') })
    await ask(user.displayName, tr.account_owner_remove_open)
    await confirm(tr.account_owner_remove_open)
    expect(heading()).toBe(tr.account_people_heading)
    expect(alertText()).toBe(tr.error_last_owner)
  })
})

describe('a deleted project (decision 0026)', () => {
  const deletedOne = project({ id: PROJECT_2, name: 'Silinen Saha', deleted: true })
  const personIn = (...projects: AccountPersonProject[]): AccountPerson =>
    accountPerson({
      ...{ userId: PERSON_2, displayName: 'Saha Kişisi', isOwner: false, projects },
      active: projects.some(({ deleted }) => !deleted),
    })

  it('is named without a way in, and cannot make its member an owner', async () => {
    await openAccountPeople({ people: list(me, personIn(deletedOne)) })
    expand(tr.account_people_inactive_heading.replace('{n}', '1'))
    const place = row('Saha Kişisi')
    expect(place.textContent).toContain(`Silinen Saha ${tr.project_deleted_tag}`)
    expect(place.querySelector('a')).toBeNull()
    expect(hasButton(place, tr.account_owner_add_open)).toBe(false)
    expect(hasButton(place, tr.account_person_remove_open)).toBe(true)
  })

  it('gives no warning about the party its member worked for there', async () => {
    const own = party({ name: 'Deneme Ana Yüklenici' })
    const both = personIn(
      project({ name: 'Açık Saha', party: own }),
      project({ id: UNKNOWN_ID, name: 'Silinen Saha', party: subParty, deleted: true }),
    )
    await openAccountPeople({ people: list(me, both) })
    await ask('Saha Kişisi', tr.account_owner_add_open)
    expect(openDialog().querySelector('.warning')).toBeNull()
  })

  it('counts among the projects a removal ends', async () => {
    const both = personIn(project({ name: 'Açık Saha' }), deletedOne)
    await openAccountPeople({ people: list(me, both) })
    await click(buttonIn(row('Saha Kişisi'), tr.account_person_remove_open))
    expect(openDialog().textContent).toContain(
      tr.account_person_remove_confirm_projects_other.replace('{n}', '2'),
    )
  })
})
