import { useSyncExternalStore, type MouseEvent } from 'react'

// A path switch on the History API; no routing library (decision 0011, section 7). One table of
// path patterns for signed-in pages, one rule for signed-out visitors, one guard for `next`.

export const PATHS = {
  home: '/',
  login: '/login',
  register: '/register',
  accountNew: '/accounts/new',
} as const

export const newProjectPath = (accountId: string): string =>
  `/accounts/${encodeURIComponent(accountId)}/projects/new`
export const projectPath = (projectId: string): string =>
  `/projects/${encodeURIComponent(projectId)}`

export type Page =
  | { readonly name: 'loading' }
  | { readonly name: 'login' }
  | { readonly name: 'register' }
  | { readonly name: 'home' }
  | { readonly name: 'accountNew' }
  | { readonly name: 'projectNew'; readonly accountId: string }
  | { readonly name: 'project'; readonly projectId: string }
  | { readonly name: 'notFound'; readonly what: 'project' | 'account' }

export type SessionKind = 'loading' | 'signedOut' | 'signedIn'

export interface Route {
  readonly page: Page
  /** Where the address bar must move (replacing the entry); null when it is already right. */
  readonly redirect: string | null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Matches "/a/:name/b" against a path; returns the named segments, or null. */
export function matchPath(pattern: string, path: string): Readonly<Record<string, string>> | null {
  const want = pattern.split('/')
  const have = path.split('/')
  if (want.length !== have.length) return null
  const params: Record<string, string> = {}
  for (const [index, part] of want.entries()) {
    const actual = have[index] ?? ''
    if (part.startsWith(':')) {
      if (actual === '') return null
      params[part.slice(1)] = actual
    } else if (part !== actual) {
      return null
    }
  }
  return params
}

type PageOf = (params: Readonly<Record<string, string>>) => Page

const id = (params: Readonly<Record<string, string>>, name: string): string | null => {
  const value = params[name]
  return value !== undefined && UUID.test(value) ? value : null
}

const SIGNED_IN_PAGES: readonly (readonly [string, PageOf])[] = [
  [PATHS.home, () => ({ name: 'home' })],
  [PATHS.accountNew, () => ({ name: 'accountNew' })],
  [
    '/accounts/:accountId/projects/new',
    (params) => {
      const accountId = id(params, 'accountId')
      return accountId === null
        ? { name: 'notFound', what: 'account' }
        : { name: 'projectNew', accountId }
    },
  ],
  [
    '/projects/:projectId',
    (params) => {
      const projectId = id(params, 'projectId')
      return projectId === null
        ? { name: 'notFound', what: 'project' }
        : { name: 'project', projectId }
    },
  ],
]

// Only used to read paths; never contacted.
const BASE = 'http://qualitek.invalid'

// eslint-disable-next-line no-control-regex -- control characters are exactly what is rejected
const UNSAFE_CHARACTERS = /[\u0000-\u001F\u007F\\]/

/** Starts with exactly one "/" and holds nothing a browser could read as another host. */
const isPlainPath = (value: string): boolean =>
  value.startsWith('/') &&
  !value.startsWith('//') &&
  !value.startsWith('/\\') &&
  !UNSAFE_CHARACTERS.test(value)

/**
 * `next` after sign-in: a path on this site and nothing else. Both the input and the normalised
 * result must start with exactly one "/" (not "//" or "/\", which browsers read as another host)
 * and carry no backslash or control character: "/.//evil" is a plain path until the parser
 * removes the dot segment. The result must also read back to itself on this origin. Login and
 * register are refused so the address cannot loop. Anything else means home.
 */
export function safeNext(value: string | null): string | null {
  if (value === null || !isPlainPath(value)) return null
  let url: URL
  try {
    url = new URL(value, BASE)
  } catch {
    return null
  }
  if (url.origin !== BASE) return null
  if (url.pathname === PATHS.login || url.pathname === PATHS.register) return null
  const result = `${url.pathname}${url.search}${url.hash}`
  if (!isPlainPath(result)) return null
  const again = new URL(result, BASE)
  if (again.origin !== BASE || `${again.pathname}${again.search}${again.hash}` !== result) {
    return null
  }
  return result
}

function signedInPage(pathname: string): Page | null {
  for (const [pattern, pageOf] of SIGNED_IN_PAGES) {
    const params = matchPath(pattern, pathname)
    if (params !== null) return pageOf(params)
  }
  return null
}

/** The page for an address ("/path?query") and, when the address is wrong, where to move it. */
export function resolveRoute(location: string, session: SessionKind): Route {
  if (session === 'loading') return { page: { name: 'loading' }, redirect: null }
  const url = new URL(location, BASE)
  const { pathname } = url
  if (session === 'signedOut') {
    if (pathname === PATHS.login) return { page: { name: 'login' }, redirect: null }
    if (pathname === PATHS.register) return { page: { name: 'register' }, redirect: null }
    const back = `${pathname}${url.search}`
    const redirect =
      back === PATHS.home ? PATHS.login : `${PATHS.login}?next=${encodeURIComponent(back)}`
    return { page: { name: 'login' }, redirect }
  }
  if (pathname === PATHS.login || pathname === PATHS.register) {
    const target = safeNext(url.searchParams.get('next')) ?? PATHS.home
    return {
      page: signedInPage(new URL(target, BASE).pathname) ?? { name: 'home' },
      redirect: target,
    }
  }
  const page = signedInPage(pathname)
  return page === null ? { page: { name: 'home' }, redirect: PATHS.home } : { page, redirect: null }
}

const NAVIGATE_EVENT = 'qk:navigate'

function subscribe(onChange: () => void): () => void {
  window.addEventListener('popstate', onChange)
  window.addEventListener(NAVIGATE_EVENT, onChange)
  return () => {
    window.removeEventListener('popstate', onChange)
    window.removeEventListener(NAVIGATE_EVENT, onChange)
  }
}

const currentLocation = (): string => `${window.location.pathname}${window.location.search}`

/** The address as "/path?query"; re-renders on navigate() and on back/forward. */
export function useLocation(): string {
  return useSyncExternalStore(subscribe, currentLocation)
}

function writeHistory(location: string, replace: boolean): void {
  if (replace) window.history.replaceState(null, '', location)
  else window.history.pushState(null, '', location)
}

/**
 * Moves the address. A browser refuses some addresses (another origin: SecurityError); then the
 * page goes home instead of throwing inside an effect and blanking the app.
 */
export function navigate(location: string, { replace = false } = {}): void {
  if (currentLocation() === location) return
  try {
    writeHistory(location, replace)
  } catch {
    try {
      writeHistory(PATHS.home, replace)
    } catch {
      return
    }
  }
  window.dispatchEvent(new Event(NAVIGATE_EVENT))
}

/** Click handler for in-app links: plain clicks stay in the page; modified clicks open as usual. */
export function followLink(event: MouseEvent<HTMLAnchorElement>): void {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  navigate(`${event.currentTarget.pathname}${event.currentTarget.search}`)
}
