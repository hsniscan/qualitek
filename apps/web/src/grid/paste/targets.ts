import type { TableColumn, TableView } from '../../api/views-client.ts'
import type { CellRule } from '../write/cell-rule.ts'
import { takesPasted } from './can-paste.ts'
import type { PasteTarget } from './headings.ts'

// The columns of a table as pasting knows them, from what the server says of them (decision 0027, section 5). One that
// is closed to the person is not among them, and nothing here knows that it is missing.

function ruleOf(
  { type, unit, list, write, key }: TableColumn,
  lists: TableView['lists'],
): CellRule {
  const { required = false, many, decimals, min, max, pattern } = write ?? {}
  return {
    ...{ type, required },
    ...(unit === undefined ? {} : { unit }),
    ...(many === undefined ? {} : { many }),
    ...(decimals === undefined ? {} : { decimals }),
    ...(min === undefined ? {} : { min }),
    ...(max === undefined ? {} : { max }),
    ...(pattern === undefined ? {} : { pattern }),
    ...(key === undefined ? {} : { inKey: key }),
    ...(list === undefined ? {} : { options: lists[list] ?? [] }),
  }
}

export const targetsOf = ({
  columns,
  lists,
}: Pick<TableView, 'columns' | 'lists'>): readonly PasteTarget[] =>
  columns.map((column) => {
    const { path, label, name, key, keyPlace = 0, optional = false } = column
    return {
      ...{ path, label, name, rule: ruleOf(column, lists), canWrite: takesPasted(column) },
      ...(key === true ? { key: { place: keyPlace, isOptional: optional } } : {}),
    }
  })
