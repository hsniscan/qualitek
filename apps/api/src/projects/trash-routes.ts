// Deleting a project and opening it again (decision 0026 §2). Both work on the account and not
// inside the project: no scope opens in a deleted one. The database functions decide who may, and
// compare the written name; every refusal has its answer in the tables below.
import type { Hono } from 'hono'
import { z } from 'zod'
import type { requireSession, AuthEnv } from '../auth/routes.ts'
import { fail, ok } from '../envelope.ts'
import type { Logger } from '../logger.ts'
import { readJsonObject } from '../request-body.ts'
import type { ChangeSlots } from './change-slots.ts'
import { parseId } from './ids.ts'
import {
  replyForbidden,
  replyNotFound,
  sendError,
  type ProjectErrorReply,
} from './project-reply.ts'
import type { ProjectStore, DELETE_FAILURES, RESTORE_FAILURES } from './project-store.ts'

export type Refusals<T extends string> = Readonly<Record<T, ProjectErrorReply>>

export const conflict = (code: string): ProjectErrorReply => ({ ok: false, status: 409, code })

/** What every one of these functions may answer to somebody who may not (TRASH_FAILURES). */
export const COMMON = {
  not_authenticated: { ok: false, status: 401, code: 'not_authenticated' },
  not_found: replyNotFound,
  forbidden: replyForbidden,
  account_inactive: conflict('account_inactive'),
} as const

const DELETE_REFUSALS: Refusals<(typeof DELETE_FAILURES)[number]> = {
  ...COMMON,
  name_mismatch: conflict('name_mismatch'),
  // A demo project is deleted its own way (demo/routes.ts).
  demo_project: conflict('demo_project'),
}
const RESTORE_REFUSALS: Refusals<(typeof RESTORE_FAILURES)[number]> = {
  ...COMMON,
  expired: conflict('project_restore_expired'),
  limit_reached: conflict('limit_reached'),
}

/** Longer than any name may be, however its letters are written; the rest is the database's to say. */
const WRITTEN_MAX = 1000

/** What the person wrote, untouched. PostgreSQL text takes neither NUL nor half a character. */
export const writtenName = z.object({
  name: z
    .string()
    .max(WRITTEN_MAX)
    .refine((name) => !name.includes('\u0000') && name.isWellFormed()),
})

export interface TrashDeps {
  readonly store: Pick<ProjectStore, 'deleteProject' | 'restoreProject'>
  readonly changes: ChangeSlots
  readonly session: ReturnType<typeof requireSession>
  readonly logger: Logger
}

const PATH = '/api/accounts/:accountId/projects/:projectId'

export function projectTrashRoutes(app: Hono<AuthEnv>, deps: TrashDeps): void {
  const { store, changes, session, logger } = deps

  app.post(`${PATH}/delete`, session, async (c) => {
    const accountId = parseId(c.req.param('accountId'))
    const projectId = parseId(c.req.param('projectId'))
    if (accountId === null || projectId === null) return sendError(c, replyNotFound)
    const body = await readJsonObject(c)
    const input = writtenName.safeParse(body, { reportInput: false })
    if (!input.success) return c.json(fail('invalid_request'), 400)
    const { userId } = c.get('user')
    const args = { tokenHash: c.get('tokenHash'), accountId, projectId, name: input.data.name }
    const result = await changes.run({ key: accountId, person: userId }, () =>
      store.deleteProject(args),
    )
    if (result.outcome !== 'deleted') return sendError(c, DELETE_REFUSALS[result.outcome])
    // Opening it again clears the row: only the log says who deleted it and who opened it. Somebody
    // who asked after it was done did neither.
    if (result.changed) logger.info('project deleted', { userId, accountId, projectId })
    return c.json(ok({ restoreUntil: result.restoreUntil.toISOString() }))
  })

  app.post(`${PATH}/restore`, session, async (c) => {
    const accountId = parseId(c.req.param('accountId'))
    const projectId = parseId(c.req.param('projectId'))
    if (accountId === null || projectId === null) return sendError(c, replyNotFound)
    if ((await readJsonObject(c)) === null) return c.json(fail('invalid_request'), 400)
    const { userId } = c.get('user')
    const args = { tokenHash: c.get('tokenHash'), accountId, projectId }
    const result = await changes.run({ key: accountId, person: userId }, () =>
      store.restoreProject(args),
    )
    if (result.outcome !== 'restored') return sendError(c, RESTORE_REFUSALS[result.outcome])
    if (result.changed) logger.info('project restored', { userId, accountId, projectId })
    return c.json(ok({ codeDropped: result.codeDropped }))
  })
}
