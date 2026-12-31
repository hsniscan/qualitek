import { useSyncExternalStore, type MouseEvent } from 'react'

// A path switch on the History API; no routing library (decision 0011, section 7). One table of
// path patterns for signed-in pages, one rule for signed-out visitors, one guard for `next`.
// The part of an address after "#" is never read here: an invitation link carries its key there
// (decision 0013, section 5), and it must not reach `next`, the history state or a log.

export const PATHS = {
  home: '/',
  login: '/login',
  register: '/register',
  accountNew: '/accounts/new',
  invite: '/invite',
} as const

export const projectPath = (projectId: string): string =>
  `/projects/${encodeURIComponent(projectId)}`
export const projectPeoplePath = (projectId: string): string => `${projectPath(projectId)}/people`
/** The same page with its invitation form open. */
export const projectInvitePath = (projectId: string): string =>
  `${projectPeoplePath(projectId)}/invite`
export const projectRolesPath = (projectId: string): string => `${projectPath(projectId)}/roles`
export const projectOperationsPath = (projectId: string): string =>
  `${projectPath(projectId)}/operations`
export const projectSettingsPath = (projectId: string): string =>
  `${projectPath(projectId)}/settings`
/**
 * A module, or one tab of it. The "m" keeps its id, which comes from the definition, apart from the
 * pages of the program: a module may one day be called "people".
 */
export const modulePath = (projectId: string, moduleId: string, viewId?: string): string =>
  [projectPath(projectId), 'm', moduleId, ...(viewId === undefined ? [] : [viewId])].join('/')
/** The table of a tab with the card of one record beside it (decision 0032, section 4): ids alone, and no name. */
export const cardPath = (table: string, { type, id: record }: CardAt): string =>
  [table, 'r', type, record].join('/')
export const accountPath = (accountId: string): string =>
  `/accounts/${encodeURIComponent(accountId)}`
export const newProjectPath = (accountId: string): string =>
  `${accountPath(accountId)}/projects/new`
export const accountPeoplePath = (accountId: string): string => `${accountPath(accountId)}/people`
/** The sign-in or register address that comes back to `next` afterwards. */
export const withNext = (path: string, next: string): string =>
  `${path}?next=${encodeURIComponent(next)}`

/** The record a card is of. */
export interface CardAt {
  readonly type: string
  readonly id: string
  /** The address has it so, and no record can be called that: the server need not be asked. */
  readonly isBad?: true
}

export type Page =
  | { readonly name: 'loading' }
  | { readonly name: 'login' }
  | { readonly name: 'register' }
  | { readonly name: 'home' }
  | { readonly name: 'accountNew' }
  | { readonly name: 'projectNew'; readonly accountId: string }
  /** Where a project is entered: it leads on to a page of the project once that is known. */
  | { readonly name: 'project'; readonly projectId: string }
  | {
      readonly name: 'projectModule'
      readonly projectId: string
      readonly moduleId: string
      /** Null: the tab the module opens with. */
      readonly viewId: string | null
      /** Beside the table; null: none. It takes nothing of the page away and is no page of its own. */
      readonly card: CardAt | null
    }
  | { readonly name: 'projectSettings'; readonly projectId: string }
  /** `inviting`: with the invitation form open. */
  | { readonly name: 'projectPeople'; readonly projectId: string; readonly inviting: boolean }
  | { readonly name: 'projectRoles'; readonly projectId: string }
  | { readonly name: 'projectOperations'; readonly projectId: string }
  | { readonly name: 'account'; readonly accountId: string }
  | { readonly name: 'accountPeople'; readonly accountId: string }
  /** The one page that is the same address with and without a session. */
  | { readonly name: 'invite' }
  | {
      readonly name: 'notFound'
      readonly what: 'project' | 'projectNew' | 'account' | 'accountPeople'
    }

/** The pages inside one project: they share its menu (decision 0017, section 1). */
export type ProjectPage = Extract<Page, { readonly projectId: string }>
export const isProjectPage = (page: Page): page is ProjectPage => 'projectId' in page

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

