import { useSyncExternalStore } from 'react'
import { PATHS } from '../routing/routing.ts'

// The key of an invitation link (decision 0013, sections 5 and 6). It comes in the address after
// "#", is taken out of the address before anything else runs, and is kept for this tab only, so
// signing in or a reload does not lose it. It leaves this file only through useInviteLink(), for
// the body of two requests: never into an address, the history state, a title, a log or a text.

/** 32 random bytes in base64url. */
const KEY_SHAPE = /^[A-Za-z0-9_-]{43}$/
const STORAGE_KEY = 'qk_invite'

/**
 * Some message programs write "#" as "%23", once or more than once ("%2523"). The key is then a
 * part of the path: it has reached the server's own log, and would go on into `next`. It is still
 * the key the person was sent, so it is taken from there too, and the address is cleaned the same.
 */
const KEY_IN_PATH = /^\/invite\/?%(?:25)*23(.*)$/

export interface InviteLink {
  /** Another link opened in this tab, or the same one again, is another number. */
  readonly opened: number
  /** Null when there is no link, it was cut short, or its key is of no more use. */
  readonly token: string | null
  /** This opening brought a link that was cut short, or changed on its way. */
  readonly broken: boolean
}

let link: InviteLink = { opened: 0, token: null, broken: false }
const listeners = new Set<() => void>()

function change(next: InviteLink): void {
  link = next
  for (const listener of [...listeners]) listener()
}

/** Reading window.sessionStorage alone throws where the browser blocks it: then memory is all. */
function inStorage<T>(work: (storage: Storage) => T): T | null {
  try {
    return work(window.sessionStorage)
  } catch {
    return null
  }
}

function stored(): string | null {
  const value = inStorage((storage) => storage.getItem(STORAGE_KEY))
  return value !== null && KEY_SHAPE.test(value) ? value : null
}

function store(token: string | null): void {
  // Removed first: when writing fails (storage full), a reload must not find an older key.
  inStorage((storage) => {
    storage.removeItem(STORAGE_KEY)
  })
  if (token === null) return
  inStorage((storage) => {
    storage.setItem(STORAGE_KEY, token)
  })
}

/** What the address carries where the key belongs; null when it carries nothing there. */
function carried({ pathname, hash }: Location): string | null {
  const inPath = KEY_IN_PATH.exec(pathname)
  if (inPath !== null) return inPath[1] ?? ''
  const isInvite = pathname === PATHS.invite || pathname === `${PATHS.invite}/`
  return isInvite && hash.length > 1 ? hash.slice(1) : null
}

/**
 * Takes the key out of the address. A link cut short leaves the address too, since most of a key
 * is still a secret, and it drops an earlier key: the page must not show another invitation than
 * the one that was just opened.
 */
function takeFromAddress(): void {
  const value = carried(window.location)
  if (value === null) return
  window.history.replaceState(null, '', PATHS.invite)
  const token = KEY_SHAPE.test(value) ? value : null
  store(token)
  change({ opened: link.opened + 1, token, broken: token === null })
}

/**
 * Called by main.tsx before the first request and the first render: a request made earlier could
 * name the address in its Referer. Also listens for a link opened over this page in the same tab.
 * Gives back what stops the listening.
 */
export function startInviteLink(): () => void {
  change({ opened: link.opened + 1, token: stored(), broken: false })
  takeFromAddress()
  window.addEventListener('hashchange', takeFromAddress)
  return () => {
    window.removeEventListener('hashchange', takeFromAddress)
  }
}

/** The key is of no more use. A late answer about an older link leaves a newer one alone. */
export function forgetInviteKey(token: string): void {
  if (link.token !== token) return
  store(null)
  change({ ...link, token: null })
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const current = (): InviteLink => link

export function useInviteLink(): InviteLink {
  return useSyncExternalStore(subscribe, current)
}
