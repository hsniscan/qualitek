// What a change of a table does before the project scope opens (as roles/before-scope.ts): whether the
// person of the session is the one the page asks for, their request limit, then the shape of the column.
// All of it needs nothing but what is in memory.
import { parseNewColumn, type NewColumn } from '@qualitek/engine'
import type { Logger } from '../../logger.ts'
import type { RateLimiter } from '../../packages/rate-limit.ts'
import { samePerson } from '../../records/same-person.ts'
import type { BeforeScope } from '../project-route.ts'
import type { AddInput, DesignParams, TableRevertInput } from './input.ts'
import { refusalReply } from './outcomes.ts'

export interface Entered {
  /** For the database functions, which find the user from it themselves. */
  readonly tokenHash: Buffer
  readonly startedAt: number
}
export interface EnteredColumn extends Entered {
  readonly column: NewColumn
}

export interface EnterDeps {
  readonly limiter: RateLimiter
  readonly logger: Logger
}
interface Table {
  readonly viewId: string
}

export const beforeDesign: BeforeScope<undefined, undefined, DesignParams> = ({ userId, params }) =>
  samePerson({ userId, input: { person: params?.person } })

/** Neither says anything about the project. What somebody else's page sends is not counted for this person. */
const enter =
  <I extends AddInput | TableRevertInput>({
    limiter,
    logger,
  }: EnterDeps): BeforeScope<I, Entered, Table> =>
  async ({ tokenHash, userId, input }) => {
    const asked = await samePerson({ userId, input })
    if (!asked.ok) return asked
    const decision = limiter.take(userId)
    if (decision.ok) {
      return { ok: true, value: { tokenHash, startedAt: performance.now() } }
    }
    logger.warn('table change rate limited', { userId })
    const { retryAfterSeconds } = decision
    return {
      ok: false,
      reply: { ok: false, status: 429, code: 'rate_limited', retryAfterSeconds },
    }
  }

export const beforeTableRevert = (deps: EnterDeps): BeforeScope<TableRevertInput, Entered, Table> =>
  enter(deps)

export const beforeAdd =
  (deps: EnterDeps): BeforeScope<AddInput, EnteredColumn, Table> =>
  async (ctx) => {
    const entered = await enter<AddInput>(deps)(ctx)
    if (!entered.ok) return entered
    const parsed = parseNewColumn(ctx.input.column)
    if (!parsed.ok) return { ok: false, reply: refusalReply(parsed) }
    return { ok: true, value: { ...entered.value, column: parsed.column } }
  }
