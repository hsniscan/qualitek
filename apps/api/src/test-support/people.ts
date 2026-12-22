// Rows of the people functions as the database gives them, and an app whose project scope runs on a
// scripted database (decision 0013). Every value is made up (rule 9).
import type { ProjectScope } from '@qualitek/db/query'
import type { Hono } from 'hono'
import type { PeopleStore } from '../people/people-store.ts'
import type { ScopeRunner } from '../projects/project-route.ts'
import {
  call,
  captureLogger,
  scriptedProjectStore,
  scriptedStore,
  someUser,
  testApp,
} from './fakes.ts'
import { scriptedDb, type ScriptedAnswer } from './scripted-db.ts'

export const TOKEN = 'A'.repeat(43)
export const COOKIE = `qk_session=${TOKEN}`
export const USER = someUser({ email: 'sahip@example.test', displayName: 'Deneme Sahip' })
export const OTHER = '0190a000-0000-7000-8000-0000000000e2'
export const ACCOUNT = '0190a000-0000-7000-8000-0000000000a1'
export const PROJECT = '0190a000-0000-7000-8000-0000000000b1'
export const PARTY = '0190a000-0000-7000-8000-0000000000c1'
export const MEMBER = '0190a000-0000-7000-8000-0000000000d1'
export const INVITATION = '0190a000-0000-7000-8000-0000000000f1'
export const EVENT = '0190a000-0000-7000-8000-0000000000f2'
export const INVITED = 'davetli@example.test'
export const AT = new Date('2026-12-22T10:00:00.000Z')
export const LATER = new Date('2026-12-29T10:00:00.000Z')
const LABEL = { tr: 'Örnek rol', en: 'Sample role' }

type Row = Readonly<Record<string, unknown>>

export const partyRowOf = (over: Row = {}): Row => ({
  id: PARTY,
  name: 'Örnek Taşeron',
  kind: 'subcontractor',
  ...over,
})

export const memberRowOf = (over: Row = {}): Row => ({
  member_id: MEMBER,
  user_id: USER.userId,
  display_name: USER.displayName,
  email: USER.email,
  role_keys: ['sample_role'],
  party_id: PARTY,
  active: true,
  is_account_owner: true,
  person_removed: false,
  activated_at: AT,
  can_change: true,
  ...over,
})

export const invitationRowOf = (over: Row = {}): Row => ({
  invitation_id: INVITATION,
  email: INVITED,
  role_keys: ['sample_role'],
  party_id: PARTY,
  state: 'open',
  created_at: AT,
  expires_at: LATER,
  can_change: true,
  ...over,
})

export const roleRowOf = (over: Row = {}): Row => ({
  role_key: 'sample_role',
  label: LABEL,
  party_kind: 'any',
  needs_party: false,
  sees_all: true,
  restricted: false,
  assignable: true,
  ...over,
})

export const personRowOf = (over: Row = {}): Row => ({
  user_id: USER.userId,
  display_name: USER.displayName,
  email: USER.email,
  is_owner: true,
  active: true,
  person_removed: false,
  open_invitations: 2,
  projects: [
    {
      id: PROJECT,
      name: 'Proje Bir',
      active: true,
      party: partyRowOf(),
      roles: [{ key: 'sample_role', label: LABEL }],
      sole_manager: true,
    },
  ],
  ...over,
})

export const eventRowOf = (over: Row = {}): Row => ({
  event_id: EVENT,
  action: 'owner_added',
  created_at: AT,
  user_name: 'Deneme Kişi',
  actor_name: USER.displayName,
  ...over,
})

export const previewRowOf = (over: Row = {}): Row => ({
  outcome: 'open',
  account_name: 'Örnek Firma',
  project_name: 'Proje Bir',
  role_labels: [LABEL],
  party_name: 'Örnek Taşeron',
  masked_email: 'd•••@e•••',
  expires_at: LATER,
  timezone: 'Europe/Istanbul',
  retry_after_seconds: 0,
  ...over,
})

/** What reads the page's lists; every function of decision 0013 §9 that returns rows. */
export const LISTS: readonly ScriptedAnswer[] = [
  { when: /app_project_people_level/, rows: [{ level: 'owner' }] },
  { when: /app_project_roles/, rows: [roleRowOf()] },
  { when: /app_project_members/, rows: [memberRowOf()] },
  { when: /app_project_invitations/, rows: [invitationRowOf()] },
  { when: /^select id, name, kind from party/, rows: [partyRowOf()] },
]