/** A page of a project; an id that cannot be one is said without asking the server. */
const inProject =
  (pageOf: (projectId: string, params: Readonly<Record<string, string>>) => ProjectPage): PageOf =>
  (params) => {
    const projectId = id(params, 'projectId')
    return projectId === null ? { name: 'notFound', what: 'project' } : pageOf(projectId, params)
  }

const TYPE = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)?$/
const cardAt = ({ type, id: record }: Readonly<Record<string, string>>): CardAt | null => {
  if (type === undefined || record === undefined) return null
  return TYPE.test(type) && UUID.test(record)
    ? { type, id: record }
    : { type, id: record, isBad: true }
}

const modulePage = inProject((projectId, params) => ({
  name: 'projectModule',
  projectId,
  moduleId: params['moduleId'] ?? '',
  viewId: params['viewId'] ?? null,
  card: cardAt(params),
}))

const SIGNED_IN_PAGES: readonly (readonly [string, PageOf])[] = [
  [PATHS.home, () => ({ name: 'home' })],
  [PATHS.accountNew, () => ({ name: 'accountNew' })],
  [
    '/accounts/:accountId/projects/new',
    (params) => {
      const accountId = id(params, 'accountId')
      return accountId === null
        ? { name: 'notFound', what: 'projectNew' }
        : { name: 'projectNew', accountId }
    },
  ],
  [
    '/accounts/:accountId',
    (params) => {
      const accountId = id(params, 'accountId')
      return accountId === null
        ? { name: 'notFound', what: 'account' }
        : { name: 'account', accountId }
    },
  ],
  ['/projects/:projectId', inProject((projectId) => ({ name: 'project', projectId }))],
  ['/projects/:projectId/m/:moduleId', modulePage],
  ['/projects/:projectId/m/:moduleId/:viewId', modulePage],
  ['/projects/:projectId/m/:moduleId/:viewId/r/:type/:id', modulePage],
  [
    '/projects/:projectId/people',
    inProject((projectId) => ({ name: 'projectPeople', projectId, inviting: false })),
  ],
  [
    '/projects/:projectId/people/invite',
    inProject((projectId) => ({ name: 'projectPeople', projectId, inviting: true })),
  ],
  ['/projects/:projectId/roles', inProject((projectId) => ({ name: 'projectRoles', projectId }))],
  [
    '/projects/:projectId/operations',
    inProject((projectId) => ({ name: 'projectOperations', projectId })),
  ],
  [
    '/projects/:projectId/settings',
    inProject((projectId) => ({ name: 'projectSettings', projectId })),
  ],
  [
    '/accounts/:accountId/people',
    (params) => {
      const accountId = id(params, 'accountId')
      return accountId === null
        ? { name: 'notFound', what: 'accountPeople' }
        : { name: 'accountPeople', accountId }
    },
  ],
  [PATHS.invite, () => ({ name: 'invite' })],
]

/** What a visitor without a session may open; every other address asks them to sign in. */
const SIGNED_OUT_PAGES: ReadonlyMap<string, Page> = new Map<string, Page>([
  [PATHS.login, { name: 'login' }],
  [PATHS.register, { name: 'register' }],
  [PATHS.invite, { name: 'invite' }],
])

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

/**
 * The page for an address ("/path?query") and, when the address is wrong, where to move it.
 * `forgetPlace`: signed out by choice, so signing in does not lead back to where they were.
 */
