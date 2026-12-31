// POST /api/projects/:projectId/install inside the scope (decision 0012 §3 C). One transaction, no
// heavy work: lock, decide under the lock, write the version, the patch and the operation, make the
// version current, and give the caller the admin roles last. Any answer but success undoes it all.
// That the caller owns the account was asked by the gate; the lock asks it again under the lock.
// startProject is the whole of it, for a company template too (template-handler.ts, decision 0033 §4).
import type { ProjectScope, ScopedDb } from '@qualitek/db/query'
import { withProjectName, type NamedInstall } from '../../packages/install-compute.ts'
import { replyNotFound, replyOk, type ProjectReply } from '../project-route.ts'
import { readProjectState } from '../project-view.ts'
import type { Entered, EnteredInstall, InstallDeps } from './before-scope.ts'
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
  type InstallSource,
  type StoredPatch,
} from './install-sql.ts'
import { conflict, outcomeReply, replyBroken } from './replies.ts'

const sameSet = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((id) => b.includes(id))

const sameList = (a: readonly string[] | null, b: readonly string[]): boolean =>
  a !== null && a.length === b.length && a.every((value, i) => value === b[i])

/** One request inside its scope. */
interface Request {
  readonly tx: ScopedDb
  readonly scope: ProjectScope
  readonly deps: InstallDeps
  /** Of the installation. */
  readonly id: string
  readonly before: Entered
}

/** What the project is started with, worked out before the scope, with the placeholder name. */
export interface Start extends NamedInstall {
  readonly source: InstallSource
  readonly impact: Readonly<Record<string, unknown>>
  readonly adminRoles: readonly string[]
  /** Puts the version in force once its rows are written: 'activated' or why not. */
  readonly activate: () => Promise<string>
  /** Which one it is, for the log. */
  readonly logged: Readonly<Record<string, unknown>>
}

async function answer(
  { tx, scope, deps, before, id }: Request,
  createdAt: Date,
  status: 200 | 201,
  committed?: () => void,
): Promise<ProjectReply> {
  const state = await readProjectState(tx, scope, before.accountName, deps.packages.catalog)
  if (state === null) return replyNotFound
  const packages = state.project.packages.map(({ id: key, version }) => ({ id: key, version }))
  const install = { id, createdAt: createdAt.toISOString(), packages }
  return replyOk({ install, project: state.project }, status, committed)
}

async function write(request: Request, start: Start, projectName: string): Promise<ProjectReply> {
  const { tx, scope, deps, id, before } = request
  const { logger } = deps
  const named = withProjectName(start, projectName)
  if (named === null) return replyBroken(logger, scope, 'name_operation')

  const versionId = await insertVersion(tx, scope, named.definition, start.source)
  const createdAt = await insertInstallPatch(tx, scope, {
    id,
    versionId,
    patch: named.patch,
    impact: { ...start.impact, rolesGranted: start.adminRoles },
  })
  // Not in this project (looked up under the lock), so the id belongs to a patch elsewhere.
  if (createdAt === null) return conflict('conflict')
  await insertInstallOperation(tx, scope, id)
  const set = await start.activate()
  if (set !== 'activated') return outcomeReply(logger, scope, set)

  const roles = await grantRoles(tx, before.tokenHash, scope.projectId, id)
  if (roles.outcome !== 'granted') return outcomeReply(logger, scope, roles.outcome)
  if (!sameList(roles.roleKeys, start.adminRoles)) return replyBroken(logger, scope, 'roles_differ')

  return answer(request, createdAt, 201, () => {
    logger.info(start.source === 'template' ? 'template install' : 'package install', {
      userId: scope.userId,
      projectId: scope.projectId,
      installId: id,
      ...start.logged,
      rolesGranted: start.adminRoles,
      ms: Math.round(performance.now() - before.startedAt),
    })
  })
}

/**
 * Under the lock: a repeated request gets its first answer, a project that has a definition or has used
 * up its installations is refused, and otherwise it is started. `isSame` says whether a stored
 * installation of the same person is of what this request asks for.
 */
export async function startProject(
  request: Request,
  isSame: (stored: StoredPatch) => boolean,
  start: Start | undefined,
): Promise<ProjectReply> {
  const { tx, scope, deps, id, before } = request
  const lock = await lockProject(tx, before.tokenHash, scope.projectId)
  if (!lock.locked) return outcomeReply(deps.logger, scope, lock.outcome)
  if (lock.status !== 'active') return conflict('project_archived')

  const stored = await findPatch(tx, scope.projectId, id)
  if (stored !== undefined) {
    const isRepeat = isInstall(stored) && stored.decidedBy === scope.userId && isSame(stored)
    if (!isRepeat) return conflict('conflict')
    if (stored.resultId === lock.definitionId) return answer(request, stored.createdAt, 200)
    return conflict(stored.reverted ? 'install_reverted' : 'conflict')
  }
  if (lock.definitionId !== null) return conflict('already_installed')
  // Undone by another request after beforeScope saw a definition, and nothing was worked out.
  if (start === undefined) return conflict('state_changed')
  if ((await countInstalls(tx, scope.projectId)) >= INSTALL_LIMIT) {
    return conflict('install_limit_reached')
  }
  return write(request, start, lock.name)
}

export const installHandler =
  (deps: InstallDeps) =>
  (
    tx: ScopedDb,
    scope: ProjectScope,
    { id, packages }: InstallInput,
    before: EnteredInstall,
  ): Promise<ProjectReply> => {
    const { entry, tokenHash } = before
    const start: Start | undefined = entry && {
      source: 'package_install',
      ...entry,
      impact: { ...entry.impact, packages: entry.packages },
      activate: () => setDefinition(tx, tokenHash, scope.projectId, id),
      logged: { packages: entry.packages.map((p) => `${p.id}@${p.version}`) },
    }
    const isSame = (stored: StoredPatch): boolean => sameSet(stored.packageIds, packages)
    return startProject({ tx, scope, deps, id, before }, isSame, start)
  }
