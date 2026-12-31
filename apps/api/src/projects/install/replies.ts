// Error answers of installing and undoing (decision 0012 §6, §7).
import type { ErrorTrace } from '../../error-trace.ts'
import type { Logger } from '../../logger.ts'
import { replyForbidden, replyNotFound, type ProjectErrorReply } from '../project-reply.ts'

export type ConflictCode =
  | 'already_installed'
  | 'already_reverted'
  | 'conflict'
  | 'demo_project'
  | 'install_in_use'
  | 'install_limit_reached'
  | 'install_not_current'
  | 'install_reverted'
  | 'member_inactive'
  | 'project_archived'
  | 'revert_limit_reached'
  | 'state_changed'
  | 'template_gone'

export const conflict = (code: ConflictCode): ProjectErrorReply => ({
  ok: false,
  status: 409,
  code,
})

export interface Actor {
  readonly userId: string
  readonly projectId: string
}

/**
 * A broken agreement between this API and the database, or a fault of the server's own: logged at
 * `error` with ids and a fixed word saying what broke (and, for an unexpected error, where in the
 * code), answered with 500; everything rolls back.
 */
export function replyBroken(
  logger: Logger,
  actor: Actor,
  reason: string,
  trace?: ErrorTrace,
): ProjectErrorReply {
  logger.error('package install broken', {
    userId: actor.userId,
    projectId: actor.projectId,
    reason,
    ...(trace === undefined ? {} : { trace }),
  })
  return { ok: false, status: 500, code: 'internal_error' }
}

/** The answer to an outcome of the database functions other than the one hoped for. */
export function outcomeReply(logger: Logger, actor: Actor, outcome: string): ProjectErrorReply {
  switch (outcome) {
    case 'not_authenticated':
      return { ok: false, status: 401, code: 'not_authenticated' }
    case 'not_found':
      return replyNotFound
    case 'forbidden':
      return replyForbidden
    case 'member_inactive':
      return conflict('member_inactive')
    case 'in_use':
      return conflict('install_in_use')
    case 'demo_project':
    case 'template_gone':
      return conflict(outcome)
    default:
      // no_admin_role, invalid_install, invalid_revert, or a word this version does not know.
      return replyBroken(logger, actor, outcome)
  }
}
