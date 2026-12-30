/**
 * Another order of a table for everybody, and which of its columns start hidden (decision 0031, 6b-6). Only the arrangement
 * in the view is written: its list of columns, the records, the roles and the filters stay as they are. Pure, like
 * planAddColumn.
 */
import { setIn } from '@qualitek/definition'
import type { JsonObject } from '@qualitek/definition'
import { get, strings } from '@qualitek/definition/json'
import { inOneLine } from '../access/column-names.ts'
import type { Label } from '../access/column-names.ts'
import { isAlwaysNeeded, modelField } from '../access/field-rules.ts'
import { compileAccess } from '../access/index.ts'
import { sharedPlaces } from '../access/shared-columns.ts'
import type { CompiledAccess } from '../access/types.ts'
import type { CompiledTable, TableColumn } from '../access/view-compile.ts'
import { arrangedBlocks } from '../arrange/blocks.ts'
import type { ColumnBlock } from '../arrange/blocks.ts'
import { fewestMoved } from '../arrange/moves.ts'
import type { Placed } from '../arrange/shared.ts'
import { compileRecords } from '../records/model/compile.ts'
import type { CompiledRecords } from '../records/model/types.ts'
import { finish } from './finish.ts'
import type { TablePatch } from './finish.ts'
import { inlineTable, labelAt } from './places.ts'
import { invalid, refused } from './refusal.ts'
import type { Refused } from './refusal.ts'

export interface ArrangeColumns {
  readonly view: string
  /** The paths of all columns that can be moved, each once. */
  readonly order: readonly string[]
  /** Those of them that start hidden. */
  readonly hidden: readonly string[]
  /** What the person took hold of, only for the words of the summary: a name that is none of the table says nothing. */
  readonly taken?: readonly string[]
}

export interface NamedColumn {
  readonly path: string
  readonly label: Label
}
export interface MovedColumn extends NamedColumn {
  /** What it stands to the right of now; null: it is the first that scrolls, or the first under its heading. */
  readonly after: Label | null
  /** Of a column that was moved under its heading: the heading. A heading that is moved is named itself. */
  readonly within?: Label
}
export interface ArrangeEffect {
  readonly kind: 'arrange'
  readonly table: Label
  /** As few as it can be, from the left. */
  readonly moved: readonly MovedColumn[]
  readonly hidden: readonly NamedColumn[]
  /** Open again. */
  readonly shown: readonly NamedColumn[]
  /** Of `hidden` those that are still filled in when a row is added: from the row before, or from what is linked. */
  readonly filledUnseen: readonly NamedColumn[]
}
export interface ArrangePlan extends TablePatch {
  readonly recordType: string
  readonly effect: ArrangeEffect
}

const LAYOUT_ID = /^[0-9a-f]{12}$/u
/** As many names as an arrangement takes (view_layout in the schema). */
const MAX_NAMES = 400

const isMovable = ({ frozen }: TableColumn): boolean => !frozen
const pathOf = ({ path }: { readonly path: string }): string => path
const isSame = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((one, at) => one === b[at])

/**
 * The paths of the columns no new record is saved without, whoever adds it: hidden, they would let nobody save a row. Only
 * where rows are added under the table.
 */
export function neededColumns(
  { edit, isFiltered, recordType, columns }: CompiledTable,
  { types }: CompiledRecords,
): ReadonlySet<string> {
  const model = types.get(recordType)
  if (edit !== 'inline' || isFiltered || model === undefined) return new Set()
  const isIt = ({ steps: [step, ...beyond] }: TableColumn): boolean => {
    const found = step === undefined || beyond.length > 0 ? undefined : modelField(model, step)
    return found?.active === true && isAlwaysNeeded(found.field)
  }
  return new Set(columns.filter(isIt).map(pathOf))
}

/** One column of the table, as whoever arranges it for everybody sees it: also one that is closed to their own role. */
export interface LayoutColumn extends NamedColumn {
  readonly top?: { readonly id: string; readonly label: Label }
  /** Stays at the left: it is neither moved nor hidden. */
  readonly frozen?: true
  /** No new row is saved without it: it is moved, and not hidden. */
  readonly needed?: true
}
/** What an arrangement for everybody is begun from. */
export interface TableLayout {
  /** In the order everybody finds them in. */
  readonly columns: readonly LayoutColumn[]
  /** The paths of those that start hidden. */
  readonly hidden: readonly string[]
  /** The paths in the order the table was made with. */
  readonly ready: readonly string[]
}

