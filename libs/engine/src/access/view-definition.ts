/**
 * What a table of records is drawn from, for one person (decision 0021 §4). The definition itself never goes to the
 * page. What is closed to the person is not there at all: neither its path nor its name, nor that something is
 * missing. The answer is the one a definition without the closed field would give.
 */
import type { Condition } from '../records/model/condition.ts'
import type { CompiledRecords, Doubt } from '../records/model/types.ts'
import { cellWrite, writerOf } from './cell-write.ts'
import type { CellWrite, Writer } from './cell-write.ts'
import type { Label, TopName } from './column-names.ts'
import { modelField } from './field-rules.ts'
import { standingFills } from './fill-rights.ts'
import type { RecordGrant, SeeAction } from './grant.ts'
import { marksOf } from './marks.ts'
import type { Marks } from './marks.ts'
import { offeredView } from './menu.ts'
import { newRowOf } from './new-row.ts'
import type { TableCreate } from './new-row.ts'
import { limitsOf } from './field-rules.ts'
import type { FieldLimits } from './field-rules.ts'
import { opensOf } from './opening.ts'
import type { Opens } from './opening.ts'
import { queryPath, showsSteps } from './query.ts'
import { firstMissing, RUNS } from './readiness.ts'
import type { Needs, Runs } from './readiness.ts'
import { decidedWith, mayReplace } from './replace.ts'
import type { Access, Permit } from './types.ts'
import type { CompiledTable, SavedFilter, TableColumn } from './view-compile.ts'
import type { ListOption } from './view-columns.ts'
import { offeredImports } from './view-imports.ts'
import type { ImportEntry, OfferedImports } from './view-imports.ts'
import type { OfferedThen, ThenEntry } from './view-then.ts'

export interface ViewColumn {
  readonly path: string
  /** Under the upper heading; alone it may not say enough. */
  readonly label: Label
  /** Wherever the column stands by itself. */
  readonly name: Label
  /** As the schema calls it; also 'state', and 'computed' for a value of no said type. */
  readonly type: string
  /** The heading over this column and its neighbours of the same id. */
  readonly top?: TopName
  readonly unit?: string
  /** One of `lists`. */
  readonly list?: string
  /** Only in a group that opens folded: whether the column is seen while it is. */
  readonly summary?: boolean
  /** What an empty cell says ('All'). */
  readonly emptyLabel?: Label
  readonly frozen?: true
  /** It starts hidden for everybody, and is opened by whoever wants it (decision 0031, 6b-6). */
  readonly hidden?: true
  /** Where a person's own order does not name it, it is the last under its heading (decision 0031, 6b-5). */
  readonly comesLast?: true
  /**
   * A part of the number people know the record by, whether this person writes it or not: rows that are pasted are
   * found by it (decision 0027 §2, §11). Every part is a column, or no column says this.
   */
  readonly key?: true
  /** With `key`: which part, from 0. */
  readonly keyPlace?: number
  /** With `key`: a record may be without it. */
  readonly optional?: true
  readonly sort?: true
  readonly filter?: true
  /**
   * The part of the program its value waits for: the cells are empty and say nothing. `uploads`: what is worked out waits
   * as well, and until then only a file fills it in (`importable`, decision 0034 §5).
   */
  readonly later?: 'computed' | 'steps' | 'uploads'
  /** What its cells take; left out when this person types into none of them (cell-write.ts). */
  readonly write?: ColumnWrite
  /**
   * What a file may bring into it where no cell takes anything; left out when this person uploads nothing into it. What
   * they may not upload by themselves waits for a yes (decision 0034 §7): the comparison says of which cell.
   */
  readonly load?: ColumnLoad
  /**
   * Every field a yes is given to together with this one, itself among them, as far as the person sees them: in an upload
   * they are ticked as one. Only of whoever uploads and has to ask for that yes.
   */
  readonly together?: readonly string[]
}

