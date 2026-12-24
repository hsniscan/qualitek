import type { GridColumn } from '../types.ts'
import { YES, type FilterValue, type TableQuery } from './query.ts'

/** The one value a filter leaves; undefined: it leaves several, or none that can be told. */
function onlyValue({ type, write }: GridColumn, value: FilterValue): unknown {
  if (value.kind === 'presence' || value.kind === 'text' || value.empty) return undefined
  if (value.kind === 'between')
    return value.from === value.to ? (value.from ?? undefined) : undefined
  const [id, ...others] = value.ids
  if (id === undefined || others.length > 0) return undefined
  if (type === 'boolean') return id === YES
  return write?.many === true ? [id] : id
}

/**
 * The columns of which the table shows a single value now, each with it: a row that is added there begins with these
 * (decision 0024, section 5).
 */
export const givenValues = (
  columns: readonly GridColumn[],
  { filters }: Pick<TableQuery, 'filters'>,
): Readonly<Record<string, unknown>> =>
  Object.fromEntries(
    columns.flatMap((column) => {
      const filter = filters[column.path]
      const value = filter === undefined ? undefined : onlyValue(column, filter)
      return value === undefined ? [] : [[column.path, value]]
    }),
  )
