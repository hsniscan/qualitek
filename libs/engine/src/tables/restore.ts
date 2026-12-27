/**
 * A column that comes back (decision 0031 §9, "6b-2'nin tarifi", Adım 5): out of the archive to where it stood, for the
 * roles that saw it. Whoever is not of the house and did not see it on the day it went does not see it now either; a role
 * of the house does, unless the column was hidden from it by name. Pure, like planAddColumn.
 */
import { accessModel, setIn } from '@qualitek/definition'
import type {
  ArchivedField,
  ArchivedPlace,
  JsonObject,
  JsonValue,
  Place,
} from '@qualitek/definition'
import { arr, entries, get, has, isObject, str, strings } from '@qualitek/definition/json'
import { labelOf } from '../access/column-names.ts'
import { compileAccess } from '../access/index.ts'
import type { CompiledAccess } from '../access/types.ts'
import { entryName } from '../access/view-columns.ts'
import { archivedIn, sameAddress, takenFrom } from './archived.ts'
import type { ROLE_FIELD_LISTS } from './archived.ts'
import { columnLists, valueAt } from './column-lists.ts'
import type { ColumnList } from './column-lists.ts'
import { roleSeesField } from './field-seen.ts'
import { finish } from './finish.ts'
import type { TablePatch } from './finish.ts'
import { placeIn } from './list-order.ts'
import { namesIn, takenBeside } from './names.ts'
import type { FieldOf } from './names.ts'
import type { OwnColumn } from './own-columns.ts'
import { isOutsideRole } from './outside-role.ts'
import { inlineTable } from './places.ts'
import { MAX_COLUMNS } from './plan.ts'
import { newRecordProblems } from './record-problems.ts'
import { invalid, refused } from './refusal.ts'
import type { Refused } from './refusal.ts'
import { standingEffect } from './standing-effect.ts'
import type { StandingEffect } from './standing-effect.ts'

export interface RestoreColumn extends OwnColumn {
  /** Another name, where its own is in use by now: one for all languages, as parseColumnName gives it. */
  readonly label?: string
}
export interface RestorePlan extends TablePatch {
  readonly recordType: string
  readonly effect: StandingEffect
}

/** The field among the fields again; without the archive when it was the last in it. */
function withField(definition: JsonObject, { type, field }: FieldOf, def: JsonValue): JsonObject {
  const at: Place = ['record_types', type]
  const others = entries(archivedIn(definition, type) as unknown as JsonObject).filter(
    ([id]) => id !== field,
  )
  const left = others.length === 0 ? undefined : Object.fromEntries(others)
  const live = setIn(definition, [...at, 'fields', field], def)
  return setIn(live, [...at, 'archived_fields'], left)
}

// ----------------------------------------------------------------------------- where it stood
/** `taken`: the definition in which the field is still in the archive. */
interface Putting {
  readonly taken: JsonObject
  readonly definition: JsonObject
  readonly lists: readonly ColumnList[]
  readonly skipped: number
}

const listAt = (definition: JsonObject, at: Place): ColumnList | undefined => {
  const found = columnLists(definition).filter((list) => sameAddress(list.at, at))
  return found.length === 1 ? found[0] : undefined
}

/** The extension the list is of, where it is gone and the first of its fields comes back: it had none left. */
function withExtension(taken: JsonObject, definition: JsonObject, at: Place): JsonObject {
  const [section, view, part, module, key] = at.map(String)
  const isOne = section === 'views' && part === 'extensions' && key === 'fields'
  if (!isOne || view === undefined || module === undefined) return definition
  const place = ['views', view, 'extensions']
  const all = valueAt(definition, place)
  const row = takenFrom(taken, place).find(({ entry }) => entry === module)
  const isThere = arr(all).some((one) => get(one, 'module') === module)
  if (all === undefined || row === undefined || isThere) return definition
  if (!has(get(definition, 'modules'), module)) return definition
  const modules = arr(all).map((one) => str(get(one, 'module')) ?? '')
  const index = placeIn(modules, takenFrom(taken, place), row)
  return setIn(definition, place, arr(all).toSpliced(index, 0, { module, fields: [] }))
}

function putOne(now: Putting, { at, entry, key, ...beside }: ArchivedPlace): Putting {
  // what it says is read when a field of the extension comes back
  if (at.at(-1) === 'extensions') return now
  const definition = withExtension(now.taken, now.definition, at)
  const list = listAt(definition, at)
  const skipped = { ...now, skipped: now.skipped + 1 }
  if (list === undefined) return skipped
  const value = valueAt(definition, list.place)
  const put = (next: JsonValue): Putting => ({
    ...now,
    definition: setIn(definition, list.place, next),
    lists: [...now.lists, list],
  })
  if (list.use === 'import')
    return key === undefined || !isObject(value) || has(value, key)
      ? skipped
      : put({ ...value, [key]: entry })
  const names = arr(value).map(entryName)
  return put(arr(value).toSpliced(placeIn(names, takenFrom(now.taken, at), beside), 0, entry))
}

// ----------------------------------------------------------------------------- who sees it
type InList = (typeof ROLE_FIELD_LISTS)[number]
type WasSeen = ArchivedField['roles'][string]

