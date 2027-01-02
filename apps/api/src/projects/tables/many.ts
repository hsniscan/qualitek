// The columns a file brings (decision 0036 §2, §4, §6): what the list of them asks before anything is chosen, adding them
// at once, and taking those that were left empty away again. The steps of a change are in many-flow.ts.
import { jsonEqual, type JsonValue } from '@qualitek/definition'
import { sql, type ProjectScope, type ScopedDb } from '@qualitek/db/query'
import {
  checkOpened,
  emptyFields,
  filledCounts,
  MAX_ADDED,
  newColumnsFacts,
  planAddColumns,
  planArchiveColumns,
} from '@qualitek/engine'
import { z } from 'zod'
import type { Logger } from '../../logger.ts'
import { count, onlyRow, readRow } from '../../people/rows.ts'
import { replyOk, type ProjectErrorReply, type ProjectReply } from '../project-reply.ts'
import { changeWait, readDocument } from '../roles/change-sql.ts'
import { personOf } from '../roles/person.ts'
import type { Entered, EnteredColumns } from './before-scope.ts'
import type { TableRequest } from './flow.ts'
import { newIds, type Asked, type PassesNoChange } from './handlers.ts'
import type { AddManyInput, ArchiveManyInput } from './input.ts'
import { changeMany, type ManyPrepared } from './many-flow.ts'
import { failureReply } from './outcomes.ts'
import { keptBy } from './removal.ts'
import { takenAway, type Batch } from './sql.ts'

/** Uploads of others that are under way: a change of the definition stops them. One left for a day is not. */
async function othersUploading(
  tx: ScopedDb,
  { projectId, userId }: Pick<ProjectScope, 'projectId' | 'userId'>,
): Promise<number> {
  const { rows } = await sql`
    select count(*)::int as n from import_run i
     where i.project_id = ${projectId}::uuid and i.status = 'writing'
       and i.created_by <> ${userId}::uuid
       and i.chunk_at > clock_timestamp() - interval '1 day'`.execute(tx)
  return readRow('import_run', z.object({ n: count }), onlyRow('import_run', rows)).n
}

/** Lets what waits for the one thread of the server go before. */
const pause = (): Promise<void> => new Promise((go) => setImmediate(go))

export const newColumnsHandler =
  (passesNoChange: PassesNoChange) =>
  async (
    tx: ScopedDb,
    scope: ProjectScope,
    _input: undefined,
    _before: undefined,
    { access, params: { viewId } }: Asked,
  ): Promise<ProjectReply> => {
    const { projectId, projectStatus, definitionVersionId: baseVersionId } = scope
    if (projectStatus !== 'active') return failureReply('project_archived')
    if (baseVersionId === null) return failureReply('not_found')
    const definition = await readDocument(tx, projectId, baseVersionId)
    const facts = newColumnsFacts(definition, viewId, newIds(), personOf(scope), access.compiled)
    if (facts === null) return failureReply('not_found')
    return replyOk({
      ...{ baseVersionId, isOutdated: passesNoChange(baseVersionId, definition) },
      ...{ ...facts, atOnce: MAX_ADDED },
      retryAfterSeconds: await changeWait(tx, projectId, true),
      othersUploading: await othersUploading(tx, scope),
    })
  }

