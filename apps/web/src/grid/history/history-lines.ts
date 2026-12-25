import type { PastChange, PastField, RecordHistory } from '../../api/records-client.ts'
import type { PastCell } from '../writing.ts'

// What is read of a history, put together for the eye (decision 0029, section 5): an operation is one block, also when
// the page ended in the middle of it, and a link that was changed is one line, though the server tells of the one that
// ended and of the one that came. Texts are made elsewhere (history-text.ts).

export type HistoryPage = Pick<RecordHistory, 'operations' | 'fields' | 'lists' | 'next'>
type Operation = HistoryPage['operations'][number]
export type Who = Operation['actor']

interface LineBase {
  readonly key: string
  /** Null: the server had no name for it. */
  readonly field: PastField | null
  /** The program did it by itself, and not this person. */
  readonly byEngine: boolean
}
export type HistoryLine = LineBase &
  (
    | { readonly kind: 'value'; readonly old: unknown; readonly now: unknown }
    /** Of a link to several records: the others that stand there are not told. */
    | {
        readonly kind: 'links'
        readonly went: readonly unknown[]
        readonly come: readonly unknown[]
      }
    /** Of a table inside the record. */
    | { readonly kind: 'row'; readonly did: 'row_added' | 'row_removed' | 'row_moved' }
  )

/** What was done with the record as a whole. `filled`: null while not all of it is read. */
export type HistoryDeed =
  | { readonly did: 'opened'; readonly filled: number | null }
  | { readonly did: 'deleted' | 'restored' }
  | { readonly did: 'given' | 'taken'; readonly party: unknown }

export interface HistoryBlock {
  readonly id: string
  readonly actor: Who
  readonly at: string
  readonly tag: 'undone' | 'excel' | 'many' | null
  readonly deeds: readonly HistoryDeed[]
  /** In the order they were written; what the program filled in stands after what the person wrote. */
  readonly lines: readonly HistoryLine[]
  /** All of it is read: of one that goes on in the next page a line may still be half of what was done. */
  readonly isWhole: boolean
}

const TAGS: Readonly<Partial<Record<string, HistoryBlock['tag']>>> = {
  revert: 'undone',
  import: 'excel',
  bulk_edit: 'many',
}

const keyOf = (path: string, item?: string, position?: number): string =>
  JSON.stringify([path, item ?? null, position ?? null])

const own = (value: unknown, name: string): unknown =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[name] : undefined
const positionOf = (value: unknown): number | undefined => {
  const position = own(value, 'position')
  return typeof position === 'number' ? position : undefined
}

/** A change, or its part in one of the numbered places of a link. */
interface Piece {
  readonly key: string
  readonly field: PastField | null
  readonly old: unknown
  readonly now: unknown
  readonly byEngine: boolean
}

function piecesOf(change: PastChange, fields: ReadonlyMap<string, PastField>): readonly Piece[] {
  const { path, item, link, old, new: now, byEngine } = change
  const plain = fields.get(keyOf(path, item)) ?? null
  const places = [positionOf(old), positionOf(now)]
  const slots = [...new Set(places)].flatMap((position) => {
    const field = position === undefined ? undefined : fields.get(keyOf(path, item, position))
    return field === undefined ? [] : [{ field, position }]
  })
  if (slots.length === 0) {
    // An extra field of a link: of each link by itself.
    const isOfLink = link !== undefined && plain?.type !== 'link'
    const key = `${keyOf(path, item)}${isOfLink ? ` ${link}` : ''}`
    return [{ key, field: plain, old, now, byEngine }]
  }
  // Moved from one place to another it has gone from the one and come to the other.
  return slots.map(({ field, position }) => ({
    ...{ key: keyOf(path, item, position), field, byEngine },
    old: positionOf(old) === position ? old : null,
    now: positionOf(now) === position ? now : null,
  }))
}

/** In the order in which each key comes up first. */
function grouped<T>(all: readonly T[], keyOfOne: (one: T) => string): readonly (readonly T[])[] {
  const groups = new Map<string, readonly T[]>()
  for (const one of all) groups.set(keyOfOne(one), [...(groups.get(keyOfOne(one)) ?? []), one])
  return [...groups.values()]
}

const isThere = (value: unknown): boolean => value !== null && value !== undefined

