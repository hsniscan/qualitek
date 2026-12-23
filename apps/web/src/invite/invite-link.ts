import { useSyncExternalStore } from 'react'
import { PATHS } from '../routing/routing.ts'

// The key of an invitation link (decision 0013, sections 5 and 6). It comes in the address after
// "#", is taken out of the address before anything else runs, and is kept for this tab only, so
// signing in or a reload does not lose it. It leaves this file only through useInviteLink(), for
// the body of two requests: never into an address, the history state, a title, a log or a text.
// It comes in one other way: with a text somebody pastes (decision 0017, section 4). That one is
// kept in memory only, not even in the storage of the tab: who reloads the page pastes it again.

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

/** Far more than a message with a link; what is longer is not looked through. */
const LONGEST_PASTE = 20_000

/** Message programs write the signs of a link so, once or more than once ("%2523"). */
const SIGNS: Readonly<Record<string, string>> = {
  '3a': ':',
  '2f': '/',
  '3f': '?',
  '23': '#',
  '3d': '=',
  '26': '&',
}
const unescaped = (text: string): string =>
  text.replace(/%(?:25)*(3a|2f|3f|23|3d|26)/gi, (whole, code: string) => {
    return SIGNS[code.toLowerCase()] ?? whole
  })

const literally = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * The key of the first invitation link of this very site in a text; null when there is none. Around
 * the link may stand anything a message has: words, line ends, "<" and ">", a full stop, another
 * site's address that leads to ours. A link to another site is none, whatever it looks like, and
 * neither is a key alone. The address is only recognised, never followed.
 */
function keyIn(text: string): string | null {
  if (text.length > LONGEST_PASTE) return null
  const { protocol, host } = window.location
  const site = `(?:${literally(protocol)}//|(?<![^\\s<>()\\[\\]"'“”‘’:;,=*]))${literally(host)}`
  const link = `${site}${PATHS.invite}/?(?:\\?[^\\s#]*)?#([A-Za-z0-9_-]{43})(?![A-Za-z0-9_-])`
  return new RegExp(link, 'i').exec(unescaped(text))?.[1] ?? null
}

/**
 * Opens the invitation whose link is somewhere in the text, as if the link had been followed; the
 * caller goes to the page. False when there is no whole link of this site in it: then nothing has
 * changed, and an invitation opened earlier is still there. Asks no server and no other address.
 */
export function openPasted(text: string): boolean {
  const token = keyIn(text)
  if (token === null) return false
  // An older key goes: after a reload the page must not show another invitation than this one.
  store(null)
  change({ opened: link.opened + 1, token, broken: false })
  return true
}

/** The key is of no more use. A late answer about an older link leaves a newer one alone. */
export function forgetInviteKey(token: string): void {
  if (link.token !== token) return
  store(null)
  change({ ...link, token: null })
}

/**
 * The invitation is no longer the business of whoever is here (see useInviteGuard). Whatever shows
 * it starts again from nothing.
 */
export function dropInviteLink(): void {
  if (link.token === null) return
  store(null)
  change({ opened: link.opened + 1, token: null, broken: false })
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
