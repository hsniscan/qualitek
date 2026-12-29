/**
 * What a box of a card is made of (decision 0032 §2): the same for a card that is worked out from the definition
 * (ready.ts) and for one the project has arranged (layout.ts). Every column stands in one box: whoever asks first has it.
 */
import type { CellWrite } from '../access/cell-write.ts'
import { inOneLine } from '../access/column-names.ts'
import type { Label } from '../access/column-names.ts'
import type { TableColumn } from '../access/view-compile.ts'
import { cardField, inTableOrder, isDrawn, isSeen, ownField, writeOf } from './fields.ts'
import type { CardReader, Reader } from './fields.ts'
import { linkedSets } from './linked-sets.ts'
import type { LinkedSet } from './linked-sets.ts'
import type {
  CardBox,
  CardEntry,
  CardField,
  CardPart,
  CardTab,
  CompiledCard,
  GroupBox,
  LinkedBox,
} from './types.ts'

/** A group with more items than this, and more than one field, is a tab of its own. */
const SMALL_GROUP = 4

export type OwnBox = Exclude<CardBox, { kind: 'facts' | 'linked' | 'history' }>

/** What a part or a section gives: the fields that stand in a box together, and the boxes that are a field's own. */
export interface Content {
  readonly facts: readonly CardField[]
  readonly own: readonly OwnBox[]
}

const NOTHING: Content = { facts: [], own: [] }

const inner = (reader: Reader, { inner: all }: CardPart): readonly CardField[] =>
  all.filter((column) => isDrawn(reader, column)).map((column) => cardField(reader, column))

/**
 * Of the cells of one field of a group. They take the same, but for an item that is out of use, which no new record
 * has: one of an item in use speaks for the column.
 */
function columnWrite(
  reader: CardReader,
  cells: readonly TableColumn[],
): Omit<CellWrite, 'item'> | undefined {
  const all = cells.flatMap((cell) => writeOf(reader, cell) ?? [])
  const found = all.find(({ only }) => only === undefined) ?? all[0]
  if (found === undefined) return undefined
  return Object.fromEntries(Object.entries(found).filter(([name]) => name !== 'item')) as Omit<
    CellWrite,
    'item'
  >
}

/** `cells`: those of the group that stand here. */
export function groupBox(
  reader: CardReader,
  { name, label, items, order, aside }: CardPart,
  cells: readonly TableColumn[],
): GroupBox {
  const partOf = ({ path }: TableColumn): string => path.split('.')[1] ?? ''
  const itemOf = ({ path }: TableColumn): string => path.split('.')[0] ?? ''
  const first = new Map(cells.toReversed().map((cell) => [partOf(cell), cell]))
  const parts = order.filter((part) => first.has(part))
  const columns = parts.flatMap((part) => {
    const cell = first.get(part)
    if (cell === undefined) return []
    const write = columnWrite(
      reader,
      cells.filter((one) => partOf(one) === part),
    )
    const field = {
      ...{ ...cardField(reader, cell, cell.label), path: part },
      ...(write === undefined ? {} : { write }),
    }
    return [aside.has(part) ? { ...field, aside: true as const } : field]
  })
  const rows = items.flatMap(({ id, label: called, short }) => {
    const own = cells.filter((cell) => itemOf(cell) === id).map(partOf)
    const without = parts.filter((part) => !own.includes(part))
    if (own.length === 0) return []
    return [
      {
        ...{ item: id, label: called },
        ...(short === undefined ? {} : { short }),
        ...(without.length === 0 ? {} : { without }),
      },
    ]
  })
  return { kind: 'group', id: `group:${name}`, label, group: name, columns, rows }
}

export function contentOf(
  reader: CardReader,
  part: CardPart,
  columns: readonly TableColumn[],
): Content {
  const { name, kind, label, list } = part
  if (columns.length === 0) return NOTHING
  if (kind === 'group') return { facts: [], own: [groupBox(reader, part, columns)] }
  const through = kind === 'rows' ? [] : inner(reader, part)
  const more = through.length === 0 ? {} : { through }
  const fields = columns.map((column) => ownField(reader, column))
  if (kind === 'fact') return { facts: fields.map((field) => ({ ...field, ...more })), own: [] }
  const box = { id: `${kind}:${name}`, label }
  if (kind === 'links')
    return {
      facts: [],
      own: [{ kind, ...box, fields: fields.map((field) => ({ ...field, ...more })) }],
    }
  if (kind === 'places') {
    const places = columns.map((column) => {
      const field = ownField(reader, column, column.label)
      return column.top === null ? field : { ...field, top: column.top }
    })
    return { facts: [], own: [{ kind, ...box, field: name, fields: places, ...more }] }
  }
  const rowList = list === undefined ? {} : { list }
  const cells = inner(reader, part)
  if (cells.length === 0) return NOTHING
  return { facts: [], own: [{ kind, ...box, field: name, columns: cells, ...rowList }] }
}

