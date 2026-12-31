// What the panel opens with, adding a column and taking a change back, inside the scope (decision 0031):
// what each has of its own. The steps of those that write are in flow.ts, another name for a column in
// rename.ts, a column that is taken away or comes back in archive.ts, the order of the columns in layout.ts, the
// options of a list in options.ts, the places of a link in places.ts, a field in a group in group-field.ts.
import { randomBytes } from 'node:crypto'
import { definitionPatch, jsonEqual, type JsonObject, type JsonValue } from '@qualitek/definition'
import { arr, get, str } from '@qualitek/definition/json'
import type { ProjectScope, ScopedDb } from '@qualitek/db/query'
import {
  archivedCount,
  checkOpened,
  choiceLists,
  columnLabel,
  columnPlaces,
  designColumns,
  isOutdated,
  placesWritten,
  planAddColumn,
  tableLayout,
  type Access,
  type CompiledAccess,
  type NewColumn,
  type NewIds,
  type OpenColumn,
} from '@qualitek/engine'
import type { Logger } from '../../logger.ts'
import { replyOk, type ProjectReply } from '../project-reply.ts'
import type { AccessReader } from '../access/access-reader.ts'
import { createRecent } from '../access/recent.ts'
import { findChange, findWriter, readDocument, type StoredChange } from '../roles/change-sql.ts'
import { personOf } from '../roles/person.ts'
import type { Entered, EnteredColumn } from './before-scope.ts'
import { changeTable, type Prepared, type TableRequest } from './flow.ts'
import type { AddInput, TableRevertInput } from './input.ts'
import { keptFromGoingBack } from './options.ts'
import { failureReply } from './outcomes.ts'
import { lastPlaces } from './places.ts'
import {
  fieldOf,
  isAppliedChange,
  isColumnUsed,
  isOf,
  isOptionUsed,
  tableOf,
  type ChangePlace,
  type StoredTable,
} from './sql.ts'

/** What the gate found out, with the table of the address. */
export interface Asked {
  readonly access: Access
  readonly params: { readonly viewId: string }
}

/**
 * The ids of a new field and of the list that is written for it. Never from the request and never from
 * its name: a column that is added again under an old name is another one, and what was written into the
 * old one does not come back in it.
 */
export const newIds = (): NewIds => ({
  field: `field_${randomBytes(6).toString('hex')}`,
  list: `list_${randomBytes(6).toString('hex')}`,
})

/** Both in the order of the roles (validateAdd). */
export const isSameOpen = (one: readonly OpenColumn[], other: readonly OpenColumn[]): boolean =>
  one.length === other.length &&
  one.every(({ role, may }, i) => other[i]?.role === role && other[i].may === may)

/** Definitions of which it is remembered whether they pass the rules of today: a stored one never changes. */
const REMEMBERED = 1000

/** What was done, as the panel names it; null: nothing it can take back. */
const DONE: Readonly<
  Record<
    StoredTable['action'],
    'add' | 'rename' | 'archive' | 'restore' | 'arrange' | 'options' | 'places' | null
  >
> = {
  ...{ add_column: 'add', rename_column: 'rename' },
  ...{ archive_column: 'archive', restore_column: 'restore', edit_options: 'options' },
  edit_places: 'places',
  // a card says itself what can be taken back of it (card-layout.ts)
  ...{ arrange_columns: 'arrange', arrange_card: null, revert: null },
}

interface UndoAsked {
  readonly definition: JsonObject
  readonly compiled: CompiledAccess
  readonly view: string
  /** The change that wrote the definition in force. */
  readonly writer: StoredChange | undefined
}

/** The ids of the last options of the list a column shows: those that are added stand behind all others. */
function lastOptions(
  definition: JsonObject,
  { type, field }: { readonly type: string; readonly field: string },
  count: number,
): readonly string[] {
  const fields = get(get(get(definition, 'record_types'), type), 'fields')
  const list = str(get(get(fields, field), 'options')) ?? ''
  const items = arr(get(get(get(definition, 'option_lists'), list), 'items'))
  return items.slice(items.length - count).flatMap((one) => str(get(one, 'id')) ?? [])
}

/** The last change, for the panel to name and to take back; null: it is of another table, or no such change. */
async function undoOf(
  tx: ScopedDb,
  projectId: string,
  { definition, compiled, view, writer }: UndoAsked,
): Promise<object | null> {
  if (writer === undefined || !isAppliedChange(writer)) return null
  const told = tableOf(writer)
  const is = told === null ? null : DONE[told.action]
  if (told === null || is === null || !isOf(told, { view })) return null
  const change = { patchId: writer.id, is, at: writer.at.toISOString() }
  // Everything but an added column, option or place goes back whatever was written: the values stay.
  if (told.action === 'arrange_columns') return { ...change, counts: told.counts, isUsed: false }
  if (told.action === 'arrange_card' || told.action === 'revert') return null
  const label = columnLabel(definition, told)
  if (told.action === 'edit_options') {
    const added = lastOptions(definition, told, told.counts.added)
    const isUsed = added.length > 0 && (await isOptionUsed(tx, projectId, writer.id, added))
    const isKept =
      told.counts.opened > 0 &&
      (await keptFromGoingBack(tx, {
        ...{ projectId, compiled, definition, view, field: told.field },
        previous: await readDocument(tx, projectId, writer.baseId),
      })) !== null
    return { ...change, label, isUsed, isKept }
  }
  if (told.action === 'edit_places') {
    const last = lastPlaces(definition, told, told.counts.added)
    const written = await placesWritten(tx, projectId, told, last)
    return { ...change, label, isUsed: written.length > 0 }
  }
  return {
    ...change,
    label,
    isUsed: is === 'add' && (await isColumnUsed(tx, projectId, writer.id, told)),
    ...(is === 'rename' ? { was: told.was ?? null } : {}),
    // no column by itself: the panel looks for none of its name
    ...(is === 'add' && told.field.includes('.') ? { isInGroup: true } : {}),
  }
}

