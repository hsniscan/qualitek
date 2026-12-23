/**
 * The tables of records of the menu, read once per version with the rest of the access layer (decision 0021 §4): every
 * column with its names, and what each filter and list asks. Nothing here depends on who asks; view-definition.ts
 * leaves out what is closed to a person. What a view names and the definition does not have is in the table for nobody:
 * the validator refuses that today, but a project keeps the definition it was installed with. It is told to the log.
 */
import { createHash } from 'node:crypto'
import { canonicalJson } from '@qualitek/definition'
import type {
  AccessField,
  AccessModel,
  AccessStep,
  JsonObject,
  JsonValue,
} from '@qualitek/definition'
import { arr, entries, get, isObject, isString, str, strings } from '@qualitek/definition/json'
import { defOf, inOneLine, labelOf, stepNames } from './column-names.ts'
import type { Label, StepName } from './column-names.ts'
import type { CompiledMenu, MenuProblem, ViewFault } from './menu-compile.ts'
import { conditionPaths } from './menu-filter.ts'
import { fieldNeeds, ruleTables } from './readiness.ts'
import type { Needs } from './readiness.ts'

export interface TableColumn {
  /** As the view writes it; of a group column with its item: 'k1.result'. */
  readonly path: string
  /** The fields it reads one after the other. */
  readonly steps: readonly AccessStep[]
  /** The id of a person or a party nobody knows the source of: it is given to no one (decision 0019 §7). */
  readonly neverGiven: boolean
  /** The one place of a link it reads past ('crew[0]' of 'crew[0].name'); null: none. */
  readonly place: string | null
  readonly label: Label
  readonly name: Label
  /** When another column reads the same place, both say which field: 'Worker 1, Name'. */
  readonly longLabel: Label
  readonly longName: Label
  readonly top: { readonly id: string; readonly label: Label } | null
  readonly type: string
  readonly unit: string | undefined
  readonly list: string | undefined
  /** Null outside a group that opens folded. */
  readonly summary: boolean | null
  readonly frozen: boolean
  /** The part its value comes from. Of a path the last field: what is worked out leads to no other record. */
  readonly needs: Needs
}

export interface SavedFilter {
  readonly id: string
  readonly label: Label
  readonly paths: readonly string[]
  readonly needs: readonly Needs[]
}

export interface SortField {
  readonly path: string
  readonly desc: boolean
}

export interface CompiledTable {
  readonly id: string
  readonly recordType: string
  readonly label: Label
  readonly edit: string
  readonly columns: readonly TableColumn[]
  /** The fields of the filters and the order that are no column of the table. */
  readonly others: readonly TableColumn[]
  readonly filters: readonly string[]
  readonly saved: readonly SavedFilter[]
  readonly sort: readonly SortField[]
  /** The parts its own filter leans on. */
  readonly needs: readonly Needs[]
  /** The records rules fill in from the rows of this table, with their names; null: no rule reads it. */
  readonly appliesTo: readonly { readonly type: string; readonly label: Label }[] | null
  /** The option lists its columns name. */
  readonly lists: ReadonlyMap<string, readonly ListOption[]>
}

export interface ListOption {
  readonly id: string
  readonly label: Label
  readonly active: boolean
  readonly color?: string
}

interface Context {
  readonly definition: JsonObject
  readonly model: AccessModel
  readonly nameOf: (step: AccessStep) => StepName
  readonly tables: ReadonlyMap<string, readonly string[]>
}

/** A column as the view lists it, a group taken apart. */
interface Listed {
  readonly path: string
  readonly summary: boolean | null
  /** Of a column taken out of a group: there is no path to follow. */
  readonly step?: AccessStep
}

const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

function optionsOf(definition: JsonObject, list: string | undefined): readonly ListOption[] {
  const orderOf = (item: JsonValue): number => {
    const order = get(item, 'order')
    return typeof order === 'number' ? order : 0
  }
  return arr(get(get(get(definition, 'option_lists'), list ?? ''), 'items'))
    .toSorted((a, b) => orderOf(a) - orderOf(b))
    .map((item) => {
      const color = get(item, 'color')
      return {
        id: str(get(item, 'id')) ?? '',
        label: labelOf(item),
        active: get(item, 'active') !== false,
        ...(isString(color) ? { color } : {}),
      }
    })
}

