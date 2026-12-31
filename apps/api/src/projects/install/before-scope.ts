// What installing and undoing do before the project scope opens (decision 0012 §3 B): the person's
// request limit, then the checks that only save work. The checks that count are repeated inside the
// scope, under the lock.
import type { Logger } from '../../logger.ts'
import type { InstallEntry, InstallOutcome } from '../../packages/install-compute.ts'
import type { PackagesDeps } from '../../packages/setup.ts'
import { isAccountOwner } from '../account-owner.ts'
import {
  replyForbidden,
  replyNotFound,
  type BeforeScope,
  type ProjectErrorReply,
} from '../project-route.ts'
import type { MyProject, ProjectStore } from '../project-store.ts'
import type { InstallInput, RevertInput } from './input.ts'
import { replyBroken, type Actor } from './replies.ts'

export interface InstallDeps {
  readonly store: ProjectStore
  readonly packages: PackagesDeps
  readonly logger: Logger
}

/** What the handlers need from outside the scope. */
export interface Entered {
  /** For the database functions, which find the user from it themselves. */
  readonly tokenHash: Buffer
  readonly accountName: string
  /** performance.now() when the request passed the limit; for the log. */
  readonly startedAt: number
}

export interface EnteredInstall extends Entered {
  /** Missing when the project was already installed and the set is not in the cache. */
  readonly entry: InstallEntry | undefined
}

type EnterResult =
  | { readonly ok: true; readonly entered: Entered; readonly project: MyProject }
  | { readonly ok: false; readonly reply: ProjectErrorReply }

/** The limit first, so its answer says nothing about the project; then visibility and ownership. */
export async function enter(
  { store, packages, logger }: InstallDeps,
  { tokenHash, userId, projectId }: Actor & { readonly tokenHash: Buffer },
): Promise<EnterResult> {
  const decision = packages.limiter.take(userId)
  if (!decision.ok) {
    logger.warn('install rate limited', { userId })
    const { retryAfterSeconds } = decision
    return { ok: false, reply: { ok: false, status: 429, code: 'rate_limited', retryAfterSeconds } }
  }
  const startedAt = performance.now()
  const project = (await store.myProjects(tokenHash)).find((p) => p.id === projectId)
  if (project === undefined) return { ok: false, reply: replyNotFound }
  const account = (await store.myAccounts(tokenHash)).find((a) => a.id === project.accountId)
  if (account === undefined) return { ok: false, reply: replyNotFound }
  if (!isAccountOwner(account.role)) return { ok: false, reply: replyForbidden }
  return { ok: true, project, entered: { tokenHash, accountName: account.name, startedAt } }
}

/** The 422 (or 500) for a set that cannot be installed, with its log line. */
function refused(
  logger: Logger,
  actor: Actor,
  outcome: Exclude<InstallOutcome, { kind: 'ready' }>,
): ProjectErrorReply {
  if (outcome.kind === 'internal') {
    return replyBroken(logger, actor, outcome.reason, outcome.trace)
  }
  logger.warn('package install rejected', {
    userId: actor.userId,
    projectId: actor.projectId,
    codes: outcome.problems.map((p) => p.code),
    ...(outcome.logged.length === 0 ? {} : { invalid: outcome.logged }),
  })
  return {
    ok: false,
    status: 422,
    code: 'install_rejected',
    details: { problems: outcome.problems },
  }
}

/**
 * A project that already has a definition never costs a computation: its set is taken from the
 * cache when it is there and left out when it is not. The scope then decides (a repeated request, a
 * second installation, or a project undone in the meantime).
 */
export const beforeInstall =
  (deps: InstallDeps): BeforeScope<InstallInput, EnteredInstall> =>
  async (ctx) => {
    const result = await enter(deps, ctx)
    if (!result.ok) return result
    const { installs } = deps.packages
    const ids = ctx.input.packages
    if (result.project.hasDefinition) {
      const known = installs.peek(ids)
      const entry = known?.kind === 'ready' ? known.entry : undefined
      return { ok: true, value: { ...result.entered, entry } }
    }
    const outcome = installs.resolve(ids)
    if (outcome.kind !== 'ready') return { ok: false, reply: refused(deps.logger, ctx, outcome) }
    return { ok: true, value: { ...result.entered, entry: outcome.entry } }
  }

export const beforeRevert =
  (deps: InstallDeps): BeforeScope<RevertInput, Entered> =>
  async (ctx) => {
    const result = await enter(deps, ctx)
    return result.ok ? { ok: true, value: result.entered } : result
  }
