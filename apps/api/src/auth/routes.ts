// /api/auth: registration, login, logout and the current user (decision 0010 §8).
import { getConnInfo } from '@hono/node-server/conninfo'
import { Hono, type Context, type MiddlewareHandler } from 'hono'
import { getCookie } from 'hono/cookie'
import { connectionFailureOf, dbErrorContext, invalidArgumentOf } from '../db-error.ts'
import { fail, ok } from '../envelope.ts'
import type { Logger } from '../logger.ts'
import { readJsonObject } from '../request-body.ts'
import { routeOf } from '../route-label.ts'
import type { AuthStore, RegisterResult, SessionUser } from './auth-store.ts'
import { addressKey, pickClientAddress } from './client-address.ts'
import type { Passwords } from './password.ts'
import {
  clearSessionCookie,
  cookieSettings,
  newSessionToken,
  sessionCookie,
  tokenHashFromCookie,
  type CookieSettings,
} from './session-token.ts'
import { validateLogin, validateRegister, type FieldProblem, type Locale } from './validation.ts'

export interface AuthDeps {
  readonly store: AuthStore
  readonly passwords: Passwords
  readonly appOrigin: string
  /** APP_SECRET: the HMAC key of the address throttle key. */
  readonly secret: string
  readonly trustProxy: boolean
  readonly registrationEnabled: boolean
  /** The socket peer's address; by default from @hono/node-server's connection info. */
  readonly peerAddress?: (c: Context) => string | undefined
}

/** The signed-in user, as later routes read it from the context. */
export interface AuthUser {
  readonly userId: string
  readonly email: string
  readonly displayName: string
  readonly locale: Locale
}

export interface AuthEnv {
  Variables: {
    user: AuthUser
    /**
     * SHA-256 of the session token, for the database functions that resolve the user themselves
     * (decision 0011 §5). Never logged, never sent back.
     */
    tokenHash: Buffer
  }
}

const nodePeerAddress = (c: Context): string | undefined => {
  try {
    return getConnInfo(c).remote.address
  } catch {
    return undefined // not running on @hono/node-server (e.g. app.request in a test)
  }
}

const userBody = (
  user: SessionUser,
): { id: string; email: string; displayName: string; locale: Locale } => ({
  id: user.userId,
  email: user.email,
  displayName: user.displayName,
  locale: user.locale,
})

const validationFailed = (c: Context, fields: readonly FieldProblem[]): Response =>
  c.json(fail('validation_failed', { fields }), 400)

function tooManyAttempts(c: Context, retryAfterSeconds: number): Response {
  c.header('Retry-After', String(retryAfterSeconds))
  return c.json(fail('too_many_attempts', { retryAfterSeconds }), 429)
}

const invalidRequest = (c: Context): Response => c.json(fail('invalid_request'), 400)

/**
 * The display-name problem when auth_register refuses a name the validation accepted. On a
 * different Unicode version the database may not know a letter Node knows (decision 0010,
 * "Bilinen sınırlar"); the name then has no letter or digit for the database, which validation
 * reports as `invalid`.
 */
const DISPLAY_NAME_REFUSED: FieldProblem = { field: 'displayName', rule: 'invalid' }

/** store.register, or null for a QK010 naming p_display_name; any other error is thrown on. */
async function registerOrNameRefused(
  call: () => Promise<RegisterResult>,
): Promise<RegisterResult | null> {
  try {
    return await call()
  } catch (error) {
    if (invalidArgumentOf(error) === 'p_display_name') return null
    throw error
  }
}

/**
 * Resolves the session cookie once and puts the user and the token hash on the context (the hash
 * only for the database functions; never logged); 401 not_authenticated
 * without a valid session. A cookie that is not a token never reaches the database.
 */
export function requireSession(
  store: AuthStore,
  cookie: CookieSettings,
): MiddlewareHandler<AuthEnv> {
  return async (c, next) => {
    const tokenHash = tokenHashFromCookie(getCookie(c, cookie.name))
    const user = tokenHash === null ? null : await store.sessionUser(tokenHash)
    if (user === null || tokenHash === null) return c.json(fail('not_authenticated'), 401)
    c.set('tokenHash', tokenHash)
    c.set('user', {
      userId: user.userId,
      email: user.email,
      displayName: user.displayName,
      locale: user.locale,
    })
    // Routes under /api/projects/:projectId are registered with projectRoute
    // (projects/project-route.ts), which runs this first and then does the handler's work inside
    // runInProjectScope (@qualitek/db/query): one transaction per request, scope written with
    // set_config(..., true). Never a session-level SET: a pooled connection would carry one
    // request's scope into the next.
    return next()
  }
}

