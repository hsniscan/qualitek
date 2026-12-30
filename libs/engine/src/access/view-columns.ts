/** What a view lists, a group taken apart into its columns, and the option lists they name; the same for tables and forms. */
import type { AccessStep, JsonObject, JsonValue } from '@qualitek/definition'
import { arr, entries, get, isObject, isString, str, strings } from '@qualitek/definition/json'
import { labelOf, textOf } from './column-names.ts'
import type { Label } from './column-names.ts'

export interface ListOption {
  readonly id: string
  readonly label: Label
  /** Where there is little room. */
  readonly short?: Label
  readonly active: boolean
  readonly color?: string
}

/** A column as the view lists it, a group taken apart. */
export interface Listed {
  readonly path: string
  readonly summary: boolean | null
  /** Of a column taken out of a group: there is no path to follow. */
  readonly step?: AccessStep
}

const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

export function optionsOf(definition: JsonObject, list: string | undefined): readonly ListOption[] {
  const orderOf = (item: JsonValue): number => {
    const order = get(item, 'order')
    return typeof order === 'number' ? order : 0
  }
  return arr(get(get(get(definition, 'option_lists'), list ?? ''), 'items'))
    .toSorted((a, b) => orderOf(a) - orderOf(b))
    .map((item) => {
      const [color, short] = [get(item, 'color'), textOf(get(item, 'short'))]
      return {
        id: str(get(item, 'id')) ?? '',
        label: labelOf(item),
        ...(short === null ? {} : { short }),
        active: get(item, 'active') !== false,
        ...(isString(color) ? { color } : {}),
      }
    })
}

const orderIn = (field: JsonValue | undefined): number => {
  const order = get(field, 'order')
  return typeof order === 'number' ? order : 0
}

/**
 * The names of the fields of a group (`fields`): the keys of a stored definition have no order, so those it came with
 * are by id, and those that were added in the project follow as they were added (decision 0031, 6b-5).
 */
export const groupFields = (fields: JsonValue | undefined): readonly string[] =>
  entries(fields)
    .toSorted(([a, one], [b, other]) => orderIn(one) - orderIn(other) || byText(a, b))
    .map(([name]) => name)

/**
 * The columns of a group: item after item in the order of their list; those of the summary first as they are written,
 * then the others in the order of groupFields.
 */
export function groupColumns(
  definition: JsonObject,
  type: string,
  group: string,
  only: string | null,
  summary: readonly string[] | null,
): readonly Listed[] {
  const def = get(get(get(definition, 'record_types'), type), 'field_groups')
  const over = get(get(def, group), 'repeat_over')
  const items = optionsOf(definition, isString(over) ? over : undefined).map(({ id }) => id)
  const fields = new Map(entries(get(get(def, group), 'fields')))
  const first = (summary ?? []).filter((name) => fields.has(name))
  const rest = groupFields(get(get(def, group), 'fields')).filter((name) => !first.includes(name))
  const names = [...first, ...rest]
  const isFor = (name: string, item: string): boolean => {
    const onlyFor = strings(get(fields.get(name), 'only_for'))
    return onlyFor.length === 0 || onlyFor.includes(item)
  }
  return items
    .filter((item) => only === null || item === only)
    .flatMap((item) =>
      names
        .filter((name) => isFor(name, item))
        .map((name) => ({
          path: `${item}.${name}`,
          summary: summary === null ? null : first.includes(name),
          step: { type, path: `${group}.${name}`, item, index: null },
        })),
    )
}

/** What an entry of `columns` goes by: the column as the view writes it; 'group:<id>' for a group that opens folded. */
export const entryName = (column: JsonValue): string =>
  isString(column) ? column : `group:${str(get(column, 'group')) ?? ''}`

/** The columns one entry of `columns` stands for. */
export function columnsBy(
  definition: JsonObject,
  type: string,
  column: JsonValue,
): readonly Listed[] {
  if (isObject(column)) {
    const summary = strings(get(column, 'summary'))
    return groupColumns(definition, type, str(get(column, 'group')) ?? '', null, summary)
  }
  if (!isString(column)) return []
  if (!column.startsWith('group:')) return [{ path: column, summary: null }]
  const [, group = '', item] = column.split(':')
  return groupColumns(definition, type, group, item ?? null, null)
}

export function listedColumns(
  definition: JsonObject,
  type: string,
  view: JsonValue,
): readonly Listed[] {
  const own = arr(get(view, 'columns')).flatMap((column) => columnsBy(definition, type, column))
  const added = arr(get(view, 'extensions')).flatMap((one) => strings(get(one, 'fields')))
  const all = [...own, ...added.map((path) => ({ path, summary: null }))]
  return [...new Map(all.map((one) => [one.path, one])).values()]
}
