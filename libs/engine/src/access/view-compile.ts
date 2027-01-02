/**
 * The tables of records of the menu, read once per version with the rest of the access layer (decision 0021 §4): every
 * column with its names, and what each filter and list asks. Nothing here depends on who asks; view-definition.ts
 * leaves out what is closed to a person. What a view names and the definition does not have is in the table for nobody:
 * the validator refuses that today, but a project keeps the definition it was installed with. It is told to the log.
 */
import { createHash } from 'node:crypto'
import { canonicalJson } from '@qualitek/definition'
import type { AccessModel, AccessStep, JsonObject, JsonValue } from '@qualitek/definition'
import { arr, entries, get, isObject, isString, str, strings } from '@qualitek/definition/json'
import { isListable } from '../records/model/condition.ts'
import type { Condition } from '../records/model/condition.ts'
import { conditionReader } from '../records/model/read-as.ts'
import { defOf, inOneLine, labelOf, partDefOf, stepNames, textOf } from './column-names.ts'
import type { Label, StepName, TopName } from './column-names.ts'
import type { CompiledMenu, MenuProblem, ViewFault } from './menu-compile.ts'
import { conditionPaths } from './menu-filter.ts'
import { fieldAtStep, typeAtEnd } from './path-type.ts'
import type { Given } from './given.ts'
import { groupColumns, listedColumns, optionsOf } from './view-columns.ts'
import type { Listed, ListOption } from './view-columns.ts'
import { compileImports } from './view-imports.ts'
import type { CompiledImports } from './view-imports.ts'
import { fieldNeeds, ruleTables } from './readiness.ts'
import { sharedColumns } from './shared-columns.ts'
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
  readonly top: TopName | null
  readonly type: string
  readonly unit: string | undefined
  readonly list: string | undefined
  /** Null outside a group that opens folded. */
  readonly summary: boolean | null
  readonly frozen: boolean
  /** Hidden from nobody: whoever sees it opens it on their own screen (decision 0031, 6b-6). */
  readonly startsHidden: boolean
  /** As of Arrangeable: a field that was added to a group. */
  readonly comesLast: boolean
  /** The part its value comes from. Of a path the last field: what is worked out leads to no other record. */
  readonly needs: Needs
  /** What an empty cell says ('All'); null: nothing. Not of a linked record, which may not be there at all. */
  readonly emptyLabel: Label | null
  /** Which part of the number people know the record by it is; null: none. */
  readonly inNumber: NumberPart | null
}

export interface NumberPart {
  /** From 0. */
  readonly place: number
  /** How many parts the number has. */
  readonly of: number
  /** A record may be without it. */
  readonly optional: boolean
}

export interface SavedFilter {
  readonly id: string
  readonly label: Label
  readonly where: Condition
  readonly paths: readonly string[]
  readonly needs: readonly Needs[]
}

export interface SortField {
  readonly path: string
  readonly desc: boolean
}

/** What a row added under the table begins with, as the definition says it; all paths are those of columns. */
export interface NewRowRule {
  readonly carry: readonly {
    readonly path: string
    readonly with: readonly string[]
    /** Of those in `with` the ones the linked record has a value for. */
    readonly gives: readonly Given[]
  }[]
  readonly next: string | null
}

export interface CompiledTable {
  readonly id: string
  readonly recordType: string
  /** What one of its records is called. */
  readonly recordLabel: Label
  readonly label: Label
  readonly edit: string
  /** The records have a key. No part of one can be hidden from a role (the validator refuses it). */
  readonly hasNumber: boolean
  /** In the order everybody finds the table in. */
  readonly columns: readonly TableColumn[]
  /** Their paths in the order the view is written in. */
  readonly ready: readonly string[]
  /** The id of the arrangement everybody has; null: nobody has arranged the table yet. */
  readonly layout: string | null
  /** The fields of the filters and the order that are no column of the table. */
  readonly others: readonly TableColumn[]
  readonly filters: readonly string[]
  readonly saved: readonly SavedFilter[]
  readonly sort: readonly SortField[]
  /** It has a filter of its own: a new record need not be in it. */
  readonly isFiltered: boolean
  readonly newRow: NewRowRule
  /** The fields of the record a new one needs a value of that are no column. */
  readonly needed: readonly TableColumn[]
  /** What a file is uploaded with. */
  readonly imports: CompiledImports
  /** The parts its own filter leans on. */
  readonly needs: readonly Needs[]
  /** The fields its own filter reads; null: it cannot be said as paths. */
  readonly asks: readonly string[] | null
  /** The view offers its rows as a workbook. */
  readonly exportsSheet: boolean
  /** The records rules fill in from the rows of this table, with their names; null: no rule reads it. */
  readonly appliesTo: readonly { readonly type: string; readonly label: Label }[] | null
  /** The option lists its columns name. */
  readonly lists: ReadonlyMap<string, readonly ListOption[]>
}

