// Company templates (decision 0033): saving a project as one and the list of those saved from it, inside
// the project for whoever may change its roles; the list of the account, another name and removal, for its
// owners. The database functions decide who may. The log says ids only, never a name or the document.
import type { Hono } from 'hono'
import type { AuthEnv, requireSession } from '../../auth/routes.ts'
import { fail, ok } from '../../envelope.ts'
import { withFieldErrors } from '../../field-errors.ts'
import type { Logger } from '../../logger.ts'
import { createRateLimiter, type RateLimiter } from '../../packages/rate-limit.ts'
import { readJsonObject } from '../../request-body.ts'
import type { RolesAccess } from '../access/route-access.ts'
import { isAccountOwner } from '../account-owner.ts'
import { createAtOnce } from '../at-once.ts'
import type { ChangeSlots } from '../change-slots.ts'
import { parseId } from '../ids.ts'
import { replyForbidden, replyNotFound, sendError } from '../project-reply.ts'
import { projectRoute, type ProjectRouteDeps } from '../project-route.ts'
import type { ProjectStore } from '../project-store.ts'
import {
  validateTemplateRename,
  validateTemplateSave,
  type TemplateSaveInput,
} from '../validation.ts'
import {
  beforeSave,
  NAME_ARGUMENT,
  passTokenHash,
  projectTemplatesHandler,
  saveHandler,
  type Entered,
} from './handlers.ts'
import { failureReply } from './outcomes.ts'
import type { AccountTemplate, TemplateStore } from './store.ts'

/** Savings one person may ask for in an hour: each checks a whole definition on the main thread. */
export const TEMPLATE_REQUEST_LIMIT = 20
export const TEMPLATE_SAVES_AT_ONCE = 1

export const createTemplateLimiter = (): RateLimiter =>
  createRateLimiter({ now: () => performance.now(), limit: TEMPLATE_REQUEST_LIMIT })

export function projectTemplateRoutes(
  app: Hono<AuthEnv>,
  scoped: ProjectRouteDeps,
  deps: { readonly limiter: RateLimiter; readonly logger: Logger },
): void {
  projectRoute<undefined, Entered, undefined, RolesAccess>(app, scoped, {
    method: 'get',
    path: '/templates',
    mode: 'read',
    access: { kind: 'roles' },
    beforeScope: passTokenHash,
    handler: projectTemplatesHandler,
  })
  projectRoute<TemplateSaveInput, Entered, undefined, RolesAccess>(app, scoped, {
    method: 'post',
    path: '/templates',
    mode: 'write',
    access: { kind: 'roles' },
    validate: validateTemplateSave,
    atOnce: createAtOnce(TEMPLATE_SAVES_AT_ONCE),
    beforeScope: beforeSave(deps),
    handler: saveHandler(deps.logger),
  })
}

const told = (t: AccountTemplate): object => ({
  ...{ id: t.template_id, name: t.name, createdAt: t.created_at, createdBy: t.created_by_name },
  ...{ sourceProjectName: t.source_project_name, packages: t.packages },
})

export interface AccountTemplateDeps {
  readonly store: TemplateStore & Pick<ProjectStore, 'myAccounts'>
  readonly changes: ChangeSlots
  readonly session: ReturnType<typeof requireSession>
  readonly logger: Logger
}

const PATH = '/api/accounts/:accountId/templates'

export function accountTemplateRoutes(app: Hono<AuthEnv>, deps: AccountTemplateDeps): void {
  const { store, changes, session, logger } = deps

  app.get(PATH, session, async (c) => {
    const accountId = parseId(c.req.param('accountId'))
    if (accountId === null) return sendError(c, replyNotFound)
    const tokenHash = c.get('tokenHash')
    // The list is empty for whoever may not have it and does not say why; the role does. An account
    // seen only through a project has no role: not found, as in every account function.
    const account = (await store.myAccounts(tokenHash)).find((a) => a.id === accountId)
    if (account === undefined || account.role === null) return sendError(c, replyNotFound)
    if (!isAccountOwner(account.role)) return sendError(c, replyForbidden)
    if (account.status !== 'active') return sendError(c, failureReply('account_inactive'))
    const templates = await store.accountTemplates({ tokenHash, accountId })
    return c.json(ok({ templates: templates.map(told) }))
  })

  app.post(`${PATH}/:templateId/rename`, session, async (c) => {
    const accountId = parseId(c.req.param('accountId'))
    const templateId = parseId(c.req.param('templateId'))
    if (accountId === null || templateId === null) return sendError(c, replyNotFound)
    const body = await readJsonObject(c)
    if (body === null) return c.json(fail('invalid_request'), 400)
    const input = validateTemplateRename(body)
    if (!input.ok) return c.json(fail('validation_failed', { fields: input.fields }), 400)
    const { userId } = c.get('user')
    const args = { tokenHash: c.get('tokenHash'), accountId, templateId, ...input.value }
    const called = await withFieldErrors(NAME_ARGUMENT, () =>
      changes.run({ key: accountId, person: userId }, () => store.renameTemplate(args)),
    )
    if (!called.ok) return c.json(fail('validation_failed', { fields: [called.problem] }), 400)
    const result = called.value
    if (result.outcome !== 'renamed') return sendError(c, failureReply(result.outcome))
    // The row keeps no trace of the name before: only the log says who changed it.
    if (result.changed) logger.info('template renamed', { userId, accountId, templateId })
    return c.json(ok({ template: told(result) }))
  })

  app.post(`${PATH}/:templateId/remove`, session, async (c) => {
    const accountId = parseId(c.req.param('accountId'))
    const templateId = parseId(c.req.param('templateId'))
    if (accountId === null || templateId === null) return sendError(c, replyNotFound)
    if ((await readJsonObject(c)) === null) return c.json(fail('invalid_request'), 400)
    const { userId } = c.get('user')
    const args = { tokenHash: c.get('tokenHash'), accountId, templateId }
    const result = await changes.run({ key: accountId, person: userId }, () =>
      store.removeTemplate(args),
    )
    if (result.outcome !== 'removed') return sendError(c, failureReply(result.outcome))
    if (result.changed) logger.info('template removed', { userId, accountId, templateId })
    return c.json(ok({}))
  })
}
