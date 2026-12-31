/**
 * The places of a link with slots, changed from the page of any of their columns (decision 0031, "6b-5'in tarifi"): given
 * other names and headings, added at the end, and the last one taken away. The number of a place is what the records, the
 * history and the undoing of an operation know it by: none is ever changed here, and nothing is written into any record.
 * Pure, like planAddColumn. Whether something was once written into the place that goes only the database knows: the
 * caller asks (placesWritten).
 */
import { jsonEqual, placeNames, setIn } from '@qualitek/definition'
import type { JsonObject, JsonValue, PlaceName } from '@qualitek/definition'
import { arr, entries, get, strings } from '@qualitek/definition/json'
import { labelOf } from '../access/column-names.ts'
import type { Label } from '../access/column-names.ts'
import { compileAccess } from '../access/index.ts'
import type { CompiledAccess } from '../access/types.ts'
import type { CompiledTable } from '../access/view-compile.ts'
import { entryName } from '../access/view-columns.ts'
import { fewestMoved } from '../arrange/moves.ts'
import { once, takenOut } from './archive.ts'
import type { Hit } from './archive.ts'
import { columnLists, entriesOf } from './column-lists.ts'
import type { Entry } from './column-lists.ts'
import { labelProblem } from './column.ts'
import { readersOf } from './effect.ts'
import type { NamedRole } from './effect.ts'
import { finish } from './finish.ts'
import type { TablePatch } from './finish.ts'
import { looks, namesIn, takenBeside } from './names.ts'
import type { FieldOf } from './names.ts'
import { slotField } from './own-columns.ts'
import type { OwnColumn } from './own-columns.ts'
import { inlineTable, labelAt, placesOf } from './places.ts'
import { MAX_COLUMNS } from './plan.ts'
import { newRecordProblems } from './record-problems.ts'
import { invalid, refused } from './refusal.ts'
import type { PlaceNotRemovable, Refused, RemovalPlace } from './refusal.ts'
import { placeOfProblem, usedUnseen } from './removal.ts'
import { changedTables } from './rename.ts'

/** One that came with more keeps them, and gets no other. */
export const MAX_PLACES = 12

export interface EditPlaces extends OwnColumn {
  /** `group` and `label`: left out, it stays as it is in every language; an empty group: the place has no heading. */
  readonly names: readonly {
    readonly place: number
    readonly group?: string
    readonly label?: string
  }[]
  /** In their order. `after`: as of a new column (columnPlaces). An empty group: none. */
  readonly added: readonly {
    readonly group: string
    readonly label: string
    readonly after: string
  }[]
  readonly removesLast: boolean
}

export interface PlaceFact {
  /** From 0; the number it has in the records. */
  readonly place: number
  readonly group: Label | null
  readonly label: Label
  /** Both in one line, as it is called wherever it stands alone. */
  readonly name: Label
  /** It is a column of this table. */
  readonly isInTable: boolean
  /** Of the last place alone, for no other can be taken away: what in the project keeps it. */
  readonly keptBy: readonly RemovalPlace[]
}
export interface PlaceFacts {
  readonly ok: true
  readonly recordType: string
  /** What the field itself is called. */
  readonly label: Label
  /** Added in the project. */
  readonly isCustom: boolean
  /** Of the roles that read these records. */
  readonly sees: readonly NamedRole[]
  readonly limit: number
  readonly items: readonly PlaceFact[]
}

export interface PlacesEffect {
  readonly kind: 'places'
  readonly renamed: readonly {
    readonly place: number
    readonly was: Label
    readonly name: Label
    /** The headings of the files that are written into it from now on. */
    readonly imports: readonly string[]
  }[]
  readonly added: readonly {
    readonly place: number
    readonly name: Label
    /** What it really stands to the right of in this table; null: it is the first. */
    readonly after: Label | null
  }[]
  /** `imports`: the headings that are read no more. */
  readonly removed: {
    readonly place: number
    readonly name: Label
    readonly imports: readonly string[]
  } | null
  /** Other columns that stand elsewhere afterwards, of any table: a heading may gather its columns anew. */
  readonly moved: readonly Label[]
  /** Of the roles that read these records: nobody gets another right. */
  readonly sees: readonly NamedRole[]
  readonly writes: readonly NamedRole[]
  /** Every table that is read differently afterwards. */
  readonly tables: readonly Label[]
}
export interface PlacesPlan extends TablePatch {
  readonly recordType: string
  readonly effect: PlacesEffect
}