/** `opens`: a number that is not there yet can be opened from here; left out when this person cannot (opening.ts). */
export type ColumnWrite = CellWrite & { readonly opens?: Opens }
export type ColumnLoad = Pick<CellWrite, 'field' | 'item' | 'only'> & FieldLimits

export interface ViewCreate extends TableCreate {
  /** What one of the records is called: the button that adds a row is named after it. */
  readonly label: Label
}

/** What the page uploads a file with (decision 0034 §1). */
export interface ViewImports extends Pick<OfferedImports, 'rights'> {
  readonly entries: readonly (ImportEntry & { readonly then?: ViewThen })[]
  /** What the entries name and the table does not show, as its columns are; the options are in `lists` too. */
  readonly others: readonly ViewColumn[]
}

/**
 * The import that reads the rows of the file again (decision 0034 §6). `isClosed`: the person sees the records it writes
 * and may not upload them; `label`: what one of them is called.
 */
export type ViewThen =
  | { readonly label: Label; readonly isClosed: true }
  | {
      readonly label: Label
      readonly type: string
      readonly entry: ThenEntry
      /** The record of the row is written into it; it is no column a heading is put to. */
      readonly link: ViewColumn
      /** As those of a table are; the options are in its `lists`. */
      readonly columns: readonly ViewColumn[]
      readonly rights: OfferedImports['rights']
    }

export interface ViewDefinition extends Marks {
  readonly id: string
  readonly recordType: string
  readonly label: Label
  readonly edit: string
  /**
   * Which arrangement everybody has: how a person has arranged the table counts for as long as it is this one. Null:
   * nobody has arranged it for all. What stands in the arrangement is not told: it can name what this person does not see.
   */
  readonly layout: string | null
  /** Its records have a number, which is what a search looks in; it is closed to nobody who has the table. */
  readonly search?: true
  /** Those of the view; of whoever adds rows also what a new record needs and the view does not list. */
  readonly columns: readonly ViewColumn[]
  /** The fields `filters` and `sort` name that are no column; left out when there is none. */
  readonly others?: readonly ViewColumn[]
  readonly lists: Readonly<Record<string, readonly ListOption[]>>
  readonly filters: readonly string[]
  /** `uploads`: it asks for nothing but values only a file fills in, so an upload says at its end how many records are in it. */
  readonly saved: readonly {
    readonly id: string
    readonly label: Label
    readonly uploads?: true
  }[]
  readonly sort: readonly { readonly path: string; readonly desc?: true }[]
  /**
   * Why the rows are not what the table is for: its own filter, or the rules it feeds, do not run yet. `standing`: the
   * rules run on a record that is written, and not yet on those that stand.
   */
  readonly waits: 'steps' | 'computed' | 'rules' | 'standing' | null
  /** With 'rules' and 'standing': the records they are for, as far as the person reads them; left out when there is none. */
  readonly appliesTo?: readonly Label[]
  /** The rules of the table can be put to the records that stand, by this person (fill-rights.ts); never in an archived project. */
  readonly fills?: true
  /**
   * This person may delete records of the type, as far as each row says (`can.delete`), and bring them back; never in an
   * archived project, which the rows do not know.
   */
  readonly bin?: true
  /** This person may change the table for everybody (decision 0031 §1); never in an archived project. */
  readonly design?: true
  /** How a row is added under the table; left out when this person adds none (new-row.ts). */
  readonly create?: ViewCreate
  /** Null: this person uploads nothing here, or the view has no entry for it; so in an archived project. */
  readonly imports: ViewImports | null
  /**
   * What of `columns` goes into a file, in their order (decision 0035 §8); null: the view offers none, or this person may
   * not export its rows or what it chooses them by.
   */
  readonly exports: { readonly columns: readonly string[] } | null
}