export const addManyHandler =
  (logger: Logger) =>
  async (
    tx: ScopedDb,
    scope: ProjectScope,
    { id, baseVersionId, open, confirmed }: AddManyInput,
    { tokenHash, startedAt, columns }: EnteredColumns,
    { access, params: { viewId: view } }: Asked,
  ): Promise<ProjectReply> => {
    const { projectId } = scope
    const request: TableRequest = { tx, scope, tokenHash, logger, startedAt, id, confirmed }
    const asked = columns as readonly JsonValue[]
    return changeMany(request, {
      action: 'add_columns',
      view,
      isSame: (batch, changes) =>
        jsonEqual([...(batch.open ?? [])], [...open]) &&
        batch.of === asked.length &&
        changes.length === asked.length &&
        changes.every((told, i) => {
          const one = 'column' in told ? told.column : undefined
          return one !== undefined && jsonEqual(one, asked[i] ?? null)
        }),
      prepare: async () => {
        if (scope.definitionVersionId !== baseVersionId) return failureReply('definition_changed')
        const definition = await readDocument(tx, projectId, baseVersionId)
        const type = access.compiled.tables.get(view)?.recordType ?? ''
        const lastGone = (await takenAway(tx, projectId, type)).map(({ field }) => field)
        const plan = await planAddColumns(
          definition,
          { view, columns, open, lastGone },
          columns.map(newIds),
          personOf(scope),
          { compiled: access.compiled, pause },
        )
        if (!plan.ok) {
          if (plan.code !== 'columns_refused') return plan
          return failureReply('columns_refused', { details: { columns: plan.columns } })
        }
        const back = plan.steps.filter(({ isRestored }) => isRestored).map(({ field }) => field)
        const counted = back.map((field) => ({ field, type: '' }))
        const filled = confirmed ? [] : await filledCounts(tx, projectId, type, counted)
        const told = plan.effect.columns.map(({ label, restores }) => ({
          label,
          restores: restores === null ? null : { filled: filled[back.indexOf(restores)] ?? 0 },
        }))
        const others = confirmed ? 0 : await othersUploading(tx, scope)
        return {
          ok: true,
          baseId: baseVersionId,
          steps: plan.steps.map(({ field, isRestored, patch, definition: next }, i) => ({
            definition: next,
            patch,
            told: {
              action: isRestored ? 'restore_column' : 'add_column',
              ...{ view, type, field, column: asked[i] ?? null },
            },
          })),
          batch: { of: asked.length, open: [...open] },
          effect: { ...plan.effect, columns: told, othersUploading: others },
          check: (person) => checkOpened(plan, person),
        }
      },
    })
  }

export const archiveManyHandler =
  (logger: Logger) =>
  async (
    tx: ScopedDb,
    scope: ProjectScope,
    { id, baseVersionId, fields }: ArchiveManyInput,
    { tokenHash, startedAt }: Entered,
    { access, params: { viewId: view } }: Asked,
  ): Promise<ProjectReply> => {
    const { projectId } = scope
    const type = access.compiled.tables.get(view)?.recordType ?? ''
    const request: TableRequest = { tx, scope, tokenHash, logger, startedAt, id, confirmed: true }
    const emptyOnes = (): Promise<readonly string[]> =>
      emptyFields(tx, { projectId }, { type, fields })
    let empty: readonly string[] = []
    const prepare = async (): Promise<ManyPrepared | ProjectErrorReply | Refusal> => {
      if (scope.definitionVersionId !== baseVersionId) return failureReply('definition_changed')
      const definition = await readDocument(tx, projectId, baseVersionId)
      const plan = await planArchiveColumns(
        definition,
        { view, fields: empty },
        { compiled: access.compiled, pause },
      )
      if (!plan.ok) return plan
      const kept = fields.flatMap((field): NonNullable<Batch['kept']> => {
        if (!empty.includes(field)) return [{ field, why: 'filled', places: [] }]
        const one = plan.kept.find((other) => other.field === field)
        if (one === undefined) return []
        return [{ field, why: 'used', places: [...keptBy(definition, one.places)] }]
      })
      return {
        ok: true,
        baseId: baseVersionId,
        steps: plan.steps.map(({ field, patch, definition: next }) => ({
          definition: next,
          patch,
          told: { action: 'archive_column', view, type, field },
        })),
        batch: { of: plan.steps.length, asked: [...fields], kept },
        effect: null,
      }
    }
    return changeMany(request, {
      action: 'archive_columns',
      view,
      isSame: ({ asked = [] }) =>
        asked.length === fields.length && asked.every((field, i) => field === fields[i]),
      prepare: async () => {
        empty = await emptyOnes()
        return prepare()
      },
      // Somebody may have written into one while this request waited; then it stays and the others go.
      settle: async (prepared) => {
        const now = await emptyOnes()
        if (empty.every((field) => now.includes(field))) return prepared
        empty = empty.filter((field) => now.includes(field))
        return prepare()
      },
    })
  }
type Refusal = Extract<Awaited<ReturnType<typeof planArchiveColumns>>, { readonly ok: false }>