export function authRoutes(deps: AuthDeps, logger: Logger): Hono<AuthEnv> {
  const { store, passwords } = deps
  const cookie = cookieSettings(deps.appOrigin)
  const peerAddress = deps.peerAddress ?? nodePeerAddress
  const app = new Hono<AuthEnv>()

  const ipKey = (c: Context): Buffer =>
    addressKey(
      deps.secret,
      pickClientAddress(peerAddress(c), c.req.header('x-forwarded-for'), deps.trustProxy),
    )
  const presented = (c: Context): Buffer | null => tokenHashFromCookie(getCookie(c, cookie.name))

  /** The field error for a display name the database refuses; logs the route and field only. */
  function nameRefused(c: Context): Response {
    logger.info('display name refused by the database', {
      route: routeOf(c),
      field: DISPLAY_NAME_REFUSED.field,
      status: 400,
    })
    return validationFailed(c, [DISPLAY_NAME_REFUSED])
  }

  /** Opens the browser session for a token the database just accepted. */
  async function signedIn(
    c: Context,
    token: { value: string; hash: Buffer },
    status: 200 | 201,
  ): Promise<Response> {
    const user = await store.sessionUser(token.hash)
    if (user === null) throw new Error('new session not found')
    c.header('Set-Cookie', sessionCookie(cookie, token.value))
    return c.json(ok({ user: userBody(user) }), status)
  }

  app.get('/options', (c) => c.json(ok({ registrationEnabled: deps.registrationEnabled })))

  app.post('/register', async (c) => {
    if (!deps.registrationEnabled) return c.json(fail('registration_disabled'), 403)
    const body = await readJsonObject(c)
    if (body === null) return invalidRequest(c)
    const input = validateRegister(body)
    if (!input.ok) return validationFailed(c, input.fields)

    // A locked client costs no hash; register() below still counts and enforces the limit.
    const key = ipKey(c)
    const start = await store.registerStart(key)
    if (start.retryAfterSeconds > 0) {
      logger.info('auth throttled', { route: routeOf(c), status: 429 })
      return tooManyAttempts(c, start.retryAfterSeconds)
    }
    // A name auth_register refuses is refused before its throttle counts the attempt, so it is
    // asked here first: otherwise each such request would cost a hash and never be counted.
    if (!(await store.displayNameOk(input.value.displayName))) return nameRefused(c)
    const passwordPhc = await passwords.hashNew(input.value.password)
    const token = newSessionToken()
    const result = await registerOrNameRefused(() =>
      store.register({
        email: input.value.email,
        displayName: input.value.displayName,
        locale: input.value.locale,
        passwordPhc,
        tokenHash: token.hash,
        ipKey: key,
        presentedTokenHash: presented(c),
      }),
    )
    // Fallback for a name the pre-check accepted but auth_register refused.
    if (result === null) return nameRefused(c)
    switch (result.outcome) {
      case 'created':
        logger.info('registration succeeded', { userId: result.userId })
        return signedIn(c, token, 201)
      case 'email_taken':
        return c.json(fail('email_taken'), 409)
      case 'throttled':
        logger.info('auth throttled', { route: routeOf(c), status: 429 })
        return tooManyAttempts(c, result.retryAfterSeconds)
    }
  })

  app.post('/login', async (c) => {
    const body = await readJsonObject(c)
    if (body === null) return invalidRequest(c)
    const input = validateLogin(body)
    if (!input.ok) return validationFailed(c, input.fields)

    const key = ipKey(c)
    const start = await store.loginStart(input.value.email, key)
    if (start.retryAfterSeconds > 0) {
      // A locked client costs no hash.
      logger.info('auth throttled', { route: routeOf(c), status: 429 })
      return tooManyAttempts(c, start.retryAfterSeconds)
    }
    const material = await passwords.loginMaterial(input.value.password, start.phcPrefix)
    const token = newSessionToken()
    const result = await store.loginFinish({
      email: input.value.email,
      hashSegment: material.segment,
      ipKey: key,
      tokenHash: token.hash,
      presentedTokenHash: presented(c),
      rehashPhc: material.rehash,
    })
    switch (result.outcome) {
      case 'ok':
        logger.info('login succeeded', { userId: result.userId })
        return signedIn(c, token, 200)
      case 'invalid':
        // Never the address: a failed login is not evidence about who typed it.
        logger.info('login failed', { route: routeOf(c), status: 401 })
        return c.json(fail('invalid_credentials'), 401)
      case 'throttled':
        logger.info('auth throttled', { route: routeOf(c), status: 429 })
        return tooManyAttempts(c, result.retryAfterSeconds)
    }
  })

  // The user means to leave this browser: the cookie is cleared and the answer is 200 even when
  // the database cannot close the session (it then ends by itself after 7 idle days at most).
  app.post('/logout', async (c) => {
    const tokenHash = presented(c)
    if (tokenHash !== null) {
      try {
        await store.revokeSession(tokenHash)
      } catch (error) {
        const unreachable = connectionFailureOf(error)
        const log = unreachable === undefined ? logger.error : logger.warn
        log('logout could not revoke the session', {
          route: routeOf(c),
          ...dbErrorContext(unreachable ?? error),
          status: 200,
        })
      }
    }
    c.header('Set-Cookie', clearSessionCookie(cookie))
    return c.json(ok(null))
  })

  app.get('/me', requireSession(store, cookie), (c) => {
    const user = c.get('user')
    return c.json(
      ok({
        user: {
          id: user.userId,
          email: user.email,
          displayName: user.displayName,
          locale: user.locale,
        },
      }),
    )
  })

  return app
}