function fieldOf({ model }: Context, { type, path }: AccessStep): AccessField | undefined {
  const [head = '', part] = path.split('.')
  const field = model.recordTypes.get(type)?.fields.get(head)
  return part === undefined ? field : field?.inner.get(part)
}

/**
 * The columns of a group: item after item in the order of their list. The fields of a group have no order of their own
 * (the keys of a stored definition have none), so those of the summary come first as they are written, then the others
 * by id.
 */
function groupColumns(
  ctx: Context,
  type: string,
  group: string,
  only: string | null,
  summary: readonly string[] | null,
): readonly Listed[] {
  const def = get(get(get(ctx.definition, 'record_types'), type), 'field_groups')
  const over = get(get(def, group), 'repeat_over')
  const items = optionsOf(ctx.definition, isString(over) ? over : undefined).map(({ id }) => id)
  const fields = new Map(entries(get(get(def, group), 'fields')))
  const first = (summary ?? []).filter((name) => fields.has(name))
  const rest = [...fields.keys()].filter((name) => !first.includes(name))
  const names = [...first, ...rest.toSorted(byText)]
  const isFor = (name: string, item: string): boolean => {
    const onlyFor = strings(get(fields.get(name), 'only_for'))
    return onlyFor.length === 0 || onlyFor.includes(item)
  }
  return items
    .filter((item) => only === null || item === only)
    .flatMap((item) =>
      names
        .filter((name) => isFor(name, item))
        .map((name) => ({
          path: `${item}.${name}`,
          summary: summary === null ? null : first.includes(name),
          step: { type, path: `${group}.${name}`, item, index: null },
        })),
    )
}

function listedColumns(ctx: Context, type: string, view: JsonValue): readonly Listed[] {
  const own = arr(get(view, 'columns')).flatMap((column): readonly Listed[] => {
    if (isObject(column)) {
      const summary = strings(get(column, 'summary'))
      return groupColumns(ctx, type, str(get(column, 'group')) ?? '', null, summary)
    }
    if (!isString(column)) return []
    if (!column.startsWith('group:')) return [{ path: column, summary: null }]
    const [, group = '', item] = column.split(':')
    return groupColumns(ctx, type, group, item ?? null, null)
  })
  const added = arr(get(view, 'extensions')).flatMap((one) => strings(get(one, 'fields')))
  const all = [...own, ...added.map((path) => ({ path, summary: null }))]
  return [...new Map(all.map((one) => [one.path, one])).values()]
}

/** The type as the schema calls it; what is counted or added up is a number. */
function shownType(field: AccessField): string {
  if (field.type === 'rollup') return 'number'
  if (field.type === '_state') return 'state'
  if (field.type !== 'computed') return field.type ?? 'text'
  if (field.options !== undefined) return 'choice'
  return field.unit === undefined ? 'computed' : 'number'
}

/** Null: the path does not resolve. */
function columnOf(
  ctx: Context,
  type: string,
  { path, summary, step }: Listed,
  frozen: boolean,
): TableColumn | null {
  const steps = step === undefined ? (ctx.model.steps(type, path) ?? []) : [step]
  const fields = steps.map((step) => fieldOf(ctx, step))
  const last = fields.at(-1)
  const [first, ...rest] = steps
  if (first === undefined || last === undefined || fields.includes(undefined)) return null
  const own = ctx.nameOf(first)
  const beyond = rest.map(ctx.nameOf)
  const further = inOneLine(beyond.map(({ full }) => full))
  const isPlace = first.index !== null && beyond.length > 0
  const longName = beyond.length === 0 ? own.full : inOneLine([own.full, further])
  // past an ordinary link the field says enough under its heading; past a place the place does
  const label = beyond.length === 0 || isPlace ? own.label : further
  return {
    path,
    steps,
    neverGiven: fields.some((field) => field?.holds === 'unresolved'),
    place: isPlace ? `${first.path}[${String(first.index)}]` : null,
    label,
    name: isPlace ? own.full : longName,
    longLabel: isPlace ? inOneLine([own.label, further]) : label,
    longName,
    top: own.top !== null && (beyond.length === 0 || isPlace) ? own.top : null,
    type: path.endsWith('.label') && !last.path.endsWith('label') ? 'text' : shownType(last),
    unit: last.unit,
    list: last.options,
    summary,
    frozen,
    needs: fieldNeeds(last, defOf(ctx.definition, steps.at(-1) ?? first)),
  }
}