function listed(role: JsonValue, list: InList, { type, field }: FieldOf): JsonValue {
  const now = strings(get(get(role, list), type))
  if (now.includes(field)) return role
  const all = { ...(get(role, list) as JsonObject | undefined), [type]: [...now, field] }
  return { ...(role as JsonObject), [list]: all }
}

const isIn = (role: JsonValue, list: InList, { type, field }: FieldOf): boolean =>
  strings(get(get(role, list), type)).includes(field)

/** Whether the field is hidden from a role because of what it is worked out from: then no list can show it. */
function hiddenBySource(
  definition: JsonObject,
  { type, field }: FieldOf,
): (role: JsonValue) => boolean {
  const { dependencies, hides } = accessModel(definition)
  const from = dependencies[type]?.[field]
  return (role) =>
    from !== undefined && (from.unresolved || from.fields.some(([t, path]) => hides(role, t, path)))
}

function withRoles(
  definition: JsonObject,
  at: FieldOf,
  { roles, field }: ArchivedField,
): JsonObject {
  const isHiddenBySource = hiddenBySource(definition, at)
  const isAdded = get(field as unknown as JsonObject, 'custom') === true

  const asItWas = (role: JsonValue, was: WasSeen | undefined): JsonValue =>
    (was?.in ?? []).reduce((now, list) => {
      if (list !== 'visible_fields') return listed(now, list, at)
      // a list that is gone meanwhile stays gone: the role would see nothing else any more
      const isListed = has(get(role, 'visible_fields'), at.type)
      // one that is hidden by name as well may stand in it all the same
      const canStand = isIn(now, 'hidden_fields', at) || !isHiddenBySource(role)
      return isListed && canStand ? listed(now, list, at) : now
    }, role)
  const outside = (role: JsonValue, was: WasSeen | undefined): JsonValue => {
    const isNew = roleSeesField(definition, role, at) && was?.sees !== true
    // as a column that is added: also from one that does not read the records today
    return isNew || (isAdded && was === undefined) ? listed(role, 'hidden_fields', at) : role
  }
  const ofTheHouse = (role: JsonValue, was: WasSeen | undefined): JsonValue => {
    const isListNew = has(get(role, 'visible_fields'), at.type) && was?.listed !== true
    const isHidden = isIn(role, 'hidden_fields', at) || isHiddenBySource(role)
    return isListNew && !isHidden ? listed(role, 'visible_fields', at) : role
  }

  return entries(get(definition, 'roles')).reduce((d, [id, role]) => {
    const was = Object.hasOwn(roles, id) ? roles[id] : undefined
    const now = asItWas(role, was)
    const next = isOutsideRole(role) ? outside(now, was) : ofTheHouse(now, was)
    return next === role ? d : setIn(d, ['roles', id], next)
  }, definition)
}

/** The definition with the field where it was, whatever is wrong with it then; `def`: with another name. */
export function broughtBack(
  definition: JsonObject,
  at: FieldOf,
  archived: ArchivedField,
  def: JsonObject = archived.field as unknown as JsonObject,
): Pick<Putting, 'definition' | 'lists' | 'skipped'> {
  const start = { taken: definition, definition: withField(definition, at, def) }
  const put = archived.places.reduce<Putting>(putOne, { ...start, lists: [], skipped: 0 })
  const { lists, skipped } = put
  return { definition: withRoles(put.definition, at, archived), lists, skipped }
}

/** `compiled`: that of `definition`, where the caller has it. */
export function planRestoreColumn(
  definition: JsonObject,
  { view, field, label: name }: RestoreColumn,
  compiled: CompiledAccess = compileAccess(definition),
): RestorePlan | Refused {
  const table = inlineTable(compiled, view)
  if (table === null) return refused({ code: 'not_found' })
  const at = { type: table.recordType, field }
  const all = archivedIn(definition, at.type)
  const archived = Object.hasOwn(all, field) ? all[field] : undefined
  if (archived === undefined) return invalid('field', 'enum')
  const was = archived.field as unknown as JsonObject
  const def = name === undefined ? was : { ...was, label: namesIn(definition, name) }

  const put = broughtBack(definition, at, archived, def)
  const done = finish(definition, put.definition)
  if (!done.ok) return done
  const after = compileAccess(done.definition)
  const taken = takenBeside(done.definition, after, at, { label: labelOf(def), view })
  if (taken !== null) return refused({ code: 'column_name_taken', takenIn: taken })
  const isOverfull = [...after.tables.values()].some(({ id, columns }) => {
    const before = compiled.tables.get(id)?.columns.length ?? 0
    return columns.length > MAX_COLUMNS && columns.length > before
  })
  if (isOverfull) return refused({ code: 'table_full', limit: MAX_COLUMNS })
  const problems = newRecordProblems(definition, done.definition)
  if (problems.length > 0) return refused({ code: 'column_rejected', problems })
  const { lists, skipped } = put
  const effect = standingEffect(done.definition, after, { kind: 'restore', at, lists, skipped })
  return { ...done, recordType: at.type, effect }
}
