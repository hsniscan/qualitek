/**
 * What a table of records is drawn from, for one person (decision 0021 §4). The definition itself never goes to the
 * page. What is closed to the person is not there at all: neither its path nor its name, nor that something is
 * missing. The answer is the one a definition without the closed field would give.
 */
import type { Condition } from '../records/model/condition.ts'
import type { Label } from './column-names.ts'
import type { RecordGrant } from './grant.ts'
import { offeredView } from './menu.ts'
import { queryPath, showsSteps } from './query.ts'
import { firstMissing, RUNS } from './readiness.ts'
import type { Runs } from './readiness.ts'
import type { Access, Permit } from './types.ts'
import type { CompiledTable, SavedFilter, TableColumn } from './view-compile.ts'
import type { ListOption } from './view-columns.ts'

export interface ViewColumn {
  readonly path: string
  /** Under the upper heading; alone it may not say enough. */
  readonly label: Label
  /** Wherever the column stands by itself. */
  readonly name: Label
  /** As the schema calls it; also 'state', and 'computed' for a value of no said type. */
  readonly type: string
  /** The heading over this column and its neighbours of the same id. */
  readonly top?: { readonly id: string; readonly label: Label }
  readonly unit?: string
  /** One of `lists`. */
  readonly list?: string
  /** Only in a group that opens folded: whether the column is seen while it is. */
  readonly summary?: boolean
  /** What an empty cell says ('All'). */
  readonly emptyLabel?: Label
  readonly frozen?: true
  readonly sort?: true
  readonly filter?: true
  /** The part of the program its value waits for: the cells are empty and say nothing. */
  readonly later?: 'computed' | 'steps'
}

export interface ViewDefinition {
  readonly id: string
  readonly recordType: string
  readonly label: Label
  readonly edit: string
  /** Its records have a number, which is what a search looks in; it is closed to nobody who has the table. */
  readonly search?: true
  readonly columns: readonly ViewColumn[]
  /** The fields `filters` and `sort` name that are no column; left out when there is none. */
  readonly others?: readonly ViewColumn[]
  readonly lists: Readonly<Record<string, readonly ListOption[]>>
  readonly filters: readonly string[]
  readonly saved: readonly { readonly id: string; readonly label: Label }[]
  readonly sort: readonly { readonly path: string; readonly desc?: true }[]
  /** Why the rows are not what the table is for: its own filter, or the rules it feeds, do not run yet. */
  readonly waits: 'steps' | 'computed' | 'rules' | null
  /** With 'rules': the records they are for, as far as the person reads them; left out when there is none. */
  readonly appliesTo?: readonly Label[]
}

/**
 * The form of what a person is shown of a table: its definition, its rows and their number. One more whenever the same
 * definition and the same rights give another answer than before (another field in it, another rule of who sees what).
 * It is part of the stamp, so a page that stayed open while the program changed asks again.
 */
export const ANSWER_FORM = 5

/** A table of the menu of this person. */
export interface OfferedTable {
  readonly view: ViewDefinition
  readonly grant: RecordGrant<'read'>
}

/** The list answers these with not_sortable (decision 0019 §1), from this very list: a second one would drift. */
export const UNSORTED: readonly string[] = [
  'user',
  'file',
  'photo',
  'table',
  'range',
  'drawing',
  'location',
]
/** Whole tables and pictures are compared with nothing: not_filterable, from this list too. */
export const UNFILTERED: readonly string[] = ['table']
/** Who changed a record last may be a person of another side, which the row does not say (decision 0019 §1). */
const CHANGED_BY = 'updated_by'

interface Person {
  readonly access: Access
  readonly grant: RecordGrant<'read'>
  readonly runs: Runs
}

/** Whether a value can come through on at least one row; what is given to nobody never does. */
const isShown = ({ access, grant }: Person, { steps, neverGiven }: TableColumn): boolean =>
  !neverGiven && showsSteps(access, grant, steps)

/** The permits for the step of a path: of the records of the table, then of those they are linked to. */
const permitsAt = ({ access, grant }: Person, type: string, step: number): readonly Permit[] =>
  step === 0 ? grant.permits : (access.reference(type)?.permits ?? [])

const canAsk = ({ access, grant }: Person, path: string): boolean =>
  queryPath(access, grant, path) !== null

/** On top of `canAsk`, also for a path that ends at a linked record: its row does not say it either. */
function canFilter(person: Person, path: string): boolean {
  if (!canAsk(person, path)) return false
  const steps = person.access.compiled.steps(person.grant.type, path) ?? []
  const last = steps.at(-1)
  if (last?.path !== CHANGED_BY) return true
  return permitsAt(person, last.type, steps.length - 1).some(({ reach }) => reach === 'all')
}

