/**
 * No two columns of the same records look the same (decision 0031 §3): in a filter, in the history and in a sheet they
 * could not be told apart. Asked of every table of the type, for a field is of the records and not of one table.
 */
import { placeNames } from '@qualitek/definition'
import type { JsonObject } from '@qualitek/definition'
import { entries, get, keys } from '@qualitek/definition/json'
import { labelOf, stepNames } from '../access/column-names.ts'
import type { Label } from '../access/column-names.ts'
import type { CompiledAccess } from '../access/types.ts'
import { groupColumns } from '../access/view-columns.ts'
import { foldKey } from '../records/model/fold.ts'

/**
 * As two headings are compared: without case, width and spare spaces, whatever the languages of the project are. The
 * letters i are one, as in a key (foldKey): "FIT-UP" and "Fit-up" are the same word in a project that is only Turkish too.
 * Stricter than the names of roles, whose case is that of each language.
 */
const looks = (name: string): string =>
  foldKey(name.normalize('NFKC').trim().replaceAll(/\s+/gu, ' ')).toLowerCase()

/** Every name one of the fields goes by, and every heading that stands over a column alone. */
function namesOf(
  definition: JsonObject,
  { tables }: CompiledAccess,
  type: string,
): readonly Label[] {
  const def = get(get(definition, 'record_types'), type)
  const nameOf = stepNames(definition)
  const groups = keys(get(def, 'field_groups')).flatMap((group) =>
    groupColumns(definition, type, group, null, null),
  )
  const columns = [...tables.values()]
    .filter(({ recordType }) => recordType === type)
    .flatMap((table) => [...table.columns, ...table.others])
  return [
    ...entries(get(def, 'fields')).flatMap(([, field]) => [
      labelOf(field),
      ...placeNames(field).map(({ full }) => full),
    ]),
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
): boolean {
  const names = namesOf(definition, compiled, type)
  return Object.entries(label).some(([language, name]) => {
    const wanted = looks(name)
    return names.some(
      (one) => Object.hasOwn(one, language) && looks(one[language] ?? '') === wanted,
    )
  })
}
