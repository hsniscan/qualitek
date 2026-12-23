// The people of a company account (decision 0013 §8, §12): who is in it, its owners, and removing
// someone from it and all its projects. Only an account owner; the database functions decide.
import { Hono, type Context } from 'hono'
import type { AuthStore } from '../auth/auth-store.ts'
import { requireSession, type AuthEnv } from '../auth/routes.ts'
import type { CookieSettings } from '../auth/session-token.ts'
import { fail, ok } from '../envelope.ts'
import type { Logger } from '../logger.ts'
import { isAccountOwner } from '../projects/account-owner.ts'
import type { ChangeSlots } from '../projects/change-slots.ts'
import { parseId } from '../projects/ids.ts'
import { sendError } from '../projects/project-route.ts'
import type { ProjectStore } from '../projects/project-store.ts'
import { readJsonObject } from '../request-body.ts'
import { validateUserId } from './input.ts'
import { failureReply, type Failure } from './outcomes.ts'
import type { AccountTarget, PeopleStore } from './people-store.ts'

export interface AccountPeopleDeps {
  readonly people: PeopleStore
  readonly projects: Pick<ProjectStore, 'myAccounts'>
  readonly changes: ChangeSlots
  readonly sessions: AuthStore
  readonly cookie: CookieSettings
  readonly logger: Logger
}

type Done = { readonly ok: true; readonly data: unknown } | { ok: false; outcome: Failure }

const PEOPLE_PATH = '/api/accounts/:accountId/people'

/** The routes of this file, mounted by createApp at '/'. */
export function accountPeopleRoutes(deps: AccountPeopleDeps): Hono<AuthEnv> {
  const { people, projects, changes, logger } = deps
  const app = new Hono<AuthEnv>()
  const session = requireSession(deps.sessions, deps.cookie)
  const refuse = (c: Context<AuthEnv>, outcome: Failure): Response =>
    sendError(c, failureReply(outcome))

  app.get(PEOPLE_PATH, session, async (c) => {
    const accountId = parseId(c.req.param('accountId'))
    if (accountId === null) return refuse(c, 'not_found')
    const tokenHash = c.get('tokenHash')
    // The two lists give no row to anyone but an owner and do not say why; the role does. An
    // account seen only through a project has no role: not found, as in every account function.
    const account = (await projects.myAccounts(tokenHash)).find((a) => a.id === accountId)
    if (account === undefined || account.role === null) return refuse(c, 'not_found')
    if (!isAccountOwner(account.role)) return refuse(c, 'forbidden')
    const list = await people.accountPeople(tokenHash, accountId)
    // An owner is always in the list; without one the ownership ended between the two calls.
    if (list.length === 0) return refuse(c, 'not_found')
    const events = await people.accountEvents(tokenHash, accountId)
    return c.json(ok({ people: list, events }))
  })

  /** A change to one person of the account; `message` is the log line of a success. */
  const change = (
    path: string,
    message: string,
    work: (target: AccountTarget) => Promise<Done>,
  ): void => {
    app.post(`/api/accounts/:accountId${path}`, session, async (c) => {
      const accountId = parseId(c.req.param('accountId'))
      if (accountId === null) return refuse(c, 'not_found')
      const body = await readJsonObject(c)
      if (body === null) return c.json(fail('invalid_request'), 400)
      const input = validateUserId(body)
      if (!input.ok) return c.json(fail('validation_failed', { fields: input.fields }), 400)
      const { userId } = input.value
      const person = c.get('user').userId
      const target = { tokenHash: c.get('tokenHash'), accountId, userId }
      const result = await changes.run({ key: accountId, person }, () => work(target))
      if (!result.ok) return refuse(c, result.outcome)
      logger.info(message, { userId: person, accountId, targetUserId: userId })
      return c.json(ok(result.data))
    })
  }

  change('/owners/add', 'account owner added', async (target) => {
    const result = await people.addOwner(target)
    return result.ok ? { ok: true, data: null } : result
  })
  change('/owners/remove', 'account owner removed', async (target) => {
    const result = await people.removeOwner(target)
    return result.ok ? { ok: true, data: null } : result
  })
  change('/people/remove', 'person removed from account', async (target) => {
    const result = await people.removePerson(target)
    return result.ok ? { ok: true, data: result.removed } : result
  })
  return app
}