function shownColumn(person: Person, column: TableColumn, sharesPlace: boolean): ViewColumn {
  const { path, top, type, unit, list, summary, emptyLabel, frozen, needs } = column
  const later = firstMissing([needs], person.runs)
  const asked = later === null && canAsk(person, path)
  return {
    path,
    label: sharesPlace ? column.longLabel : column.label,
    name: sharesPlace ? column.longName : column.name,
    type,
    ...(top === null ? {} : { top }),
    ...(unit === undefined ? {} : { unit }),
    ...(list === undefined ? {} : { list }),
    ...(summary === null ? {} : { summary }),
    ...(emptyLabel === null ? {} : { emptyLabel }),
    ...(frozen ? { frozen } : {}),
    ...(asked && !UNSORTED.includes(type) ? { sort: true } : {}),
    ...(later === null && !UNFILTERED.includes(type) && canFilter(person, path)
      ? { filter: true }
      : {}),
    ...(later === null ? {} : { later }),
  }
}

/** The name of a column follows from the others the person sees: one that is hidden must not be told by it. */
function shownColumns(person: Person, all: readonly TableColumn[]): readonly ViewColumn[] {
  const seen = all.filter((column) => isShown(person, column))
  return seen.map((column) => {
    const same = seen.filter(({ place }) => place !== null && place === column.place)
    return shownColumn(person, column, same.length > 1)
  })
}

function waitsOf({ runs }: Person, { needs, appliesTo }: CompiledTable): ViewDefinition['waits'] {
  if (!runs.steps && needs.includes('steps')) return 'steps'
  // what is not worked out yet is empty on every record: the filter leaves out all of them, or none
  if (!runs.computed && needs.includes('computed')) return 'computed'
  return appliesTo !== null && !runs.rules ? 'rules' : null
}

/** A ready filter that asks for what is closed to the person is not named: it would say that the field is there. */
const isOffered = (person: Person, { paths, needs }: SavedFilter): boolean =>
  firstMissing(needs, person.runs) === null && paths.every((path) => canFilter(person, path))

function definitionOf(person: Person, table: CompiledTable): ViewDefinition {
  const columns = shownColumns(person, table.columns)
  const others = shownColumns(person, table.others)
  const known = new Map([...columns, ...others].map((column) => [column.path, column]))
  const sort = table.sort.filter(({ path }) => known.get(path)?.sort === true)
  const filters = table.filters.filter((path) => known.get(path)?.filter === true)
  const used = new Set([...filters, ...sort.map(({ path }) => path)])
  const kept = others.filter(({ path }) => used.has(path))
  // in the order of what the person sees: that of all columns would tell of a hidden one before them
  const lists = new Set([...columns, ...kept].flatMap(({ list }) => list ?? []))
  const saved = table.saved.filter((one) => isOffered(person, one))
  const waits = waitsOf(person, table)
  const targets = (waits === 'rules' ? (table.appliesTo ?? []) : []).filter(
    ({ type }) => person.access.record(type, 'read') !== null,
  )
  return {
    id: table.id,
    recordType: table.recordType,
    label: table.label,
    edit: table.edit,
    ...(table.hasNumber ? { search: true } : {}),
    columns,
    ...(kept.length > 0 ? { others: kept } : {}),
    lists: Object.fromEntries([...lists].map((list) => [list, table.lists.get(list) ?? []])),
    filters,
    saved: saved.map(({ id, label }) => ({ id, label })),
    sort: sort.map(({ path, desc }) => ({ path, ...(desc ? { desc } : {}) })),
    waits,
    ...(targets.length > 0 ? { appliesTo: targets.map(({ label }) => label) } : {}),
  }
}

/** Null: the person has no such table, whether there is none or it is not offered. */
export function offeredTable(access: Access, viewId: string): CompiledTable | null {
  const table = access.compiled.tables.get(viewId)
  return table === undefined || offeredView(access, viewId) === null ? null : table
}

/**
 * What a ready filter of a table asks of its records. Null for one that is closed to the person, that waits for a part
 * of the program or that is not there: the three are one answer (decision 0021 §3).
 */
export function offeredFilter(
  access: Access,
  grant: RecordGrant<'read'>,
  asked: { readonly view: string; readonly saved: string },
  runs: Runs = RUNS,
): Condition | null {
  const table = offeredTable(access, asked.view)
  const found = table?.saved.find(({ id }) => id === asked.saved)
  if (table?.recordType !== grant.type || found === undefined) return null
  return isOffered({ access, grant, runs }, found) ? found.where : null
}

/** Null: as above. */
export function viewDefinition(
  access: Access,
  viewId: string,
  runs: Runs = RUNS,
): OfferedTable | null {
  const table = offeredTable(access, viewId)
  if (table === null) return null
  const grant = access.record(table.recordType, 'read')
  return grant === null ? null : { view: definitionOf({ access, grant, runs }, table), grant }
}
