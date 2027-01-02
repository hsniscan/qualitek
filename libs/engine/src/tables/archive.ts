/**
 * A column that is taken away (decision 0031 §9, "6b-2'nin tarifi", Adım 5): its field goes from the fields of the record
 * type into the archive of it, with every place it stood in and what each role had of it, so that it can come back as it
 * was. The values stay in the records. Pure, like planAddColumn.
 */
import { accessModel, definitionPatch, setIn } from '@qualitek/definition'
import type {
  AccessModel,
  ArchivedPlace,
  DefinitionPatch,
  JsonObject,
  JsonValue,
  Place,
} from '@qualitek/definition'
import { arr, entries, get, has, isObject, str, strings } from '@qualitek/definition/json'
import { compileAccess } from '../access/index.ts'
import type { CompiledAccess } from '../access/types.ts'
import { archivedIn, ROLE_FIELD_LISTS, sameAddress, takenFrom } from './archived.ts'
import {
  columnLists,
  entriesOf,
  extensionAt,
  leadsTo,
  valueAt,
  withEntries,
} from './column-lists.ts'
import type { ColumnList, Entry } from './column-lists.ts'
import { roleSeesField } from './field-seen.ts'
import { finish, isOutdated } from './finish.ts'
import type { TablePatch } from './finish.ts'
import { neighboursOf, wholeList } from './list-order.ts'
import type { FieldOf } from './names.ts'
import { ownColumn } from './own-columns.ts'
import type { OwnColumn } from './own-columns.ts'
import { inlineTable } from './places.ts'
import { newRecordProblems } from './record-problems.ts'
import { refused } from './refusal.ts'
import type { NotRemovable, Refused, RemovalPlace } from './refusal.ts'
import { keptByItself, placeOfProblem, usedUnseen, workedOutFrom } from './removal.ts'
import { standingEffect } from './standing-effect.ts'
import type { StandingEffect } from './standing-effect.ts'

export interface ArchivePlan extends TablePatch {
  readonly recordType: string
  readonly effect: StandingEffect
}

/** A list with the entries that lead to the field. */
export interface Hit {
  readonly list: ColumnList
  readonly entries: readonly Entry[]
  readonly isIt: (entry: Entry) => boolean
}

function hitsOf(
  definition: JsonObject,
  at: FieldOf,
  model: AccessModel = accessModel(definition),
): readonly Hit[] {
  return columnLists(definition).flatMap((list) => {
    const entries = entriesOf(definition, list)
    const isIt = ({ name }: Entry): boolean => leadsTo(model, list.type, name, at)
    return entries.some(isIt) ? [{ list, entries, isIt }] : []
  })
}

const isExtension = ({ place }: ColumnList): boolean => place[2] === 'extensions'

const kept = (where: string, part?: RemovalPlace['part']): RemovalPlace => ({
  ...{ kind: 'screen', where },
  ...(part === undefined ? {} : { part }),
})

/** Why the field cannot leave what a module has added to a view; null: it can. */
function keptInExtension(
  definition: JsonObject,
  hits: readonly Hit[],
  { list, entries, isIt }: Hit,
): RemovalPlace | null {
  const [, view = '', , module = '', key] = list.at.map(String)
  const extension = list.place.slice(0, 4)
  const where = `views.${view}.extensions[${String(extension.at(-1))}]`
  // the archive names it by its module: with two of one module nobody could tell where the column belongs
  if (extensionAt(definition, view, module) === null) return kept(where)
  if (key !== 'fields' || !entries.every(isIt)) return null
  // without a field of its own it cannot stay, and the filter of another column would go with it
  const at = [...extension, 'filters']
  const goes = hits.find((one) => sameAddress(one.list.place, at))
  const isLeft = strings(valueAt(definition, at)).some((name) => goes?.isIt({ name }) !== true)
  return isLeft ? kept(where) : null
}

/** Why the field cannot leave the list; null: it can. */
function keptIn(definition: JsonObject, hits: readonly Hit[], hit: Hit): RemovalPlace | null {
  const { list, entries, isIt } = hit
  if (isExtension(list)) return keptInExtension(definition, hits, hit)
  if (!list.isNeverEmpty || !entries.every(isIt)) return null
  const [section = '', id = '', , number] = list.place.map(String)
  if (list.use === 'form') return kept(`views.${id}.sections[${String(number)}]`, 'section')
  const heading = list.use === 'import' ? `['${entries[0]?.key ?? ''}']` : ''
  return kept(`${section}.${id}.columns${heading}`)
}

/** What the archive says of the entries of one list: each with its neighbours, as if everything archived were in place. */
function placesIn(definition: JsonObject, { list, entries, isIt }: Hit): readonly ArchivedPlace[] {
  const { at } = list
  if (list.use === 'import')
    return entries.filter(isIt).map(({ name, key = '' }) => ({ at, key, entry: name }))
  const whole = wholeList(
    entries.map(({ name }) => name),
    takenFrom(definition, at),
  )
  let from = 0
  return entries.flatMap((entry) => {
    const index = whole.indexOf(entry.name, from)
    from = index + 1
    return isIt(entry) ? [{ at, entry: entry.name, ...neighboursOf(whole, index) }] : []
  })
}

