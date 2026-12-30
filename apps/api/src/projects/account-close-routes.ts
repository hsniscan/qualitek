// Closing a company account and opening it again (decision 0026 §6). The database functions decide who
// may, compare the written name and count the projects and the accounts; every refusal has its answer
// in the tables below.
import type { Hono } from 'hono'
import type { requireSession, AuthEnv } from '../auth/routes.ts'
import { fail, ok } from '../envelope.ts'
import type { Logger } from '../logger.ts'
import { readJsonObject } from '../request-body.ts'
import type { ChangeSlots } from './change-slots.ts'
import { parseId } from './ids.ts'
import { replyNotFound, sendError } from './project-reply.ts'
import type { CLOSE_FAILURES, ProjectStore, REOPEN_FAILURES } from './project-store.ts'
import { COMMON, conflict, writtenName, type Refusals } from './trash-routes.ts'

const CLOSE_REFUSALS: Refusals<(typeof CLOSE_FAILURES)[number]> = {
  ...COMMON,
  projects_left: conflict('account_projects_left'),
  name_mismatch: conflict('name_mismatch'),
}
const REOPEN_REFUSALS: Refusals<(typeof REOPEN_FAILURES)[number]> = {
  ...COMMON,
  expired: conflict('account_reopen_expired'),
  limit_reached: conflict('account_reopen_limit'),
  creator_limit_reached: conflict('account_reopen_creator_limit'),
}

export interface AccountCloseDeps {
  readonly store: Pick<ProjectStore, 'closeAccount' | 'reopenAccount'>
  readonly changes: ChangeSlots
  readonly session: ReturnType<typeof requireSession>
  readonly logger: Logger
}

export function accountCloseRoutes(app: Hono<AuthEnv>, deps: AccountCloseDeps): void {
  const { store, changes, session, logger } = deps

  app.post('/api/accounts/:accountId/close', session, async (c) => {
    const accountId = parseId(c.req.param('accountId'))
    if (accountId === null) return sendError(c, replyNotFound)
    const input = writtenName.safeParse(await readJsonObject(c), { reportInput: false })
    if (!input.success) return c.json(fail('invalid_request'), 400)
    const { userId } = c.get('user')
    const args = { tokenHash: c.get('tokenHash'), accountId, name: input.data.name }
    const result = await changes.run({ key: accountId, person: userId }, () =>
      store.closeAccount(args),
    )
    if (result.outcome !== 'closed') return sendError(c, CLOSE_REFUSALS[result.outcome])
    // Opening it again clears the row: only the log says who closed it and who opened it.
    if (result.changed) logger.info('account closed', { userId, accountId })
    return c.json(ok({ reopenUntil: result.reopenUntil.toISOString() }))
  })

  app.post('/api/accounts/:accountId/reopen', session, async (c) => {
    const accountId = parseId(c.req.param('accountId'))
    if (accountId === null) return sendError(c, replyNotFound)
    if ((await readJsonObject(c)) === null) return c.json(fail('invalid_request'), 400)
    const { userId } = c.get('user')
    const args = { tokenHash: c.get('tokenHash'), accountId }
    const result = await changes.run({ key: accountId, person: userId }, () =>
      store.reopenAccount(args),
    )
    if (result.outcome !== 'reopened') return sendError(c, REOPEN_REFUSALS[result.outcome])
    if (result.changed) logger.info('account reopened', { userId, accountId })
    return c.json(ok({}))
  })
}
