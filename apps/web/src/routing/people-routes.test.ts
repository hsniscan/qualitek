import { afterEach, describe, expect, it } from 'vitest'
import { ACCOUNT_A, PROJECT_1 } from '../test/fixtures.ts'
import { INVITE_TOKEN } from '../test/people-fixtures.ts'
import {
  PATHS,
  accountPeoplePath,
  navigate,
  projectInvitePath,
  projectPeoplePath,
  projectRolesPath,
  resolveRoute,
  safeNext,
  withNext,
} from './routing.ts'

describe('people and role pages', () => {
  it('have the addresses of decisions 0013 and 0017', () => {
    expect(projectRolesPath(PROJECT_1)).toBe(`/projects/${PROJECT_1}/roles`)
    expect(projectPeoplePath(PROJECT_1)).toBe(`/projects/${PROJECT_1}/people`)
    expect(accountPeoplePath(ACCOUNT_A)).toBe(`/accounts/${ACCOUNT_A}/people`)
    expect(PATHS.invite).toBe('/invite')
  })

  it.each([
    [
      projectPeoplePath(PROJECT_1),
      { name: 'projectPeople', projectId: PROJECT_1, inviting: false },
    ],
    [projectInvitePath(PROJECT_1), { name: 'projectPeople', projectId: PROJECT_1, inviting: true }],
    [projectRolesPath(PROJECT_1), { name: 'projectRoles', projectId: PROJECT_1 }],
    [accountPeoplePath(ACCOUNT_A), { name: 'accountPeople', accountId: ACCOUNT_A }],
  ])('%s renders its page when signed in', (path, page) => {
    expect(resolveRoute(path, 'signedIn')).toEqual({ page, redirect: null })
  })

  it.each([
    ['/projects/12345/people', { name: 'notFound', what: 'project' }],
    ['/projects/12345/people/invite', { name: 'notFound', what: 'project' }],
    ['/projects/12345/roles', { name: 'notFound', what: 'project' }],
    ['/accounts/xyz/people', { name: 'notFound', what: 'accountPeople' }],
    ['/accounts/new/people', { name: 'notFound', what: 'accountPeople' }],
  ])('%s with a malformed id is a not-found page', (path, page) => {
    expect(resolveRoute(path, 'signedIn')).toEqual({ page, redirect: null })
  })

  it.each([
    projectPeoplePath(PROJECT_1),
    projectInvitePath(PROJECT_1),
    projectRolesPath(PROJECT_1),
    accountPeoplePath(ACCOUNT_A),
  ])('sends a signed-out visitor of %s to sign in and back', (path) => {
    expect(resolveRoute(path, 'signedOut')).toEqual({
      page: { name: 'login' },
      redirect: `/login?next=${encodeURIComponent(path)}`,
    })
    expect(resolveRoute(withNext(PATHS.login, path), 'signedIn').redirect).toBe(path)
  })
})

describe('/invite', () => {
  it.each(['signedIn', 'signedOut'] as const)('is a page of its own when %s', (session) => {
    expect(resolveRoute('/invite', session)).toEqual({ page: { name: 'invite' }, redirect: null })
  })

  it('waits for the session like every other page', () => {
    expect(resolveRoute('/invite', 'loading').page).toEqual({ name: 'loading' })
  })

  it.each([PATHS.login, PATHS.register])('comes back from %s?next=/invite', (path) => {
    for (const address of [`${path}?next=/invite`, withNext(path, PATHS.invite)]) {
      expect(resolveRoute(address, 'signedOut').redirect).toBeNull()
      expect(resolveRoute(address, 'signedIn')).toEqual({
        page: { name: 'invite' },
        redirect: '/invite',
      })
    }
  })

  it.each(['//evil.example/invite', 'https://evil.example/invite', '/.//invite', '/\\invite'])(
    'still refuses the next %j',
    (next) => {
      expect(safeNext(next)).toBeNull()
      expect(resolveRoute(withNext(PATHS.login, next), 'signedIn').redirect).toBe('/')
    },
  )
})

describe('the part after #', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/')
  })

  it.each(['signedIn', 'signedOut'] as const)('never gets into a route when %s', (session) => {
    for (const path of ['/invite', projectPeoplePath(PROJECT_1), '/login', '/no/such/page', '/']) {
      const route = resolveRoute(`${path}#${INVITE_TOKEN}`, session)
      expect(JSON.stringify(route), path).not.toContain(INVITE_TOKEN)
    }
  })

  it('is not carried into the history state or the next address', () => {
    window.history.replaceState(null, '', `/invite#${INVITE_TOKEN}`)
    navigate(withNext(PATHS.login, PATHS.invite))

    expect(window.location.href).not.toContain(INVITE_TOKEN)
    expect(window.history.state).toBeNull()
  })
})