interface Found {
  readonly ok: true
  readonly table: CompiledTable
  readonly at: FieldOf
  readonly def: JsonValue | undefined
  readonly names: readonly PlaceName[]
}

/** How a view, an import and an arrangement write it. */
const pathOf = (field: string, place: number): string => `${field}[${String(place)}]`

function placesOfColumn(
  definition: JsonObject,
  { view, field }: OwnColumn,
  compiled: CompiledAccess,
): Found | Refused {
  const table = inlineTable(compiled, view)
  if (table === null) return refused({ code: 'not_found' })
  if (!table.columns.some((column) => slotField(table, column) === field))
    return invalid('field', 'enum')
  const { recordType: type } = table
  const def = get(get(get(get(definition, 'record_types'), type), 'fields'), field)
  return { ok: true, table, at: { type, field }, def, names: placeNames(def ?? {}) }
}

/** The headings of the files that are written into the place, each once: several imports may read the same file. */
const importedAs = (
  definition: JsonObject,
  { type, field }: FieldOf,
  place: number,
): readonly string[] => {
  const headings = entries(get(definition, 'imports')).flatMap(([, one]) =>
    get(one, 'record_type') === type
      ? entries(get(one, 'columns')).flatMap(([heading, path]) =>
          path === pathOf(field, place) ? [heading] : [],
        )
      : [],
  )
  return [...new Set(headings)]
}

// ----------------------------------------------------------------------------- the last place goes
const without = (node: JsonValue | undefined, path: string): readonly string[] =>
  strings(node).filter((one) => one !== path)

/** Out of the arrangements of the tables and of the card: a place that gets the number later would begin hidden. */
function outOfLayouts(definition: JsonObject, { type }: FieldOf, path: string): JsonObject {
  const views = entries(get(definition, 'views')).filter(
    ([, view]) => get(view, 'record_type') === type && get(view, 'layout') !== undefined,
  )
  const tables = views.reduce(
    (all, [id, view]) =>
      ['order', 'hidden'].reduce((d, key) => {
        const names = get(get(view, 'layout'), key)
        return strings(names).includes(path)
          ? setIn(d, ['views', id, 'layout', key], without(names, path))
          : d
      }, all),
    definition,
  )
  const card = ['record_types', type, 'card_layout']
  const written = get(get(get(definition, 'record_types'), type), 'card_layout')
  const inBoxes = arr(get(written, 'tabs')).flatMap((tab, t) =>
    arr(get(tab, 'boxes')).flatMap((box, b) => {
      const names = get(box, 'fields')
      return strings(names).includes(path)
        ? [[[...card, 'tabs', t, 'boxes', b, 'fields'], names] as const]
        : []
    }),
  )
  const hidden = get(written, 'hidden')
  const lists = [
    ...inBoxes,
    ...(strings(hidden).includes(path) ? [[[...card, 'hidden'], hidden] as const] : []),
  ]
  return lists.reduce((d, [at, names]) => setIn(d, at, without(names, path)), tables)
}

/** The definition with fewer places and without the last of them in the lists it can leave, and what keeps it there. */
function lastOut(
  definition: JsonObject,
  at: FieldOf,
  last: number,
): { readonly definition: JsonObject; readonly kept: readonly RemovalPlace[] } {
  const path = pathOf(at.field, last)
  const isIt = ({ name }: Entry): boolean => name === path
  const hits = columnLists(definition).flatMap((list): Hit[] => {
    if (list.type !== at.type || !['column', 'import'].includes(list.use)) return []
    const all = entriesOf(definition, list)
    return all.some(isIt) ? [{ list, entries: all, isIt }] : []
  })
  const out = takenOut(definition, hits)
  return { definition: outOfLayouts(out.definition, at, path), kept: out.kept }
}

/** A table everybody would find without a column: those that are left start hidden. */
const emptied = (before: CompiledAccess, after: CompiledAccess): readonly RemovalPlace[] =>
  [...after.tables.values()].flatMap(({ id, columns }) => {
    const wasSeen = before.tables.get(id)?.columns.some(({ startsHidden }) => !startsHidden)
    const isSeen = columns.some(({ startsHidden }) => !startsHidden)
    return wasSeen === true && !isSeen ? [{ kind: 'screen', where: `views.${id}.layout` }] : []
  })