/** Of columns the table has today, and no other name that stands in the arrangement. Null: as `not_found` of planArrange. */
export function tableLayout(
  definition: JsonObject,
  view: string,
  compiled: CompiledAccess,
  models: CompiledRecords,
): TableLayout | null {
  const table = inlineTable(compiled, view)
  if (table === null) return null
  const needed = neededColumns(table, models)
  return {
    columns: table.columns.map(({ path, top, frozen }) => ({
      ...{ path, label: labelAt(definition, table, path) },
      ...(top === null ? {} : { top: { id: top.id, label: top.label } }),
      ...(frozen ? { frozen: true as const } : {}),
      ...(needed.has(path) ? { needed: true as const } : {}),
    })),
    hidden: table.columns.filter(({ startsHidden }) => startsHidden).map(pathOf),
    ready: table.ready,
  }
}

/** What is wrong with a list of columns: each once, and none that cannot be moved. */
function listProblem(list: readonly string[], movable: ReadonlySet<string>): string | null {
  if (new Set(list).size < list.length) return 'uniqueItems'
  return list.every((path) => movable.has(path)) ? null : 'enum'
}

// ----------------------------------------------------------------------------- names of what is no column today
/**
 * The names in the order that was saved before that are no column today: each behind what it stood behind, so that a
 * column that comes back finds its place. Under a heading it stays there, also when it was the first.
 */
function withGone(
  order: readonly string[],
  before: readonly string[],
  places: readonly Placed[],
  live: ReadonlySet<string>,
): readonly string[] {
  const topOf = new Map(places.map(({ path, top }) => [path, top?.id]))
  // what no archive knows of either
  const all = before.reduce<readonly string[]>((known, path, at) => {
    if (known.includes(path) || live.has(path)) return known
    return known.toSpliced(known.indexOf(before[at - 1] ?? '') + 1, 0, path)
  }, places.map(pathOf))
  return all.reduce<readonly string[]>((now, path, at) => {
    if (live.has(path) || !before.includes(path)) return now
    const top = topOf.get(path)
    const next = all.slice(at + 1).find((one) => live.has(one))
    const left = all.slice(0, at).findLast((one) => now.includes(one))
    const isUnder = (one: string | undefined): boolean =>
      top !== undefined && one !== undefined && topOf.get(one) === top
    return next !== undefined && isUnder(next) && !isUnder(left)
      ? now.toSpliced(now.indexOf(next), 0, path)
      : now.toSpliced(left === undefined ? 0 : now.indexOf(left) + 1, 0, path)
  }, order)
}

/** Without the last of the names that are no column where there are too many. */
function limited(names: readonly string[], live: ReadonlySet<string>): readonly string[] {
  const gone = names.filter((path) => !live.has(path))
  const kept = new Set(gone.slice(0, Math.max(0, MAX_NAMES - (names.length - gone.length))))
  return names.filter((path) => live.has(path) || kept.has(path))
}

// ----------------------------------------------------------------------------- what it does
function movedIn(
  before: readonly ColumnBlock<TableColumn>[],
  after: readonly ColumnBlock<TableColumn>[],
  labelOf: (path: string) => Label,
  taken: readonly string[],
): readonly MovedColumn[] {
  const isGroup = ({ group, columns }: ColumnBlock<TableColumn>): boolean =>
    group !== null && columns.length > 1
  const topOf = ({ columns: [first] }: ColumnBlock<TableColumn>): string | undefined =>
    first?.top?.id
  /** Two that stand apart under one heading are told apart by what is in them. */
  const nameOf = (block: ColumnBlock<TableColumn>): Label => {
    const { id, group, columns } = block
    if (group === null || !isGroup(block)) return labelOf(id)
    const isAlone = after.every(
      (one) => one.id === id || !isGroup(one) || topOf(one) !== topOf(block),
    )
    return isAlone ? group : inOneLine([group, ...columns.map(({ label }) => label)])
  }
  const ids = (blocks: readonly ColumnBlock<TableColumn>[]): readonly string[] =>
    blocks.map(({ id }) => id)
  const moved = new Set(fewestMoved(ids(before), ids(after), taken))
  return after.flatMap((block, at): readonly MovedColumn[] => {
    const left = after[at - 1]
    const { id, group } = block
    const label = nameOf(block)
    const itself: MovedColumn = { path: id, label, after: left === undefined ? null : nameOf(left) }
    const paths = block.columns.map(pathOf)
    const was = before.find((one) => one.id === id)?.columns.map(pathOf) ?? []
    const inside = fewestMoved(was, paths, taken).map((path): MovedColumn => {
      const beside = paths[paths.indexOf(path) - 1]
      return {
        ...{ path, label: labelOf(path) },
        after: beside === undefined ? null : labelOf(beside),
        ...(group === null ? {} : { within: group }),
      }
    })
    return [...(moved.has(id) ? [itself] : []), ...inside]
  })
}

