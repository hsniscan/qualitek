import { act } from 'react'
import type { AccountPeople } from '../api/account-people-client.ts'
import type { ProjectPeople, ProjectRole } from '../api/project-people-client.ts'
import type { Locale } from '../messages.ts'
import { accountPeoplePath, projectPeoplePath } from '../routing/routing.ts'
import {
  ACCOUNT_A,
  PROJECT_1,
  account,
  installedAnswer,
  projectSummary,
  type AccountFixture,
  type ProjectDetailFixture,
} from '../test/fixtures.ts'
import { fakeApi, mountApp, ok, user, type FakeApi, type Handler } from '../test/harness.tsx'
import {
  MEMBER_1,
  PARTY_1,
  member,
  party,
  projectPeople,
  projectRole,
} from '../test/people-fixtures.ts'

// What the tests of both people pages share. All made up (rule 9), roles included.

export const PEOPLE = `GET /api/projects/${PROJECT_1}/people`
export const PROJECT = `GET /api/projects/${PROJECT_1}`
const project = (path: string): string => `POST /api/projects/${PROJECT_1}/${path}`
export const INVITE = project('invitations')
export const REVOKE = project('invitations/revoke')
export const ADD_PARTY = project('parties')
export const CHANGE_PARTY = project('parties/update')
export const CHANGE_MEMBER = project('members/update')
export const DEACTIVATE = project('members/deactivate')
export const JOIN = project('members/join')

export const ACCOUNT_PEOPLE = `GET /api/accounts/${ACCOUNT_A}/people`
const ofAccount = (path: string): string => `POST /api/accounts/${ACCOUNT_A}/${path}`
export const ADD_OWNER = ofAccount('owners/add')
export const REMOVE_OWNER = ofAccount('owners/remove')
export const REMOVE_PERSON = ofAccount('people/remove')

export const PARTY_SUB = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2'
export const PARTY_CLIENT = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd3'
export const MEMBER_2 = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2'
export const PERSON_2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2'
export const LINK = 'http://localhost:4700/invite#uydurma'

const role = (key: string, tr: string, overrides: Partial<ProjectRole>): ProjectRole =>
  projectRole({ key, label: { tr, en: `${tr} (en)` }, seesAll: false, ...overrides })

/** One role of every sort the page treats differently. */
export const LEAD = role('lead', 'Şef', { restricted: true, admin: true, seesAll: true })
export const CHECKER = role('checker', 'Denetçi', {})
export const CREW = role('crew', 'Ekip başı', { partyKind: 'subcontractor', needsParty: true })
export const READER = role('reader', 'Okur', { partyKind: 'any', seesAll: true })
/** Of another side, yet it sees everybody's records: it needs a party all the same (karar 45). */
export const INSPECTOR = role('inspector', 'Gözlemci', {
  partyKind: 'client',
  needsParty: true,
  seesAll: true,
})
export const ROLES = [LEAD, CHECKER, CREW, READER, INSPECTOR]

export const mainParty = party()
export const subParty = party({ id: PARTY_SUB, name: 'Deneme Taşeron', kind: 'subcontractor' })
export const clientParty = party({ id: PARTY_CLIENT, name: 'Deneme İşveren', kind: 'client' })

export const owner = member({
  id: MEMBER_1,
  userId: user.id,
  displayName: user.displayName,
  email: user.email,
  roleKeys: ['lead'],
  partyId: null,
  isAccountOwner: true,
})
export const second = member({
  id: MEMBER_2,
  userId: PERSON_2,
  displayName: 'İkinci Kişi',
  email: 'ikinci@ornek.test',
  roleKeys: ['checker'],
  partyId: PARTY_1,
})

/** An account owner's project with one other member and two parties. */
export const people = (overrides: Partial<ProjectPeople> = {}): ProjectPeople =>
  projectPeople({
    members: [owner, second],
    invitations: [],
    parties: [mainParty, subParty],
    roles: ROLES,
    ...overrides,
  })

