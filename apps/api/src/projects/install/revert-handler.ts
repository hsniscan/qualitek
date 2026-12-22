// POST /api/projects/:projectId/install/revert inside the scope (decision 0012 §5). Undoing an
// installation empties the project's current definition and every member's roles; the version, the
// installation's patch and the memberships stay (rule 4). Refused once the project holds anything
// the installation did not write, and on the project's last installation.
import type { ProjectScope, ScopedDb } from '@qualitek/db/query'
import { isAccountOwner } from '../account-owner.ts'
import { replyNotFound, replyOk, type ProjectReply } from '../project-route.ts'
import { readProjectState } from '../project-view.ts'
import type { Entered, InstallDeps } from './before-scope.ts'
import type { RevertInput } from './input.ts'
import {
  clearRoles,
  countInstalls,
  countRoleHolders,
  findPatch,
  INSTALL_LIMIT,
  insertRevertOperation,
  insertRevertPatch,
  isInstall,
  lockProject,
  setDefinition,
  type StoredPatch,
} from './install-sql.ts'
import { conflict, outcomeReply, replyBroken, replyForbidden } from './replies.ts'
import { holdsOtherRows } from './table-classes.ts'

/** One request inside its scope. */
interface Request {
  readonly tx: ScopedDb
  readonly scope: ProjectScope
  readonly deps: InstallDeps
  readonly input: RevertInput
  readonly before: Entered
}

async function answer(
  { tx, scope, deps, before }: Request,
  status: 200 | 201,
  committed?: () => void,
): Promise<ProjectReply> {
  const state = await readProjectState(tx, scope, before.accountName, deps.packages.catalog)
  return state === null ? replyNotFound : replyOk({ project: state.project }, status, committed)
}

/** Whether the stored patch is this very request, sent before by the same person. */
const isRepeat = (stored: StoredPatch, scope: ProjectScope, input: RevertInput): boolean =>
  stored.status === 'reverted' &&
  stored.revertsId === input.installId &&
  stored.decidedBy === scope.userId

async function write(
  request: Request,
  install: StoredPatch & { readonly resultId: string },
): Promise<ProjectReply> {
  const { tx, scope, deps, input, before } = request
  const { projectId, userId } = scope
  // The revert row is frozen once written, so the number is counted before the roles go.
  const rolesCleared = await countRoleHolders(tx, projectId)
  const inserted = await insertRevertPatch(tx, scope, {
    id: input.id,
    installId: install.id,
    versionId: install.resultId,
    rolesCleared,
  })
  // Not in this project (looked up under the lock), so the id belongs to a patch elsewhere.
  if (!inserted) return conflict('conflict')
  await insertRevertOperation(tx, scope, input.id, install.id)

  // Emptied before app_project_uninstall_roles, which works only without a current definition.
  const set = await setDefinition(tx, before.tokenHash, projectId, input.id)
  if (set !== 'emptied') return outcomeReply(deps.logger, scope, set)
  const cleared = await clearRoles(tx, before.tokenHash, projectId, input.id)
  if (cleared.outcome !== 'cleared') return outcomeReply(deps.logger, scope, cleared.outcome)
  if (cleared.rolesCleared !== rolesCleared) return replyBroken(deps.logger, scope, 'roles_differ')

  return answer(request, 201, () => {
    deps.logger.info('package install reverted', {
      userId,
      projectId,
      installId: install.id,
      revertId: input.id,
      rolesCleared,
    })
  })
}

export const revertHandler =
  (deps: InstallDeps) =>
  async (
    tx: ScopedDb,
    scope: ProjectScope,
    input: RevertInput,
    before: Entered,
  ): Promise<ProjectReply> => {
    const { projectId } = scope
    if (!isAccountOwner(scope.accountRole)) return replyForbidden
    const lock = await lockProject(tx, before.tokenHash, projectId)
    if (!lock.locked) return outcomeReply(deps.logger, scope, lock.outcome)
    if (lock.status !== 'active') return conflict('project_archived')

    const request = { tx, scope, deps, input, before }
    const stored = await findPatch(tx, projectId, input.id)
    if (stored !== undefined) {
      return isRepeat(stored, scope, input) ? answer(request, 200) : conflict('conflict')
    }

    const install = await findPatch(tx, projectId, input.installId)
    if (install === undefined || !isInstall(install)) return replyNotFound
    if (install.reverted) return conflict('already_reverted')
    if (install.resultId !== lock.definitionId) return conflict('install_not_current')
    if ((await countInstalls(tx, projectId)) >= INSTALL_LIMIT) {
      return conflict('revert_limit_reached')
    }
    if (await holdsOtherRows(tx, projectId)) return conflict('install_in_use')
    return write(request, install)
  }
