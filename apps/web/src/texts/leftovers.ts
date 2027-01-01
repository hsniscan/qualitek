import { listedParts } from '@qualitek/engine/records'
import type { TextGroup } from '../api/texts-schema.ts'
import type { TableView } from '../api/views-client.ts'
import { NO_QUERY, type TableQuery } from '../grid/filters/query.ts'
import type { Locale } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import { usableLeft } from './left-filter.ts'

// The list "Yüklemeden kalanlar" (decision 0034 §9), worked out from what the server says. Pure.

/** What the server says of a table. */
export interface Leftovers {
  readonly groups: readonly TextGroup[]
  /** There are more groups than were given. */
  readonly more: boolean
  /** Records with a value to look at; null: that is not known. */
  readonly doubtful: number | null
}
export interface LeftSum {
  readonly undefined: number
  readonly unfit: number
  readonly doubtful: number
  readonly more: boolean
}
const cellsOf = (groups: readonly TextGroup[], kind: TextGroup['kind']): number =>
  groups.reduce((sum, one) => (one.kind === kind ? sum + one.count : sum), 0)

/** Null: nothing is left, and nothing is said. */
export function sumOf(left: Leftovers | null): LeftSum | null {
  if (left === null) return null
  const { groups, more, doubtful } = left
  if (groups.length === 0 && (doubtful ?? 0) === 0) return null
  return {
    ...{ undefined: cellsOf(groups, 'undefined'), unfit: cellsOf(groups, 'unfit') },
    ...{ doubtful: doubtful ?? 0, more },
  }
}

const allOf = ({ columns, others = [] }: TableView): TableView['columns'] => [...columns, ...others]

/** What the column is called; null: the table has none for it. */
export function nameOfPath(view: TableView, path: string, locale: Locale): string | null {
  const own = allOf(view).find((one) => one.path === path)
  return own === undefined ? null : labelText(own.name, locale, path)
}

/**
 * Several numbers in one cell: they are linked in the cell itself. Only where that is certain: of `/`, `+` and `&`, which may
 * stand in one number, the server says it when it is asked (`names_several`).
 */
export function isOfSeveral(
  view: TableView,
  { path, text }: Pick<TextGroup, 'path' | 'text'>,
): boolean {
  const write = allOf(view).find((one) => one.path === path)?.write
  const isList = write?.link === true && write.many === true && write.slot === undefined
  return isList && listedParts(text).length > 1
}

/** The field that says whose a record is, where the table has a filter for it. */
function ownerOf(view: TableView): string | null {
  const firms = allOf(view).filter(
    ({ type, path }) => type === 'party' && view.filters.includes(path),
  )
  const owner = firms.find(({ write }) => write?.owner === true)
  return (owner ?? (firms.length === 1 ? firms[0] : undefined))?.path ?? null
}

/** What the table calls whose a record is; null: it has no such column. */
export function nameOfOwner(view: TableView, locale: Locale): string | null {
  const owner = ownerOf(view)
  return owner === null ? null : nameOfPath(view, owner, locale)
}

/** The question whose answer is the records of a group; the order of the table stays. */
export function queryOf(
  view: TableView,
  { path, party }: Pick<TextGroup, 'path' | 'party'>,
  sort: TableQuery['sort'],
): TableQuery {
  const owner = party === null ? null : ownerOf(view)
  return {
    ...NO_QUERY,
    sort,
    left: usableLeft({ kind: 'text', path }, allOf(view)),
    filters:
      owner === null || party === null
        ? {}
        : { [owner]: { kind: 'list', ids: [party.id], empty: false } },
  }
}
export const doubtQuery = (sort: TableQuery['sort']): TableQuery => ({
  ...{ ...NO_QUERY, sort, left: { kind: 'doubt', path: null } },
})
