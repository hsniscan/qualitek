/**
 * The card of the records of a type for one person (decision 0032 §1, §2): which tabs and boxes there are and what
 * stands in them. It says nothing of a record: the rows of a group, the fields whose condition does not hold and the
 * linked records come with the record. What is closed to the person is not there, and nothing says that it is missing.
 */
import { writerOf } from '../access/cell-write.ts'
import type { CellWrite } from '../access/cell-write.ts'
import { inOneLine } from '../access/column-names.ts'
import type { Label } from '../access/column-names.ts'
import type { Runs } from '../access/readiness.ts'
import type { Access } from '../access/types.ts'
import type { TableColumn } from '../access/view-compile.ts'
import type { CompiledRecords } from '../records/model/types.ts'
import {
  cardField,
  headerOf,
  inTableOrder,
  isDrawn,
  isSeen,
  listsOf,
  ownField,
  readerOf,
  writeOf,
} from './fields.ts'
import type { CardReader, Reader } from './fields.ts'
import { linkedSets } from './linked-sets.ts'
import type { LinkedSet } from './linked-sets.ts'
import type {
  CardBox,
  CardDefinition,
  CardField,
  CardPart,
  CardSection,
  CardTab,
  CompiledCard,
  GroupBox,
  LinkedBox,
} from './types.ts'

/** A group with more items than this, and more than one field, is a tab of its own. */
const SMALL_GROUP = 4

type OwnBox = Exclude<CardBox, { kind: 'facts' | 'linked' | 'history' }>

