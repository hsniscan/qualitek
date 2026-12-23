// The invited person's side (decision 0013 §5, §6, §12). Both routes are POST and take the link's
// key in the body: a GET would change nothing but could be followed by a link preview, and an
// address ends up in logs. Neither the key, its hashes nor an address is logged. Each database
// call is a statement of its own (people-store.ts), so the counter of unknown keys stays written
// whatever this answers.
import { Hono, type Context } from 'hono'
import type { AuthStore } from '../auth/auth-store.ts'
import { ipKeyReader, type IpKeyDeps } from '../auth/ip-key.ts'
import { requireSession, type AuthEnv } from '../auth/routes.ts'
import type { CookieSettings } from '../auth/session-token.ts'
import { fail, ok } from '../envelope.ts'
import type { Logger } from '../logger.ts'
import type { ChangeSlots } from '../projects/change-slots.ts'
import { sendError } from '../projects/project-route.ts'
import { readJsonObject } from '../request-body.ts'
import { routeOf } from '../route-label.ts'
import { inviteKeyHash } from './invite-key.ts'
import { failureReply } from './outcomes.ts'
import type { AcceptResult, PeopleStore } from './people-store.ts'

export interface InvitationDeps {
  readonly people: PeopleStore
  readonly changes: ChangeSlots
  readonly address: IpKeyDeps
  readonly sessions: AuthStore
  readonly cookie: CookieSettings
  readonly logger: Logger
}

/** The routes of this file, mounted by createApp at '/api/invitations'. */
export function invitationRoutes(deps: InvitationDeps): Hono<AuthEnv> {
  const { people, changes, logger } = deps
  const app = new Hono<AuthEnv>()
  const ipKey = ipKeyReader(deps.address)

  function throttled(c: Context<AuthEnv>, retryAfterSeconds: number): Response {
    logger.info('invitation throttled', { route: routeOf(c), status: 429 })
    return sendError(c, failureReply('throttled', { retryAfterSeconds }))
  }

  // Without a session: the page shows what the invitation is before the person signs in.
  app.post('/preview', async (c) => {
    const body = await readJsonObject(c)
    if (body === null) return c.json(fail('invalid_request'), 400)
    const key = inviteKeyHash(body['token'])
    // The same answer as an unknown key, without asking the database.
    if (key === null) return c.json(ok({ state: 'not_found', invitation: null }))
    const result = await people.previewInvitation(key, ipKey(c))
    if (result.state === 'throttled') return throttled(c, result.retryAfterSeconds)
    const invitation = result.state === 'open' ? result.invitation : null
    return c.json(ok({ state: result.state, invitation }))
  })

  function refused(c: Context<AuthEnv>, result: AcceptResult & { readonly ok: false }): Response {
    const { outcome, projectId, invitationId, retryAfterSeconds } = result
    if (outcome === 'throttled') return throttled(c, retryAfterSeconds ?? 1)
    // Someone holds a link made for another address (§5): worth seeing, without the addresses.
    const log = outcome === 'email_mismatch' ? logger.warn : logger.info
    log('invitation refused', { userId: c.get('user').userId, invitationId, outcome })
    return sendError(c, failureReply(outcome, projectId === null ? {} : { projectId }))
  }

  app.post('/accept', requireSession(deps.sessions, deps.cookie), async (c) => {
    const body = await readJsonObject(c)
    if (body === null) return c.json(fail('invalid_request'), 400)
    const inviteKey = inviteKeyHash(body['token'])
    if (inviteKey === null) return sendError(c, failureReply('not_found'))
    // The project is not known before the invitation is read, so the key is the person too.
    const { userId } = c.get('user')
    const of = { key: userId, person: userId }
    const args = { tokenHash: c.get('tokenHash'), inviteKey, ipKey: ipKey(c) }
    const result = await changes.run(of, () => people.acceptInvitation(args))
    if (!result.ok) return refused(c, result)
    const { outcome, projectId, invitationId } = result
    logger.info(`invitation ${outcome}`, {
      userId,
      projectId,
      invitationId,
    })
    return c.json(ok({ projectId }), outcome === 'accepted' ? 201 : 200)
  })
  return app
}