/** An extension goes when no field is left in it, and says where it was for whichever of its fields comes back first. */
function extensionGone(definition: JsonObject, { list, entries, isIt }: Hit): ArchivedPlace[] {
  if (!isExtension(list) || list.at.at(-1) !== 'fields' || !entries.every(isIt)) return []
  const at = list.at.slice(0, 3)
  const modules = arr(valueAt(definition, at)).map((one) => str(get(one, 'module')) ?? '')
  // one that came back with another of its fields is still in the archive of the one it went with
  const gone = takenFrom(definition, at).filter(({ entry }) => !modules.includes(entry))
  const whole = wholeList(modules, gone)
  const module = String(list.at[3])
  return [{ at, entry: module, ...neighboursOf(whole, whole.indexOf(module)) }]
}

/** Without the lists that may not be empty: `filters` of an extension, and the extension itself. */
function withoutEmpty(definition: JsonObject, view: string): JsonObject {
  const at: Place = ['views', view, 'extensions']
  const left = arr(valueAt(definition, at)).flatMap((one): JsonValue[] => {
    if (arr(get(one, 'fields')).length === 0) return []
    const { filters, ...more } = isObject(one) ? one : {}
    return [arr(filters).length === 0 ? more : one]
  })
  return setIn(definition, at, left)
}

interface TakenOut {
  readonly definition: JsonObject
  readonly places: readonly ArchivedPlace[]
  readonly lists: readonly ColumnList[]
  readonly kept: readonly RemovalPlace[]
}
/** Out of every list it can leave; where it cannot it stays, so that only that is wrong there. */
export function takenOut(definition: JsonObject, hits: readonly Hit[]): TakenOut {
  const asked = hits.map((hit) => ({ hit, why: keptIn(definition, hits, hit) }))
  const goes = asked.flatMap(({ hit, why }) => (why === null ? [hit] : []))
  const cut = goes.reduce(
    (d, { list, isIt }) => withEntries(d, list, (one) => !isIt(one)),
    definition,
  )
  const extended = goes.filter(({ list }) => isExtension(list))
  const views = new Set(extended.map(({ list }) => String(list.place[1])))
  return {
    definition: [...views].reduce(withoutEmpty, cut),
    places: goes.flatMap((hit) => [
      ...extensionGone(definition, hit),
      ...placesIn(definition, hit),
    ]),
    lists: goes.map(({ list }) => list),
    kept: asked.flatMap(({ why }) => why ?? []),
  }
}

/** Out of the lists of the roles, which stay when they are empty: one that shows no field says so. */
const outOfRoles = (definition: JsonObject, { type, field }: FieldOf): JsonObject =>
  entries(get(definition, 'roles')).reduce(
    (all, [id, role]) =>
      ROLE_FIELD_LISTS.reduce((d, list) => {
        const names = strings(get(get(role, list), type))
        if (!names.includes(field)) return d
        const left = names.filter((name) => name !== field)
        return setIn(d, ['roles', id, list, type], left)
      }, all),
    definition,
  )

/** What each role had of the field on the day it went: who gets it back is decided by this. */
const rolesOf = (definition: JsonObject, at: FieldOf): JsonObject =>
  Object.fromEntries(
    entries(get(definition, 'roles')).map(([id, role]) => [
      id,
      {
        sees: roleSeesField(definition, role, at),
        listed: has(get(role, 'visible_fields'), at.type),
        in: ROLE_FIELD_LISTS.filter((list) =>
          strings(get(get(role, list), at.type)).includes(at.field),
        ),
      },
    ]),
  )

function withArchive(definition: JsonObject, at: FieldOf, out: TakenOut): JsonObject {
  const type: Place = ['record_types', at.type]
  const field = get(valueAt(definition, [...type, 'fields']), at.field)
  const entry = { field, places: out.places, roles: rolesOf(definition, at) }
  const without = setIn(outOfRoles(out.definition, at), [...type, 'fields', at.field], undefined)
  const all = { ...archivedIn(definition, at.type), [at.field]: entry }
  return setIn(without, [...type, 'archived_fields'], all as unknown as JsonObject)
}

/**
 * Each place once: the first says what is particular about it. What is wrong with a role then follows from one of the
 * others: nobody can do anything about it there.
 */
export function once(places: readonly RemovalPlace[]): readonly RemovalPlace[] {
  const each = places.filter(({ where }, i) => places.findIndex((one) => one.where === where) === i)
  const uses = each.filter(({ where }) => !where.startsWith('roles.'))
  return uses.length > 0 ? uses : each
}

