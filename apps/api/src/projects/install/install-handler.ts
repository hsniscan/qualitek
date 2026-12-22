// POST /api/projects/:projectId/install inside the scope (decision 0012 §3 C). One transaction, no
// heavy work: lock, decide under the lock, write the version, the patch and the operation, make the
// version current, and give the caller the admin roles last. Any answer but success undoes it all.
import type { ProjectScope, ScopedDb } from '@qualitek/db/query'
import { withProjectName, type InstallEntry } from '../../packages/install-compute.ts'
import { isAccountOwner } from '../account-owner.ts'
import { replyNotFound, replyOk, type ProjectReply } from '../project-route.ts'
import { readProjectState } from '../project-view.ts'
import type { EnteredInstall, InstallDeps } from './before-scope.ts'
import type { InstallInput } from './input.ts'
import {
  countInstalls,
  findPatch,
  grantRoles,
  INSTALL_LIMIT,
  insertInstallOperation,
  insertInstallPatch,
  insertVersion,
  isInstall,
  lockProject,
  setDefinition,
  type StoredPatch,
} from './install-sql.ts'
import { conflict, outcomeReply, replyBroken, replyForbidden } from './replies.ts'

const sameSet = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((id) => b.includes(id))

const sameList = (a: readonly string[] | null, b: readonly string[]): boolean =>
  a !== null && a.length === b.length && a.every((value, i) => value === b[i])

/** One request inside its scope. */
interface Request {
  readonly tx: ScopedDb
  readonly scope: ProjectScope
  readonly deps: InstallDeps
  readonly input: InstallInput
  readonly before: EnteredInstall
}

async function answer(
  { tx, scope, deps, before, input }: Request,
  createdAt: Date,
  status: 200 | 201,
  committed?: () => void,
): Promise<ProjectReply> {
  const state = await readProjectState(tx, scope, before.accountName, deps.packages.catalog)
  if (state === null) return replyNotFound
  const packages = state.project.packages.map(({ id, version }) => ({ id, version }))
  const install = { id: input.id, createdAt: createdAt.toISOString(), packages }
  return replyOk({ install, project: state.project }, status, committed)
}

/** Whether the stored patch is this very request, sent before by the same person. */
const isRepeat = (stored: StoredPatch, scope: ProjectScope, input: InstallInput): boolean =>
  isInstall(stored) &&
  stored.decidedBy === scope.userId &&
  sameSet(stored.packageIds, input.packages)

async function write(
  request: Request,
  entry: InstallEntry,
  projectName: string,
): Promise<ProjectReply> {
  const { tx, scope, deps, input, before } = request
  const { logger } = deps
  const named = withProjectName(entry, projectName)
  if (named === null) return replyBroken(logger, scope, 'name_operation')

  const versionId = await insertVersion(tx, scope, named.definition)
  const createdAt = await insertInstallPatch(tx, scope, {
    id: input.id,
    versionId,
    patch: named.patch,
    impact: { ...entry.impact, packages: entry.packages, rolesGranted: entry.adminRoles },
  })
  // Not in this project (looked up under the lock), so the id belongs to a patch elsewhere.
  if (createdAt === null) return conflict('conflict')
  await insertInstallOperation(tx, scope, input.id)
  const set = await setDefinition(tx, before.tokenHash, scope.projectId, input.id)
  if (set !== 'activated') return outcomeReply(logger, scope, set)

  const roles = await grantRoles(tx, before.tokenHash, scope.projectId, input.id)
  if (roles.outcome !== 'granted') return outcomeReply(logger, scope, roles.outcome)
  if (!sameList(roles.roleKeys, entry.adminRoles)) return replyBroken(logger, scope, 'roles_differ')

  return answer(request, createdAt, 201, () => {
    logger.info('package install', {
      userId: scope.userId,
      projectId: scope.projectId,
      installId: input.id,
      packages: entry.packages.map((p) => `${p.id}@${p.version}`),
      rolesGranted: entry.adminRoles,
      ms: Math.round(performance.now() - before.startedAt),
    })
  })
}

export const installHandler =
  (deps: InstallDeps) =>
  async (
    tx: ScopedDb,
    scope: ProjectScope,
    input: InstallInput,
    before: EnteredInstall,
  ): Promise<ProjectReply> => {
    if (!isAccountOwner(scope.accountRole)) return replyForbidden
    const lock = await lockProject(tx, before.tokenHash, scope.projectId)
    if (!lock.locked) return outcomeReply(deps.logger, scope, lock.outcome)
    if (lock.status !== 'active') return conflict('project_archived')

    const request = { tx, scope, deps, input, before }
    const stored = await findPatch(tx, scope.projectId, input.id)
    if (stored !== undefined) {
      if (!isRepeat(stored, scope, input)) return conflict('conflict')
      if (stored.resultId === lock.definitionId) return answer(request, stored.createdAt, 200)
      return conflict(stored.reverted ? 'install_reverted' : 'conflict')
    }
    if (lock.definitionId !== null) return conflict('already_installed')
    // Undone by another request after beforeScope saw it installed, and the set was not cached.
    if (before.entry === undefined) return conflict('state_changed')
    if ((await countInstalls(tx, scope.projectId)) >= INSTALL_LIMIT) {
      return conflict('install_limit_reached')
    }
    return write(request, before.entry, lock.name)
  }
