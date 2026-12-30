import {
  arrangedBlocks,
  fewestMoved,
  inOrder,
  isFrozen,
  type ColumnBlock,
} from '@qualitek/engine/arrange'
import type { LayoutColumn, TableLayout } from '../api/views-client.ts'
import type { Arrangement } from '../grid/columns/arrangement.ts'
import type { GridColumn, Label } from '../grid/types.ts'

// What somebody has arranged for everybody and not saved yet (decision 0031, 6b-6, Adım 3): the order of the columns and
// which of them start hidden. Which columns stand together, where a new one goes and what counts as moved is worked out
// by the code the server uses (@qualitek/engine/arrange), and nowhere else.

export interface LayoutDraft {
  /** The paths of all columns that can be moved, each once. */
  readonly order: readonly string[]
  /** Those of them that start hidden, in the same order. */
  readonly hidden: readonly string[]
  /** What they took hold of, a block or a column inside one: of two that changed places it is said to be moved. */
  readonly taken?: readonly string[]
}
export type LayoutBlock = ColumnBlock<LayoutColumn>

/** A row of the page: a block, or a column inside one. */
export interface LayoutPlace {
  readonly block: string
  readonly column?: string
}
export type LayoutAct =
  /** `at`: how many of its neighbours stand before it then. */
  | { readonly is: 'move'; readonly place: LayoutPlace; readonly at: number }
  | { readonly is: 'show'; readonly paths: readonly string[]; readonly isShown: boolean }
  /** As the table was made. */
  | { readonly is: 'ready' }
  /** As they have it on their own screen. */
  | { readonly is: 'mine' }

const pathOf = ({ path }: { readonly path: string }): string => path
const isSame = (one: readonly string[], other: readonly string[]): boolean =>
  one.length === other.length && one.every((path, at) => path === other[at])
export const isSameDraft = (one: LayoutDraft, other: LayoutDraft): boolean =>
  isSame(one.order, other.order) && isSame(one.hidden, other.hidden)

/** As the server: the blocks are those of the table as it was made, in whatever order they stand. */
function blocksBy(
  { columns, ready }: TableLayout,
  order: readonly string[],
): readonly LayoutBlock[] {
  const byPath = new Map(columns.map((column) => [column.path, column]))
  return arrangedBlocks(
    ready.flatMap((path) => byPath.get(path) ?? []),
    { order },
  )
}
const pathsOf = (blocks: readonly LayoutBlock[]): readonly string[] =>
  blocks.flatMap(({ columns }) => columns.map(pathOf))

/** No heading breaks in two in it, and nothing starts hidden that a new record cannot do without. */
function draftWith(
  layout: TableLayout,
  asked: readonly string[],
  hidden: ReadonlySet<string>,
): LayoutDraft {
  const needed = new Set(layout.columns.filter((one) => one.needed === true).map(pathOf))
  const order = pathsOf(blocksBy(layout, asked))
  return { order, hidden: order.filter((path) => hidden.has(path) && !needed.has(path)) }
}

/** As everybody has the table now. */
export const draftOf = (layout: TableLayout): LayoutDraft =>
  draftWith(
    layout,
    layout.columns.filter((column) => !isFrozen(column)).map(pathOf),
    new Set(layout.hidden),
  )
/** As the table was made, with every column in it. */
export const readyDraft = (layout: TableLayout): LayoutDraft => draftWith(layout, [], new Set())

export const blocksIn = (layout: TableLayout, { order }: LayoutDraft): readonly LayoutBlock[] =>
  blocksBy(layout, order)
/** Several columns under one heading: they are moved as one. */
export const isGroup = ({ group, columns }: LayoutBlock): boolean =>
  group !== null && columns.length > 1
/** What several columns are called by. Two blocks that stand apart under one heading say what is in them, as the server does. */
export function headingOf(
  block: LayoutBlock,
  blocks: readonly LayoutBlock[],
  textOf: (label: Label) => string,
): string {
  const heading = textOf(block.group ?? {})
  const topOf = ({ columns: [first] }: LayoutBlock): string | undefined => first?.top?.id
  const isAlone = blocks.every(
    (one) => one.id === block.id || !isGroup(one) || topOf(one) !== topOf(block),
  )
  if (isAlone) return heading
  const above = `${heading}, `
  const names = block.columns.map(({ label }) => textOf(label))
  return [
    heading,
    ...names.map((name) => (name.startsWith(above) ? name.slice(above.length) : name)),
  ].join(', ')
}