/** The first parts of the digest: long enough for the few filters of one view. */
const ID_LENGTH = 12
/** One without an id gets it from what it says: changed, it is another filter and not the same one by its place. */
const savedId = (item: JsonValue): string => {
  const id = get(item, 'id')
  if (isString(id)) return id
  const digest = createHash('sha256').update(canonicalJson(item)).digest('hex')
  return `f_${digest.slice(0, ID_LENGTH)}`
}

/** Null in the place of a path that does not resolve. */
const fieldsAt = (
  ctx: Context,
  type: string,
  paths: readonly string[],
): readonly (TableColumn | null)[] =>
  paths.map((path) => columnOf(ctx, type, { path, summary: null }, false))

const needsOf = (fields: readonly (TableColumn | null)[]): readonly Needs[] =>
  fields.map((field) => field?.needs ?? null)

/** `unreadable`: the ids of those whose condition reads what is not there, or cannot be said as paths. */
function savedFilters(
  ctx: Context,
  type: string,
  view: JsonValue,
): { readonly saved: readonly SavedFilter[]; readonly unreadable: readonly string[] } {
  const all = arr(get(view, 'saved_filters')).map((item) => {
    const paths = conditionPaths(get(item, 'where') ?? null)
    const fields = fieldsAt(ctx, type, paths ?? [])
    const readable = paths !== null && !fields.includes(null)
    const filter = { id: savedId(item), label: labelOf(item), paths: paths ?? [] }
    return { readable, filter: { ...filter, needs: needsOf(fields) } }
  })
  const read = all.filter(({ readable }) => readable).map(({ filter }) => filter)
  return {
    saved: read.filter(({ id }, i) => read.findIndex((one) => one.id === id) === i),
    unreadable: all.filter(({ readable }) => !readable).map(({ filter }) => filter.id),
  }
}

const sortFields = (view: JsonValue): readonly SortField[] =>
  strings(get(view, 'sort')).map((text) => {
    const desc = text.startsWith('-')
    return { path: desc ? text.slice(1) : text, desc }
  })

/** A part of a view that names what the definition does not have. */
interface Lost {
  readonly part: string
  readonly reason: ViewFault
}

/**
 * `part` as the log writes it: ids, one after the other with dots. A place of a link ('crew[0]') has no id, so the
 * field is named without it.
 */
const lostIn = (list: string, path = ''): Lost => ({
  part: path === '' ? list : `${list}: ${path.replaceAll(/\[\d+\]/g, '')}`,
  reason: 'unknown_field',
})

/** What is wrong with a group among the columns: it, its item or a field of its summary is not there. */
function lostOfGroup(ctx: Context, type: string, column: JsonValue): readonly Lost[] {
  const [, name = '', item] = isString(column) ? column.split(':') : ['', str(get(column, 'group'))]
  const group = get(get(get(get(ctx.definition, 'record_types'), type), 'field_groups'), name)
  if (group === undefined) return [lostIn('columns', name)]
  const items = ctx.model.recordTypes.get(type)?.fields.get(name)?.items ?? new Set<string>()
  if (item !== undefined && !items.has(item)) return [lostIn('columns', `${name}.${item}`)]
  return strings(get(column, 'summary'))
    .filter((field) => get(get(group, 'fields'), field) === undefined)
    .map((field) => lostIn('columns', `${name}.${field}`))
}

