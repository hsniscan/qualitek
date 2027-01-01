import { leftCondition, type LeftFilter } from '../../texts/left-filter.ts'
import type { GridColumn } from '../types.ts'

// What somebody asks of a table beside opening it (decision 0021, section 3): a part of the number, a
// ready filter, filters by its fields and an order. Plain data: it is kept in the history of the
// browser, so it has ids and never the names that belong to them.

/** Which box a filter has follows from the type of the field alone. */
export type FilterKind = 'list' | 'between' | 'text' | 'presence'

const KINDS: Readonly<Record<string, FilterKind>> = {
  ...{ choice: 'list', boolean: 'list', link: 'list', party: 'list', user: 'list' },
  ...{ date: 'between', datetime: 'between', number: 'between' },
  ...{ text: 'text', long_text: 'text', sequence: 'text' },
}
/** Of any other type a filter can only ask whether there is a value. */
export const kindOf = (type: string): FilterKind =>
  Object.hasOwn(KINDS, type) ? (KINDS[type] ?? 'presence') : 'presence'

/** `empty`: also the records without a value. */
export type FilterValue =
  | { readonly kind: 'list'; readonly ids: readonly string[]; readonly empty: boolean }
  | {
      readonly kind: 'between'
      readonly from: number | string | null
      readonly to: number | string | null
      readonly empty: boolean
    }
  | { readonly kind: 'text'; readonly text: string; readonly empty: boolean }
  | { readonly kind: 'presence'; readonly filled: boolean }

export interface SortChoice {
  readonly path: string
  readonly desc: boolean
}

export interface TableQuery {
  /** A part of the number. */
  readonly search: string
  /** The id of a ready filter. */
  readonly saved: string | null
  /** Null: the order of the definition. */
  readonly sort: SortChoice | null
  /** By the path of the field. */
  readonly filters: Readonly<Record<string, FilterValue>>
  /** Only records with something an upload left behind. */
  readonly left?: LeftFilter
}

export const NO_QUERY: TableQuery = { search: '', saved: null, sort: null, filters: {} }

/** Yes and no as options of a list. */
export const YES = 'yes'
export const NO = 'no'

export const EMPTY_VALUE: Readonly<Record<Exclude<FilterKind, 'presence'>, FilterValue>> = {
  list: { kind: 'list', ids: [], empty: false },
  between: { kind: 'between', from: null, to: null, empty: false },
  text: { kind: 'text', text: '', empty: false },
}

/** Whether it asks for anything. */
export function isAsking(value: FilterValue): boolean {
  switch (value.kind) {
    case 'list':
      return value.empty || value.ids.length > 0
    case 'between':
      return value.empty || value.from !== null || value.to !== null
    case 'text':
      return value.empty || value.text.trim() !== ''
    case 'presence':
      return true
  }
}

/** Whether fewer rows may stand in the table than it has. */
export const isNarrowed = ({ search, saved, filters, left }: TableQuery): boolean =>
  left !== undefined || search !== '' || saved !== null || Object.values(filters).some(isAsking)

/** The filters with one of them changed; null and one that asks for nothing take it away. */
export function withFilter(
  { filters, ...rest }: TableQuery,
  path: string,
  value: FilterValue | null,
): TableQuery {
  const others = Object.entries(filters).filter(([other]) => other !== path)
  const own = value !== null && isAsking(value) ? [[path, value] as const] : []
  return { ...rest, filters: Object.fromEntries([...others, ...own]) }
}

/** What pressing a heading makes of the order: up, down, and that of the definition again. */
export function nextSort(now: SortChoice | null, path: string): SortChoice | null {
  if (now?.path !== path) return { path, desc: false }
  return now.desc ? null : { path, desc: true }
}

type Part = Readonly<Record<string, unknown>>

/** How the server is asked for an option of a list: a link by the record, a yes or no by itself. */
function optionValue(type: string, id: string): unknown {
  if (type === 'link') return { id }
  return type === 'boolean' ? id === YES : id
}

const anyOf = (parts: readonly Part[]): readonly Part[] =>
  parts.length < 2 ? parts : [{ any: parts }]

function conditionsOf({ path: field, type }: GridColumn, value: FilterValue): readonly Part[] {
  if (kindOf(type) !== value.kind || !isAsking(value)) return []
  if (value.kind === 'presence')
    return [value.filled ? { field, is_not: null } : { field, is: null }]
  const none = value.empty ? [null] : []
  if (value.kind === 'list')
    return [{ field, in: [...value.ids.map((id) => optionValue(type, id)), ...none] }]
  const isEmpty = value.empty ? [{ field, is: null }] : []
  if (value.kind === 'text') {
    const text = value.text.trim()
    return anyOf([...(text === '' ? [] : [{ field, contains: text }]), ...isEmpty])
  }
  const ends = [
    ...(value.from === null ? [] : [{ field, gte: value.from }]),
    ...(value.to === null ? [] : [{ field, lte: value.to }]),
  ]
  const between = ends.length < 2 ? ends : [{ all: ends }]
  return anyOf([...between, ...isEmpty])
}

/** The filter as the server takes it (decision 0019, section 1); undefined: none. */
export function filterOf(
  fields: readonly GridColumn[],
  { filters, left }: Pick<TableQuery, 'filters' | 'left'>,
): object | undefined {
  const own = fields.flatMap((field) => {
    const value = filters[field.path]
    return value === undefined ? [] : conditionsOf(field, value)
  })
  const parts = left === undefined ? own : [...own, leftCondition(left)]
  return parts.length < 2 ? parts[0] : { all: parts }
}