/**
 * The form of what a person is shown of a table and of a card: its definition, its rows and their number. One more
 * whenever the same definition and the same rights give another answer than before (another field in it, another rule of
 * who sees what).
 * It is part of the stamp, so a page that stayed open while the program changed asks again.
 */
export const ANSWER_FORM = 34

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

/** Whoever asks for records by one action. */
interface Seer<A extends SeeAction> {
  readonly access: Access
  readonly grant: RecordGrant<A>
}

interface Person extends Seer<'read'> {
  readonly runs: Runs
  /** The rule tables every rule of which runs. */
  readonly applied: ReadonlySet<string>
  /** Null: nothing is typed into the table. */
  readonly writer: Writer | null
  readonly putsRules?: boolean
  readonly deletes?: boolean
  readonly designs?: boolean
  /** What may be doubtful of the records. */
  readonly doubts?: readonly Doubt[] | undefined
  /** The record types as they are written; left out where no file is uploaded. */
  readonly uploads?: CompiledRecords
}

const NONE: ReadonlySet<string> = new Set()

/** Whether a value can come through on at least one row; what is given to nobody never does. */
const isColumnShown = (
  { access, grant }: Seer<SeeAction>,
  { steps, neverGiven }: TableColumn,
): boolean => !neverGiven && showsSteps(access, grant, steps)

/** The permits for the step of a path: of the records of the table, then of those they are linked to. */
const permitsAt = (
  { access, grant }: Seer<SeeAction>,
  type: string,
  step: number,
): readonly Permit[] =>
  step === 0 ? grant.permits : (access.reference(type, grant.action)?.permits ?? [])

const canAsk = ({ access, grant }: Seer<SeeAction>, path: string): boolean =>
  queryPath(access, grant, path) !== null

/** On top of `canAsk`, also for a path that ends at a linked record: its row does not say it either. */
function canFilter(person: Seer<SeeAction>, path: string): boolean {
  if (!canAsk(person, path)) return false
  const steps = person.access.compiled.steps(person.grant.type, path) ?? []
  const last = steps.at(-1)
  if (last?.path !== CHANGED_BY) return true
  return permitsAt(person, last.type, steps.length - 1).some(({ reach }) => reach === 'all')
}

/**
 * Whether the person sees every part of the number among these columns. A record that is looked for by some of its parts
 * is another one (decision 0027 §2); a part that is closed is told by nothing, as is one the view leaves out.
 */
function hasWholeNumber(seen: readonly TableColumn[]): boolean {
  const parts = seen.flatMap(({ inNumber }) => inNumber ?? [])
  return parts.length > 0 && new Set(parts.map(({ place }) => place)).size === parts[0]?.of
}

interface How {
  /** Its part of the number is told. */
  readonly isNumbered: boolean
  /** Another column reads the same place. */
  readonly sharesPlace: boolean
}

function writeOf({ access, writer }: Person, { steps }: TableColumn): ColumnWrite | undefined {
  const write = writer === null ? undefined : cellWrite(writer, steps)
  const [step] = steps
  if (writer === null || write === undefined || step === undefined) return write
  const field = modelField(writer.model, step)?.field
  const opens = field === undefined ? null : opensOf(access, writer, field)
  return opens === null ? write : { ...write, opens }
}

/** By the roles that upload, as the write of a file is asked (importingAccess); the server asks again. */
function loadOf({ access, uploads }: Person, { steps }: TableColumn): ColumnLoad | undefined {
  const [step, ...further] = steps
  const model = step === undefined ? undefined : uploads?.types.get(step.type)
  if (step === undefined || model === undefined || further.length > 0) return undefined
  const found = modelField(model, step)
  if (found?.field.type !== 'closed' || found.field.loaded === null) return undefined
  const gives = (action: 'create' | 'update'): boolean =>
    access.importing(step.type, action)?.permits.some(({ loadable }) => loadable.has(step.path)) ===
    true
  // there is no record yet whose value somebody could say yes to
  const asks = access
    .importing(step.type, 'update')
    ?.permits.some(({ proposable }) => proposable.has(step.path))
  const [create, update] = [gives('create') && found.active, gives('update') || asks === true]
  if (!create && !update) return undefined
  return {
    field: step.path,
    ...(step.item === null ? {} : { item: step.item }),
    ...(create && update ? {} : { only: create ? 'create' : 'update' }),
    ...limitsOf(found.field.loaded),
  }
}

