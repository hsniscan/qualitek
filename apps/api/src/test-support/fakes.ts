// Fakes and request helpers for the API tests. Every value is made up (rule 9).
import { randomUUID } from 'node:crypto'
import type { Env, Hono } from 'hono'
import {
  createApp,
  type AppDeps,
  type AuthDeps,
  type PackagesDeps,
  type ProjectsDeps,
} from '../app.ts'
import type { AuthStore, SessionUser } from '../auth/auth-store.ts'
import { createPasswords, type Argon2Hasher } from '../auth/password.ts'
import { createLogger, type Logger } from '../logger.ts'
import type { PeopleStore } from '../people/people-store.ts'
import { createAccessReader, type AccessReader } from '../projects/access/access-reader.ts'
import type { ChangeSlots } from '../projects/change-slots.ts'
import type { ScopeRunner } from '../projects/project-route.ts'
import type { ProjectStore } from '../projects/project-store.ts'
import { testPackagesDeps } from './packages.ts'

export const TEST_ORIGIN = 'http://127.0.0.1:4700'
/** The Host header a browser on TEST_ORIGIN sends (through the Vite proxy, unchanged). */
export const TEST_HOST = '127.0.0.1:4700'
export const TEST_SECRET = 'test-secret-for-hmac-0123456789-abcdefgh'

export interface CapturedLogger {
  readonly logger: Logger
  readonly lines: string[]
  readonly text: () => string
}

export function captureLogger(): CapturedLogger {
  const lines: string[] = []
  const logger = createLogger({ level: 'debug', write: (line) => lines.push(line) })
  return { logger, lines, text: () => lines.join('') }
}

export const silentLogger: Logger = createLogger({ level: 'error', write: () => undefined })

export type SpyHasher = Argon2Hasher & { readonly calls: { password: string; salt: Buffer }[] }

/** A fast deterministic stand-in for argon2id that records its calls (tag depends on input). */
export function spyHasher(inner?: Argon2Hasher): SpyHasher {
  const calls: { password: string; salt: Buffer }[] = []
  const hasher: Argon2Hasher = async (password, salt, params) => {
    calls.push({ password, salt })
    if (inner !== undefined) return inner(password, salt, params)
    const { createHash } = await import('node:crypto')
    return createHash('sha256').update(salt).update(password).digest()
  }
  return Object.assign(hasher, { calls })
}

/** An AuthStore that answers from a script; unscripted calls throw. */
export function scriptedStore(over: Partial<AuthStore> = {}): AuthStore {
  const unexpected = (name: string) => (): Promise<never> =>
    Promise.reject(new Error(`unexpected store call: ${name}`))
  return {
    registerStart: unexpected('registerStart'),
    // The database accepts every name the validation accepted, unless a test says otherwise.
    displayNameOk: () => Promise.resolve(true),
    register: unexpected('register'),
    loginStart: unexpected('loginStart'),
    loginFinish: unexpected('loginFinish'),
    sessionUser: () => Promise.resolve(null),
    revokeSession: () => Promise.resolve(),
    ...over,
  }
}

/** A ProjectStore that answers from a script; unscripted calls throw. */
export function scriptedProjectStore(over: Partial<ProjectStore> = {}): ProjectStore {
  const unexpected = (name: string) => (): Promise<never> =>
    Promise.reject(new Error(`unexpected project store call: ${name}`))
  return {
    createAccount: unexpected('createAccount'),
    createProject: unexpected('createProject'),
    myAccounts: unexpected('myAccounts'),
    myProjects: unexpected('myProjects'),
    myDeletedProjects: unexpected('myDeletedProjects'),
    myClosedAccounts: unexpected('myClosedAccounts'),
    closeAccount: unexpected('closeAccount'),
    reopenAccount: unexpected('reopenAccount'),
    deleteProject: unexpected('deleteProject'),
    restoreProject: unexpected('restoreProject'),
    templateForProject: unexpected('templateForProject'),
    accountTemplates: unexpected('accountTemplates'),
    renameTemplate: unexpected('renameTemplate'),
    removeTemplate: unexpected('removeTemplate'),
    openDemo: unexpected('openDemo'),
    markDemoReady: unexpected('markDemoReady'),
    deleteDemo: unexpected('deleteDemo'),
    canCreateAccount: unexpected('canCreateAccount'),
    ...over,
  }
}

/**
 * A PeopleStore that answers from a script; unscripted calls throw, except the level, which every
 * project page asks: null (nothing) unless a test says otherwise.
 */