/** What the project needs the last place for. `next`: the definition without it. */
function keepsLast(
  definition: JsonObject,
  { at, last, kept }: { at: FieldOf; last: number; kept: readonly RemovalPlace[] },
  next: TablePatch | Refused,
  compiled: CompiledAccess,
): readonly RemovalPlace[] {
  const problems = !next.ok && next.code === 'column_rejected' ? next.problems : []
  return once([
    ...kept,
    ...problems.map(({ where }) => placeOfProblem(definition, where)),
    ...usedUnseen(definition, { ...at, index: last }),
    ...(next.ok ? emptied(compiled, compileAccess(next.definition)) : []),
  ])
}

const FEWEST = 2
const withPlaces = (
  definition: JsonObject,
  { type, field }: FieldOf,
  nodes: readonly JsonObject[],
): JsonObject => {
  const at = ['record_types', type, 'fields', field]
  return setIn(setIn(definition, [...at, 'max'], nodes.length), [...at, 'slot_labels'], nodes)
}

/** As they are written, or as they are called where nobody has named them. */
const nodesOf = (names: readonly PlaceName[]): readonly JsonObject[] =>
  names.map(({ group, label }) => ({ ...(group === null ? {} : { group }), label }))

/** Refused as planEditPlaces refuses a field it does not know. */
export function placeFacts(
  definition: JsonObject,
  asked: OwnColumn,
  compiled: CompiledAccess = compileAccess(definition),
): PlaceFacts | Refused {
  const found = placesOfColumn(definition, asked, compiled)
  if (!found.ok) return found
  const { table, at, def, names } = found
  const last = names.length - 1
  const readers = readersOf(definition, compiled, at)
  const keptBy = (): readonly RemovalPlace[] => {
    const out = lastOut(definition, at, last)
    const next = finish(definition, withPlaces(out.definition, at, nodesOf(names.slice(0, last))))
    return keepsLast(definition, { at, last, kept: out.kept }, next, compiled)
  }
  return {
    ...{ ok: true, recordType: at.type, label: labelOf(def), limit: MAX_PLACES },
    isCustom: get(def, 'custom') === true,
    sees: readers.filter(({ sees }) => sees).map(({ role }) => role),
    items: names.map(({ group, label, full }, place) => ({
      ...{ place, group, label, name: full },
      isInTable: table.columns.some(({ path }) => path === pathOf(at.field, place)),
      keptBy: place === last && names.length >= FEWEST ? keptBy() : [],
    })),
  }
}

// ----------------------------------------------------------------------------- names
/** What is wrong with the request itself, whatever is called how. */
function wrongWith(
  { names, added, removesLast }: EditPlaces,
  count: number,
  places: ReadonlySet<string>,
): Refused | null {
  const unknown = names.flatMap(({ place }, i) =>
    Number.isInteger(place) && place >= 0 && place < count
      ? []
      : [{ at: `names.${String(i)}.place`, rule: 'enum' }],
  )
  const nowhere = added.flatMap(({ after }, i) =>
    places.has(after) ? [] : [{ at: `added.${String(i)}.after`, rule: 'enum' }],
  )
  const written = (list: string) => (one: { group?: string; label?: string }, i: number) => {
    const at = `${list}.${String(i)}`
    const group = one.group?.trim() ?? ''
    return [
      { at: `${at}.group`, rule: group === '' ? null : labelProblem(group) },
      { at: `${at}.label`, rule: one.label === undefined ? null : labelProblem(one.label.trim()) },
    ].flatMap(({ at, rule }) => (rule === null ? [] : [{ at, rule }]))
  }
  const problems = [
    ...unknown,
    ...nowhere,
    ...names.flatMap(written('names')),
    ...added.flatMap(written('added')),
  ]
  if (problems.length > 0) return refused({ code: 'validation_failed', problems })
  const named = names.map(({ place }) => place)
  const isTwice = new Set(named).size < named.length
  if (isTwice || (removesLast && (added.length > 0 || named.includes(count - 1))))
    return invalid('places', 'twice')
  return removesLast && count < FEWEST ? invalid('places', 'last') : null
}

/**
 * The heading a text stands for. One that looks like that of a place whose heading stays is that heading, in every
 * language: else two places would be under one heading in a language and under two in another. What is written several
 * times in one request is one heading as well.
 */