function togetherWith({ access, uploads }: Person, { steps }: TableColumn): readonly string[] {
  const [step, ...further] = steps
  if (uploads === undefined || step === undefined || further.length > 0) return []
  const all = decidedWith(access.compiled, step.type, step.path)
  if (all.length < 2 || access.importing(step.type, 'update') === null) return []
  if (mayReplace(access, step.type, step.path)) return []
  const permits = access.record(step.type, 'read')?.permits ?? []
  const seen = all.filter((path) => permits.some(({ visible }) => visible.has(path)))
  return seen.length < 2 ? [] : seen
}

function shownColumn(
  person: Person,
  column: TableColumn,
  { isNumbered, sharesPlace }: How,
): ViewColumn {
  const { path, top, type, unit, list, summary, emptyLabel, frozen, startsHidden } = column
  const { comesLast, needs, inNumber } = column
  const missing = firstMissing([needs], person.runs)
  const mayAsk = missing === null
  const later = needs === 'uploads' && !person.runs.computed ? needs : missing
  const asked = mayAsk && canAsk(person, path)
  const write = writeOf(person, column)
  const load = loadOf(person, column)
  const together = togetherWith(person, column)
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
    ...(startsHidden ? { hidden: true } : {}),
    ...(comesLast ? { comesLast } : {}),
    ...(isNumbered && inNumber !== null ? { key: true, keyPlace: inNumber.place } : {}),
    ...(isNumbered && inNumber?.optional === true ? { optional: true } : {}),
    ...(asked && !UNSORTED.includes(type) ? { sort: true } : {}),
    ...(mayAsk && !UNFILTERED.includes(type) && canFilter(person, path) ? { filter: true } : {}),
    ...(later === null ? {} : { later }),
    ...(write === undefined ? {} : { write }),
    ...(load === undefined ? {} : { load }),
    ...(together.length === 0 ? {} : { together }),
  }
}

/**
 * `seen`: only what the person sees. The name of a column follows from the others: one that is hidden must not be told
 * by it.
 */
function shownColumns(person: Person, seen: readonly TableColumn[]): readonly ViewColumn[] {
  const isNumbered = hasWholeNumber(seen)
  return seen.map((column) => {
    const same = seen.filter(({ place }) => place !== null && place === column.place)
    return shownColumn(person, column, { isNumbered, sharesPlace: same.length > 1 })
  })
}

function waitsOf(
  { runs, applied }: Person,
  { recordType, needs, appliesTo }: CompiledTable,
): ViewDefinition['waits'] {
  if (!runs.steps && needs.includes('steps')) return 'steps'
  // what is not worked out yet is empty on every record: the filter leaves out all of them, or none
  if (!runs.computed && needs.includes('computed')) return 'computed'
  if (appliesTo === null || runs.rules) return null
  return runs.fills && applied.has(recordType) ? 'standing' : 'rules'
}

/** A ready filter that asks for what is closed to the person is not named: it would say that the field is there. */
const isOffered = (
  person: Seer<SeeAction> & { readonly runs: Runs },
  { paths, needs }: SavedFilter,
): boolean =>
  firstMissing(needs, person.runs) === null && paths.every((path) => canFilter(person, path))

/**
 * Beside the number, where a row begins, stands what a new record needs and the view does not list; a field of a group
 * the table shows stands at the end of it, so that no heading breaks in two.
 */
