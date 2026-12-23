import { describe, expect, it } from 'vitest'
import { ACCOUNT_A, PROJECT_1 } from '../test/fixtures.ts'
import { matchPath, resolveRoute, safeNext } from './routing.ts'

describe('matchPath', () => {
  it('matches literal segments and captures named ones', () => {
    expect(matchPath('/accounts/new', '/accounts/new')).toEqual({})
    expect(matchPath('/projects/:projectId', `/projects/${PROJECT_1}`)).toEqual({
      projectId: PROJECT_1,
    })
    expect(matchPath('/projects/:projectId', '/projects')).toBeNull()
    expect(matchPath('/projects/:projectId', `/projects/${PROJECT_1}/x`)).toBeNull()
    expect(matchPath('/projects/:projectId', '/projects/')).toBeNull()
  })
})

describe('resolveRoute when signed in', () => {
  it.each([
    ['/', { name: 'home' }],
    ['/accounts/new', { name: 'accountNew' }],
    [`/accounts/${ACCOUNT_A}`, { name: 'account', accountId: ACCOUNT_A }],
    [`/accounts/${ACCOUNT_A}/projects/new`, { name: 'projectNew', accountId: ACCOUNT_A }],
    [`/projects/${PROJECT_1}`, { name: 'project', projectId: PROJECT_1 }],
  ])('%s renders its page in place', (path, page) => {
    expect(resolveRoute(path, 'signedIn')).toEqual({ page, redirect: null })
  })

  it.each([
    ['/projects/not-a-uuid', { name: 'notFound', what: 'project' }],
    ['/projects/11111111-1111-4111-8111-11111111111', { name: 'notFound', what: 'project' }],
    ['/accounts/abc/projects/new', { name: 'notFound', what: 'projectNew' }],
    ['/accounts/abc', { name: 'notFound', what: 'account' }],
  ])('%s with a malformed id is a not-found page', (path, page) => {
    expect(resolveRoute(path, 'signedIn')).toEqual({ page, redirect: null })
  })

  it.each(['/no/such/page', '/accounts', '/projects', '/accounts/new/x'])(
    'sends the unknown path %s home',
    (path) => {
      expect(resolveRoute(path, 'signedIn')).toEqual({ page: { name: 'home' }, redirect: '/' })
    },
  )

  it('sends /login and /register to next, or home', () => {
    const next = encodeURIComponent(`/projects/${PROJECT_1}`)
    expect(resolveRoute(`/login?next=${next}`, 'signedIn')).toEqual({
      page: { name: 'project', projectId: PROJECT_1 },
      redirect: `/projects/${PROJECT_1}`,
    })
    expect(resolveRoute('/register', 'signedIn')).toEqual({
      page: { name: 'home' },
      redirect: '/',
    })
  })
})

describe('resolveRoute when signed out', () => {
  it('shows login and register where they are, keeping the query', () => {
    expect(resolveRoute('/login?next=%2Fx', 'signedOut')).toEqual({
      page: { name: 'login' },
      redirect: null,
    })
    expect(resolveRoute('/register', 'signedOut')).toEqual({
      page: { name: 'register' },
      redirect: null,
    })
  })

  it('sends a deep link to /login with the path and query in next', () => {
    expect(resolveRoute(`/projects/${PROJECT_1}?tab=a`, 'signedOut')).toEqual({
      page: { name: 'login' },
      redirect: `/login?next=${encodeURIComponent(`/projects/${PROJECT_1}?tab=a`)}`,
    })
  })

  it('leaves the place out for someone who signed out by choice', () => {
    for (const path of [`/projects/${PROJECT_1}?tab=a`, '/', '/no/such/page']) {
      expect(resolveRoute(path, 'signedOut', { forgetPlace: true }), path).toEqual({
        page: { name: 'login' },
        redirect: '/login',
      })
    }
    // The invitation page is not a place of theirs: it stays.
    expect(resolveRoute('/invite', 'signedOut', { forgetPlace: true }).redirect).toBeNull()
  })

  it('sends / to plain /login: home is where login goes anyway', () => {
    expect(resolveRoute('/', 'signedOut')).toEqual({ page: { name: 'login' }, redirect: '/login' })
  })

  it('waits while the session loads', () => {
    expect(resolveRoute('/projects/x', 'loading')).toEqual({
      page: { name: 'loading' },
      redirect: null,
    })
  })
})

describe('safeNext', () => {
  it.each([
    `/projects/${PROJECT_1}`,
    '/accounts/new',
    '/?a=1',
    `/accounts/${ACCOUNT_A}/projects/new?x=1#y`,
  ])('keeps the same-origin path %s', (path) => {
    expect(safeNext(path)).toBe(path)
  })

  it.each([
    null,
    '',
    '//evil.example',
    '//evil.example/projects',
    'https://evil.example',
    'http://localhost/x',
    '/\\evil.example',
    '/\\/evil.example',
    '\\\\evil.example',
    'javascript:alert(1)',
    'projects',
    ' /projects',
    '/projects\n/x',
    '/login',
    '/register?next=/',
  ])('rejects %j', (value) => {
    expect(safeNext(value)).toBeNull()
  })
})
