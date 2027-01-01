import { LIMITS } from '@qualitek/engine/records'
import { z } from 'zod/mini'
import type { TableView } from '../api/views-client.ts'
import {
  isAsking,
  kindOf,
  type FilterValue,
  type SortChoice,
  type TableQuery,
} from '../grid/filters/query.ts'
import { isMarkOffered } from '../grid/marks/mark-filters.ts'
import type { GridColumn } from '../grid/types.ts'
import { cardIn } from '../routing/routing.ts'
import { usableLeft } from '../texts/left-filter.ts'

// Where the question asked of a table is kept (decision 0021, section 3). An address is written to logs
// and sent to others: it has ids of the definition alone, the order and the ready filter. What was typed
// and chosen stands in the entry of the browser's history, with the person it belongs to: it survives a
// reload and the back button, and the next person at the computer is not shown it.

export interface Place {
  /** The first row in sight. */
  readonly row: number
  readonly left: number
}
export const START: Place = { row: 0, left: 0 }

const ids = z.array(z.string().check(z.maxLength(100))).check(z.maxLength(LIMITS.filter.list - 1))
const end = z.nullable(z.union([z.number(), z.string().check(z.maxLength(40))]))
const text = z.string().check(z.maxLength(LIMITS.text))
const valueSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('list'), ids, empty: z.boolean() }),
  z.object({ kind: z.literal('between'), from: end, to: end, empty: z.boolean() }),
  z.object({ kind: z.literal('text'), text, empty: z.boolean() }),
  z.object({ kind: z.literal('presence'), filled: z.boolean() }),
])
const keptSchema = z.object({
  person: z.string(),
  view: z.string(),
  search: text,
  filters: z.record(z.string(), valueSchema),
  left_over: z.optional(
    z.object({
      kind: z.enum(['text', 'doubt']),
      path: z.nullable(z.string().check(z.maxLength(LIMITS.path))),
    }),
  ),
  row: z.number().check(z.minimum(0)),
  left: z.number().check(z.minimum(0)),
})
const stateSchema = z.object({ table: keptSchema })

export interface Owner {
  readonly person: string
  readonly view: string
}

export type Kept = Pick<TableQuery, 'search' | 'filters'> &
  Place & { readonly leftOver?: NonNullable<TableQuery['left']> }
const NOTHING: Kept = { search: '', filters: {}, ...START }

/** What the entry of the history says to this person about this table; `isForeign`: it is of somebody else. */
export function readKept(
  state: unknown,
  { person, view }: Owner,
): { readonly kept: Kept; readonly isForeign: boolean } {
  const parsed = stateSchema.safeParse(state)
  if (!parsed.success) {
    const isOfCard = cardIn(state) !== undefined && Object.keys(state as object).length === 1
    return { kept: NOTHING, isForeign: state !== null && state !== undefined && !isOfCard }
  }
  const { person: whose, view: of, left_over: leftOver, ...rest } = parsed.data.table
  const kept = { ...rest, ...(leftOver === undefined ? {} : { leftOver }) }
  return whose === person && of === view
    ? { kept, isForeign: false }
    : { kept: NOTHING, isForeign: true }
}

export const keptState = (
  { person, view }: Owner,
  { search, filters, row, left, leftOver }: Kept,
): object => ({
  table: {
    ...{ person, view, search, filters, row, left },
    ...(leftOver === undefined ? {} : { left_over: leftOver }),
  },
})

const SORT = 'sort'
const SAVED = 'saved'

/** The order and the ready filter an address names, whoever may use them. */
export function readAddress(search: string): Pick<TableQuery, 'sort' | 'saved'> {
  const params = new URLSearchParams(search)
  const sort = params.get(SORT) ?? ''
  const desc = sort.startsWith('-')
  const path = desc ? sort.slice(1) : sort
  return { sort: path === '' ? null : { path, desc }, saved: params.get(SAVED) || null }
}

export function addressOf({ sort, saved }: Pick<TableQuery, 'sort' | 'saved'>): string {
  const params = new URLSearchParams([
    ...(sort === null ? [] : [[SORT, `${sort.desc ? '-' : ''}${sort.path}`]]),
    ...(saved === null ? [] : [[SAVED, saved]]),
  ])
  const text = params.toString()
  return text === '' ? '' : `?${text}`
}

/** The fields the table offers a filter for, in its order. */
export function filterFields({ columns, others = [], filters }: TableView): readonly GridColumn[] {
  const all = [...columns, ...others]
  return filters.flatMap((path) => all.find((column) => column.path === path) ?? [])
}

const isAllowed = (sort: SortChoice, { columns, others = [] }: TableView): boolean =>
  [...columns, ...others].some(({ path, sort: may }) => path === sort.path && may === true)

/**
 * What of it this table has for this person now. An order that is closed or gone is left out without a
 * word, for "closed to you" would say that the field is there; a ready filter that is not there is told
 * by the page, in the same words whatever the reason.
 */
export function usable(asked: TableQuery, view: TableView): TableQuery {
  const fields = filterFields(view)
  const filters = Object.entries(asked.filters).filter(([path, value]: [string, FilterValue]) => {
    const field = fields.find((one) => one.path === path)
    return field !== undefined && kindOf(field.type) === value.kind && isAsking(value)
  })
  return {
    search: view.search === true ? asked.search : '',
    saved:
      view.saved.some(({ id }) => id === asked.saved) || isMarkOffered(view, asked.saved)
        ? asked.saved
        : null,
    sort: asked.sort !== null && isAllowed(asked.sort, view) ? asked.sort : null,
    filters: Object.fromEntries(filters),
    ...(asked.left === undefined
      ? {}
      : { left: usableLeft(asked.left, [...view.columns, ...(view.others ?? [])]) }),
  }
}
