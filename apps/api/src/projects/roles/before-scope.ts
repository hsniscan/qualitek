// What a role change does before the project scope opens (decision 0014 §15): the person's request
// limit, then the shape of the change. Both need nothing but what is in memory. The change itself is
// worked out inside the scope: the definition cannot be read before the database let the person in
// (decision 0014, "Bilinen sınırlar"), and it is done before the lock.
import { parseRoleChange, type RoleChange } from '@qualitek/engine'
import type { Logger } from '../../logger.ts'
import type { RateLimiter } from '../../packages/rate-limit.ts'
import type { BeforeScope } from '../project-route.ts'
import type { ChangeInput, RevertInput } from './input.ts'
import { refusalReply } from './replies.ts'

export interface Entered {
  /** For the database functions, which find the user from it themselves. */
  readonly tokenHash: Buffer
  readonly startedAt: number
}
export interface EnteredChange extends Entered {
  readonly change: RoleChange
}

export interface EnterDeps {
  readonly limiter: RateLimiter
  readonly logger: Logger
}

/** The limit first, so its answer says nothing about the project. */
const enter =
  <I>({ limiter, logger }: EnterDeps): BeforeScope<I, Entered> =>
  ({ tokenHash, userId }) => {
    const decision = limiter.take(userId)
    if (decision.ok) {
      return Promise.resolve({ ok: true, value: { tokenHash, startedAt: performance.now() } })
    }
    logger.warn('role change rate limited', { userId })
    const { retryAfterSeconds } = decision
    return Promise.resolve({
      ok: false,
      reply: { ok: false, status: 429, code: 'rate_limited', retryAfterSeconds },
    })
  }

export const beforeRevert = (deps: EnterDeps): BeforeScope<RevertInput, Entered> => enter(deps)

export const beforeChange =
  (deps: EnterDeps): BeforeScope<ChangeInput, EnteredChange> =>
  async (ctx) => {
    const entered = await enter<ChangeInput>(deps)(ctx)
    if (!entered.ok) return entered
    const parsed = parseRoleChange(ctx.input.change)
    if (!parsed.ok) return { ok: false, reply: refusalReply(parsed, {}) }
    return { ok: true, value: { ...entered.value, change: parsed.change } }
  }