/** Whether a stored definition takes no change any more, by the rules of today. */
export type PassesNoChange = (versionId: string, definition: JsonObject) => boolean
export const rememberOutdated = (): PassesNoChange => {
  const outdated = createRecent<boolean>(REMEMBERED)
  return (versionId, definition) => {
    const known = outdated.get(versionId)
    if (known !== undefined) return known
    const now = isOutdated(definition)
    outdated.set(versionId, now)
    return now
  }
}

/** Everything the panel needs when it opens; an archived project has none, as its tables have no button. */
export const designHandler =
  ({ models }: Pick<AccessReader, 'models'>, passesNoChange: PassesNoChange) =>
  async (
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
    const columns = designColumns(definition, viewId, access.compiled)
    const layout = tableLayout(definition, viewId, access.compiled, models(access))
    if (places === null || columns === null || layout === null) return failureReply('not_found')
    const writer = await findWriter(tx, projectId, baseVersionId)
    const undo = await undoOf(tx, projectId, {
      ...{ definition, compiled: access.compiled, view: viewId, writer },
    })
    const isOld = passesNoChange(baseVersionId, definition)
    const archived = archivedCount(definition, viewId, access.compiled)
    const lists = choiceLists(definition, viewId, access.compiled) ?? []
    const told = { places, columns, lists, archived, layout, undo }
    return replyOk({ baseVersionId, isOutdated: isOld, ...told })
  }

export const addHandler =
  (logger: Logger) =>
  async (
    tx: ScopedDb,
    scope: ProjectScope,
    { id, baseVersionId, open, confirmed }: AddInput,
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
        status === 'applied' &&
        told.action === 'add_column' &&
        told.column !== undefined &&
        jsonEqual(told.column, asked) &&
        isSameOpen(told.open ?? [], open),
      stale: 'definition_changed',
      prepare: async () => {
        if (scope.definitionVersionId !== baseVersionId) return failureReply('definition_changed')
        const definition = await readDocument(tx, scope.projectId, baseVersionId)
        const add = { view, column, open }
        const plan = planAddColumn(definition, add, newIds(), personOf(scope), access.compiled)
        if (!plan.ok) return plan
        const type = access.compiled.tables.get(view)?.recordType ?? ''
        const opened = open.length === 0 ? {} : { open: [...open] }
        return {
          ok: true,
          baseId: baseVersionId,
          definition: plan.definition,
          patch: plan.patch,
          told: { action: 'add_column', view, type, field: plan.field, column: asked, ...opened },
          effect: plan.effect,
          check: (person) => checkOpened(plan, person),
        }
      },
    })
  }

/** Takes a change of the table or of the card in the address back. */
export const takeBack = (
  request: TableRequest,
  { patchId, ...place }: ChangePlace & { readonly patchId: string },
  check?: Prepared['check'],
  compiled?: CompiledAccess,
): Promise<ProjectReply> => {
  const { tx, scope } = request
  const { projectId, definitionVersionId } = scope
  return changeTable(request, {
    ...place,
    action: 'revert',
    revertsId: patchId,
    isSame: ({ status, revertsId }) => status === 'reverted' && revertsId === patchId,
    stale: 'not_latest',
    prepare: async () => {
      const undone = await findChange(tx, projectId, patchId)
      const told = undone === undefined ? null : tableOf(undone)
      // One of another table is not in this one, nor is one of a card.
      if (undone === undefined || (told !== null && !isOf(told, place))) {
        return failureReply('not_found')
      }
      // Only what wrote the definition in force: anything since would be lost with it.
      if (told === null || !isAppliedChange(undone) || undone.resultId !== definitionVersionId) {
        return failureReply('not_latest')
      }
      const definition = await readDocument(tx, projectId, undone.resultId)
      const previous = await readDocument(tx, projectId, undone.baseId)
      const field = fieldOf(told)
      const { view } = place
      return {
        ok: true,
        baseId: undone.resultId,
        definition: previous,
        // The database keeps no order of keys.
        patch: definitionPatch(definition, previous, { order: 'any' }),
        told: {
          ...{ action: 'revert', type: told.type },
          ...(view === undefined ? {} : { view }),
          ...(field === undefined ? {} : { field }),
        },
        effect: null,
        ...(check === undefined ? {} : { check }),
        ...(told.action !== 'edit_options' || compiled === undefined || view === undefined
          ? {}
          : {
              checkRecords: () =>
                keptFromGoingBack(tx, {
                  ...{ projectId, compiled, definition, previous, view, field: told.field },
                }),
            }),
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
    { access: { compiled }, params: { viewId: view } }: Asked,
  ): Promise<ProjectReply> =>
    takeBack(
      { tx, scope, tokenHash, logger, startedAt, id, confirmed: true },
      { view, patchId },
      undefined,
      compiled,
    )