function withNeeded(
  columns: readonly TableColumn[],
  needed: readonly TableColumn[],
): readonly TableColumn[] {
  const lastOf = ({ top }: TableColumn): number =>
    top === null ? -1 : columns.findLastIndex((one) => one.top?.id === top.id)
  const number = columns.findLastIndex(({ inNumber }) => inNumber !== null)
  const after = (at: number): readonly TableColumn[] =>
    needed.filter((column) => {
      const last = lastOf(column)
      return (last === -1 ? number : last) === at
    })
  return [...after(-1), ...columns.flatMap((column, at) => [column, ...after(at)])]
}

function shownThen(
  { access, runs, uploads: models }: Person,
  then: OfferedThen,
): { readonly told: ViewThen; readonly columns: readonly ViewColumn[] } {
  if ('isClosed' in then) return { told: then, columns: [] }
  const { label, type, entry, link, rights, grant } = then
  const writer = models === undefined ? null : writerOf(access, models, type)
  const person: Person = { access, grant, runs, applied: NONE, writer }
  const columns = shownColumns(person, then.columns)
  const [held] = shownColumns(person, [link])
  return held === undefined
    ? { told: { label, isClosed: true }, columns: [] }
    : { told: { label, type, entry, link: held, columns, rights }, columns }
}

const isOfUploads = (needs: readonly Needs[]): boolean =>
  needs.length > 0 && needs.every((need) => need === 'uploads')

function definitionOf(person: Person, table: CompiledTable): ViewDefinition {
  const isShown = (column: TableColumn): boolean => isColumnShown(person, column)
  const newRow = person.writer && newRowOf(person.access, person.writer, table, isShown)
  const needed = newRow?.needed ?? []
  const shown = withNeeded(table.columns.filter(isShown), needed)
  const columns = shownColumns(person, shown)
  const isColumn = ({ path }: TableColumn): boolean => needed.some((one) => one.path === path)
  const others = shownColumns(
    person,
    table.others.filter((column) => isShown(column) && !isColumn(column)),
  )
  const known = new Map([...columns, ...others].map((column) => [column.path, column]))
  const sort = table.sort.filter(({ path }) => known.get(path)?.sort === true)
  const filters = table.filters.filter((path) => known.get(path)?.filter === true)
  const used = new Set([...filters, ...sort.map(({ path }) => path)])
  const kept = others.filter(({ path }) => used.has(path))
  const uploads =
    person.uploads === undefined
      ? null
      : offeredImports(
          { access: person.access, models: person.uploads },
          table.recordType,
          table.imports,
          isShown,
        )
  const inTable = new Set(columns.map(({ path }) => path))
  const besides = shownColumns(
    person,
    uploads?.columns.filter(({ path }) => !inTable.has(path)) ?? [],
  )
  const seconds = new Map(
    [...(uploads?.seconds ?? [])].map(([id, then]) => [id, shownThen(person, then)] as const),
  )
  const further = [...seconds.values()].flatMap((second) => second.columns)
  // in the order of what the person sees: that of all columns would tell of a hidden one before them
  const lists = new Set(
    [...columns, ...kept, ...besides, ...further].flatMap(({ list }) => list ?? []),
  )
  const saved = table.saved.filter((one) => isOffered(person, one))
  const waits = waitsOf(person, table)
  const tellsTargets = waits === 'rules' || waits === 'standing'
  const targets = (tellsTargets ? (table.appliesTo ?? []) : []).filter(
    ({ type }) => person.access.record(type, 'read') !== null,
  )
  return {
    id: table.id,
    recordType: table.recordType,
    label: table.label,
    edit: table.edit,
    layout: table.layout,
    ...(table.hasNumber ? { search: true } : {}),
    columns,
    ...(kept.length > 0 ? { others: kept } : {}),
    lists: Object.fromEntries([...lists].map((list) => [list, table.lists.get(list) ?? []])),
    filters,
    saved: saved.map(({ id, label, needs }) => ({
      ...{ id, label },
      ...(isOfUploads(needs) && !person.runs.computed ? { uploads: true as const } : {}),
    })),
    sort: sort.map(({ path, desc }) => ({ path, ...(desc ? { desc } : {}) })),
    waits,
    ...(targets.length > 0 ? { appliesTo: targets.map(({ label }) => label) } : {}),
    ...(person.putsRules === true ? { fills: true } : {}),
    ...(person.deletes === true ? { bin: true } : {}),
    ...(person.designs === true ? { design: true } : {}),
    ...(newRow === null ? {} : { create: { label: table.recordLabel, ...newRow.create } }),
    ...marksOf(person.access, person.grant, person.doubts),
    exports: exportsOf(person, table, shown),
    imports: uploads && {
      entries: uploads.entries.map((entry) => {
        const then = seconds.get(entry.id)?.told
        return then === undefined ? entry : { ...entry, then }
      }),
      ...{ rights: uploads.rights, others: besides },
    },
  }
}