export function scriptedPeopleStore(over: Partial<PeopleStore> = {}): PeopleStore {
  const unexpected = (name: string) => (): Promise<never> =>
    Promise.reject(new Error(`unexpected people store call: ${name}`))
  return {
    projectLevel: () => Promise.resolve(null),
    accountPeople: unexpected('accountPeople'),
    accountEvents: unexpected('accountEvents'),
    addOwner: unexpected('addOwner'),
    removeOwner: unexpected('removeOwner'),
    removePerson: unexpected('removePerson'),
    previewInvitation: unexpected('previewInvitation'),
    acceptInvitation: unexpected('acceptInvitation'),
    ...over,
  }
}

/** For routes a test registers itself; the application makes its own. */
export const testReader = (): AccessReader => createAccessReader({ logger: silentLogger })

/** A scope runner that must not be reached. */
export const unexpectedScope: ScopeRunner = () =>
  Promise.reject(new Error('unexpected runInProjectScope call'))

export const someUser = (over: Partial<SessionUser> = {}): SessionUser => ({
  userId: randomUUID(),
  email: 'kisi@example.test',
  displayName: 'Deneme Kişi',
  locale: 'tr',
  expiresAt: new Date('2027-01-01T00:00:00Z'),
  ...over,
})

export interface TestAppOptions {
  readonly store?: AuthStore
  readonly hasher?: Argon2Hasher
  readonly logger?: Logger
  readonly auth?: Partial<AuthDeps>
  readonly projects?: Partial<ProjectsDeps>
  readonly people?: Partial<PeopleStore>
  readonly packages?: Partial<PackagesDeps>
  readonly changes?: ChangeSlots
  readonly hashConcurrency?: number
}

/** Auth dependencies with fakes: a scripted store and a fast spy hasher. */
export function testAuthDeps(options: TestAppOptions = {}): AuthDeps {
  return {
    store: options.store ?? scriptedStore(),
    passwords: createPasswords({
      hasher: options.hasher ?? spyHasher(),
      concurrency: options.hashConcurrency ?? 2,
    }),
    appOrigin: TEST_ORIGIN,
    secret: TEST_SECRET,
    trustProxy: false,
    registrationEnabled: true,
    ...options.auth,
  }
}

/** Project dependencies with fakes: a scripted store and a scope runner that must not run. */
export const testProjectsDeps = (over: Partial<ProjectsDeps> = {}): ProjectsDeps => ({
  store: scriptedProjectStore(),
  runScope: unexpectedScope,
  sample: null,
  ...over,
})

export function testApp(options: TestAppOptions = {}): Hono {
  const deps: AppDeps = {
    probe: () => Promise.resolve(true),
    probeTimeoutMs: 50,
    logger: options.logger ?? silentLogger,
    now: () => new Date('2026-01-02T03:04:05.000Z'),
    auth: testAuthDeps(options),
    projects: testProjectsDeps(options.projects),
    people: scriptedPeopleStore(options.people),
    packages: testPackagesDeps(options.packages),
    ...(options.changes === undefined ? {} : { changes: options.changes }),
  }
  return createApp(deps)
}

export interface Call {
  readonly method?: string
  /** Serialised as JSON unless a string. */
  readonly body?: unknown
  readonly headers?: Record<string, string>
  /** Cookie header value. */
  readonly cookie?: string
  /** The socket peer address the request appears to come from. */
  readonly peer?: string
  /** Leave out the default Origin header. */
  readonly noOrigin?: boolean
  /** Leave out the default Host header (TEST_HOST). */
  readonly noHost?: boolean
}

/**
 * Sends a request as the browser on APP_ORIGIN would (JSON, Origin, Host), unless told otherwise.
 * app.request() sends no Host header of its own; @hono/node-server passes the client's through.
 */
export function call<E extends Env>(app: Hono<E>, path: string, c: Call = {}): Promise<Response> {
  const method = c.method ?? (c.body === undefined ? 'GET' : 'POST')
  const headers: Record<string, string> = {
    ...(c.noHost === true ? {} : { host: TEST_HOST }),
    ...(method === 'GET' ? {} : { 'content-type': 'application/json' }),
    ...(c.noOrigin === true ? {} : { origin: TEST_ORIGIN }),
    ...(c.cookie === undefined ? {} : { cookie: c.cookie }),
    ...c.headers,
  }
  const body =
    c.body === undefined ? undefined : typeof c.body === 'string' ? c.body : JSON.stringify(c.body)
  const env = { incoming: { socket: { remoteAddress: c.peer ?? '203.0.113.10' } } }
  return Promise.resolve(
    app.request(path, { method, headers, ...(body === undefined ? {} : { body }) }, env),
  )
}

/** The session cookie's name=value pair from a response, for the next request's Cookie header. */
export function sessionPair(res: Response): string {
  const header = res.headers.get('set-cookie') ?? ''
  return header.split(';')[0] ?? ''
}