/** What a new row begins with though nobody types it: from the row before, or with what is linked. */
const comesByItself = ({ isFiltered, newRow }: CompiledTable): ReadonlySet<string> =>
  new Set(isFiltered ? [] : newRow.carry.flatMap(({ path, with: also }) => [path, ...also]))

/**
 * `id`: of the new arrangement, from the caller, who makes it at random; RangeError when it is no such id or the one in
 * force. The order is made anew from the request, so that no heading breaks in two. `compiled` and `models`: those of
 * `definition`, where the caller has them.
 */
export function planArrange(
  definition: JsonObject,
  { view, order: asked, hidden, taken = [] }: ArrangeColumns,
  id: string,
  compiled: CompiledAccess = compileAccess(definition),
  models: CompiledRecords = compileRecords(definition),
): ArrangePlan | Refused {
  const table = inlineTable(compiled, view)
  if (table === null) return refused({ code: 'not_found' })
  if (!LAYOUT_ID.test(id) || id === table.layout)
    throw new RangeError(`'${id}' cannot be the id of a new arrangement`)
  const byPath = new Map(table.columns.map((column) => [column.path, column]))
  const now = table.columns.filter(isMovable).map(pathOf)
  const movable = new Set(now)
  const orderProblem =
    listProblem(asked, movable) ?? (asked.length < now.length ? 'required' : null)
  if (orderProblem !== null) return invalid('order', orderProblem)
  const hiddenProblem = listProblem(hidden, movable)
  if (hiddenProblem !== null) return invalid('hidden', hiddenProblem)
  const hides = new Set(hidden)
  const needed = neededColumns(table, models)
  if (hidden.some((path) => needed.has(path))) return invalid('hidden', 'needed')
  if (hides.size === table.columns.length) return invalid('hidden', 'last')

  const written = table.ready.flatMap((path) => byPath.get(path) ?? [])
  const blocks = arrangedBlocks(written, { order: asked })
  const order = blocks.flatMap(({ columns }) => columns.map(pathOf))
  const wasHidden = new Set(table.columns.filter((one) => one.startsHidden).map(pathOf))
  const changed = {
    hidden: order.filter((path) => hides.has(path) && !wasHidden.has(path)),
    shown: order.filter((path) => !hides.has(path) && wasHidden.has(path)),
  }
  if (isSame(order, now) && changed.hidden.length + changed.shown.length === 0)
    return invalid('$', 'same')

  const saved = get(get(get(definition, 'views'), view), 'layout')
  const orderBefore = strings(get(saved, 'order'))
  const hiddenBefore = strings(get(saved, 'hidden'))
  const isReady = isSame(order, written.filter(isMovable).map(pathOf))
  const live = new Set(byPath.keys())
  const places =
    orderBefore.length === 0 ? [] : sharedPlaces(definition, table, written, orderBefore)
  const whole = limited(withGone(order, orderBefore, places, live), live)
  const goneHidden = hiddenBefore.filter((path) => !live.has(path))
  const layout =
    isReady && hides.size === 0
      ? { id, order: [], hidden: [] }
      : {
          id,
          order: isReady && whole.length === order.length ? [] : whole,
          hidden: limited([...order.filter((path) => hides.has(path)), ...goneHidden], live),
        }
  const done = finish(definition, setIn(definition, ['views', view, 'layout'], layout))
  if (!done.ok) return done

  const labelOf = (path: string): Label => labelAt(definition, table, path)
  const named = (paths: readonly string[]): readonly NamedColumn[] =>
    paths.map((path) => ({ path, label: labelOf(path) }))
  const comes = comesByItself(table)
  return {
    ...done,
    recordType: table.recordType,
    effect: {
      kind: 'arrange',
      table: table.label,
      moved: movedIn(arrangedBlocks(written, { order: now }), blocks, labelOf, taken),
      hidden: named(changed.hidden),
      shown: named(changed.shown),
      filledUnseen: named(changed.hidden.filter((path) => comes.has(path))),
    },
  }
}