const put = <T>(items: readonly T[], from: number, at: number): readonly T[] => {
  const item = items[from]
  return item === undefined ? items : items.toSpliced(from, 1).toSpliced(at, 0, item)
}
function movedTo(
  layout: TableLayout,
  draft: LayoutDraft,
  { block: id, column }: LayoutPlace,
  at: number,
): LayoutDraft {
  const blocks = blocksIn(layout, draft)
  const from = blocks.findIndex((one) => one.id === id)
  const block = blocks[from]
  if (block === undefined) return draft
  const { columns } = block
  const inside = columns.findIndex(({ path }) => path === column)
  if (column !== undefined && inside === -1) return draft
  const next =
    column === undefined
      ? put(blocks, from, at)
      : blocks.with(from, { ...block, columns: put(columns, inside, at) })
  const held = [...new Set([...(draft.taken ?? []), column ?? id])]
  return { ...draftWith(layout, pathsOf(next), new Set(draft.hidden)), taken: held }
}
const takenIn = ({ taken }: LayoutDraft): Pick<LayoutDraft, 'taken'> =>
  taken === undefined ? {} : { taken }

/** Null: no column would be left in the table. */
export function withShown(
  layout: TableLayout,
  draft: LayoutDraft,
  paths: readonly string[],
  isShown: boolean,
): LayoutDraft | null {
  const kept = draft.hidden.filter((path) => !paths.includes(path))
  const next = draftWith(layout, draft.order, new Set(isShown ? kept : [...kept, ...paths]))
  return next.hidden.length === layout.columns.length ? null : { ...next, ...takenIn(draft) }
}

/** Those of `seen` in their order. Each of the others stays beside what was not moved for that. */
function withOrderOf(all: readonly string[], seen: readonly string[]): readonly string[] {
  const known = new Set(seen)
  const moved = new Set(
    fewestMoved(
      all.filter((one) => known.has(one)),
      seen,
    ),
  )
  const places = new Map(all.filter((one) => !moved.has(one)).map((one, at) => [one, at]))
  return inOrder([...seen, ...all.filter((one) => !known.has(one))], (one) => places.get(one))
}

/** What is on the screen of the person now. */
export interface OwnScreen {
  /** Those their role sees. */
  readonly columns: readonly GridColumn[]
  readonly arrangement: Arrangement
}
/**
 * As they have the table on their own screen. A column that is closed to their role keeps its place and its box: they have
 * said nothing of it. `opened`: those they do not see there, and that no new record can do without.
 */
export function mineDraft(
  layout: TableLayout,
  draft: LayoutDraft,
  { columns, arrangement }: OwnScreen,
): { readonly draft: LayoutDraft; readonly opened: readonly LayoutColumn[] } {
  const known = new Set(draft.order)
  const seen = arrangedBlocks(columns, arrangement)
    .flatMap((block) => block.columns.map(pathOf))
    .filter((path) => known.has(path))
  const blocks = blocksIn(layout, draft)
  const blockOf = new Map(blocks.flatMap(({ id, columns: of }) => of.map(({ path }) => [path, id])))
  const ids = withOrderOf(
    blocks.map(({ id }) => id),
    [...new Set(seen.flatMap((path) => blockOf.get(path) ?? []))],
  )
  const order = ids.flatMap((id) =>
    withOrderOf(
      blocks.find((block) => block.id === id)?.columns.map(pathOf) ?? [],
      seen.filter((path) => blockOf.get(path) === id),
    ),
  )
  const gone = seen.filter((path) => arrangement.hidden.includes(path))
  const others = draft.hidden.filter((path) => !seen.includes(path))
  // Their table shows every column rather than none.
  const isNone = gone.length + others.length === layout.columns.length
  const next = draftWith(layout, order, new Set(isNone ? others : [...gone, ...others]))
  const opened = layout.columns.filter(({ path, needed }) => needed === true && gone.includes(path))
  return { draft: next, opened }
}

/** Everything but the names: with another one what was arranged on it may be another thing. */
const shapeOf = ({ columns, hidden, ready }: TableLayout): string =>
  JSON.stringify([
    columns.map(({ path, top, frozen, needed }) => [path, top?.id, frozen, needed]),
    ...[hidden, ready],
  ])
export const isOtherLayout = (one: TableLayout, other: TableLayout): boolean =>
  shapeOf(one) !== shapeOf(other)

/** Each of `moved` behind what it stands behind in `order`, as far as that is there; the others stay as they are in `now`. */
function withMoved(
  now: readonly string[],
  order: readonly string[],
  moved: ReadonlySet<string>,
): readonly string[] {
  const known = new Set(now)
  return order.reduce(
    (all, one, at) => {
      if (!moved.has(one) || !known.has(one)) return all
      const left = order.slice(0, at).findLast((other) => all.includes(other))
      return all.toSpliced(left === undefined ? 0 : all.indexOf(left) + 1, 0, one)
    },
    now.filter((one) => !moved.has(one)),
  )
}

