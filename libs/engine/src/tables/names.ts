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
import type { TableColumn } from '../access/view-compile.ts'
import { groupColumns } from '../access/view-columns.ts'
import { foldKey } from '../records/model/fold.ts'

/**
 * As two headings are compared: without case, width and spare spaces, whatever the languages of the project are. The
 * letters i are one, as in a key (foldKey): "FIT-UP" and "Fit-up" are the same word in a project that is only Turkish too.
 * Stricter than the names of roles, whose case is that of each language.
 */
const looks = (name: string): string =>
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

/** Whether the column shows the field under its own name, past a link or not; a place of a link goes by the place's. */
export function readsField({ steps, place }: TableColumn, { type, field }: FieldOf): boolean {
  const last = steps.at(-1)
  const isIt = last?.type === type && last.path === field
  return isIt && last.item === null && last.index === null && place === null
}

/**
 * Every name one of the fields goes by, and every heading that stands over a column alone. `without`: a field that is given
 * another name, whose own names do not count.
 */
function namesOf(
  definition: JsonObject,
  { tables }: CompiledAccess,
  type: string,
  without: FieldOf | null,
): readonly Label[] {
  const def = get(get(definition, 'record_types'), type)
  const nameOf = stepNames(definition)
  const groups = keys(get(def, 'field_groups')).flatMap((group) =>
    groupColumns(definition, type, group, null, null),
  )
  const columns = [...tables.values()]
    .filter(({ recordType }) => recordType === type)
    .flatMap((table) => [...table.columns, ...table.others])
    .filter((column) => without === null || !readsField(column, without))
  return [
    ...entries(get(def, 'fields')).flatMap(([id, field]) =>
      without?.type === type && without.field === id
        ? []
        : [labelOf(field), ...placeNames(field).map(({ full }) => full)],
    ),
    ...groups.flatMap(({ step }) => (step === undefined ? [] : [nameOf(step).full])),
    ...columns.flatMap(({ name, longName, label, top }) =>
      top === null ? [name, longName, label] : [name, longName],
    ),
  ]
}

export function isNameTaken(
  definition: JsonObject,
  compiled: CompiledAccess,
  type: string,
  label: Label,
  without: FieldOf | null = null,
): boolean {
  const names = namesOf(definition, compiled, type, without)
  return Object.entries(label).some(([language, name]) => {
    const wanted = looks(name)
    return names.some(
      (one) => Object.hasOwn(one, language) && looks(one[language] ?? '') === wanted,
    )
  })
}