function lostColumns(ctx: Context, type: string, view: JsonValue): readonly Lost[] {
  const isLost = (path: string): boolean => fieldsAt(ctx, type, [path]).includes(null)
  const own = arr(get(view, 'columns')).flatMap((column) => {
    if (isObject(column) || (isString(column) && column.startsWith('group:')))
      return lostOfGroup(ctx, type, column)
    if (!isString(column)) return [lostIn('columns')]
    return isLost(column) ? [lostIn('columns', column)] : []
  })
  const added = arr(get(view, 'extensions')).flatMap((one) => strings(get(one, 'fields')))
  return [...own, ...added.filter(isLost).map((path) => lostIn('columns', path))]
}

interface Made {
  readonly table: CompiledTable
  readonly lost: readonly Lost[]
}

function tableOf(ctx: Context, id: string, view: JsonValue): Made | null {
  const type = get(view, 'record_type')
  if (!isString(type) || !ctx.model.recordTypes.has(type)) return null
  const frozen = strings(get(view, 'frozen'))
  const listed = listedColumns(ctx, type, view)
  const made = (one: Listed): readonly TableColumn[] => {
    const column = columnOf(ctx, type, one, frozen.includes(one.path))
    return column === null ? [] : [column]
  }
  const columns = listed.flatMap(made)
  const added = arr(get(view, 'extensions')).flatMap((one) => strings(get(one, 'filters')))
  const filters = [...new Set([...strings(get(view, 'filters')), ...added])]
  const sort = sortFields(view)
  const asked = [...new Set([...filters, ...sort.map(({ path }) => path)])]
  const others = asked
    .filter((path) => !columns.some((column) => column.path === path))
    .flatMap((path) => made({ path, summary: null }))
  const known = new Set([...columns, ...others].map(({ path }) => path))
  const lists = new Set([...columns, ...others].flatMap(({ list }) => list ?? []))
  const where = get(view, 'where')
  const edit = get(view, 'edit')
  const { saved, unreadable } = savedFilters(ctx, type, view)
  const table: CompiledTable = {
    id,
    recordType: type,
    label: labelOf(view),
    edit: isString(edit) ? edit : 'none',
    columns,
    others,
    filters,
    saved,
    sort,
    needs: where === undefined ? [] : needsOf(fieldsAt(ctx, type, conditionPaths(where) ?? [])),
    appliesTo:
      ctx.tables.get(type)?.map((target) => ({
        type: target,
        label: labelOf(get(get(ctx.definition, 'record_types'), target)),
      })) ?? null,
    lists: new Map([...lists].map((list) => [list, optionsOf(ctx.definition, list)])),
  }
  const lost = [
    ...lostColumns(ctx, type, view),
    ...filters.filter((path) => !known.has(path)).map((path) => lostIn('filters', path)),
    ...sort.filter(({ path }) => !known.has(path)).map(({ path }) => lostIn('sort', path)),
    ...unreadable.map((one) => ({
      part: `saved_filters: ${one}`,
      reason: 'unreadable_filter' as const,
    })),
  ]
  return { table, lost }
}

/** By id of the view. A table of step events is none of these: its rows are no records. */
export function compileTables(
  definition: JsonObject,
  model: AccessModel,
  { modules }: CompiledMenu,
): {
  readonly tables: ReadonlyMap<string, CompiledTable>
  readonly problems: readonly MenuProblem[]
} {
  const ctx = {
    definition,
    model,
    nameOf: stepNames(definition),
    tables: ruleTables(definition, model),
  }
  const grids = modules.flatMap(({ id: module, views }) =>
    views.filter(({ type }) => type === 'grid').map(({ id }) => ({ module, id })),
  )
  const made = grids.flatMap(({ module, id }) => {
    const found = tableOf(ctx, id, get(get(definition, 'views'), id) ?? null)
    return found === null ? [] : [{ module, id, ...found }]
  })
  return {
    tables: new Map(made.map(({ id, table }) => [id, table])),
    problems: made.flatMap(({ module, id, lost }) =>
      lost.map((one) => ({ kind: 'view_part_unresolved' as const, module, view: id, ...one })),
    ),
  }
}