/**
 * What they had arranged, on the table as it is by now: a column that has come stands where everybody has it, one that is
 * gone is left out. What they have not touched is as everybody has it now, also when somebody else has moved it.
 */
export function carriedDraft(was: TableLayout, now: TableLayout, draft: LayoutDraft): LayoutDraft {
  const [before, fresh] = [draftOf(was), draftOf(now)]
  const moves = movesIn(was, draft)
  const blocks = blocksIn(now, fresh)
  // A block is known by the first of its columns, which may be another one by now.
  const idOf = new Map(blocks.flatMap(({ id, columns }) => columns.map(({ path }) => [path, id])))
  const blocksOf = (all: readonly LayoutBlock[]): readonly string[] => [
    ...new Set(all.flatMap(({ columns }) => columns.flatMap(({ path }) => idOf.get(path) ?? []))),
  ]
  const arranged = blocksIn(was, draft)
  const ids = withMoved(
    blocks.map(({ id }) => id),
    blocksOf(arranged),
    new Set(blocksOf(arranged.filter(({ id }) => moves.blocks.has(id)))),
  )
  const order = ids.flatMap((id) =>
    withMoved(
      blocks.find((block) => block.id === id)?.columns.map(pathOf) ?? [],
      draft.order.filter((path) => idOf.get(path) === id),
      moves.columns,
    ),
  )
  const isTurned = (path: string): boolean =>
    before.order.includes(path) && draft.hidden.includes(path) !== before.hidden.includes(path)
  const hidden = order.filter((path) => (isTurned(path) ? draft : fresh).hidden.includes(path))
  const next = { ...draftWith(now, order, new Set(hidden)), ...takenIn(draft) }
  return next.hidden.length === now.columns.length ? { ...next, hidden: fresh.hidden } : next
}

/** What was moved against how everybody has it: as few as it can be, as the summary counts them. */
export interface LayoutMoves {
  readonly blocks: ReadonlySet<string>
  /** Those that were moved inside their block. */
  readonly columns: ReadonlySet<string>
}
export function movesIn(layout: TableLayout, draft: LayoutDraft): LayoutMoves {
  const [was, now] = [blocksIn(layout, draftOf(layout)), blocksIn(layout, draft)]
  const ids = (blocks: readonly LayoutBlock[]): readonly string[] => blocks.map(({ id }) => id)
  const { taken } = draft
  return {
    blocks: new Set(fewestMoved(ids(was), ids(now), taken)),
    columns: new Set(
      now.flatMap(({ id, columns }) =>
        fewestMoved(
          was.find((one) => one.id === id)?.columns.map(pathOf) ?? [],
          columns.map(pathOf),
          taken,
        ),
      ),
    ),
  }
}

/** Every column that stands elsewhere for that: of a heading that was moved all of them. */
export function movedPaths(layout: TableLayout, draft: LayoutDraft): readonly string[] {
  const { blocks, columns } = movesIn(layout, draft)
  return blocksIn(layout, draft).flatMap((block) =>
    block.columns.map(pathOf).filter((path) => blocks.has(block.id) || columns.has(path)),
  )
}

/** Null: that would leave no column in the table. `mine`: what is on their screen, asked for only then. */
export function draftAfter(
  layout: TableLayout,
  draft: LayoutDraft,
  act: LayoutAct,
  mine: () => OwnScreen,
): { readonly draft: LayoutDraft; readonly opened: readonly LayoutColumn[] } | null {
  if (act.is === 'mine') return mineDraft(layout, draft, mine())
  const next =
    act.is === 'move'
      ? movedTo(layout, draft, act.place, act.at)
      : act.is === 'ready'
        ? readyDraft(layout)
        : withShown(layout, draft, act.paths, act.isShown)
  return next && { draft: next, opened: [] }
}

/** The table as everybody has it once the draft is saved, until it is read. */
export function layoutAfter(layout: TableLayout, { order, hidden }: LayoutDraft): TableLayout {
  const { columns } = layout
  const byPath = new Map(columns.map((column) => [column.path, column]))
  return {
    ...layout,
    columns: [...columns.filter(isFrozen), ...order.flatMap((path) => byPath.get(path) ?? [])],
    hidden: [...hidden],
  }
}

/** Whether what stands before a row that was moved is several columns under one heading. */
export function isBesideGroup(layout: TableLayout, draft: LayoutDraft, id: string): boolean {
  const blocks = blocksIn(layout, draft)
  const left = blocks[blocks.findIndex((block) => block.id === id) - 1]
  return left !== undefined && isGroup(left)
}
