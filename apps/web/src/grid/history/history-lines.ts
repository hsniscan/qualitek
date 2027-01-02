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
  /** Who had asked for the value, where the operation was the yes to it. */
  readonly askedBy?: Who
}
export type HistoryLine = LineBase &
  (
    | {
        readonly kind: 'value'
        readonly old: unknown
        readonly now: unknown
        /** Which of the two is no value: a text of an upload that did not fit the field. */
        readonly texts?: { readonly old: boolean; readonly now: boolean }
      }
    /** Of a link to several records: the others that stand there are not told. */
    | {
        readonly kind: 'links'
        readonly went: readonly unknown[]
        readonly come: readonly unknown[]
      }
    /** Somebody has said that the value is right, though it is doubtful; or has taken that back. */
    | { readonly kind: 'judged'; readonly isApproved: boolean }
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
  readonly askedBy?: Who
}

function piecesOf(change: PastChange, fields: ReadonlyMap<string, PastField>): readonly Piece[] {
  const { path, item, link, old, new: now, byEngine } = change
  const asked = change.askedBy === undefined ? {} : { askedBy: change.askedBy }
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
    return [{ key, field: plain, old, now, byEngine, ...asked }]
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
  const asked = pieces.find(({ askedBy }) => askedBy !== undefined)?.askedBy
  const base = {
    ...{ key, field, byEngine: pieces.every(({ byEngine }) => byEngine) },
    ...(asked === undefined ? {} : { askedBy: asked }),
  }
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

type ValueLine = Extract<HistoryLine, { readonly kind: 'value' }>

/** A text of an upload that came to a place, or went from it. */
function textLine(
  { path, item, position, old, new: now, byEngine }: PastChange,
  fields: ReadonlyMap<string, PastField>,
): ValueLine {
  const key = keyOf(path, item, position)
  const field = fields.get(key) ?? null
  const texts = { old: isThere(old), now: isThere(now) }
  return { key, field, byEngine, kind: 'value', old: old ?? null, now: now ?? null, texts }
}

/** A value that took the place of a text, and a text that came back where a value went, are one line. */
function withTexts(
  values: readonly HistoryLine[],
  texts: readonly ValueLine[],
): readonly HistoryLine[] {
  const both = new Set<ValueLine>()
  const joined = values.map((line): HistoryLine => {
    const text = texts.find(({ key }) => key === line.key)
    if (line.kind !== 'value' || text === undefined) return line
    const isOld = text.now === null && line.old === null
    if (!isOld && (text.old !== null || line.now !== null)) return line
    both.add(text)
    return isOld
      ? { ...line, old: text.old, texts: { old: true, now: false } }
      : { ...line, now: text.now, texts: { old: false, now: true } }
  })
  return [...joined, ...texts.filter((one) => !both.has(one))]
}

function linesOf(
  changes: readonly PastChange[],
  fields: ReadonlyMap<string, PastField>,
): readonly HistoryLine[] {
  const judged = changes.flatMap(({ path, item, approval, new: now, byEngine }): HistoryLine[] => {
    if (approval === undefined) return []
    const field = fields.get(keyOf(path, item)) ?? null
    const key = `${keyOf(path, item)} ${approval.rule}`
    return [{ key, field, byEngine, kind: 'judged', isApproved: isThere(now) }]
  })
  const own = changes.filter(({ path, approval }) => !path.startsWith('@') && !approval)
  const pieces = own
    .filter(({ text }) => text !== true)
    .flatMap((change) => piecesOf(change, fields))
  const values = grouped(pieces, ({ key }) => key).flatMap(lineOf)
  const texts = own.filter(({ text }) => text === true).map((change) => textLine(change, fields))
  const lines = [...withTexts(values, texts), ...judged]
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
      // A text is no value: nothing but an upload writes one, and where it stands the cell is empty.
      const { texts } = line
      const now = newest.has(key) ? newest.get(key) : texts?.now === true ? null : line.now
      newest.set(key, now)
      if (!isWhole || isOpening || texts?.old === true) continue
      const { path, item, position } = field
      found.set(line, { field: path, item, slot: position, old: line.old, now })
    }
  }
  return found
}

/** The options of all pages. */
export const listsOf = (pages: readonly HistoryPage[]): HistoryPage['lists'] =>
  Object.fromEntries(pages.flatMap(({ lists }) => Object.entries(lists)))