/** Whether every field the table chooses its own rows by is one the person may ask for by this action. */
function mayAskRows(seer: Seer<SeeAction>, { asks }: CompiledTable): boolean {
  return asks !== null && asks.every((path) => canFilter(seer, path))
}

/** The same of a table by its id; of one the person does not have: no. */
export function mayAskView(access: Access, grant: RecordGrant<SeeAction>, viewId: string): boolean {
  const table = offeredTable(access, viewId)
  return table !== null && mayAskRows({ access, grant }, table)
}

function exportsOf(
  { access }: Person,
  table: CompiledTable,
  shown: readonly TableColumn[],
): ViewDefinition['exports'] {
  const grant = access.record(table.recordType, 'export')
  if (grant === null || !table.exportsSheet || !mayAskRows({ access, grant }, table)) return null
  const own = shown.filter((column) => isColumnShown({ access, grant }, column))
  return { columns: own.map(({ path }) => path) }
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
  grant: RecordGrant<SeeAction>,
  asked: { readonly view: string; readonly saved: string },
  runs: Runs = RUNS,
): Condition | null {
  const table = offeredTable(access, asked.view)
  const found = table?.saved.find(({ id }) => id === asked.saved)
  if (table?.recordType !== grant.type || found === undefined) return null
  return isOffered({ access, grant, runs }, found) ? found.where : null
}

/**
 * Null: as above. `applied`: CompiledRecords.appliedTables, also where nothing is written. `models`: the record types as they are written; left out where nothing is, as in an archived project:
 * then the table says nowhere that it can be typed into. `doubts`: CompiledRecords.doubts, there too.
 */
export function viewDefinition(
  access: Access,
  viewId: string,
  {
    runs = RUNS,
    models,
    applied = models?.appliedTables ?? NONE,
    doubts = models?.doubts,
  }: {
    readonly runs?: Runs
    readonly models?: CompiledRecords
    readonly applied?: ReadonlySet<string>
    readonly doubts?: CompiledRecords['doubts'] | undefined
  } = {},
): OfferedTable | null {
  const table = offeredTable(access, viewId)
  if (table === null) return null
  const grant = access.record(table.recordType, 'read')
  if (grant === null) return null
  const isTyped = table.edit === 'inline' && models !== undefined
  const writer = isTyped ? writerOf(access, models, table.recordType) : null
  const putsRules = models !== undefined && standingFills(access, models, table.recordType) !== null
  const isWritten = models?.types.get(table.recordType)?.ready === true
  const deletes = isWritten && access.record(table.recordType, 'delete') !== null
  // where a form is filled in instead, nobody could write into a column that no form has
  const designs = isTyped && access.manageRoles
  const person: Person = {
    ...{ access, grant, runs, applied, writer },
    ...{ putsRules, deletes, designs, doubts: doubts?.get(table.recordType) },
    ...(isWritten ? { uploads: models } : {}),
  }
  return { view: definitionOf(person, table), grant }
}
