// Saving a project as a company template and the list of those saved from it (decision 0033 §3), for
// whoever may change its roles. Nothing is written into the project and no lock is taken before the
// function that saves: it locks the account, asks the rights again and copies the document itself.
import type { ProjectScope, ScopedDb } from '@qualitek/db/query'
import { changerNames } from '@qualitek/engine'
import { withFieldErrors } from '../../field-errors.ts'
import type { Logger } from '../../logger.ts'
import type { RateLimiter } from '../../packages/rate-limit.ts'
import type { FoundBy, RolesAccess } from '../access/route-access.ts'
import { replyOk, type ProjectReply } from '../project-reply.ts'
import type { BeforeScope } from '../project-route.ts'
import type { FieldProblem, TemplateSaveInput } from '../validation.ts'
import { checkTemplate } from './checks.ts'
import { failureReply } from './outcomes.ts'
import { projectTemplates, saveTemplate, templateDraft, type OwnTemplate } from './sql.ts'

/** For the database functions, which find the user from it themselves. */
export interface Entered {
  readonly tokenHash: Buffer
}

export const NAME_ARGUMENT: Readonly<Record<string, FieldProblem>> = {
  p_name: { field: 'name', rule: 'invalid_characters' },
}

export const passTokenHash: BeforeScope<undefined, Entered> = ({ tokenHash }) =>
  Promise.resolve({ ok: true, value: { tokenHash } })

/** The limit, so its answer says nothing about the project. */
export const beforeSave =
  (deps: {
    readonly limiter: RateLimiter
    readonly logger: Logger
  }): BeforeScope<TemplateSaveInput, Entered> =>
  ({ tokenHash, userId }) => {
    const decision = deps.limiter.take(userId)
    if (decision.ok) return Promise.resolve({ ok: true, value: { tokenHash } })
    deps.logger.warn('template saving rate limited', { userId })
    const { retryAfterSeconds } = decision
    return Promise.resolve({
      ok: false,
      reply: { ok: false, status: 429, code: 'rate_limited', retryAfterSeconds },
    })
  }

type Asked = FoundBy<RolesAccess>

/** With the names of those who saved them; null for somebody who can no longer be named. */
async function told(
  tx: ScopedDb,
  { userId }: ProjectScope,
  { access }: Asked,
  templates: readonly OwnTemplate[],
): Promise<readonly object[]> {
  const people = [...new Set(templates.map((t) => t.created_by))]
  const names = await changerNames(tx, { access, userId }, people)
  return templates.map((t) => ({
    ...{ id: t.template_id, name: t.name, createdAt: t.created_at },
    createdBy: names.get(t.created_by) ?? null,
  }))
}

export const projectTemplatesHandler = async (
  tx: ScopedDb,
  scope: ProjectScope,
  _input: undefined,
  { tokenHash }: Entered,
  asked: Asked,
): Promise<ProjectReply> => {
  const templates = await projectTemplates(tx, { tokenHash, projectId: scope.projectId })
  return replyOk({ templates: await told(tx, scope, asked, templates) })
}

export const saveHandler =
  (logger: Logger) =>
  async (
    tx: ScopedDb,
    scope: ProjectScope,
    { id, name }: TemplateSaveInput,
    { tokenHash }: Entered,
    asked: Asked,
  ): Promise<ProjectReply> => {
    const { userId, projectId } = scope
    const caller = { tokenHash, projectId }
    const draft = await templateDraft(tx, caller)
    if (draft.outcome !== 'ready') return failureReply(draft.outcome)
    const { problems, logged } = checkTemplate(draft.document)
    if (problems.length > 0) {
      const codes = problems.map(({ code }) => code)
      const invalid = logged.length === 0 ? {} : { invalid: logged }
      logger.warn('template rejected', { userId, projectId, codes, ...invalid })
      return { ok: false, status: 422, code: 'template_rejected', details: { problems } }
    }
    const definitionVersionId = draft.definition_version_id
    const called = await withFieldErrors(NAME_ARGUMENT, () =>
      saveTemplate(tx, caller, { id, name, definitionVersionId }),
    )
    if (!called.ok) {
      const details = { fields: [called.problem] }
      return { ok: false, status: 400, code: 'validation_failed', details }
    }
    const saved = called.value
    if (saved.outcome !== 'saved' && saved.outcome !== 'replayed') {
      return failureReply(saved.outcome)
    }
    const [template] = await told(tx, scope, asked, [saved])
    return replyOk({ template }, saved.outcome === 'saved' ? 201 : 200, () => {
      logger.info(`template ${saved.outcome}`, { userId, projectId, templateId: id })
    })
  }
