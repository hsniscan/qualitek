import { describe, expect, it } from 'vitest'
import { ACCOUNT_A, PROJECT_1 } from '../test/fixtures.ts'
import { fakeApi, ok, type FakeApi, type Handler } from '../test/harness.tsx'
import {
  INVITATION_1,
  MEMBER_1,
  PARTY_1,
  PERSON_1,
  accountPeople,
  accountPerson,
  accountPersonProject,
  invitation,
  member,
  party,
  projectPeople,
  projectRole,
} from '../test/people-fixtures.ts'
import { createApiClient } from './api-client.ts'
import type { ApiResult } from './contract.ts'
import type { ProjectPeople } from './project-people-client.ts'
import { createPeopleClient, type PeopleClient } from './people-client.ts'

const clientFor = (
  routes: Readonly<Record<string, Handler>>,
): { api: FakeApi; client: PeopleClient } => {
  const api = fakeApi(routes)
  return { api, client: createPeopleClient(createApiClient({ fetchFn: api.fetchFn })) }
}

const PROJECT = `/api/projects/${PROJECT_1}`
const ACCOUNT = `/api/accounts/${ACCOUNT_A}`
/** The same answer from a server that forgot one key. */
const without = (answer: object, key: string): never =>
  Object.fromEntries(Object.entries(answer).filter(([name]) => name !== key)) as never

const codeOf = (result: ApiResult<unknown>): string | null => (result.ok ? null : result.error.code)

interface Post {
  readonly path: string
  readonly body: unknown
  readonly answer: unknown
  readonly data: unknown
  readonly send: (client: PeopleClient) => Promise<ApiResult<unknown>>
}

const LINK = 'http://localhost:4700/invite#uydurma'
const role = { roleKeys: ['site_lead'], partyId: PARTY_1 } as const
const newParty = { id: PARTY_1, name: 'Deneme Taşeron', kind: 'subcontractor' } as const
const changedParty = { partyId: PARTY_1, name: 'Yeni ad', kind: 'client' } as const
const newInvitation = { id: INVITATION_1, email: 'davetli@ornek.test', ...role } as const
const created = { invitation: invitation(), link: LINK, replaced: true } as const

const POSTS: readonly Post[] = [
  {
    path: `${PROJECT}/parties`,
    body: newParty,
    answer: { party: party() },
    data: party(),
    send: (client) => client.addParty(PROJECT_1, newParty),
  },
  {
    path: `${PROJECT}/parties/update`,
    body: changedParty,
    answer: { party: party() },
    data: party(),
    send: (client) => client.updateParty(PROJECT_1, changedParty),
  },
  {
    path: `${PROJECT}/invitations`,
    body: newInvitation,
    answer: created,
    data: created,
    send: (client) => client.invite(PROJECT_1, newInvitation),
  },
  {
    path: `${PROJECT}/invitations/revoke`,
    body: { invitationId: INVITATION_1 },
    answer: null,
    data: null,
    send: (client) => client.revokeInvitation(PROJECT_1, INVITATION_1),
  },
  {
    path: `${PROJECT}/members/update`,
    body: { memberId: MEMBER_1, expectActive: true, ...role },
    answer: { member: member() },
    data: member(),
    send: (client) =>
      client.updateMember(PROJECT_1, { memberId: MEMBER_1, expectActive: true, ...role }),
  },
  {
    path: `${PROJECT}/members/deactivate`,
    body: { memberId: MEMBER_1 },
    answer: null,
    data: null,
    send: (client) => client.deactivateMember(PROJECT_1, MEMBER_1),
  },
  {
    path: `${PROJECT}/members/join`,
    body: { roleKeys: ['site_lead'], partyId: null },
    answer: { member: member() },
    data: member(),
    send: (client) => client.joinProject(PROJECT_1, { roleKeys: ['site_lead'], partyId: null }),
  },
  {
    path: `${ACCOUNT}/owners/add`,
    body: { userId: PERSON_1 },
    answer: null,
    data: null,
    send: (client) => client.addOwner(ACCOUNT_A, PERSON_1),
  },
  {
    path: `${ACCOUNT}/owners/remove`,
    body: { userId: PERSON_1 },
    answer: null,
    data: null,
    send: (client) => client.removeOwner(ACCOUNT_A, PERSON_1),
  },
  {
    path: `${ACCOUNT}/people/remove`,
    body: { userId: PERSON_1 },
    answer: { projects: 3, invitations: 1 },
    data: { projects: 3, invitations: 1 },
    send: (client) => client.removePerson(ACCOUNT_A, PERSON_1),
  },
]

