/**
 * Which rows of a group that is a tab are drawn of one record (decision 0032 §2): those with a value that is there and
 * is not 0. No button and no number tells of the others. What the program writes beside a value does not count: also the
 * rule that says "not asked for" leaves its number.
 */
import type { GroupBox, GroupRow } from './types.ts'

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** A link counts by the records behind it, those the person does not see too: the cell says that there is one. */
function saysSomething(value: unknown): boolean {
  if (value === undefined || value === null || value === 0 || value === '') return false
  if (Array.isArray(value)) return value.length > 0
  if (isRecord(value) && Array.isArray(value['items']))
    return value['items'].length > 0 || value['hasHidden'] === true
  return true
}

/** `values`: of the record, as it is read. `unmet`: the paths whose condition does not hold on it. */
export function rowsToDraw(
  { group, columns, rows, onlyFilled }: GroupBox,
  values: Readonly<Record<string, unknown>>,
  unmet: readonly string[] = [],
): readonly GroupRow[] {
  const items = values[group]
  // an item out of use is among the values only where the record has something in it
  if (onlyFilled !== true)
    return isRecord(items) ? rows.filter(({ item }) => Object.hasOwn(items, item)) : rows
  const counted = columns.filter(({ aside }) => aside !== true).map(({ path }) => path)
  return rows.filter(({ item }) => {
    const own = isRecord(items) ? items[item] : undefined
    return (
      isRecord(own) &&
      counted.some((path) => saysSomething(own[path]) && !unmet.includes(`${item}.${path}`))
    )
  })
}