function lineOf(pieces: readonly Piece[]): readonly HistoryLine[] {
  const [first] = pieces
  if (first === undefined) return []
  const { key, field } = first
  const base = { key, field, byEngine: pieces.every(({ byEngine }) => byEngine) }
  const [olds, news] = [pieces.map(({ old }) => old), pieces.map(({ now }) => now)]
  if (field?.type === 'table') {
    const [was, is] = [isThere(olds[0]), isThere(news.at(-1))]
    return [{ ...base, kind: 'row', did: was ? (is ? 'row_moved' : 'row_removed') : 'row_added' }]
  }
  if (field?.many === true) {
    // One that only changed its place among the others is there as before.
    const changed = pieces.filter(({ old, now }) => !isThere(old) || !isThere(now))
    const went = changed.map(({ old }) => old).filter(isThere)
    const come = changed.map(({ now }) => now).filter(isThere)
    return went.length + come.length === 0 ? [] : [{ ...base, kind: 'links', went, come }]
  }
  const [old, now] = [olds.find(isThere) ?? null, news.findLast(isThere) ?? null]
  return [{ ...base, kind: 'value', old, now }]
}

function linesOf(
  changes: readonly PastChange[],
  fields: ReadonlyMap<string, PastField>,
): readonly HistoryLine[] {
  const pieces = changes
    .filter(({ path }) => !path.startsWith('@'))
    .flatMap((change) => piecesOf(change, fields))
  const lines = grouped(pieces, ({ key }) => key).flatMap(lineOf)
  return [...lines.filter(({ byEngine }) => !byEngine), ...lines.filter(({ byEngine }) => byEngine)]
}

function deedsOf(
  { opened }: Operation,
  changes: readonly PastChange[],
  filled: number | null,
): readonly HistoryDeed[] {
  const others = changes.flatMap(({ path, old, new: now }): readonly HistoryDeed[] => {
    if (path === '@deleted') return [{ did: now === true ? 'deleted' : 'restored' }]
    if (path !== '@assigned_party') return []
    return isThere(now) ? [{ did: 'given', party: now }] : [{ did: 'taken', party: old }]
  })
  return opened === true ? [{ did: 'opened', filled }, ...others] : others
}

/** The pages in the order they were read, the newest first. */
export function blocksOf(pages: readonly HistoryPage[]): readonly HistoryBlock[] {
  const fields = new Map(
    pages.flatMap((page) =>
      page.fields.map((field) => [keyOf(field.path, field.item, field.position), field] as const),
    ),
  )
  const operations = pages.flatMap((page) => page.operations)
  const parts = grouped(operations, ({ operationId }) => operationId)
  const isAll = pages.at(-1)?.next === null
  return parts.flatMap((of, at) => {
    const [first] = of
    if (first === undefined) return []
    const operation = of.find(({ opened }) => opened === true) ?? first
    const changes = of.flatMap((part) => part.changes).toReversed()
    const lines = linesOf(changes, fields)
    // Of one that goes on in the next page nobody knows yet how many there are.
    const isWhole = isAll || at < parts.length - 1
    const filled = lines.filter(({ byEngine, kind }) => !byEngine && kind !== 'row').length
    const deeds = deedsOf(operation, changes, isWhole ? filled : null)
    const { operationId: id, actor, at: moment, kind } = first
    if (deeds.length + lines.length === 0) return []
    return [{ ...{ id, actor, at: moment, deeds, lines, isWhole }, tag: TAGS[kind] ?? null }]
  })
}

/**
 * By the line: the cell whose old value it tells, with what stands there by the newest line of the same. Not of what a
 * record was opened with, before which there was nothing, nor of what is told only in part.
 */
export function pastCells(blocks: readonly HistoryBlock[]): ReadonlyMap<HistoryLine, PastCell> {
  const newest = new Map<string, unknown>()
  const found = new Map<HistoryLine, PastCell>()
  for (const { lines, deeds, isWhole } of blocks) {
    const isOpening = deeds.some(({ did }) => did === 'opened')
    for (const line of lines) {
      const { key, field, kind } = line
      if (kind !== 'value' || field === null) continue
      const now = newest.has(key) ? newest.get(key) : line.now
      newest.set(key, now)
      if (!isWhole || isOpening) continue
      const { path, item, position } = field
      found.set(line, { field: path, item, slot: position, old: line.old, now })
    }
  }
  return found
}

/** The options of all pages. */
export const listsOf = (pages: readonly HistoryPage[]): HistoryPage['lists'] =>
  Object.fromEntries(pages.flatMap(({ lists }) => Object.entries(lists)))