export interface PeopleFixture {
  readonly app: Hono
  /** Statements inside the scope, in order. */
  readonly statements: readonly string[]
  /** The parameters of the same statements. */
  readonly parameters: readonly (readonly unknown[])[]
  readonly modes: readonly string[]
  readonly rollbacks: () => number
  readonly log: () => string
  readonly lines: () => readonly Readonly<Record<string, unknown>>[]
}

export interface FixtureOptions {
  /** Asked before LISTS. */
  readonly answers?: readonly ScriptedAnswer[]
  readonly people?: Partial<PeopleStore>
  readonly signedIn?: boolean
  /** The work is done, then the commit fails. */
  readonly commitFails?: boolean
  readonly role?: 'owner' | 'project_manager' | 'member' | null
}

/** The API with a session (unless told otherwise) and one project, on a scripted database. */
export function peopleFixture(options: FixtureOptions = {}): PeopleFixture {
  const { tx, statements, parameters } = scriptedDb([...(options.answers ?? []), ...LISTS])
  const role = options.role === undefined ? 'owner' : options.role
  const scope: ProjectScope = {
    userId: USER.userId,
    accountId: ACCOUNT,
    projectId: PROJECT,
    accountRole: role,
    isMember: true,
    roleKeys: [],
    partyId: null,
    projectStatus: 'active',
    hasDefinition: true,
  }
  const modes: string[] = []
  let rollbacks = 0
  const runScope: ScopeRunner = async (request, fn) => {
    modes.push(request.mode)
    try {
      const value = await fn(tx, scope)
      if (options.commitFails === true) throw new Error('commit failed')
      return { value }
    } catch (error) {
      rollbacks += 1
      throw error
    }
  }
  const log = captureLogger()
  const app = testApp({
    store: scriptedStore({
      sessionUser: () => Promise.resolve(options.signedIn === false ? null : USER),
    }),
    logger: log.logger,
    people: options.people ?? {},
    projects: {
      runScope,
      store: scriptedProjectStore({
        myAccounts: () =>
          Promise.resolve([{ id: ACCOUNT, name: 'Örnek Firma', status: 'active', role }]),
      }),
    },
  })
  return {
    app,
    statements,
    parameters,
    modes,
    rollbacks: () => rollbacks,
    log: log.text,
    lines: () => log.lines.map((line) => JSON.parse(line) as Record<string, unknown>),
  }
}

/** One write route inside the project, a body it accepts and the function it calls. */
export interface WriteRoute {
  readonly path: string
  readonly body: Readonly<Record<string, unknown>>
  readonly fn: string
}

const roles = { roleKeys: ['sample_role'], partyId: PARTY }

export const WRITES = {
  addParty: {
    path: '/parties',
    body: { id: PARTY, name: 'Örnek Taşeron', kind: 'subcontractor' },
    fn: 'app_party_add',
  },
  updateParty: {
    path: '/parties/update',
    body: { partyId: PARTY, name: 'Örnek Taşeron', kind: 'subcontractor' },
    fn: 'app_party_update',
  },
  invite: {
    path: '/invitations',
    body: { id: INVITATION, email: INVITED, ...roles },
    fn: 'app_invitation_create',
  },
  revoke: {
    path: '/invitations/revoke',
    body: { invitationId: INVITATION },
    fn: 'app_invitation_revoke',
  },
  updateMember: {
    path: '/members/update',
    body: { memberId: MEMBER, ...roles, expectActive: true },
    fn: 'app_project_member_set',
  },
  deactivate: {
    path: '/members/deactivate',
    body: { memberId: MEMBER },
    fn: 'app_project_member_deactivate',
  },
  join: { path: '/members/join', body: roles, fn: 'app_project_join' },
} as const satisfies Readonly<Record<string, WriteRoute>>

export const inProject = (path: string): string => `/api/projects/${PROJECT}${path}`

/** Sends a write with its good body, or with other values in some of its fields. */
export const send = (f: PeopleFixture, route: WriteRoute, over: Row = {}): Promise<Response> =>
  call(f.app, inProject(route.path), { body: { ...route.body, ...over }, cookie: COOKIE })

/** The function's one row saying `outcome`. */
export const answering = (fn: string, outcome: string, over: Row = {}): ScriptedAnswer => ({
  when: new RegExp(`public\\.${fn}\\(`),
  rows: [{ outcome, replaced: outcome === 'created' ? false : null, ...over }],
})
