// The people of one project (decision 0013 §12): the list, parties, invitations and memberships.
// Every route is registered with projectRoute, whose gate asks the person's level first (decision
// 0014 §11). That is only an early answer: who may do what is decided by the database functions
// alone (rule 6), which ask again under their lock; a handler only turns their outcome into an
// answer. The log says which operation, by whom, on which id: never an address, a name, the link or
// its key.
import type { Hono } from 'hono'
import type { ProjectScope, ScopedDb } from '@qualitek/db/query'
import type { AuthEnv } from '../auth/routes.ts'
import { withFieldErrors } from '../field-errors.ts'
import type { Logger } from '../logger.ts'
import type { PeopleAccess } from '../projects/access/route-access.ts'
import {
  projectRoute,
  replyOk,
  type BeforeScope,
  type ProjectErrorReply,
  type ProjectReply,
  type ProjectRouteDeps,
  type Validated,
} from '../projects/project-route.ts'
import type { FieldProblem } from '../projects/validation.ts'
import {
  validateInvitation,
  validateInvitationId,
  validateMemberChange,
  validateMemberId,
  validateParty,
  validatePartyChange,
  validateRoleChoice,
} from './input.ts'
import { inviteLink, newInviteKey } from './invite-key.ts'
import { failureReply } from './outcomes.ts'
import {
  addParty,
  createInvitation,
  deactivateMember,
  joinProject,
  readInvitation,
  readInvitations,
  readMember,
  readMembers,
  readParties,
  readParty,
  readRoles,
  revokeInvitation,
  setMember,
  updateParty,
  type Caller,
} from './project-people-sql.ts'
import type { PeopleLevel } from './views.ts'

export interface ProjectPeopleDeps {
  readonly appOrigin: string
  readonly logger: Logger
}

interface Before {
  readonly tokenHash: Buffer
}

/** The database functions find the user from the session themselves (decision 0013 §12). */
const passTokenHash = <I>(): BeforeScope<I, Before> => {
  return ({ tokenHash }) => Promise.resolve({ ok: true, value: { tokenHash } })
}

export const NAME_REFUSED: FieldProblem = { field: 'name', rule: 'invalid_characters' }
const EMAIL_REFUSED: FieldProblem = { field: 'email', rule: 'invalid' }

/** The transaction is over after a refused argument; the error answer rolls it back. */
export const fieldReply = (problem: FieldProblem): ProjectErrorReply => ({
  ok: false,
  status: 400,
  code: 'validation_failed',
  details: { fields: [problem] },
})

async function people(tx: ScopedDb, caller: Caller, level: PeopleLevel): Promise<ProjectReply> {
  const roles = await readRoles(tx, caller)
  const members = await readMembers(tx, caller)
  const invitations = await readInvitations(tx, caller)
  // Last: a party that one of them names is never closed (decision 0034 §4), so every party named above is in this list.
  const parties = await readParties(tx, caller.projectId)
  return replyOk({ level, members, invitations, parties, roles })
}

/** One request's handler: the session and project as the database functions take them. */
type Work<I> = (
  tx: ScopedDb,
  caller: Caller,
  input: I,
  scope: ProjectScope,
) => Promise<ProjectReply>