export interface OpenOptions {
  readonly people?: ProjectPeople
  readonly project?: Partial<ProjectDetailFixture>
  readonly routes?: Readonly<Record<string, Handler>>
  readonly locale?: Locale
}

export async function openProjectPeople(options: OpenOptions = {}): Promise<FakeApi> {
  const api = fakeApi({
    'GET /api/auth/me': ok({ user: { ...user, locale: options.locale ?? 'tr' } }),
    [PROJECT]: ok(installedAnswer({}, options.project ?? {})),
    [PEOPLE]: ok(options.people ?? people()),
    ...options.routes,
  })
  await mountApp(api, { path: projectPeoplePath(PROJECT_1) })
  return api
}

export interface OpenAccountOptions {
  readonly people: AccountPeople
  readonly account?: Partial<AccountFixture>
  readonly routes?: Readonly<Record<string, Handler>>
  readonly locale?: Locale
}

export async function openAccountPeople(options: OpenAccountOptions): Promise<FakeApi> {
  const accounts = [account({ projects: [projectSummary()], ...options.account })]
  const api = fakeApi({
    'GET /api/auth/me': ok({ user: { ...user, locale: options.locale ?? 'tr' } }),
    'GET /api/projects': ok({
      canCreateAccount: true,
      closedAccounts: [],
      deletedProjects: [],
      accounts,
    }),
    [ACCOUNT_PEOPLE]: ok(options.people),
    ...options.routes,
  })
  await mountApp(api, { path: accountPeoplePath(ACCOUNT_A) })
  return api
}

export const bodies = (api: FakeApi, key: string): readonly Readonly<Record<string, unknown>>[] =>
  api.calledWith(key).map((call) => call.body as Readonly<Record<string, unknown>>)

/** Every row with this name in it; one person can only be in one place. */
export function row(name: string): HTMLElement {
  const found = [...document.querySelectorAll<HTMLElement>('.person-row')].filter(
    (item) => item.querySelector('.item-row-name')?.textContent === name,
  )
  const [only] = found
  if (only === undefined || found.length > 1) {
    throw new Error(`${String(found.length)} rows for "${name}"`)
  }
  return only
}

export function buttonIn(scope: ParentNode, name: string): HTMLButtonElement {
  const found = [...scope.querySelectorAll('button')].find((b) => b.textContent.trim() === name)
  if (found === undefined) throw new Error(`no button "${name}"`)
  return found
}

export const hasButton = (scope: ParentNode, name: string): boolean =>
  [...scope.querySelectorAll('button')].some((b) => b.textContent.trim() === name)

export const dialog = (): HTMLDialogElement | null => document.querySelector('dialog')
export function openDialog(): HTMLDialogElement {
  const found = dialog()
  if (found === null) throw new Error('no dialog')
  return found
}

export const section = (heading: string): HTMLElement => {
  const found = [...document.querySelectorAll('h2')].find((h2) => h2.textContent === heading)
  const card = found?.closest('section')
  if (card === undefined || card === null) throw new Error(`no section "${heading}"`)
  return card
}

export const roleBox = (key: string): HTMLInputElement => {
  const found = document.querySelector<HTMLInputElement>(`input[data-role="${key}"]`)
  if (found === null) throw new Error(`no role "${key}"`)
  return found
}

/** What was announced; the page has one place for it, the link box another. */
export const said = (): string =>
  document.querySelector(':is(main, .selection-page) > [role="status"]')?.textContent.trim() ?? ''

export const focusedText = (): string => document.activeElement?.textContent.trim() ?? ''

/** Opens what is behind a heading, as a press on it does. */
export function expand(title: string): void {
  const summary = [...document.querySelectorAll('summary')].find((s) => s.textContent === title)
  const details = summary?.parentElement
  if (!(details instanceof HTMLDetailsElement)) throw new Error(`nothing behind "${title}"`)
  act(() => {
    details.open = true
    details.dispatchEvent(new Event('toggle'))
  })
}