describe('people client', () => {
  it.each(POSTS)('POST $path sends its body and reads the answer', async (post) => {
    const key = `POST ${post.path}`
    const { api, client } = clientFor({ [key]: ok(post.answer) })

    expect(await post.send(client)).toEqual({ ok: true, data: post.data })
    expect(api.calledWith(key).map((call) => call.body)).toEqual([post.body])
  })

  it('reads the people of a project', async () => {
    const answer = projectPeople()
    const { client } = clientFor({ [`GET ${PROJECT}/people`]: ok(answer) })
    expect(await client.projectPeople(PROJECT_1)).toEqual({ ok: true, data: answer })
  })

  it('reads the people of a company account', async () => {
    const answer = accountPeople()
    const { client } = clientFor({ [`GET ${ACCOUNT}/people`]: ok(answer) })
    expect(await client.accountPeople(ACCOUNT_A)).toEqual({ ok: true, data: answer })
  })

  it('accepts an owner without a party and an invitation whose email is hidden', async () => {
    const answer = projectPeople({
      members: [member({ partyId: null, isAccountOwner: true })],
      invitations: [invitation({ email: null, state: 'expired' })],
    })
    const { client } = clientFor({ [`GET ${PROJECT}/people`]: ok(answer) })
    expect(await client.projectPeople(PROJECT_1)).toEqual({ ok: true, data: answer })
  })

  it('reads a repeated invitation that no longer has its link', async () => {
    const answer = { invitation: invitation(), link: null, replaced: false }
    const { client } = clientFor({ [`POST ${PROJECT}/invitations`]: ok(answer) })
    expect(await client.invite(PROJECT_1, newInvitation)).toEqual({ ok: true, data: answer })
  })

  it.each([
    ['an unknown level', projectPeople({ level: 'boss' as 'owner' })],
    ['an unknown party kind', projectPeople({ parties: [party({ kind: 'any' as 'client' })] })],
    [
      'an unknown invitation state',
      projectPeople({ invitations: [invitation({ state: 'lost' as 'open' })] }),
    ],
    [
      'a role that does not say whether it sees every party',
      projectPeople({ roles: [{ ...projectRole(), seesAll: undefined as never }] }),
    ],
    ['no members', { ...projectPeople(), members: undefined }],
  ])('turns %s into unknown_error', async (_name, answer) => {
    const { client } = clientFor({ [`GET ${PROJECT}/people`]: ok(answer) })
    expect(codeOf(await client.projectPeople(PROJECT_1))).toBe('unknown_error')
  })

  // A missing answer must not read as "allowed" or "nothing to warn about".
  it.each<readonly [string, ProjectPeople]>([
    ...['needsParty', 'seesAll', 'restricted', 'assignable'].map(
      (key) => [`role ${key}`, projectPeople({ roles: [without(projectRole(), key)] })] as const,
    ),
    ...['partyId', 'active', 'isAccountOwner', 'personRemoved', 'canChange'].map(
      (key) => [`member ${key}`, projectPeople({ members: [without(member(), key)] })] as const,
    ),
    ...['email', 'partyId', 'state', 'canChange'].map(
      (key) =>
        [
          `invitation ${key}`,
          projectPeople({ invitations: [without(invitation(), key)] }),
        ] as const,
    ),
    ['invitation party', projectPeople({ invitations: [invitation({ partyId: null as never })] })],
  ])('refuses the people of a project without %s', async (_name, answer) => {
    const { client } = clientFor({ [`GET ${PROJECT}/people`]: ok(answer) })
    expect(codeOf(await client.projectPeople(PROJECT_1))).toBe('unknown_error')
  })

  it.each([
    ...['isOwner', 'active', 'personRemoved', 'openInvitations'].map(
      (key) => [key, without(accountPerson(), key)] as const,
    ),
    ...['active', 'party', 'soleManager'].map(
      (key) =>
        [
          `project ${key}`,
          accountPerson({ projects: [without(accountPersonProject(), key)] }),
        ] as const,
    ),
  ])('refuses the people of a company account without %s', async (_name, person) => {
    const answer = accountPeople({ people: [person] })
    const { client } = clientFor({ [`GET ${ACCOUNT}/people`]: ok(answer) })
    expect(codeOf(await client.accountPeople(ACCOUNT_A))).toBe('unknown_error')
  })

  it.each(['link', 'replaced'])('refuses a created invitation without %s', async (key) => {
    const { client } = clientFor({ [`POST ${PROJECT}/invitations`]: ok(without(created, key)) })
    expect(codeOf(await client.invite(PROJECT_1, newInvitation))).toBe('unknown_error')
  })

  it('reads an account owner who has no party in the project they set up', async () => {
    const person = accountPerson({ projects: [accountPersonProject({ party: null })] })
    const answer = accountPeople({ people: [person] })
    const { client } = clientFor({ [`GET ${ACCOUNT}/people`]: ok(answer) })
    expect(await client.accountPeople(ACCOUNT_A)).toEqual({ ok: true, data: answer })
  })

  it('turns an unknown account event into unknown_error', async () => {
    const [event] = accountPeople().events
    const answer = { people: [accountPerson()], events: [{ ...event, action: 'renamed' }] }
    const { client } = clientFor({ [`GET ${ACCOUNT}/people`]: ok(answer) })
    expect(codeOf(await client.accountPeople(ACCOUNT_A))).toBe('unknown_error')
  })
})