function headingsFor(
  definition: JsonObject,
  standing: readonly Label[],
  written: readonly string[],
): (text: string) => Label {
  const known = new Map<string, Label>()
  for (const text of written) {
    if (text === '' || known.has(looks(text))) continue
    const like = standing.find((one) =>
      Object.values(one).some((own) => looks(own) === looks(text)),
    )
    known.set(looks(text), like ?? namesIn(definition, text))
  }
  return (text) => known.get(looks(text)) ?? {}
}

interface Named {
  readonly nodes: readonly JsonObject[]
  /** Which of the names that were sent it goes by; of what is called as before: null. */
  readonly sent: readonly (string | null)[]
}
function namedNow(definition: JsonObject, was: readonly PlaceName[], asked: EditPlaces): Named {
  const { names, added } = asked
  const given = new Map(names.map((one, i) => [one.place, { ...one, at: `names.${String(i)}` }]))
  const kept = was.slice(0, asked.removesLast ? -1 : undefined)
  const standing = kept.flatMap(({ group }, place): readonly Label[] =>
    group === null || given.get(place)?.group !== undefined ? [] : [group],
  )
  const headingOf = headingsFor(
    definition,
    standing,
    [...names, ...added].map(({ group }) => group?.trim() ?? ''),
  )
  const node = (group: Label | null, label: Label): JsonObject => ({
    ...(group === null ? {} : { group }),
    label,
  })
  const headed = (group: string): Label | null =>
    group.trim() === '' ? null : headingOf(group.trim())
  const old = was.map(({ group, label }, place) => {
    const one = given.get(place)
    const next = node(
      one?.group === undefined ? group : headed(one.group),
      one?.label === undefined ? label : namesIn(definition, one.label.trim()),
    )
    const isSame = jsonEqual(next, node(group, label))
    return { next, at: isSame ? null : (one?.at ?? null) }
  })
  const fresh = added.map(({ group, label }, i) => ({
    next: node(headed(group), namesIn(definition, label.trim())),
    at: `added.${String(i)}`,
  }))
  const all = [...old, ...fresh].slice(0, asked.removesLast ? -1 : undefined)
  return { nodes: all.map(({ next }) => next), sent: all.map(({ at }) => at) }
}

const isLike = (one: Label, other: Label): boolean =>
  Object.entries(one).some(
    ([lang, text]) => Object.hasOwn(other, lang) && looks(other[lang] ?? '') === looks(text),
  )

/** No two places look the same, and none of those with another name looks like another column of the records. */
function nameTaken(
  definition: JsonObject,
  compiled: CompiledAccess,
  { table, at }: Found,
  { nodes, sent }: Named,
): Refused | null {
  const names = placeNames({ slot_labels: nodes }).map(({ full }) => full)
  for (const [i, name] of names.entries()) {
    const said = sent[i] ?? null
    if (said === null) continue
    const isTwice = names.some((other, j) => j !== i && isLike(name, other))
    const takenIn = isTwice
      ? { kind: 'table' as const, label: table.label }
      : takenBeside(definition, compiled, { ...at, places: true }, { label: name, view: table.id })
    if (takenIn !== null)
      return refused({ code: 'column_name_taken', takenIn, at: `${said}.label` })
  }
  return null
}

// ----------------------------------------------------------------------------- the whole
/** Each new column right of the one it was put beside, those of one side by side in the order they were asked for. */
function withColumns(
  definition: JsonObject,
  { table, at, names }: Found,
  added: EditPlaces['added'],
): JsonObject {
  const place = ['views', table.id, 'columns']
  const columns = arr(get(get(get(definition, 'views'), table.id), 'columns'))
  const beside = (name: string): readonly string[] =>
    added.flatMap(({ after }, i) => (after === name ? [pathOf(at.field, names.length + i)] : []))
  const seen = new Set<string>()
  const next = columns.flatMap((column) => {
    const name = entryName(column)
    if (seen.has(name)) return [column]
    seen.add(name)
    return [column, ...beside(name)]
  })
  return added.length === 0 ? definition : setIn(definition, place, next)
}

