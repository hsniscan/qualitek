// Another name for a column of a table (decision 0031, "6b-2'nin tarifi", Adım 2), and what the page of
// one column shows: what each has of its own; the steps of a change are in flow.ts.
import { setImmediate } from 'node:timers/promises'
import type { ProjectScope, ScopedDb } from '@qualitek/db/query'
import { columnFacts, filledCount, planRenameColumn } from '@qualitek/engine'
import type { Logger } from '../../logger.ts'
import { replyOk, type ProjectReply } from '../project-reply.ts'
import { readDocument } from '../roles/change-sql.ts'
import type { EnteredName } from './before-scope.ts'
import { changeTable, type TableRequest } from './flow.ts'
import type { Asked } from './handlers.ts'
import type { ColumnParams, RenameInput } from './input.ts'
import { optionsPart, type UsesOf } from './options.ts'
import { failureReply, refusalReply } from './outcomes.ts'
import { placesPart, type PlacesOf } from './places.ts'
import { createRemoval } from './removal.ts'

/**
 * One column, of the definition the page speaks of: what it is, who sees it, how many records have it and whether it
 * can be taken away. Of one that takes an option also what can be done with those, and of a link with places, which is
 * no column by itself but several, what stands in each.
 */
export const columnHandler = (logger: Logger, usesOf: UsesOf, placesOf: PlacesOf) => {
  const removalOf = createRemoval(logger)
  return async (
    tx: ScopedDb,
    { projectId, projectStatus, definitionVersionId }: ProjectScope,
    _input: undefined,
    _before: undefined,
    { access, params }: Pick<Asked, 'access'> & { readonly params: ColumnParams },
  ): Promise<ProjectReply> => {
    const { viewId: view, field, baseVersionId } = params
    if (projectStatus !== 'active') return failureReply('project_archived')
    if (definitionVersionId !== baseVersionId) return failureReply('definition_changed')
    const definition = await readDocument(tx, projectId, baseVersionId)
    const { compiled } = access
    const place = { projectId, versionId: baseVersionId, definition, compiled, view, field }
    const own = columnFacts(definition, { view, field }, compiled)
    const slots = own.ok && own.type !== 'link' ? null : placesOf(place)
    const facts =
      own.ok || slots?.ok !== true
        ? own
        : { ...slots, type: 'link', unit: undefined, isLoaded: false }
    if (!facts.ok) return refusalReply(facts)
    const { label, type, unit, isLoaded, isCustom, sees, recordType } = facts
    const [filled, removal] = await Promise.all([
      filledCount(tx, projectId, recordType, { field, type, isLoaded }),
      // The database counts while this thread is busy with the other: the statement goes out first.
      setImmediate().then(() =>
        removalOf({
          ...{ projectId, versionId: baseVersionId, recordType },
          ...{ definition, compiled, view, field },
        }),
      ),
    ])
    const options = type === 'choice' ? await optionsPart(tx, usesOf, place) : undefined
    const places = slots?.ok === true ? await placesPart(tx, place, slots) : undefined
    return replyOk({
      ...{ field, label, type, ...(unit === undefined ? {} : { unit }) },
      ...{ isCustom, sees, filled, removal },
      ...(options === undefined ? {} : { options }),
      ...(places === undefined ? {} : { places }),
    })
  }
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
