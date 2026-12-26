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
import { looks } from '../roles/names.ts'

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
    const wanted = looks(name, language)
    return names.some(
      (one) => Object.hasOwn(one, language) && looks(one[language] ?? '', language) === wanted,
    )
  })
}