/** `compiled`: that of `definition`, where the caller has it. All that keeps the column is said at once. */
export function planArchiveColumn(
  definition: JsonObject,
  asked: OwnColumn,
  compiled: CompiledAccess = compileAccess(definition),
): ArchivePlan | Refused | NotRemovable {
  const found = ownColumn(definition, asked, compiled)
  if (!found.ok) return found
  const { at } = found
  const out = takenOut(definition, hitsOf(definition, at))
  const done = finish(definition, withArchive(definition, at, out))
  if (!done.ok && done.code !== 'column_rejected') return done
  // that it cannot be in the archive is said of the field itself
  const itself = `record_types.${at.type}.archived_fields.${at.field}`
  const used = done.ok
    ? []
    : done.problems.filter(({ where }) => where !== itself && !where.startsWith(`${itself}.`))
  const uses = once([
    ...keptByItself(definition, at),
    ...out.kept,
    ...used.map(({ where }) => placeOfProblem(definition, where)),
    ...usedUnseen(definition, at),
  ])
  const places = uses.length > 0 ? uses : workedOutFrom(definition, at)
  if (places.length > 0) return { ok: false, code: 'column_not_removable', places }
  if (!done.ok) return done
  const problems = newRecordProblems(definition, done.definition)
  if (problems.length > 0) return refused({ code: 'column_rejected', problems })
  const effect = standingEffect(definition, compiled, { kind: 'archive', at, lists: out.lists })
  return { ...done, recordType: at.type, effect }
}

export interface ArchiveManyPlan {
  readonly recordType: string
  /** Of those that go, each from the one before. */
  readonly steps: readonly {
    readonly field: string
    readonly patch: DefinitionPatch
    readonly definition: JsonObject
  }[]
  /** What the project needs; no place: not added in the project, or nobody could do anything about it. */
  readonly kept: readonly { readonly field: string; readonly places: readonly RemovalPlace[] }[]
}

/**
 * Several at once (decision 0036 §6), each looked at by itself: one that is kept does not keep the others. Validated
 * together, and by halves only when something is wrong: each validation takes a quarter of a second. One that was not
 * added in the project is kept without being looked at. `pause`: as in planAddColumns.
 */
export async function planArchiveColumns(
  definition: JsonObject,
  { view, fields }: { readonly view: string; readonly fields: readonly string[] },
  {
    compiled = compileAccess(definition),
    pause = () => Promise.resolve(),
  }: { readonly compiled?: CompiledAccess; readonly pause?: () => Promise<void> } = {},
): Promise<({ readonly ok: true } & ArchiveManyPlan) | Refused> {
  const table = inlineTable(compiled, view)
  if (table === null) return refused({ code: 'not_found' })
  const { recordType: type } = table
  // one for all: what leads to a field does not depend on the others, and to work it out takes long
  const model = accessModel(definition)
  const versions = async (those: readonly string[]): Promise<readonly JsonObject[]> => {
    const made: JsonObject[] = []
    let last = definition
    for (const field of those) {
      last = withArchive(
        last,
        { type, field },
        takenOut(last, hitsOf(last, { type, field }, model)),
      )
      made.push(last)
      await pause()
    }
    return made
  }
  const isFree = ({ at }: { readonly at: FieldOf }): boolean => {
    const uses = [
      ...keptByItself(definition, at),
      ...takenOut(definition, hitsOf(definition, at, model)).kept,
      ...usedUnseen(definition, at, model),
      ...workedOutFrom(definition, at, model),
    ]
    return uses.length === 0
  }
  const passes = async (those: readonly string[]): Promise<boolean> => {
    const last = (await versions(those)).at(-1)
    if (last === undefined) return true
    const { ok } = finish(definition, last)
    await pause()
    return ok && newRecordProblems(definition, last).length === 0
  }
  const removable = async (those: readonly string[]): Promise<readonly string[]> => {
    if (await passes(those)) return those
    if (those.length < 2) return []
    const half = Math.ceil(those.length / 2)
    const one = await removable(those.slice(0, half))
    const other = await removable(those.slice(half))
    // each by itself can go, and not with the others: those that were asked for first do
    return (await passes([...one, ...other])) ? [...one, ...other] : one
  }
  const asked = [...new Set(fields)]
  const added = asked.flatMap((field) => {
    const found = ownColumn(definition, { view, field }, compiled)
    return found.ok && get(found.def, 'custom') === true ? [found] : []
  })
  if (added.length > 0) {
    // asked once and remembered: a validation that fails would ask it in the same breath
    isOutdated(definition)
    await pause()
  }
  const free: string[] = []
  for (const found of added) {
    if (isFree(found)) free.push(found.at.field)
    await pause()
  }
  const gone = await removable(free)
  const kept: ArchiveManyPlan['kept'][number][] = []
  for (const field of asked) {
    if (gone.includes(field)) continue
    if (!added.some(({ at }) => at.field === field)) {
      kept.push({ field, places: [] })
      continue
    }
    const alone = planArchiveColumn(definition, { view, field }, compiled)
    const isKept = !alone.ok && alone.code === 'column_not_removable'
    kept.push({ field, places: isKept ? alone.places : [] })
    await pause()
  }
  const made = await versions(gone)
  const steps: ArchiveManyPlan['steps'][number][] = []
  for (const [i, next] of made.entries()) {
    const patch = definitionPatch(made[i - 1] ?? definition, next, { order: 'any' })
    steps.push({ field: gone[i] ?? '', patch, definition: next })
    await pause()
  }
  return { ok: true, recordType: type, steps, kept }
}