export interface Context {
  readonly definition: JsonObject
  readonly model: AccessModel
  readonly nameOf: (step: AccessStep) => StepName
  readonly tables: ReadonlyMap<string, readonly string[]>
  readonly conditionOf: ReturnType<typeof conditionReader>
}

export const contextOf = (definition: JsonObject, model: AccessModel): Context => ({
  definition,
  model,
  nameOf: stepNames(definition),
  tables: ruleTables(definition, model),
  conditionOf: conditionReader(definition, model),
})

/** Null: the path does not resolve. */
export function columnOf(
  ctx: Context,
  type: string,
  { path, summary, step }: Listed,
  frozen: boolean,
): TableColumn | null {
  const steps = step === undefined ? (ctx.model.steps(type, path) ?? []) : [step]
  const fields = steps.map((step) => fieldAtStep(ctx.model, step))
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
    type: typeAtEnd(path, last),
    unit: last.unit,
    list: last.options,
    summary,
    frozen,
    startsHidden: false,
    comesLast: first.item !== null && get(defOf(ctx.definition, first), 'order') !== undefined,
    needs: fieldNeeds(last, defOf(ctx.definition, steps.at(-1) ?? first)),
    emptyLabel: rest.length > 0 ? null : textOf(get(defOf(ctx.definition, first), 'empty_label')),
    inNumber: null,
  }
}

/**
 * The extra field of a link or the column of a table, 'crew.hours': no view names one, so no path of a view reads it.
 * Null: there is none.
 */
export function innerColumn(
  ctx: Context,
  type: string,
  field: string,
  part: string,
): TableColumn | null {
  const step: AccessStep = { type, path: `${field}.${part}`, item: null, index: null }
  const own = fieldAtStep(ctx.model, step)
  if (own === undefined) return null
  const def = partDefOf(ctx.definition, { type, field, part })
  const label = labelOf(def)
  return {
    ...{ path: step.path, steps: [step], neverGiven: own.holds === 'unresolved', place: null },
    ...{ label, name: label, longLabel: label, longName: label, top: null },
    ...{ type: typeAtEnd(step.path, own), unit: own.unit, list: own.options, summary: null },
    ...{ frozen: false, startsHidden: false, comesLast: false, needs: fieldNeeds(own, def) },
    ...{ emptyLabel: textOf(get(def, 'empty_label')), inNumber: null },
  }
}

const isPart = ({ steps: [step, ...rest] }: TableColumn, part: string): boolean =>
  rest.length === 0 && step?.path === part && step.item === null && step.index === null