/** What a part or a section gives: the fields that stand in a box together, and the boxes that are a field's own. */
interface Content {
  readonly facts: readonly CardField[]
  readonly own: readonly OwnBox[]
}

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
function groupBox(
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

function contentOf(reader: CardReader, part: CardPart, columns: readonly TableColumn[]): Content {
  const { name, kind, label, list } = part
  if (columns.length === 0) return { facts: [], own: [] }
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
  if (cells.length === 0) return { facts: [], own: [] }
  return { facts: [], own: [{ kind, ...box, field: name, columns: cells, ...rowList }] }
}

const joined = (all: readonly Content[]): Content => ({
  facts: all.flatMap(({ facts }) => facts),
  own: all.flatMap(({ own }) => own),
})

/** Whether the group is a tab. What waits for a part of the program counts: that it comes one day moves nothing. */
function isBig(reader: Reader, part: CardPart): boolean {
  const seen = part.columns.filter((column) => isSeen(reader, column))
  const fields = new Set(seen.map(({ steps }) => steps[0]?.path))
  return part.kind === 'group' && part.items.length > SMALL_GROUP && fields.size > 1
}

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

interface Shared {
  readonly reader: CardReader
  readonly card: CompiledCard
  readonly take: ReturnType<typeof columnsLeft>
  readonly sets: readonly LinkedSet[]
}

/** The boxes of a section. A box that stands alone in it has the name of the section, which says more. */
function sectionBoxes(shared: Shared, { label, entries }: CardSection, id: string): CardBox[] {
  const { reader, card, take } = shared
  const { facts, own } = joined(
    entries.map((entry): Content => {
      if (entry.is === 'linked') return { facts: [], own: [] }
      if (entry.is === 'part') {
        const part = card.parts.find(({ name }) => name === entry.name)
        if (part === undefined || isBig(reader, part)) return { facts: [], own: [] }
        return contentOf(reader, part, take(part, entry.only))
      }
      const { column } = entry
      const part = card.parts.find(({ columns }) =>
        columns.some(({ path }) => path === column.path),
      )
      // a cell of a big group stays in its tab
      if (part !== undefined && isBig(reader, part)) return { facts: [], own: [] }
      const left = take(part ?? { ...NO_PART, columns: [column] }, [column.path])
      return { facts: left.map((one) => ownField(reader, one)), own: [] }
    }),
  )
  if (facts.length > 0) return [{ kind: 'facts', id, label, fields: facts }, ...own]
  if (label === null) return [...own]
  return own.map((box) => ({
    ...box,
    label: own.length === 1 || box.label === null ? label : inOneLine([label, box.label]),
  }))
}
const NO_PART: CardPart = {
  ...{ name: '', kind: 'fact', label: {}, columns: [], inner: [], items: [], order: [] },
  ...{ aside: new Set(), list: undefined, isCustom: false, isParent: false },
}

/** What no section has: what the record belongs to stands before them, the rest after. */
function restBoxes({ reader, card, take }: Shared): { before: CardBox[]; after: CardBox[] } {
  const small = card.parts.filter((part) => !isBig(reader, part))
  const boxes = (id: string, parts: readonly CardPart[]): CardBox[] => {
    const { facts, own } = joined(parts.map((part) => contentOf(reader, part, take(part))))
    return [
      ...(facts.length === 0 ? [] : [{ kind: 'facts' as const, id, label: null, fields: facts }]),
      ...own,
    ]
  }
  const own = small.filter(({ isCustom }) => !isCustom)
  return {
    before: boxes(
      'parents',
      own.filter(({ isParent }) => isParent),
    ),
    after: [
      ...boxes(
        'rest',
        own.filter(({ isParent }) => !isParent),
      ),
      ...boxes(
        'custom',
        small.filter(({ isCustom }) => isCustom),
      ),
    ],
  }
}

type Entry = CardSection['entries'][number]

/** The name of the section a tab comes from; null: it has none, or it would name several tabs. */
function sectionOf(
  { card }: Shared,
  idOf: (entry: Entry) => string | null,
  id: string,
): Label | null {
  const found = card.sections?.find(({ entries }) => entries.some((entry) => idOf(entry) === id))
  const ids = new Set((found?.entries ?? []).flatMap((entry) => idOf(entry) ?? []))
  return ids.size === 1 ? (found?.label ?? null) : null
}

function groupTabs(shared: Shared): readonly CardTab[] {
  const { reader, card, take } = shared
  const big = card.parts.filter((part) => isBig(reader, part))
  const inSections = (card.sections ?? []).flatMap(({ entries }) =>
    entries.flatMap((entry) => (entry.is === 'part' ? [entry.name] : [])),
  )
  const idOf = (entry: Entry): string | null =>
    entry.is === 'part' && big.some(({ name }) => name === entry.name) ? entry.name : null
  const place = ({ name }: CardPart): number => {
    const found = inSections.indexOf(name)
    return found === -1 ? inSections.length : found
  }
  return big
    .toSorted((a, b) => place(a) - place(b))
    .flatMap((part): readonly CardTab[] => {
      const cells = take(part)
      if (cells.length === 0) return []
      const label = sectionOf(shared, idOf, part.name) ?? part.label
      const box = { ...groupBox(reader, part, cells), label, onlyFilled: true as const }
      return [{ id: `group:${part.name}`, label, boxes: [box] }]
    })
}

const linkedBox = ({ type, field, label }: LinkedSet): LinkedBox => ({
  ...{ kind: 'linked', id: `linked:${type}.${field}`, label, type, field },
})

/** The lists that are a tab: those a `detail` view names; without one, whoever has this record in its number. */
function linkedTabs(shared: Shared): readonly CardTab[] {
  const { card, sets } = shared
  const { sections } = card
  const setOf = (entry: Entry): LinkedSet | undefined =>
    entry.is === 'linked'
      ? sets.find(({ type, field }) => type === entry.type && field === entry.field)
      : undefined
  const idOf = (entry: Entry): string | null => {
    const set = setOf(entry)
    return set === undefined ? null : linkedBox(set).id
  }
  const asked =
    sections === null
      ? sets.filter(({ isKeyPart }) => isKeyPart)
      : sections.flatMap(({ entries }) => entries.flatMap((entry) => setOf(entry) ?? []))
  return [...new Set(asked)].map((set) => {
    const label = sectionOf(shared, idOf, linkedBox(set).id) ?? set.label
    const box = { ...linkedBox(set), label }
    return { id: box.id, label, boxes: [box] }
  })
}

function linksTab({ reader, card, sets }: Shared, shown: ReadonlySet<string>): readonly CardTab[] {
  const fields = card.parts.flatMap(({ name, columns }): readonly CardField[] => {
    const column = columns.find((one) => one.type === 'link' && isDrawn(reader, one))
    if (column === undefined || column.steps[0]?.item !== null) return []
    const part = card.parts.find((one) => one.name === name)
    return [{ ...cardField(reader, column, part?.label), path: name }]
  })
  const boxes: readonly CardBox[] = [
    ...(fields.length === 0
      ? []
      : [{ kind: 'links' as const, id: 'own_links', label: null, fields }]),
    ...sets.map(linkedBox).filter(({ id }) => !shown.has(id)),
  ]
  return boxes.length === 0 ? [] : [{ id: 'links', label: null, boxes }]
}

/** Every box with an id of its own: a group may stand in two sections, some of its items in each. */
function withOwnIds(tabs: readonly CardTab[]): readonly CardTab[] {
  const seen = new Map<string, number>()
  const own = <T extends CardBox>(box: T): T => {
    const times = (seen.get(box.id) ?? 0) + 1
    seen.set(box.id, times)
    return times === 1 ? box : { ...box, id: `${box.id}:${String(times)}` }
  }
  return tabs.map((tab) => ({ ...tab, boxes: tab.boxes.map(own) }))
}

/** The option lists a box names. */
function listsIn(box: CardBox): readonly string[] {
  const named = (fields: readonly CardField[]): readonly string[] =>
    fields.flatMap(({ list, through = [] }) => [
      ...(list === undefined ? [] : [list]),
      ...named(through),
    ])
  switch (box.kind) {
    case 'facts':
    case 'links':
      return named(box.fields)
    case 'places':
      return named([...box.fields, ...(box.through ?? [])])
    case 'group':
      return named(box.columns)
    case 'rows':
      return [...named(box.columns), ...(box.list === undefined ? [] : [box.list])]
    case 'linked':
    case 'history':
      return []
  }
}

/**
 * Null: this person reads no record of the type, or there is no such type. `models`: the record types as they are
 * written, left out where nothing is, as in an archived project: then no field says that it takes something.
 */
export function cardOf(
  access: Access,
  type: string,
  { runs, models }: { readonly runs?: Runs; readonly models?: CompiledRecords } = {},
): CardDefinition | null {
  const read = readerOf(access, type, runs)
  const compiled = access.compiled.cards.get(type)
  if (read === null || compiled === undefined) return null
  const writer = models === undefined ? null : writerOf(access, models, type)
  const reader: CardReader = { ...read, writer }
  const card = { ...compiled, parts: inTableOrder(reader, compiled) }
  const shared: Shared = {
    ...{ reader, card, take: columnsLeft(reader), sets: linkedSets(access, type) },
  }
  const sections = (card.sections ?? [])
    .map((section) => sectionBoxes(shared, section, 'section'))
    .filter((boxes) => boxes.length > 0)
  const { before, after } = restBoxes(shared)
  const linked = linkedTabs(shared)
  const tabs = withOwnIds([
    { id: 'general', label: null, boxes: [...before, ...sections.flat(), ...after] },
    ...groupTabs(shared),
    ...linked,
    ...linksTab(shared, new Set(linked.map(({ id }) => id))),
    { id: 'history', label: null, boxes: [{ kind: 'history', id: 'history', label: null }] },
  ])
  const fields = headerOf(reader).map((column) => cardField(reader, column))
  const { key = [], label = {} } = access.compiled.types.get(type) ?? {}
  const own = tabs.flatMap(({ boxes }) => boxes).find(({ id }) => id === 'own_links')
  const links = own?.kind === 'links' ? own.fields.map(({ path }) => path) : []
  const used = tabs.flatMap(({ boxes }) => boxes.flatMap(listsIn))
  return {
    ...{ type, label },
    header: { fields, ...(key.length === 0 && links.length > 0 ? { namedBy: links } : {}) },
    tabs,
    lists: listsOf(card.lists, [...fields.flatMap(({ list }) => list ?? []), ...used]),
  }
}
/** The paths past a link that the card shows a value of: they are read with the record. */
export function pastLinks(reader: Reader): readonly string[] {
  const { access, grant } = reader
  const sections = access.compiled.cards.get(grant.type)?.sections ?? []
  const values = sections.flatMap(({ entries }) =>
    entries.flatMap((entry) => (entry.is === 'value' ? [entry.column] : [])),
  )
  return [...headerOf(reader), ...values.filter((column) => isDrawn(reader, column))]
    .filter(({ steps }) => steps.length > 1)
    .map(({ path }) => path)
}
