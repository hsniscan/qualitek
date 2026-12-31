// A field that is added to a group and stands in every item of it (decision 0031, "6b-5'in tarifi", Parça B): what it has
// of its own; all else is as of a column that is added (handlers.ts). The change is stored as one of those, its field
// written as the history and the lists of the roles write it: <group>.<field>.
import { jsonEqual, type JsonValue } from '@qualitek/definition'
import type { ProjectScope, ScopedDb } from '@qualitek/db/query'
import { checkOpened, planAddGroupField } from '@qualitek/engine'
import type { Logger } from '../../logger.ts'
import type { ProjectReply } from '../project-reply.ts'
import { readDocument } from '../roles/change-sql.ts'
import { personOf } from '../roles/person.ts'
import type { EnteredGroupField } from './before-scope.ts'
import { changeTable, type TableRequest } from './flow.ts'
import { isSameOpen, newIds, type Asked } from './handlers.ts'
import type { AddInput, GroupParams } from './input.ts'
import { failureReply } from './outcomes.ts'

export const groupFieldHandler =
  (logger: Logger) =>
  async (
    tx: ScopedDb,
    scope: ProjectScope,
    { id, baseVersionId, open, confirmed }: AddInput,
    { tokenHash, startedAt, column }: EnteredGroupField,
    { access, params }: Pick<Asked, 'access'> & { readonly params: GroupParams },
  ): Promise<ProjectReply> => {
    const { viewId: view, group } = params
    const request: TableRequest = { tx, scope, tokenHash, logger, startedAt, id, confirmed }
    const asked = column as typeof column & JsonValue
    return changeTable(request, {
      action: 'add_column',
      view,
      revertsId: null,
      isSame: ({ status }, told) =>
        status === 'applied' &&
        told.action === 'add_column' &&
        told.field.startsWith(`${group}.`) &&
        told.column !== undefined &&
        jsonEqual(told.column, asked) &&
        isSameOpen(told.open ?? [], open),
      stale: 'definition_changed',
      prepare: async () => {
        if (scope.definitionVersionId !== baseVersionId) return failureReply('definition_changed')
        const definition = await readDocument(tx, scope.projectId, baseVersionId)
        const add = { view, group, column, open }
        const plan = planAddGroupField(definition, add, newIds(), personOf(scope), access.compiled)
        if (!plan.ok) return plan
        const opened = open.length === 0 ? {} : { open: [...open] }
        const field = `${group}.${plan.field}`
        return {
          ok: true,
          baseId: baseVersionId,
          definition: plan.definition,
          patch: plan.patch,
          told: {
            action: 'add_column',
            view,
            type: plan.recordType,
            field,
            column: asked,
            ...opened,
          },
          effect: plan.effect,
          check: (person) => checkOpened(plan, person),
        }
      },
    })
  }
