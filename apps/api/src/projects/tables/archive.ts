// Taking a column away, bringing it back, and the list of those that were taken away (decision 0031, "6b-2'nin
// tarifi", Adım 6): what each has of its own; the steps of a change are in flow.ts. What was written into the column
// stays in the records, so no record is looked at when a change is saved.
import type { ProjectScope, ScopedDb } from '@qualitek/db/query'
import {
  archivedColumns,
  changerNames,
  filledCounts,
  planArchiveColumn,
  planRestoreColumn,
  type ArchivedColumns,
} from '@qualitek/engine'
import type { Logger } from '../../logger.ts'
import { DatabaseContractError } from '../../people/rows.ts'
import { createRecent } from '../access/recent.ts'
import { replyOk, type ProjectReply } from '../project-reply.ts'
import { readDocument } from '../roles/change-sql.ts'
import type { Entered, EnteredReturn } from './before-scope.ts'
import { changeTable, type TableRequest } from './flow.ts'
import type { Asked } from './handlers.ts'
import type { ArchiveInput, RestoreInput } from './input.ts'
import { failureReply } from './outcomes.ts'
import { keptBy, loggedPlaces } from './removal.ts'
import { startedWithTemplate, takenAway } from './sql.ts'

export const archiveHandler =
  (logger: Logger) =>
  async (
    tx: ScopedDb,
    scope: ProjectScope,
    { id, baseVersionId, field, confirmed }: ArchiveInput,
    { tokenHash, startedAt }: Entered,
    { access, params: { viewId: view } }: Asked,
  ): Promise<ProjectReply> => {
    const request: TableRequest = { tx, scope, tokenHash, logger, startedAt, id, confirmed }
    return changeTable(request, {
      action: 'archive_column',
      view,
      revertsId: null,
      isSame: ({ status }, told) =>
        status === 'applied' && told.action === 'archive_column' && told.field === field,
      stale: 'definition_changed',
      prepare: async () => {
        const { projectId } = scope
        if (scope.definitionVersionId !== baseVersionId) return failureReply('definition_changed')
        const definition = await readDocument(tx, projectId, baseVersionId)
        const plan = planArchiveColumn(definition, { view, field }, access.compiled)
        if (!plan.ok && plan.code === 'column_not_removable') {
          const places = loggedPlaces(plan.places)
          logger.info('column kept', { projectId, patchId: id, view, field, places })
          return failureReply(plan.code, { details: { places: keptBy(definition, plan.places) } })
        }
        if (!plan.ok) return plan
        return {
          ok: true,
          baseId: baseVersionId,
          definition: plan.definition,
          patch: plan.patch,
          told: { action: 'archive_column', view, type: plan.recordType, field },
          effect: plan.effect,
        }
      },
    })
  }

export const restoreHandler =
  (logger: Logger) =>
  async (
    tx: ScopedDb,
    scope: ProjectScope,
    { id, baseVersionId, field, confirmed }: RestoreInput,
    { tokenHash, startedAt, label }: EnteredReturn,
    { access, params: { viewId: view } }: Asked,
  ): Promise<ProjectReply> => {
    const request: TableRequest = { tx, scope, tokenHash, logger, startedAt, id, confirmed }
    const name = label === undefined ? {} : { label }
    return changeTable(request, {
      action: 'restore_column',
      view,
      revertsId: null,
      isSame: ({ status }, told) =>
        status === 'applied' &&
        told.action === 'restore_column' &&
        told.field === field &&
        told.label === label,
      stale: 'definition_changed',
      prepare: async () => {
        if (scope.definitionVersionId !== baseVersionId) return failureReply('definition_changed')
        const definition = await readDocument(tx, scope.projectId, baseVersionId)
        const plan = planRestoreColumn(definition, { view, field, ...name }, access.compiled)
        if (!plan.ok) return plan
        return {
          ok: true,
          baseId: baseVersionId,
          definition: plan.definition,
          patch: plan.patch,
          told: { action: 'restore_column', view, type: plan.recordType, field, ...name },
          effect: plan.effect,
        }
      },
    })
  }

/** Definitions of which it is remembered what their archive holds: a stored one never changes. */
const REMEMBERED = 200

/** The list that a column is brought back from, the one that went last first. */
export const archivedColumnsHandler = () => {
  const known = createRecent<ArchivedColumns>(REMEMBERED)
  return async (
    tx: ScopedDb,
    { projectId, projectStatus, userId, definitionVersionId: baseVersionId }: ProjectScope,
    _input: undefined,
    _before: undefined,
    { access, params: { viewId: view } }: Asked,
  ): Promise<ProjectReply> => {
    if (projectStatus !== 'active') return failureReply('project_archived')
    const type = access.compiled.tables.get(view)?.recordType
    // The gate has read the same version: without one it answered setup_pending.
    if (baseVersionId === null || type === undefined) return failureReply('not_found')
    const definition = await readDocument(tx, projectId, baseVersionId)
    const key = `${baseVersionId} ${view}`
    const archive = known.get(key) ?? archivedColumns(definition, view, access.compiled)
    if (archive === null) return failureReply('not_found')
    known.set(key, archive)
    const { columns } = archive
    const gone = await takenAway(tx, projectId, type)
    const names = await changerNames(
      tx,
      { access, userId },
      gone.map(({ by }) => by),
    )
    // What was taken away in the project that the template of this one was saved from has no change here
    // (decision 0033 §5). In any other project a column without one is broken data.
    const isGone = ({ field }: { readonly field: string }): boolean =>
      gone.some((change) => change.field === field)
    if (!columns.every(isGone) && !(await startedWithTemplate(tx, projectId)))
      throw new DatabaseContractError('definition_patch', 'no change for a column of the archive')
    // Each field is in the archive once, so none is asked for twice.
    const counts = await filledCounts(tx, projectId, type, columns)
    const all = columns.map((column, i) => {
      const last = gone.findIndex(({ field }) => field === column.field)
      const change = gone[last]
      const at = change?.at.toISOString() ?? null
      const by = change === undefined ? null : (names.get(change.by) ?? null)
      // `isLoaded` is for the counting alone.
      const told = { ...column, isLoaded: undefined, filled: counts[i] ?? null, at, by }
      // Those that came with the template stand last, as the definition has them.
      return { last: change === undefined ? gone.length : last, told }
    })
    return replyOk({
      baseVersionId,
      columns: all.toSorted((a, b) => a.last - b.last).map(({ told }) => told),
    })
  }
}