export function resolveRoute(
  location: string,
  session: SessionKind,
  { forgetPlace = false }: { readonly forgetPlace?: boolean } = {},
): Route {
  if (session === 'loading') return { page: { name: 'loading' }, redirect: null }
  const url = new URL(location, BASE)
  const { pathname } = url
  if (session === 'signedOut') {
    const open = SIGNED_OUT_PAGES.get(pathname)
    if (open !== undefined) return { page: open, redirect: null }
    const back = `${pathname}${url.search}`
    const redirect = forgetPlace || back === PATHS.home ? PATHS.login : withNext(PATHS.login, back)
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
/** Told before the page moves on by itself: the entry of the history is still that of the page. */
const LEAVING_EVENT = 'qk:leaving'
/** A card was opened, changed or closed beside the table (`writeCard`). */
const CARD_EVENT = 'qk:card'

type Back = () => void
/** Whoever keeps the page where it is, the last one first. */
let holders: readonly Back[] = []
/** The entry of the page: after a step back only that of the one it led to can be read. */
let held: { readonly address: string; readonly state: unknown; readonly at: number | null } | null =
  null

/** Not in every browser. */
const steps = (): Navigation | undefined => (window as Partial<Window>).navigation
/** Which of the entries of the history the page is at; null: the browser does not say. */
const placeNow = (): number | null => steps()?.currentEntry?.index ?? null

/**
 * The addresses of the entries between this one and that of the page: of two steps made at once a browser tells once.
 * What those pages had left in them cannot be read from here.
 */
function skipped(to: number | null): readonly string[] {
  const from = placeNow()
  if (from === null || to === null) return []
  return (steps()?.entries() ?? [])
    .filter(({ index }) => index > from && index < to)
    .flatMap(({ url }) => (url === null ? [] : [url.slice(window.location.origin.length)]))
}

/** What is to be done where a step of the program itself (`stepBack`) has led; null: none is on its way. */
let ownStep: { readonly then: (() => void) | null } | null = null

/** Goes back over so many entries. A second press before the browser is there is none: it would lead further. */
export function stepBack(entries: number, then: (() => void) | null = null): void {
  if (ownStep !== null || entries < 1) return
  ownStep = { then }
  window.history.go(-entries)
}

const holdHere = (): void => {
  const state = window.history.state as unknown
  if (held !== null) held = { address: currentLocation(), state, at: placeNow() }
}

function takeBack(event: Event): void {
  if (ownStep !== null) {
    const { then } = ownStep
    ownStep = null
    holdHere()
    if (then === null) return
    // It writes the entry over and tells of that itself: nobody is to read what stood there.
    event.stopImmediatePropagation()
    then()
    return
  }
  const back = holders.at(-1)
  if (back === undefined || held === null) return
  event.stopImmediatePropagation()
  for (const address of skipped(held.at)) window.history.pushState(null, '', address)
  window.history.pushState(held.state, '', held.address)
  back()
}
let isFirst = false
/**
 * Told of a step in the history before anybody else is, for Chrome tells the listeners of a window in the order they
 * came in, `capture` or not: the page is not to be drawn for an address it does not go to.
 */
function listenFirst(): void {
  if (isFirst) return
  isFirst = true
  window.addEventListener('popstate', takeBack, true)
}

/** Until what it returns is called, a step back leaves the page where it is, and `back` is told. */
export function holdBack(back: Back): () => void {
  listenFirst()
  if (holders.length === 0)
    held = { address: currentLocation(), state: window.history.state as unknown, at: placeNow() }
  const own: Back = () => {
    back()
  }
  holders = [...holders, own]
  return () => {
    holders = holders.filter((one) => one !== own)
    if (holders.length === 0) held = null
  }
}

/** `step`: with the back or forward button. `card`: by `writeCard`. `address`: a link, or the query alone. */
export type EntryChange = 'step' | 'card' | 'address'
const CHANGES: Readonly<Record<string, EntryChange>> = {
  popstate: 'step',
  [CARD_EVENT]: 'card',
  [NAVIGATE_EVENT]: 'address',
}

function subscribe(onChange: (how: EntryChange) => void): () => void {
  listenFirst()
  const heard = ({ type }: Event): void => {
    onChange(CHANGES[type] ?? 'address')
  }
  for (const type of Object.keys(CHANGES)) window.addEventListener(type, heard)
  return () => {
    for (const type of Object.keys(CHANGES)) window.removeEventListener(type, heard)
  }
}

export const currentLocation = (): string => `${window.location.pathname}${window.location.search}`

/** The address as "/path?query"; re-renders on navigate() and on back/forward. */
export function useLocation(): string {
  return useSyncExternalStore(subscribe, currentLocation)
}

function writeHistory(location: string, replace: boolean): void {
  if (replace) window.history.replaceState(null, '', location)
  else window.history.pushState(null, '', location)
}

/** Whether a page is not left yet; `go` leaves it after all. */
export type LeavingGuard = (go: () => void) => boolean
let guard: LeavingGuard | null = null

/**
 * Asks a page before a link in the program leads away from it. Not before the back button, whose step the
 * browser has already made, and not when the address moves on by itself.
 */
export function guardLeaving(asked: LeavingGuard): () => void {
  guard = asked
  return () => {
    if (guard === asked) guard = null
  }
}

/**
 * Moves the address. A browser refuses some addresses (another origin: SecurityError); then the
 * page goes home instead of throwing inside an effect and blanking the app.
 */
export function navigate(location: string, { replace = false } = {}): void {
  if (currentLocation() === location) return
  const go = (): void => {
    move(location, replace)
  }
  if (replace || guard === null || !guard(go)) go()
}

function move(location: string, replace: boolean): void {
  window.dispatchEvent(new Event(LEAVING_EVENT))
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

/** What the page left in the entry of the history it is at. */
export const currentState = (): unknown => window.history.state

const isObject = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null
/** What was left with the card in an entry; undefined: nothing. */
export const cardIn = (state: unknown): unknown => (isObject(state) ? state['card'] : undefined)

/**
 * The one way a card is opened, changed and closed (decision 0032, section 4): `path` with the query as it stands.
 * That leaves no page, so nobody is asked, and what the table keeps in the entry comes along.
 */
export function writeCard(
  path: string,
  card: object | null,
  { replace }: { readonly replace: boolean },
): void {
  const before = currentState()
  const others = Object.entries(isObject(before) ? before : {}).filter(([key]) => key !== 'card')
  const state = Object.fromEntries(card === null ? others : [...others, ['card', card]])
  const written = Object.keys(state).length === 0 ? null : state
  const location = `${path}${window.location.search}`
  try {
    if (replace) window.history.replaceState(written, '', location)
    else window.history.pushState(written, '', location)
  } catch {
    return
  }
  holdHere()
  window.dispatchEvent(new Event(CARD_EVENT))
}

/**
 * Keeps something with the page in its own entry of the history, and what may be read by others in the
 * query of its address ("?sort=x", or nothing). No step for the back button. What the card keeps there stays.
 */
export function keepInEntry(query: string, own: object | null): void {
  const moves = window.location.search !== query
  const card = cardIn(currentState())
  const state = card === undefined ? own : { ...own, card }
  try {
    window.history.replaceState(state, '', `${window.location.pathname}${query}`)
  } catch {
    // A browser that is written to too often, or has no room, refuses: then it is only not kept.
    return
  }
  if (held !== null) held = { ...held, address: currentLocation(), state }
  if (moves) window.dispatchEvent(new Event(NAVIGATE_EVENT))
}

/** Calls back whenever the entry of the history may be another one. */
export function onEntryChange(listener: (how: EntryChange) => void): () => void {
  return subscribe(listener)
}

/** Calls back while the entry is still that of the page: before it moves on, and before it is closed. */
export function onLeaving(listener: () => void): () => void {
  window.addEventListener(LEAVING_EVENT, listener)
  window.addEventListener('pagehide', listener)
  return () => {
    window.removeEventListener(LEAVING_EVENT, listener)
    window.removeEventListener('pagehide', listener)
  }
}

/** Click handler for in-app links: plain clicks stay in the page; modified clicks open as usual. */
export function followLink(event: MouseEvent<HTMLAnchorElement>): void {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  navigate(`${event.currentTarget.pathname}${event.currentTarget.search}`)
}