export function projectPeopleRoutes(
  app: Hono<AuthEnv>,
  scoped: ProjectRouteDeps,
  { appOrigin, logger }: ProjectPeopleDeps,
): void {
  const write = <I>(
    path: string,
    level: PeopleLevel,
    validate: (body: Record<string, unknown>) => Validated<I>,
    work: Work<I>,
  ): void => {
    projectRoute<I, Before>(app, scoped, {
      method: 'post',
      path,
      mode: 'write',
      access: { kind: 'people', level },
      validate,
      beforeScope: passTokenHash<I>(),
      handler: (tx, scope, input, { tokenHash }) =>
        work(tx, { tokenHash, projectId: scope.projectId }, input, scope),
    })
  }
  /** The log line of finished work; runs after the commit. */
  const done =
    (message: string, scope: ProjectScope, target: Readonly<Record<string, string>>) =>
    (): void => {
      logger.info(message, { userId: scope.userId, projectId: scope.projectId, ...target })
    }

  projectRoute<undefined, Before, undefined, PeopleAccess>(app, scoped, {
    method: 'get',
    path: '/people',
    mode: 'read',
    access: { kind: 'people', level: 'manager' },
    beforeScope: passTokenHash<undefined>(),
    handler: (tx, scope, _input, { tokenHash }, { level }) =>
      people(tx, { tokenHash, projectId: scope.projectId }, level),
  })

  write('/parties', 'manager', validateParty, async (tx, caller, input, scope) => {
    const called = await withFieldErrors({ p_name: NAME_REFUSED }, () =>
      addParty(tx, caller, input),
    )
    if (!called.ok) return fieldReply(called.problem)
    const result = called.value
    if (!result.ok) return failureReply(result.outcome)
    const isReopened = result.outcome === 'reopened'
    const by = isReopened ? { name: input.name } : { id: input.id }
    const party = await readParty(tx, caller.projectId, by)
    const status = result.outcome === 'created' ? 201 : 200
    return replyOk({ party }, status, done(`party ${result.outcome}`, scope, { partyId: party.id }))
  })

  write('/parties/update', 'manager', validatePartyChange, async (tx, caller, input, scope) => {
    const called = await withFieldErrors({ p_name: NAME_REFUSED }, () =>
      updateParty(tx, caller, input),
    )
    if (!called.ok) return fieldReply(called.problem)
    if (!called.value.ok) return failureReply(called.value.outcome)
    const party = await readParty(tx, caller.projectId, { id: input.partyId })
    return replyOk({ party }, 200, done('party updated', scope, { partyId: input.partyId }))
  })

  write('/invitations', 'manager', validateInvitation, async (tx, caller, input, scope) => {
    const key = newInviteKey()
    const called = await withFieldErrors({ p_email: EMAIL_REFUSED }, () =>
      createInvitation(tx, caller, input, key.tokenHash),
    )
    if (!called.ok) return fieldReply(called.problem)
    const result = called.value
    if (!result.ok) return failureReply(result.outcome)
    const created = result.outcome === 'created'
    const invitation = await readInvitation(tx, caller, input.id)
    // Only the first answer has the link: the key is stored nowhere, and a repeated request made
    // a new one that opens nothing.
    const link = created ? inviteLink(appOrigin, key) : null
    return replyOk(
      { invitation, link, replaced: result.replaced },
      created ? 201 : 200,
      done(`invitation ${result.outcome}`, scope, { invitationId: input.id }),
    )
  })

  write(
    '/invitations/revoke',
    'manager',
    validateInvitationId,
    async (tx, caller, input, scope) => {
      const result = await revokeInvitation(tx, caller, input.invitationId)
      if (!result.ok) return failureReply(result.outcome)
      return replyOk(null, 200, done('invitation revoked', scope, input))
    },
  )

  write('/members/update', 'manager', validateMemberChange, async (tx, caller, input, scope) => {
    const result = await setMember(tx, caller, input)
    if (!result.ok) return failureReply(result.outcome)
    const { memberId } = input
    const member = await readMember(tx, caller, { memberId })
    return replyOk({ member }, 200, done('member updated', scope, { memberId }))
  })

  write('/members/deactivate', 'manager', validateMemberId, async (tx, caller, input, scope) => {
    const result = await deactivateMember(tx, caller, input.memberId)
    if (!result.ok) return failureReply(result.outcome)
    return replyOk(null, 200, done('member deactivated', scope, input))
  })

  write('/members/join', 'owner', validateRoleChoice, async (tx, caller, input, scope) => {
    const result = await joinProject(tx, caller, input)
    if (!result.ok) return failureReply(result.outcome)
    const member = await readMember(tx, caller, { userId: scope.userId })
    return replyOk({ member }, 200, done('member joined', scope, { memberId: member.id }))
  })
}