function withNumber(
  ctx: Context,
  type: string,
  columns: readonly TableColumn[],
): readonly TableColumn[] {
  const key = ctx.model.recordTypes.get(type)?.key ?? []
  return columns.map((column) => {
    const place = key.findIndex((part) => isPart(column, part))
    const [step] = column.steps
    if (place === -1 || step === undefined) return column
    const def = defOf(ctx.definition, step)
    // one the program counts by itself is never without
    const optional = get(def, 'required') !== true && get(def, 'type') !== 'sequence'
    return { ...column, inNumber: { place, of: key.length, optional } }
  })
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
    const where = get(item, 'where') ?? null
    const paths = conditionPaths(where)
    const fields = fieldsAt(ctx, type, paths ?? [])
    const condition = ctx.conditionOf(type, where)
    const readable = paths !== null && !fields.includes(null) && isListable(condition)
    const said = { id: savedId(item), label: labelOf(item), where: condition }
    const filter = { ...said, paths: paths ?? [] }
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

const nameIn = (one: JsonValue): string => (isString(one) ? one : (str(get(one, 'field')) ?? ''))
function newRowRule(view: JsonValue): NewRowRule {
  const row = get(view, 'new_row')
  return {
    carry: arr(get(row, 'carry')).map((one) => {
      const also = arr(get(one, 'with')).map((other) => ({
        path: nameIn(other),
        from: isString(other) ? undefined : str(get(other, 'from')),
      }))
      return {
        path: nameIn(one),
        with: also.map(({ path }) => path),
        gives: also.flatMap(({ path, from }) => (from === undefined ? [] : [{ path, from }])),
      }
    }),
    next: str(get(row, 'next')) ?? null,
  }
}

/** The required fields of the type that are no column, those of a group item after item; in the order of their names. */
function neededFields(
  ctx: Context,
  type: string,
  columns: readonly TableColumn[],
): readonly TableColumn[] {
  const def = get(get(ctx.definition, 'record_types'), type)
  const required = (fields: JsonValue | undefined): readonly string[] =>
    entries(fields).flatMap(([name, one]) => (get(one, 'required') === true ? [name] : []))
  const own = required(get(def, 'fields')).map((path): Listed => ({
    path,
    summary: null,
    step: { type, path, item: null, index: null },
  }))
  const inGroups = entries(get(def, 'field_groups')).flatMap(([group, one]) =>
    required(get(one, 'fields')).length === 0
      ? []
      : groupColumns(ctx.definition, type, group, null, null).filter(({ step }) =>
          required(get(one, 'fields')).includes(step?.path.split('.')[1] ?? ''),
        ),
  )
  const isColumn = ({ step }: Listed): boolean =>
    columns.some(
      ({ steps: [first, ...rest] }) =>
        rest.length === 0 && first?.path === step?.path && first?.item === step?.item,
    )
  return [...own, ...inGroups]
    .filter((one) => !isColumn(one))
    .toSorted((a, b) => (a.path < b.path ? -1 : 1))
    .flatMap((one) => columnOf(ctx, type, one, false) ?? [])
}

/** The fields shown beside the key where a record of the type is chosen (decision 0024 §3). */
export interface CompiledDescribe {
  readonly columns: readonly TableColumn[]
  readonly lists: CompiledTable['lists']
}

/** By id of the record type, of those that say it. */
export function compileDescribed(
  definition: JsonObject,
  model: AccessModel,
): ReadonlyMap<string, CompiledDescribe> {
  const ctx = contextOf(definition, model)
  return new Map(
    entries(get(definition, 'record_types')).flatMap(([type, def]) => {
      const columns = strings(get(def, 'describe')).flatMap(
        (path) => columnOf(ctx, type, { path, summary: null }, false) ?? [],
      )
      const lists = new Set(columns.flatMap(({ list }) => list ?? []))
      const named = [...lists].map((list) => [list, optionsOf(definition, list)] as const)
      return columns.length === 0 ? [] : [[type, { columns, lists: new Map(named) }] as const]
    }),
  )
}

interface Made {
  readonly table: CompiledTable
  readonly lost: readonly Lost[]
}

export function tableOf(ctx: Context, id: string, view: JsonValue): Made | null {
  const type = get(view, 'record_type')
  if (!isString(type) || !ctx.model.recordTypes.has(type)) return null
  const frozen = strings(get(view, 'frozen'))
  const listed = listedColumns(ctx.definition, type, view)
  const made = (one: Listed): readonly TableColumn[] => {
    const column = columnOf(ctx, type, one, frozen.includes(one.path))
    return column === null ? [] : [column]
  }
  const written = withNumber(ctx, type, listed.flatMap(made))
  const columns = sharedColumns(ctx.definition, { id, recordType: type }, written)
  const added = arr(get(view, 'extensions')).flatMap((one) => strings(get(one, 'filters')))
  const filters = [...new Set([...strings(get(view, 'filters')), ...added])]
  const sort = sortFields(view)
  const asked = [...new Set([...filters, ...sort.map(({ path }) => path)])]
  const others = asked
    .filter((path) => !columns.some((column) => column.path === path))
    .flatMap((path) => made({ path, summary: null }))
  const known = new Set([...columns, ...others].map(({ path }) => path))
  const needed = withNumber(ctx, type, neededFields(ctx, type, columns))
  const imports = compileImports(ctx.definition, type, view, (paths, of) => {
    const isFrozen = (path: string): boolean => of === type && frozen.includes(path)
    const found = paths.flatMap(
      (path) => columnOf(ctx, of, { path, summary: null }, isFrozen(path)) ?? [],
    )
    return withNumber(ctx, of, found)
  })
  const further = imports.thens.flatMap((then) => then?.columns ?? [])
  const lists = new Set(
    [...columns, ...others, ...needed, ...imports.columns, ...further].flatMap(
      ({ list }) => list ?? [],
    ),
  )
  const where = get(view, 'where')
  const edit = get(view, 'edit')
  const asks = where === undefined ? [] : conditionPaths(where)
  const { saved, unreadable } = savedFilters(ctx, type, view)
  const table: CompiledTable = {
    id,
    recordType: type,
    recordLabel: labelOf(get(get(ctx.definition, 'record_types'), type)),
    label: labelOf(view),
    edit: isString(edit) ? edit : 'none',
    hasNumber: (ctx.model.recordTypes.get(type)?.key.length ?? 0) > 0,
    columns,
    ready: written.map(({ path }) => path),
    layout: str(get(get(view, 'layout'), 'id')) ?? null,
    others,
    filters,
    saved,
    sort,
    isFiltered: where !== undefined,
    newRow: newRowRule(view),
    needed,
    imports,
    needs: needsOf(fieldsAt(ctx, type, asks ?? [])),
    asks,
    exportsSheet: arr(get(view, 'export')).includes('xlsx'),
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
  const ctx = contextOf(definition, model)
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
