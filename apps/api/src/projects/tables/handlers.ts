// The three routes of a table's columns inside the scope (decision 0031, "Adım 3"): what each has of its
// own; the steps of the two that write are in flow.ts.
import { randomBytes } from 'node:crypto'
import { definitionPatch, jsonEqual, type JsonObject, type JsonValue } from '@qualitek/definition'
import type { ProjectScope, ScopedDb } from '@qualitek/db/query'
import {
  columnPlaces,
  isOutdated,
  planAddColumn,
  type Access,
  type NewColumn,
} from '@qualitek/engine'
import type { Logger } from '../../logger.ts'
import { replyOk, type ProjectReply } from '../project-reply.ts'
import { createRecent } from '../access/recent.ts'
import { findChange, findWriter, readDocument } from '../roles/change-sql.ts'
import { fieldNode, labelOf } from '../roles/labels.ts'
import type { Entered, EnteredColumn } from './before-scope.ts'
import { changeTable, type TableRequest } from './flow.ts'
import type { AddInput, TableRevertInput } from './input.ts'
import { failureReply } from './outcomes.ts'
import { isAppliedChange, isColumnUsed, tableOf } from './sql.ts'

/** What the gate found out, with the table of the address. */
interface Asked {
  readonly access: Access
  readonly params: { readonly viewId: string }
}

/**
 * The id of a new field. Never from the request and never from its name: a column that is added again
 * under an old name is another one, and what was written into the old one does not come back in it.
 */
const newFieldId = (): string => `field_${randomBytes(6).toString('hex')}`

/** Definitions of which it is remembered whether they pass the rules of today: a stored one never changes. */
const REMEMBERED = 1000

/** Everything the panel needs when it opens; an archived project has none, as its tables have no button. */
export const designHandler = () => {
  const outdated = createRecent<boolean>(REMEMBERED)
  const passesNoChange = (versionId: string, definition: JsonObject): boolean => {
    const known = outdated.get(versionId)
    if (known !== undefined) return known
    const now = isOutdated(definition)
    outdated.set(versionId, now)
    return now
  }
  return async (
    tx: ScopedDb,
    { projectId, projectStatus, definitionVersionId: baseVersionId }: ProjectScope,
    _input: undefined,
    _before: undefined,
    { access, params: { viewId } }: Asked,
  ): Promise<ProjectReply> => {
    if (projectStatus !== 'active') return failureReply('project_archived')
    // The gate has read the same version: without one it answered setup_pending.
    if (baseVersionId === null) return failureReply('not_found')
    const definition = await readDocument(tx, projectId, baseVersionId)
    const places = columnPlaces(definition, viewId, access.compiled)
    if (places === null) return failureReply('not_found')
    const writer = await findWriter(tx, projectId, baseVersionId)
    const told = writer === undefined || !isAppliedChange(writer) ? null : tableOf(writer)
    const undo =
      writer === undefined || told?.view !== viewId
        ? null
        : {
            patchId: writer.id,
            label: labelOf(fieldNode(definition, told.type, told.field)),
            at: writer.at.toISOString(),
            isUsed: await isColumnUsed(tx, projectId, writer.id, told),
          }
    const isOld = passesNoChange(baseVersionId, definition)
    return replyOk({ baseVersionId, isOutdated: isOld, places, undo })
  }
}

export const addHandler =
  (logger: Logger) =>
  async (
    tx: ScopedDb,
    scope: ProjectScope,
    { id, baseVersionId, confirmed }: AddInput,
    { tokenHash, startedAt, column }: EnteredColumn,
    { access, params: { viewId: view } }: Asked,
  ): Promise<ProjectReply> => {
    const request: TableRequest = { tx, scope, tokenHash, logger, startedAt, id, confirmed }
    const asked = column as NewColumn & JsonValue
    return changeTable(request, {
      action: 'add_column',
      view,
      revertsId: null,
      isSame: ({ status }, told) =>
        status === 'applied' && told.column !== undefined && jsonEqual(told.column, asked),
      stale: 'definition_changed',
      prepare: async () => {
        if (scope.definitionVersionId !== baseVersionId) return failureReply('definition_changed')
        const definition = await readDocument(tx, scope.projectId, baseVersionId)
        const plan = planAddColumn(definition, { view, column }, newFieldId(), access.compiled)
        if (!plan.ok) return plan
        const type = access.compiled.tables.get(view)?.recordType ?? ''
        return {
          ok: true,
          baseId: baseVersionId,
          definition: plan.definition,
          patch: plan.patch,
          told: { action: 'add_column', view, type, field: plan.field, column: asked },
          effect: plan.effect,
        }
      },
    })
  }

export const tableRevertHandler =
  (logger: Logger) =>
  async (
    tx: ScopedDb,
    scope: ProjectScope,
    { id, patchId }: TableRevertInput,
    { tokenHash, startedAt }: Entered,
    { params: { viewId: view } }: Asked,
  ): Promise<ProjectReply> => {
    const { projectId, definitionVersionId } = scope
    const request: TableRequest = { tx, scope, tokenHash, logger, startedAt, id, confirmed: true }
    return changeTable(request, {
      action: 'revert',
      view,
      revertsId: patchId,
      isSame: ({ status, revertsId }) => status === 'reverted' && revertsId === patchId,
      stale: 'not_latest',
      prepare: async () => {
        const undone = await findChange(tx, projectId, patchId)
        const told = undone === undefined ? null : tableOf(undone)
        // One of another table is not in this one.
        if (undone === undefined || (told !== null && told.view !== view)) {
          return failureReply('not_found')
        }
        // Only what wrote the definition in force: anything since would be lost with it.
        if (told === null || !isAppliedChange(undone) || undone.resultId !== definitionVersionId) {
          return failureReply('not_latest')
        }
        const definition = await readDocument(tx, projectId, undone.resultId)
        const previous = await readDocument(tx, projectId, undone.baseId)
        const { type, field } = told
        return {
          ok: true,
          baseId: undone.resultId,
          definition: previous,
          // The database keeps no order of keys.
          patch: definitionPatch(definition, previous, { order: 'any' }),
          told: { action: 'revert', view, type, field },
          effect: null,
        }
      },
    })
  }
