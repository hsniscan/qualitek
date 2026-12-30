// Opening a demo project, or starting it again, and deleting it for good (decision 0026 §5). Both work on the
// account: the database functions decide who may, and only they delete the one before. The project is filled in the
// same request; whatever cuts that off, the same request sent again writes the rest.
import type { Hono } from 'hono'
import type { AuthEnv, requireSession } from '../auth/routes.ts'
import { fail, ok } from '../envelope.ts'
import { withFieldErrors } from '../field-errors.ts'
import type { ChangeSlotLimits, ChangeSlots } from '../projects/change-slots.ts'
import { parseId } from '../projects/ids.ts'
import { projectListItem } from '../projects/project-list.ts'
import {
  replyForbidden,
  replyNotFound,
  sendError,
  type ProjectErrorReply,
} from '../projects/project-reply.ts'
import type { DEMO_OPEN_FAILURES } from '../projects/project-store.ts'
import { validateProjectCreate } from '../projects/validation.ts'
import { readJsonObject } from '../request-body.ts'
import { fillDemo, type FillDeps } from './fill.ts'
import type { Sample } from './sample.ts'

/**
 * One demo project at a time in this server; the next one waits here, without a connection. A person has one more
 * waiting for a request that is sent again and one for another tab. Inside it every part of the records asks for a place
 * of those that write many (decision 0018 §4).
 */
export const DEMO_PLACE: ChangeSlotLimits = {
  slots: 1,
  queuePerPerson: 2,
  waitMs: 20_000,
  outer: true,
}

export interface DemoDeps extends FillDeps {
  readonly session: ReturnType<typeof requireSession>
  readonly changes: ChangeSlots
  /** Null: the packages folder has none, and no demo project is opened. */
  readonly sample: Sample | null
  readonly place: ChangeSlots
}

const conflict = (code: string): ProjectErrorReply => ({ ok: false, status: 409, code })

const REFUSALS: Readonly<Record<(typeof DEMO_OPEN_FAILURES)[number], ProjectErrorReply>> = {
  not_authenticated: { ok: false, status: 401, code: 'not_authenticated' },
  not_found: replyNotFound,
  forbidden: replyForbidden,
  account_inactive: conflict('account_inactive'),
  conflict: conflict('conflict'),
  demo_cleaning: conflict('demo_cleaning'),
}

interface OpenInput {
  readonly id: string
  readonly timezone: string
  readonly name: string
  readonly replaces: string | null
}

const LOCALES = ['tr', 'en'] as const

/** The id and the time zone by the rules of every other project; the name is the sample's, in the language asked for. */
function readOpen(
  body: Readonly<Record<string, unknown>>,
  sample: Sample,
): OpenInput | { readonly fields: readonly object[] } {
  const locale = LOCALES.find((one) => one === body['locale'])
  const said = body['replaces'] ?? null
  const replaces = said === null ? null : parseId(said)
  const { id, timezone } = body
  const checked = validateProjectCreate({ id, timezone, name: sample.name[locale ?? 'tr'] })
  if (checked.ok && locale !== undefined && (said === null || replaces !== null)) {
    return {
      id: checked.value.id,
      name: checked.value.name,
      timezone: checked.value.timezone,
      replaces,
    }
  }
  return {
    fields: [
      ...(checked.ok ? [] : checked.fields),
      ...(locale === undefined ? [{ field: 'locale', rule: 'invalid' }] : []),
      ...(said !== null && replaces === null ? [{ field: 'replaces', rule: 'invalid' }] : []),
    ],
  }
}

export function demoRoutes(app: Hono<AuthEnv>, deps: DemoDeps): void {
  const { store, session, changes, sample, place, logger } = deps

  app.post('/api/accounts/:accountId/demo', session, async (c) => {
    const accountId = parseId(c.req.param('accountId'))
    if (accountId === null) return sendError(c, replyNotFound)
    const body = await readJsonObject(c)
    if (body === null) return c.json(fail('invalid_request'), 400)
    if (sample === null) return sendError(c, conflict('demo_unavailable'))
    const input = readOpen(body, sample)
    if ('fields' in input) return c.json(fail('validation_failed', { fields: input.fields }), 400)
    const tokenHash = c.get('tokenHash')
    const { userId } = c.get('user')

    return place.run({ key: accountId, person: userId }, async () => {
      const startedAt = performance.now()
      const called = await withFieldErrors(
        { p_timezone: { field: 'timezone', rule: 'invalid' } },
        () => store.openDemo({ tokenHash, accountId, ...input, sample: sample.mark }),
      )
      if (!called.ok) return c.json(fail('validation_failed', { fields: [called.problem] }), 400)
      const opened = called.value
      if (!('project' in opened)) return sendError(c, REFUSALS[opened.outcome])
      const { outcome, project, demoReady, replaced } = opened
      if (outcome === 'created')
        logger.info('demo project opened', { userId, accountId, projectId: project.id, replaced })
      // Somebody else's request opened the one that exists, and it fills it.
      if (outcome !== 'demo_exists' && !demoReady) {
        const stopped = await fillDemo(deps, { tokenHash, userId, sample, project })
        if (stopped?.code === 'conflict') {
          // A scope says only that nobody gets in; the account says why. As its own old project it is never opened.
          const at = { tokenHash, accountId, ...input, replaces: input.id, sample: sample.mark }
          const why = await store.openDemo(at)
          return sendError(c, 'project' in why ? stopped : REFUSALS[why.outcome])
        }
        if (stopped !== null) return sendError(c, stopped)
        const ms = Math.round(performance.now() - startedAt)
        logger.info('demo project filled', { userId, projectId: project.id, ms })
      }
      const now = (await store.myProjects(tokenHash)).find(({ id }) => id === project.id)
      // Deleted between the two calls.
      if (now === undefined) return sendError(c, REFUSALS.conflict)
      const answer = { project: { ...projectListItem(now), accountId } }
      return c.json(ok(answer), outcome === 'created' ? 201 : 200)
    })
  })

  app.post('/api/accounts/:accountId/demo/:projectId/delete', session, async (c) => {
    const accountId = parseId(c.req.param('accountId'))
    const projectId = parseId(c.req.param('projectId'))
    if (accountId === null || projectId === null) return sendError(c, replyNotFound)
    if ((await readJsonObject(c)) === null) return c.json(fail('invalid_request'), 400)
    const { userId } = c.get('user')
    const args = { tokenHash: c.get('tokenHash'), accountId, projectId }
    const result = await changes.run({ key: accountId, person: userId }, () =>
      store.deleteDemo(args),
    )
    if (result.outcome !== 'deleted') return sendError(c, REFUSALS[result.outcome])
    if (result.changed) logger.info('demo project deleted', { userId, accountId, projectId })
    return c.json(ok({}))
  })
}
