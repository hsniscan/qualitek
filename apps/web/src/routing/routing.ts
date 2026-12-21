import { useSyncExternalStore, type MouseEvent } from 'react'

// A path switch on the History API; no routing library. Three pages, one rule table.

export const PATHS = { home: '/', login: '/login', register: '/register' } as const

export type Page = 'loading' | 'login' | 'register' | 'home'
export type SessionKind = 'loading' | 'signedOut' | 'signedIn'

export interface Route {
  readonly page: Page
  /** Where the address bar should be; null while the session is still loading. */
  readonly path: string | null
}

export function resolveRoute(path: string, session: SessionKind): Route {
  if (session === 'loading') return { page: 'loading', path: null }
  if (session === 'signedIn') return { page: 'home', path: PATHS.home }
  if (path === PATHS.register) return { page: 'register', path: PATHS.register }
  return { page: 'login', path: PATHS.login }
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

const currentPath = (): string => window.location.pathname

export function usePath(): string {
  return useSyncExternalStore(subscribe, currentPath)
}

export function navigate(path: string, { replace = false } = {}): void {
  if (window.location.pathname === path) return
  if (replace) window.history.replaceState(null, '', path)
  else window.history.pushState(null, '', path)
  window.dispatchEvent(new Event(NAVIGATE_EVENT))
}

/** Click handler for in-app links: plain clicks stay in the page; modified clicks open as usual. */
export function followLink(event: MouseEvent<HTMLAnchorElement>): void {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  navigate(event.currentTarget.pathname)
}
