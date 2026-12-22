// POST /api/projects/:projectId/roles/change and .../roles/revert inside the scope: what each of them
// has of its own (decision 0014 §13); the steps they share are in flow.ts.
import { randomBytes } from 'node:crypto'
import { jsonEqual, type JsonValue } from '@qualitek/definition'
import type { ProjectScope, ScopedDb } from '@qualitek/db/query'
import { planRoleChange, planRoleRevert, type AccessPerson } from '@qualitek/engine'
import type { Logger } from '../../logger.ts'
import { isAccountOwner } from '../account-owner.ts'
import type { ProjectReply } from '../project-reply.ts'
import type { Entered, EnteredChange } from './before-scope.ts'
import { findChange, isRoleChange, readDocument } from './change-sql.ts'
import { changeRoles, type RoleRequest, type RoleWork } from './flow.ts'
import type { ChangeInput, RevertInput } from './input.ts'
import { failureReply, refusalReply } from './replies.ts'

/** The person as the scope found them; asked again under the lock. */
export const personOf = (scope: ProjectScope): AccessPerson => ({
  accountOwner: isAccountOwner(scope.accountRole),
  isMember: scope.isMember,
  roleKeys: scope.roleKeys,
  partyId: scope.partyId,
  people: null,
})

/**
 * The id of a new role. Never from the request and never one that says anything: a role made again
 * under an old name is another role, and nobody who had the old one gets it.
 */
const newRoleId = (): string => `role_${randomBytes(6).toString('hex')}`

export const changeHandler =
  (logger: Logger) =>
  async (
    tx: ScopedDb,
    scope: ProjectScope,
    { id, baseVersionId, confirmed }: ChangeInput,
    { tokenHash, startedAt, change }: EnteredChange,
  ): Promise<ProjectReply> => {
    const request: RoleRequest = { tx, scope, tokenHash, logger, startedAt, id, confirmed }
    const intent = change as unknown as JsonValue
    const work: RoleWork = {
      action: change.kind,
      revertsId: null,
      intent: { change: intent },
      isSame: ({ status, impact }) =>
        status === 'applied' && impact?.change !== undefined && jsonEqual(impact.change, intent),
      stale: 'definition_changed',
      prepare: async () => {
        if (scope.definitionVersionId !== baseVersionId) return failureReply('definition_changed')
        const definition = await readDocument(tx, scope.projectId, baseVersionId)
        const newRole = newRoleId()
        const plan = planRoleChange(definition, change, { person: personOf(scope), newRole })
        if (!plan.ok) return refusalReply(plan, definition, newRole)
        const isNew = change.kind === 'create' || change.kind === 'copy'
        const moveTo = change.kind === 'remove' ? (change.move_to ?? null) : null
        return {
          ok: true,
          plan,
          definition,
          baseId: baseVersionId,
          newRole: isNew ? newRole : undefined,
          moveTo,
        }
      },
    }
    return changeRoles(request, work)
  }

export const roleRevertHandler =
  (logger: Logger) =>
  async (
    tx: ScopedDb,
    scope: ProjectScope,
    { id, patchId, confirmed }: RevertInput,
    { tokenHash, startedAt }: Entered,
  ): Promise<ProjectReply> => {
    const { projectId } = scope
    const request: RoleRequest = { tx, scope, tokenHash, logger, startedAt, id, confirmed }
    const work: RoleWork = {
      action: 'revert',
      revertsId: patchId,
      intent: {},
      isSame: ({ status, revertsId }) => status === 'reverted' && revertsId === patchId,
      stale: 'not_latest',
      prepare: async () => {
        const undone = await findChange(tx, projectId, patchId)
        if (undone === undefined) return failureReply('not_found')
        // Only what wrote the definition in force: anything since would be lost with it.
        if (!isRoleChange(undone) || undone.resultId !== scope.definitionVersionId) {
          return failureReply('not_latest')
        }
        const definition = await readDocument(tx, projectId, undone.resultId)
        const previous = await readDocument(tx, projectId, undone.baseId)
        const plan = planRoleRevert(definition, previous, personOf(scope))
        if (!plan.ok) return refusalReply(plan, definition)
        if (plan.patch.ops.length > 0 && !jsonEqual(plan.definition, previous)) {
          throw new Error('taking a role change back does not give the definition before it')
        }
        const baseId = undone.resultId
        return { ok: true, plan, definition, baseId, newRole: undefined, moveTo: null }
      },
    }
    return changeRoles(request, work)
  }
