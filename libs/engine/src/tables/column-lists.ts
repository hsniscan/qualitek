/**
 * The lists a column is taken out of and put back into (CLEANED_PLACES), but for those of the roles: where each is, by the
 * address the archive keeps, and what stands in it (decision 0031, "6b-2'nin tarifi", Adım 5).
 */
import { setIn } from '@qualitek/definition'
import type { AccessModel, JsonObject, JsonValue, Place } from '@qualitek/definition'
import { arr, entries, get, isObject, str } from '@qualitek/definition/json'
import { entryName } from '../access/view-columns.ts'

/** What the page calls the place. An import has no name there. */
export type ListUse = 'column' | 'filter' | 'form' | 'queue' | 'import'

export interface ColumnList {
  /** The address in the archive: an extension by its module, a section by its number. */
  readonly at: Place
  /** Where it is in the definition. */
  readonly place: Place
  readonly use: ListUse
  /** The record type its paths begin at. */
  readonly type: string
  /** One cannot be without a column. */
  readonly isNeverEmpty: boolean
}

type ViewLists = Pick<ColumnList, 'use' | 'isNeverEmpty'> & { readonly at: Place }

const OWN_LISTS: Readonly<Record<string, (view: JsonValue) => readonly ViewLists[]>> = {
  grid: () => [
    { at: ['columns'], use: 'column', isNeverEmpty: true },
    { at: ['filters'], use: 'filter', isNeverEmpty: false },
  ],
  form: (view) =>
    arr(get(view, 'sections')).map((_, i) => ({
      ...{ at: ['sections', i, 'fields'], use: 'form' as const, isNeverEmpty: true },
    })),
  queue: () => [{ at: ['columns'], use: 'queue', isNeverEmpty: false }],
}
/** The types of view another module adds fields to that can be taken out again. */
const EXTENDED = ['grid', 'form']

const typeOfView = (definition: JsonObject, view: JsonValue): string =>
  str(get(view, 'record_type')) ??
  str(get(get(get(definition, 'workflows'), str(get(view, 'workflow')) ?? ''), 'record_type')) ??
  ''

/** The address of an entry of `extensions` in the definition; null: none is of the module, or more than one is. */
export function extensionAt(definition: JsonObject, view: string, module: string): Place | null {
  const all = arr(get(get(get(definition, 'views'), view), 'extensions'))
  const found = all.flatMap((one, i) => (get(one, 'module') === module ? [i] : []))
  return found.length === 1 ? ['views', view, 'extensions', ...found] : null
}

function listsOfView(definition: JsonObject, id: string, view: JsonValue): readonly ColumnList[] {
  const viewType = str(get(view, 'type')) ?? ''
  const type = typeOfView(definition, view)
  const own = (OWN_LISTS[viewType]?.(view) ?? []).map(({ at, ...more }) => {
    const place = ['views', id, ...at]
    return { at: place, place, type, ...more }
  })
  const added = EXTENDED.includes(viewType) ? arr(get(view, 'extensions')) : []
  const use = { fields: viewType === 'grid' ? 'column' : 'form', filters: 'filter' } as const
  return [
    ...own,
    ...added.flatMap((one, i) =>
      (['fields', 'filters'] as const).map((key) => ({
        at: ['views', id, 'extensions', str(get(one, 'module')) ?? '', key],
        place: ['views', id, 'extensions', i, key],
        ...{ use: use[key], type, isNeverEmpty: false },
      })),
    ),
  ]
}

/** Every one there is, also those that are left out of the definition because nothing is in them. */
export function columnLists(definition: JsonObject): readonly ColumnList[] {
  return [
    ...entries(get(definition, 'views')).flatMap(([id, view]) => listsOfView(definition, id, view)),
    ...entries(get(definition, 'imports')).map(([id, one]): ColumnList => {
      const place = ['imports', id, 'columns']
      const type = str(get(one, 'record_type')) ?? ''
      return { at: place, place, use: 'import', type, isNeverEmpty: true }
    }),
  ]
}

export const valueAt = (definition: JsonObject, place: Place): JsonValue | undefined =>
  place.reduce<JsonValue | undefined>(
    (node, key) => (typeof key === 'number' ? arr(node)[key] : get(node, key)),
    definition,
  )

export interface Entry {
  /** The path, or 'group:<id>'. */
  readonly name: string
  /** Of an import: the heading in the file. */
  readonly key?: string
}
/** What stands in the list, in its order; that of an import has none. */
export function entriesOf(definition: JsonObject, { place, use }: ColumnList): readonly Entry[] {
  const value = valueAt(definition, place)
  if (use !== 'import') return arr(value).map((one) => ({ name: entryName(one) }))
  return entries(value).map(([key, path]) => ({ key, name: str(path) ?? '' }))
}

/** Whether the path leads to the field, or through it to what it is called; with an index: to that place of it. */
export const leadsTo = (
  { steps }: Pick<AccessModel, 'steps'>,
  type: string,
  path: string,
  at: { readonly type: string; readonly field: string; readonly index?: number },
): boolean =>
  steps(type, path)?.some(
    (step) =>
      step.type === at.type &&
      step.path === at.field &&
      (at.index === undefined || step.index === at.index),
  ) === true

/** The definition with the entries of the list that `keeps` says yes to. */
export function withEntries(
  definition: JsonObject,
  { place, use }: ColumnList,
  keeps: (entry: Entry) => boolean,
): JsonObject {
  const value = valueAt(definition, place)
  if (use === 'import' && isObject(value)) {
    const kept = entries(value).filter(([key, path]) => keeps({ key, name: str(path) ?? '' }))
    return setIn(definition, place, Object.fromEntries(kept))
  }
  const kept = arr(value).filter((one) => keeps({ name: entryName(one) }))
  return setIn(definition, place, kept)
}
