/**
 * The columns of a table in the order everybody finds it in (decision 0031, "Ortak düzen nerede durur"): from the
 * arrangement in the definition, the lists the view is written with, and what was taken out of these.
 */
import type { JsonObject, JsonValue, Place } from '@qualitek/definition'
import { arr, get, str, strings } from '@qualitek/definition/json'
import { sharedOrder } from '../arrange/shared.ts'
import type { ListedEntry, Placed } from '../arrange/shared.ts'
import { takenFrom } from '../tables/archived.ts'
import { wholeList } from '../tables/list-order.ts'
import type { TakenOut } from '../tables/list-order.ts'
import type { TableColumn } from './view-compile.ts'
import { columnsBy, entryName } from './view-columns.ts'

interface At {
  /** Of the view. */
  readonly id: string
  readonly recordType: string
}

/** One list of the view, with what was taken out of it in its place. */
interface Whole {
  readonly names: readonly string[]
  readonly taken: readonly TakenOut[]
}

const wholeOf = (definition: JsonObject, at: Place, names: readonly string[]): Whole => {
  const taken = takenFrom(definition, at).filter(({ entry }) => !names.includes(entry))
  return { names: wholeList(names, taken), taken }
}

function listsOf(definition: JsonObject, id: string): readonly Whole[] {
  const view = get(get(definition, 'views'), id)
  const extensions = arr(get(view, 'extensions'))
  const at: Place = ['views', id, 'extensions']
  const modules = extensions.map((one) => str(get(one, 'module')) ?? '')
  const fieldsOf = (module: string): readonly string[] =>
    extensions
      .filter((one) => get(one, 'module') === module)
      .flatMap((one) => strings(get(one, 'fields')))
  return [
    wholeOf(definition, ['views', id, 'columns'], arr(get(view, 'columns')).map(entryName)),
    ...[...new Set(wholeOf(definition, at, modules).names)].map((module) =>
      wholeOf(definition, [...at, module, 'fields'], fieldsOf(module)),
    ),
  ]
}

/**
 * The index of what the one at `index` was put to the right of; null: nothing in this list. What is gone counts only for
 * the one that stood there when it went: another was put there later, beside what was left.
 */
function besideOf({ names, taken }: Whole, index: number): number | null {
  const name = names[index]
  const goneAt = (at: number): TakenOut | undefined =>
    taken.find(({ entry }) => entry === names[at])
  const before = names.slice(0, index).map((_, at) => at)
  const stood = before.find((at) => goneAt(at)?.after === name)
  return stood ?? before.findLast((at) => goneAt(at) === undefined) ?? null
}

/** Every column that can be moved, with the places of those that were taken away. `order` is not empty. */
export function sharedPlaces(
  definition: JsonObject,
  { id, recordType }: At,
  columns: readonly TableColumn[],
  order: readonly string[],
): readonly Placed[] {
  const byPath = new Map(columns.map((column) => [column.path, column]))
  /** Of one that is gone all that is left is its path: past a place of a link it stood under the heading of the place. */
  const topOf = (path: string): TableColumn['top'] => {
    const [place] = /^\w+\[\d+\]/u.exec(path) ?? []
    if (place === undefined) return null
    return columns.find((one) => one.path === place || one.place === place)?.top ?? null
  }
  const written = new Map(
    arr(get(get(get(definition, 'views'), id), 'columns')).map((column): [string, JsonValue] => [
      entryName(column),
      column,
    ]),
  )
  const seen = new Set<string>()
  const first = (path: string): boolean => {
    if (seen.has(path)) return false
    seen.add(path)
    return true
  }
  const entries: ListedEntry[] = []
  for (const list of listsOf(definition, id)) {
    const start = entries.length
    for (const [at, name] of list.names.entries()) {
      const isGone = list.taken.some(({ entry }) => entry === name)
      const beside = besideOf(list, at)
      const paths = columnsBy(definition, recordType, written.get(name) ?? name)
        .map(({ path }) => path)
        .filter(first)
      entries.push({
        columns: isGone
          ? paths.map((path) => ({ path, top: topOf(path) }))
          : paths.flatMap((path) => byPath.get(path) ?? []),
        isGone,
        after: beside === null ? (start === 0 ? null : start - 1) : start + beside,
      })
    }
  }
  return sharedOrder(entries, order)
}

/** `columns`: in the order the view is written in. The frozen ones are neither moved nor hidden. */
export function sharedColumns(
  definition: JsonObject,
  at: At,
  columns: readonly TableColumn[],
): readonly TableColumn[] {
  const layout = get(get(get(definition, 'views'), at.id), 'layout')
  const hidden = new Set(strings(get(layout, 'hidden')))
  const marked = columns.map((column) =>
    !column.frozen && hidden.has(column.path) ? { ...column, startsHidden: true } : column,
  )
  const order = strings(get(layout, 'order'))
  if (order.length === 0) return marked
  const byPath = new Map(marked.map((column) => [column.path, column]))
  const rest = sharedPlaces(definition, at, columns, order)
  return [
    ...marked.filter(({ frozen }) => frozen),
    ...rest.flatMap(({ path }) => byPath.get(path) ?? []),
  ]
}
