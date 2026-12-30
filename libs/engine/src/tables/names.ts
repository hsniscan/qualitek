/**
 * No two columns of the same records look the same (decision 0031 §3): in a filter, in the history and in a sheet they
 * could not be told apart. Asked of every table of the type, for a field is of the records and not of one table.
 */
import { placeNames } from '@qualitek/definition'
import type { JsonObject } from '@qualitek/definition'
import { entries, get, keys, strings } from '@qualitek/definition/json'
import { labelOf, stepNames } from '../access/column-names.ts'
import type { Label } from '../access/column-names.ts'
import type { CompiledAccess } from '../access/types.ts'
import type { CompiledTable, TableColumn } from '../access/view-compile.ts'
import { groupColumns } from '../access/view-columns.ts'
import { foldKey } from '../records/model/fold.ts'

/**
 * As two headings are compared: without case, width and spare spaces, whatever the languages of the project are. The
 * letters i are one, as in a key (foldKey): "FIT-UP" and "Fit-up" are the same word in a project that is only Turkish too.
 * Stricter than the names of roles, whose case is that of each language. The options of one list are compared so too.
 */
export const looks = (name: string): string =>
  foldKey(name.normalize('NFKC').trim().replaceAll(/\s+/gu, ' ')).toLowerCase()

/** The name in every language of the project: one is asked for. */
export const namesIn = (definition: JsonObject, name: string): Label =>
  Object.fromEntries(
    strings(get(get(definition, 'project'), 'languages')).map((language) => [language, name]),
  )

/** A field of the records of a type. */
export interface FieldOf {
  readonly type: string
  readonly field: string
}
/** `places`: what is asked about are the places of a link, not the field as a whole. */
export interface NamedField extends FieldOf {
  readonly places?: true
}

/** Whether the column shows the field under its own name, past a link or not; a place of a link goes by the place's. */
export function readsField({ steps, place }: TableColumn, { type, field }: FieldOf): boolean {
  const last = steps.at(-1)
  const isIt = last?.type === type && last.path === field
  return isIt && last.item === null && last.index === null && place === null
}

/** Whether the column shows a place of the link, or something past one: past another link too, and named by the place. */
export const readsPlace = ({ steps }: TableColumn, { type, field }: FieldOf): boolean =>
  steps.some((step) => step.type === type && step.path === field && step.index !== null)

const readsNamed = (column: TableColumn, at: NamedField): boolean =>
  at.places === true ? readsPlace(column, at) : readsField(column, at)

/** What has a name already: a table that shows it over a column, or records whose tables do not. */
export interface TakenIn {
  readonly kind: 'table' | 'records'
  /** What the table is called, or the kind of record. */
  readonly label: Label
}

/** What stands over a column alone. */
const headingsOf = ({ name, longName, label, top }: TableColumn): readonly Label[] =>
  top === null ? [name, longName, label] : [name, longName]

/** Every name one of the fields goes by. */
function fieldNames(
  definition: JsonObject,
  type: string,
  without: NamedField | null,
): readonly Label[] {
  const def = get(get(definition, 'record_types'), type)
  const nameOf = stepNames(definition)
  const groups = keys(get(def, 'field_groups')).flatMap((group) =>
    groupColumns(definition, type, group, null, null),
  )
  return [
    ...entries(get(def, 'fields')).flatMap(([id, field]) =>
      without?.type === type && without.field === id
        ? without.places === true
          ? [labelOf(field)]
          : []
        : [labelOf(field), ...placeNames(field).map(({ full }) => full)],
    ),
    ...groups.flatMap(({ step }) => (step === undefined ? [] : [nameOf(step).full])),
  ]
}

export interface NameAsked {
  /** Of the records whose tables are looked at. */
  readonly type: string
  readonly label: Label
  /** The table somebody is at. */
  readonly view: string
  /** A field that is given another name: its own names do not count. */
  readonly without?: NamedField
}

/** Where the name is in use, as the person can find it: a table before what no table shows. Null: it is free. */
export function takenIn(
  definition: JsonObject,
  { tables }: CompiledAccess,
  { type, label, view, without }: NameAsked,
): TakenIn | null {
  const wanted = Object.entries(label).map(([language, name]) => [language, looks(name)] as const)
  const isAmong = (names: readonly Label[]): boolean =>
    names.some((one) =>
      wanted.some(
        ([language, name]) => Object.hasOwn(one, language) && looks(one[language] ?? '') === name,
      ),
    )
  const isUsedBy = (columns: readonly TableColumn[]): boolean =>
    isAmong(
      columns
        .filter((column) => without === undefined || !readsNamed(column, without))
        .flatMap(headingsOf),
    )
  const own = [...tables.values()].filter(({ recordType }) => recordType === type)
  /** The one they are at, then one where the two would stand side by side. */
  const nearness = ({ id, columns }: CompiledTable): number => {
    if (id === view) return 2
    return without !== undefined && columns.some((column) => readsNamed(column, without)) ? 1 : 0
  }
  const table = own
    .toSorted((a, b) => nearness(b) - nearness(a))
    .find(({ columns }) => isUsedBy(columns))
  if (table !== undefined) return { kind: 'table', label: table.label }
  const isUsed =
    isAmong(fieldNames(definition, type, without ?? null)) ||
    own.some(({ others }) => isUsedBy(others))
  return isUsed
    ? { kind: 'records', label: labelOf(get(get(definition, 'record_types'), type)) }
    : null
}

/**
 * Where two columns would look the same: asked of the records of the field, and of those
 * whose tables show it past a link, where it stands alone in the heading as well.
 */
export function takenBeside(
  definition: JsonObject,
  compiled: CompiledAccess,
  at: NamedField,
  asked: { readonly label: Label; readonly view: string },
): TakenIn | null {
  const beyond = [...compiled.tables.values()].flatMap(({ recordType, columns, others }) =>
    [...columns, ...others].some((column) => readsNamed(column, at)) ? [recordType] : [],
  )
  for (const type of new Set([at.type, ...beyond])) {
    const taken = takenIn(definition, compiled, { ...asked, type, without: at })
    if (taken !== null) return taken
  }
  return null
}