/** The other columns that stand elsewhere, by what they are called then. */
function movedColumns(
  definition: JsonObject,
  before: CompiledAccess,
  after: CompiledAccess,
  isOwn: (path: string) => boolean,
): readonly Label[] {
  const labels = [...after.tables.values()].flatMap((table) => {
    const pathsOf = (one: CompiledTable | undefined): readonly string[] =>
      (one?.columns ?? []).map(({ path }) => path)
    const now = pathsOf(table)
    const was = pathsOf(before.tables.get(table.id)).filter((path) => now.includes(path))
    const stays = now.filter((path) => was.includes(path))
    return fewestMoved(
      was,
      stays,
      stays.filter((path) => !isOwn(path)),
    ).map((path) => labelAt(definition, table, path))
  })
  return labels.filter((one, i) => labels.findIndex((other) => jsonEqual(other, one)) === i)
}

function effectOf(
  before: { readonly definition: JsonObject; readonly compiled: CompiledAccess },
  after: { readonly definition: JsonObject; readonly compiled: CompiledAccess },
  { table: { id }, at, names: was }: Found,
  removesLast: boolean,
): PlacesEffect {
  const def = get(get(get(get(after.definition, 'record_types'), at.type), 'fields'), at.field)
  const now = placeNames(def ?? {})
  const imports = (place: number): readonly string[] => importedAs(before.definition, at, place)
  const table = after.compiled.tables.get(id)
  const leftOf = (path: string): Label | null => {
    const columns = table?.columns ?? []
    const left = columns[columns.findIndex((one) => one.path === path) - 1]
    return table === undefined || left === undefined
      ? null
      : labelAt(after.definition, table, left.path)
  }
  const last = was.length - 1
  const readers = readersOf(after.definition, after.compiled, at)
  return {
    kind: 'places',
    renamed: was.flatMap(({ full }, place) => {
      const name = now[place]?.full
      if (name === undefined || jsonEqual(name, full)) return []
      return [{ place, was: full, name, imports: imports(place) }]
    }),
    added: now.slice(was.length).map(({ full: name }, i) => {
      const place = was.length + i
      return { place, name, after: leftOf(pathOf(at.field, place)) }
    }),
    removed: removesLast
      ? { place: last, name: was[last]?.full ?? {}, imports: imports(last) }
      : null,
    moved: movedColumns(after.definition, before.compiled, after.compiled, (path) =>
      path.startsWith(`${at.field}[`),
    ),
    sees: readers.filter(({ sees }) => sees).map(({ role }) => role),
    writes: readers.filter(({ writes }) => writes).map(({ role }) => role),
    tables: changedTables(before.compiled, after.compiled),
  }
}

/** `compiled`: that of `definition`, where the caller has it. All that keeps the last place is said at once. */
export function planEditPlaces(
  definition: JsonObject,
  asked: EditPlaces,
  compiled: CompiledAccess = compileAccess(definition),
): PlacesPlan | Refused | PlaceNotRemovable {
  const found = placesOfColumn(definition, asked, compiled)
  if (!found.ok) return found
  const { table, at, names } = found
  const { added, removesLast } = asked
  const listed = new Set(placesOf(definition, table).map(({ after }) => after))
  const wrong = wrongWith(asked, names.length, listed)
  if (wrong !== null) return wrong
  const named = namedNow(definition, names, asked)
  if (!removesLast && added.length === 0 && named.sent.every((one) => one === null))
    return invalid('places', 'same')
  if (added.length > 0 && names.length + added.length > MAX_PLACES)
    return refused({ code: 'places_full', limit: MAX_PLACES })
  if (added.length > 0 && table.columns.length + added.length > MAX_COLUMNS)
    return refused({ code: 'table_full', limit: MAX_COLUMNS })
  const taken = nameTaken(definition, compiled, found, named)
  if (taken !== null) return taken

  const last = names.length - 1
  const out = removesLast ? lastOut(definition, at, last) : { definition, kept: [] }
  const next = withColumns(withPlaces(out.definition, at, named.nodes), found, added)
  const done = finish(definition, next)
  if (removesLast) {
    const places = keepsLast(definition, { at, last, kept: out.kept }, done, compiled)
    if (places.length > 0) return { ok: false, code: 'place_not_removable', places }
  }
  if (!done.ok) return done
  const problems = newRecordProblems(definition, done.definition)
  if (problems.length > 0) return refused({ code: 'column_rejected', problems })
  const after = { definition: done.definition, compiled: compileAccess(done.definition) }
  const effect = effectOf({ definition, compiled }, after, found, removesLast)
  return { ...done, recordType: at.type, effect }
}
