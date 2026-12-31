// The places of a link, changed from any of their columns (decision 0031, "6b-5'in tarifi", Parça B): what the page says
// of them, and giving them other names, adding some at the end and taking the last one away; the steps of a change are
// in flow.ts. A record knows a place by its number: none is changed, and nothing is written into any record. No name goes
// into the log.
import { isDeepStrictEqual } from 'node:util'
import type { JsonObject } from '@qualitek/definition'
import { get } from '@qualitek/definition/json'
import type { ProjectScope, ScopedDb } from '@qualitek/db/query'
import {
  placeCounts,
  placeFacts,
  placesWritten,
  planEditPlaces,
  type CompiledAccess,
  type OwnColumn,
  type PlaceFacts,
  type PlacesPlan,
  type TableRefused,
} from '@qualitek/engine'
import type { Logger } from '../../logger.ts'
import { createRecent } from '../access/recent.ts'
import type { ProjectReply } from '../project-reply.ts'
import { readDocument } from '../roles/change-sql.ts'
import type { Entered } from './before-scope.ts'
import { changeTable, type TableRequest } from './flow.ts'
import type { Asked } from './handlers.ts'
import type { PlacesInput } from './input.ts'
import { failureReply, type PlacesTold } from './outcomes.ts'
import { keptBy, loggedPlaces } from './removal.ts'

/** Definitions of which it is remembered what keeps their last places: a stored one never changes. */
const REMEMBERED = 200

export interface PlacesAsked extends OwnColumn {
  readonly versionId: string
  readonly definition: JsonObject
  readonly compiled: CompiledAccess
}
/** Of a link with places what the definition says of them; whether the last can go takes a fifth of a second. */
export type PlacesOf = (asked: PlacesAsked) => PlaceFacts | TableRefused
export function rememberPlaces(): PlacesOf {
  const known = createRecent<PlaceFacts>(REMEMBERED)
  return ({ versionId, definition, compiled, view, field }) => {
    const key = [versionId, view, field].join(' ')
    const before = known.get(key)
    if (before !== undefined) return before
    const facts = placeFacts(definition, { view, field }, compiled)
    if (facts.ok) known.set(key, facts)
    return facts
  }
}

/** The places for the page of any of their columns, by their numbers. */
export async function placesPart(
  tx: ScopedDb,
  {
    projectId,
    definition,
    field,
  }: Pick<PlacesAsked, 'definition' | 'field'> & { projectId: string },
  { recordType: type, limit, items }: PlaceFacts,
): Promise<object> {
  const at = { type, field }
  const numbers = items.map(({ place }) => place)
  const filled = await placeCounts(tx, projectId, at, items.length)
  const written = await placesWritten(tx, projectId, at, numbers)
  return {
    limit,
    items: items.map(({ place, group, label, name, isInTable, keptBy: kept }) => ({
      ...{ place, group, label, name, isInTable, filled: filled[place] ?? 0 },
      ...{ isWritten: written.includes(place), keptBy: keptBy(definition, kept) },
    })),
  }
}

/** The numbers of the last places of a link: those that were added stand behind all others. */
export function lastPlaces(
  definition: JsonObject,
  { type, field }: { readonly type: string; readonly field: string },
  count: number,
): readonly number[] {
  const max = get(get(get(get(get(definition, 'record_types'), type), 'fields'), field), 'max')
  const all = typeof max === 'number' ? max : 0
  return Array.from({ length: Math.min(count, all) }, (_, i) => all - count + i)
}

/** What the person agrees to. Those that are added are in no record yet, and what goes was never written into. */
async function toldOf(
  tx: ScopedDb,
  projectId: string,
  field: string,
  { recordType: type, effect }: PlacesPlan,
): Promise<PlacesTold> {
  const { renamed, added, removed, ...more } = effect
  const most = Math.max(-1, ...renamed.map(({ place }) => place)) + 1
  const filled = await placeCounts(tx, projectId, { type, field }, most)
  return {
    ...more,
    renamed: renamed.map(({ place, was, name, imports }) => ({
      ...{ was, name, filled: filled[place] ?? 0, imports },
    })),
    added: added.map(({ name, after }) => ({ name, after })),
    removed: removed === null ? null : { name: removed.name, imports: removed.imports },
  }
}

export const placesHandler =
  (logger: Logger) =>
  async (
    tx: ScopedDb,
    scope: ProjectScope,
    { id, baseVersionId, field, names, added, removesLast, confirmed }: PlacesInput,
    { tokenHash, startedAt }: Entered,
    { access: { compiled }, params: { viewId: view } }: Asked,
  ): Promise<ProjectReply> => {
    const request: TableRequest = { tx, scope, tokenHash, logger, startedAt, id, confirmed }
    const { projectId } = scope
    // The order they were named in is not another request; that of those that are added is their place.
    const asked = {
      names: names.toSorted((a, b) => a.place - b.place).map((one) => ({ ...one })),
      ...{ added: added.map((one) => ({ ...one })), removesLast },
    }
    return changeTable(request, {
      action: 'edit_places',
      view,
      revertsId: null,
      isSame: ({ status }, told) =>
        status === 'applied' &&
        told.action === 'edit_places' &&
        told.field === field &&
        isDeepStrictEqual(told.asked, asked),
      stale: 'definition_changed',
      prepare: async () => {
        if (scope.definitionVersionId !== baseVersionId) return failureReply('definition_changed')
        const definition = await readDocument(tx, projectId, baseVersionId)
        const plan = planEditPlaces(
          definition,
          { view, field, names, added, removesLast },
          compiled,
        )
        if (!plan.ok && plan.code === 'place_not_removable') {
          const places = loggedPlaces(plan.places)
          logger.info('place kept', { projectId, patchId: id, view, field, places })
          return failureReply(plan.code, { details: { places: keptBy(definition, plan.places) } })
        }
        if (!plan.ok) return plan
        const { recordType: type, effect } = plan
        // Asked once more under the lock, when nobody writes a record: by app_definition_activate_table.
        const gone = effect.removed === null ? [] : [effect.removed.place]
        if ((await placesWritten(tx, projectId, { type, field }, gone)).length > 0)
          return failureReply('place_in_use')
        const counts = {
          ...{ renamed: effect.renamed.length, added: effect.added.length, removed: gone.length },
        }
        return {
          ok: true,
          baseId: baseVersionId,
          definition: plan.definition,
          patch: plan.patch,
          told: { action: 'edit_places', view, type, field, asked, counts },
          effect: confirmed ? null : await toldOf(tx, projectId, field, plan),
        }
      },
    })
  }
