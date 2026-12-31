// POST /api/projects/:projectId/install/template: a project is started with a company template (decision
// 0033 §4). Before the scope the template is read and worked out; inside it the steps are those of an
// installation (install-handler.ts), so it can be undone like one and uses up one of them.
import type { ProjectScope, ScopedDb } from '@qualitek/db/query'
import type { BeforeScope, ProjectErrorReply, ProjectReply } from '../project-route.ts'
import {
  computeTemplate,
  type TemplateCache,
  type TemplateEntry,
  type TemplateOutcome,
} from '../templates/compute.ts'
import { failureReply } from '../templates/outcomes.ts'
import { enter, type Entered, type InstallDeps } from './before-scope.ts'
import type { TemplateInstallInput } from './input.ts'
import { setTemplateDefinition } from './install-sql.ts'
import { startProject, type Start } from './install-handler.ts'
import { conflict, replyBroken, type Actor } from './replies.ts'

export interface TemplateInstallDeps extends InstallDeps {
  readonly known: TemplateCache
}

export interface EnteredTemplate extends Entered {
  /** Missing when the project had a definition already: the scope then decides. */
  readonly template: { readonly name: string; readonly entry: TemplateEntry } | undefined
}

function refused(
  { logger }: InstallDeps,
  actor: Actor,
  outcome: Exclude<TemplateOutcome, { kind: 'ready' }>,
): ProjectErrorReply {
  if (outcome.kind === 'internal') {
    return replyBroken(logger, actor, outcome.reason, outcome.trace)
  }
  const { problems, logged } = outcome
  logger.warn('template install rejected', {
    userId: actor.userId,
    projectId: actor.projectId,
    codes: problems.map(({ code }) => code),
    ...(logged.length === 0 ? {} : { invalid: logged }),
  })
  return { ok: false, status: 422, code: 'template_rejected', details: { problems } }
}

/**
 * A project that has a definition is not asked about the template: whoever repeats a request whose answer
 * was lost gets it, although the template was removed since.
 */
export const beforeTemplateInstall =
  (deps: TemplateInstallDeps): BeforeScope<TemplateInstallInput, EnteredTemplate> =>
  async (ctx) => {
    const result = await enter(deps, ctx)
    if (!result.ok) return result
    const { entered, project } = result
    if (project.isDemo) return { ok: false, reply: conflict('demo_project') }
    if (project.hasDefinition) return { ok: true, value: { ...entered, template: undefined } }

    const { templateId } = ctx.input
    const before = deps.known.get(templateId)
    const found = await deps.store.templateForProject({
      ...{ tokenHash: ctx.tokenHash, projectId: ctx.projectId, templateId },
      withDocument: before === undefined,
    })
    if (found.outcome !== 'ready') return { ok: false, reply: failureReply(found.outcome) }
    const outcome = before ?? computeTemplate(found.document ?? {})
    if (before === undefined) deps.known.set(templateId, outcome)
    if (outcome.kind !== 'ready') return { ok: false, reply: refused(deps, ctx, outcome) }
    return {
      ok: true,
      value: { ...entered, template: { name: found.name, entry: outcome.entry } },
    }
  }

export const templateInstallHandler =
  (deps: InstallDeps) =>
  (
    tx: ScopedDb,
    scope: ProjectScope,
    { id, templateId }: TemplateInstallInput,
    before: EnteredTemplate,
  ): Promise<ProjectReply> => {
    const { tokenHash, template } = before
    const start: Start | undefined = template && {
      source: 'template',
      ...template.entry,
      impact: { ...template.entry.impact, template: { id: templateId, name: template.name } },
      activate: () => setTemplateDefinition(tx, tokenHash, scope.projectId, id, templateId),
      logged: { templateId },
    }
    const isSame = (stored: { readonly templateId: string | null }): boolean =>
      stored.templateId === templateId
    return startProject({ tx, scope, deps, id, before }, isSame, start)
  }