export const joined = (all: readonly Content[]): Content => ({
  facts: all.flatMap(({ facts }) => facts),
  own: all.flatMap(({ own }) => own),
})

/** Hands out every column of the parts once, to whoever asks first. */
function columnsLeft(
  reader: Reader,
): (part: CardPart, only?: readonly string[] | null) => readonly TableColumn[] {
  const taken = new Set<string>()
  return ({ columns }, only = null) => {
    const left = columns.filter(
      (column) =>
        !taken.has(column.path) &&
        (only === null || only.includes(column.path)) &&
        isDrawn(reader, column),
    )
    for (const { path } of left) taken.add(path)
    return left
  }
}

export interface Shared {
  readonly reader: CardReader
  readonly card: CompiledCard
  readonly take: ReturnType<typeof columnsLeft>
  readonly sets: readonly LinkedSet[]
}

/** Null: there is no such type. */
export function sharedOf(reader: CardReader): Shared | null {
  const { access, grant } = reader
  const compiled = access.compiled.cards.get(grant.type)
  if (compiled === undefined) return null
  const card = { ...compiled, parts: inTableOrder(reader, compiled) }
  return { reader, card, take: columnsLeft(reader), sets: linkedSets(access, grant.type) }
}

const NO_PART: CardPart = {
  ...{ name: '', kind: 'fact', label: {}, columns: [], inner: [], items: [], order: [] },
  ...{ aside: new Set(), list: undefined, isCustom: false, isParent: false },
}

/** The part an entry is of or stands in; undefined of a value past a link, and of a list of linked records. */
export function partFor({ parts }: CompiledCard, entry: CardEntry): CardPart | undefined {
  if (entry.is === 'linked') return undefined
  if (entry.is === 'part') return parts.find(({ name }) => name === entry.name)
  return parts.find(({ columns }) => columns.some(({ path }) => path === entry.column.path))
}

/** Those of the columns the entry names that nobody has yet. */
export function takeEntry({ card, take }: Shared, entry: CardEntry): readonly TableColumn[] {
  if (entry.is === 'linked') return []
  const part = partFor(card, entry)
  if (entry.is === 'part') return part === undefined ? [] : take(part, entry.only)
  return take(part ?? { ...NO_PART, columns: [entry.column] }, [entry.column.path])
}

/** `columns`: what the entry has taken. */
export function entryContent(
  { reader, card }: Shared,
  entry: CardEntry,
  columns: readonly TableColumn[],
): Content {
  if (entry.is === 'value')
    return { facts: columns.map((column) => ownField(reader, column)), own: [] }
  const part = partFor(card, entry)
  return part === undefined ? NOTHING : contentOf(reader, part, columns)
}

/** The boxes under one heading. A box that stands alone under it has its name, which says more. */
export function headed(id: string, label: Label | null, { facts, own }: Content): CardBox[] {
  if (facts.length > 0) return [{ kind: 'facts', id, label, fields: facts }, ...own]
  if (label === null) return [...own]
  return own.map((box) => ({
    ...box,
    label: own.length === 1 || box.label === null ? label : inOneLine([label, box.label]),
  }))
}

/**
 * Whether the group is long: of one that is, only the rows with something in them are drawn. The fields count that the
 * person sees, or the answer would tell of one that is closed to them. What waits for a part of the program counts too:
 * that it comes one day moves nothing.
 */
export const isLong = (reader: Reader, { kind, items, columns }: CardPart): boolean =>
  kind === 'group' &&
  items.length > SMALL_GROUP &&
  new Set(columns.filter((one) => isSeen(reader, one)).map(({ steps }) => steps[0]?.path)).size > 1

/** By which a list of linked records is known, whatever the box is called it stands in. */
export const linkedId = ({ type, field }: Pick<LinkedSet, 'type' | 'field'>): string =>
  `linked:${type}.${field}`

export const linkedBox = ({ type, field, label }: LinkedSet): LinkedBox => ({
  ...{ kind: 'linked', id: linkedId({ type, field }), label, type, field },
})

/** Every box with an id of its own: a group may stand in two sections, some of its items in each. */
export function withOwnIds(tabs: readonly CardTab[]): readonly CardTab[] {
  const seen = new Map<string, number>()
  const own = <T extends CardBox>(box: T): T => {
    const times = (seen.get(box.id) ?? 0) + 1
    seen.set(box.id, times)
    return times === 1 ? box : { ...box, id: `${box.id}:${String(times)}` }
  }
  return tabs.map((tab) => ({ ...tab, boxes: tab.boxes.map(own) }))
}
