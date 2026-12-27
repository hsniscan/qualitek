// Another name for a column of a table (decision 0031, "6b-2'nin tarifi", Adım 2), and what the page of
// one column shows: what each has of its own; the steps of a change are in flow.ts.
import type { ProjectScope, ScopedDb } from '@qualitek/db/query'
import { columnFacts, planRenameColumn } from '@qualitek/engine'
import type { Logger } from '../../logger.ts'
import { replyOk, type ProjectReply } from '../project-reply.ts'
import { readDocument } from '../roles/change-sql.ts'
import type { EnteredName } from './before-scope.ts'
import { changeTable, type TableRequest } from './flow.ts'
import type { Asked } from './handlers.ts'
import type { ColumnParams, RenameInput } from './input.ts'
import { failureReply, refusalReply } from './outcomes.ts'
import { filledCount } from './sql.ts'

/** One column, of the definition the page speaks of: what it is, who sees it and how many records have it. */
export async function columnHandler(
  tx: ScopedDb,
  { projectId, projectStatus, definitionVersionId }: ProjectScope,
  _input: undefined,
  _before: undefined,
  { access, params }: Pick<Asked, 'access'> & { readonly params: ColumnParams },
): Promise<ProjectReply> {
  const { viewId: view, field, baseVersionId } = params
  if (projectStatus !== 'active') return failureReply('project_archived')
  if (definitionVersionId !== baseVersionId) return failureReply('definition_changed')
  const definition = await readDocument(tx, projectId, baseVersionId)
  const facts = columnFacts(definition, { view, field }, access.compiled)
  if (!facts.ok) return refusalReply(facts)
  const { label, type, unit, isCustom, sees, recordType } = facts
  const filled = await filledCount(tx, projectId, recordType, { field, type })
  return replyOk({
    ...{ field, label, type, ...(unit === undefined ? {} : { unit }) },
    ...{ isCustom, sees, filled },
  })
}

export const renameHandler =
  (logger: Logger) =>
  async (
    tx: ScopedDb,
    scope: ProjectScope,
    { id, baseVersionId, field, confirmed }: RenameInput,
    { tokenHash, startedAt, label }: EnteredName,
    { access, params: { viewId: view } }: Asked,
  ): Promise<ProjectReply> => {
    const request: TableRequest = { tx, scope, tokenHash, logger, startedAt, id, confirmed }
    return changeTable(request, {
      action: 'rename_column',
      view,
      revertsId: null,
      isSame: ({ status }, told) =>
        status === 'applied' &&
        told.action === 'rename_column' &&
        told.field === field &&
        told.label === label,
      stale: 'definition_changed',
      prepare: async () => {
        if (scope.definitionVersionId !== baseVersionId) return failureReply('definition_changed')
        const definition = await readDocument(tx, scope.projectId, baseVersionId)
        const plan = planRenameColumn(definition, { view, field, label }, access.compiled)
        if (!plan.ok) return plan
        const { recordType: type, effect } = plan
        return {
          ok: true,
          baseId: baseVersionId,
          definition: plan.definition,
          patch: plan.patch,
          told: { action: 'rename_column', view, type, field, label, was: effect.was },
          effect,
        }
      },
    })
  }
