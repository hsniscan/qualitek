/**
 * The card of a type as the project has arranged it (decision 0032, "7c'nin tarifi"): `card_layout` of the record type.
 * `readyLayout` writes down the card as it is made by itself, of all the fields there are; `arrangedTabs` reads what is
 * written, for one person. What a box is made of is said by boxes.ts for both.
 */
import type { CardLayout, CardTab as WrittenTab } from '@qualitek/definition'
import type { Label } from '../access/column-names.ts'
import { effectiveAccess } from '../access/effective.ts'
import type { AccessPerson, CompiledAccess } from '../access/types.ts'
import type { TableColumn } from '../access/view-compile.ts'
import {
  contentOf,
  entryContent,
  headed,
  isLong,
  joined,
  linkedBox,
  linkedId,
  sharedOf,
  takeEntry,
} from './boxes.ts'
import type { Content, Shared } from './boxes.ts'
import { readerOf } from './fields.ts'
import type { LinkedSet } from './linked-sets.ts'
import { readyCard } from './ready.ts'
import type {
  ArrangedBox,
  ArrangedCard,
  CardBox,
  CardEntry,
  CardPart,
  CardTab,
  CompiledCard,
} from './types.ts'

// ----------------------------------------------------------------------------- what is written, for one person
export interface DrawnTabs {
  readonly tabs: readonly CardTab[]
  /**
   * What is hidden or stands in a box that is off: the paths, of a place of a link its field too, and the ids of the
   * lists of linked records. It is nowhere on the card but in the history.
   */
  readonly closed: ReadonlySet<string>
}

/** Two names may tell of the same thing: the narrower one has it, wherever it stands. */
function rankOf(entry: CardEntry): number {
  if (entry.is === 'value') return 0
  return entry.is === 'part' && entry.only !== null ? 1 : 2
}

/** What each entry stands for, everything once. What is hidden comes before what is written in a box as well. */
function claimsOf(
  shared: Shared,
  entries: readonly CardEntry[],
): {
  readonly columnsOf: (entry: CardEntry) => readonly TableColumn[]
  readonly setOf: (entry: CardEntry) => LinkedSet | undefined
} {
  const inTurn = entries.toSorted((a, b) => rankOf(a) - rankOf(b))
  const columns = new Map(inTurn.map((entry) => [entry, takeEntry(shared, entry)]))
  const sets = new Map(
    shared.sets.flatMap((set) => {
      const entry = entries.find(
        (one) => one.is === 'linked' && one.type === set.type && one.field === set.field,
      )
      return entry === undefined ? [] : [[entry, set] as const]
    }),
  )
  return { columnsOf: (entry) => columns.get(entry) ?? [], setOf: (entry) => sets.get(entry) }
}

/** Whether the part stands in the box when it is named nowhere. */
const isAtHome = ({ id }: ArrangedBox, { isCustom }: CardPart): boolean =>
  id === (isCustom ? 'custom' : 'rest')

const closedNames = (column: TableColumn): readonly string[] => {
  const [step, ...past] = column.steps
  const isOfField = step !== undefined && step.item === null && past.length === 0
  return isOfField ? [column.path, step.path] : [column.path]
}

export function arrangedTabs(shared: Shared, { tabs, hidden }: ArrangedCard): DrawnTabs {
  const { reader, card, take } = shared
  const all = tabs.flatMap(({ boxes }) => boxes)
  const { columnsOf, setOf } = claimsOf(shared, [...hidden, ...all.flatMap((box) => box.entries)])
  // after the names have had theirs
  const unnamed = new Map(card.parts.map((part) => [part, take(part)]))
  const atHome = (box: ArrangedBox, part: CardPart): readonly TableColumn[] =>
    isAtHome(box, part) ? (unnamed.get(part) ?? []) : []

  /** In the order of the table, whether it is named here or not; a value past a link after that. */
  const openContent = (box: ArrangedBox): Content => {
    const own = box.entries.filter(({ is }) => is === 'part').flatMap(columnsOf)
    const parts = card.parts.map((part) => {
      const here = [...own, ...atHome(box, part)]
      return contentOf(
        reader,
        part,
        part.columns.filter((column) => here.includes(column)),
      )
    })
    const values = box.entries.filter(({ is }) => is === 'value')
    return joined([
      ...parts,
      ...values.map((entry) => entryContent(shared, entry, columnsOf(entry))),
    ])
  }
  const contentIn = (box: ArrangedBox): Content =>
    box.id === 'rest' || box.id === 'custom'
      ? openContent(box)
      : joined(box.entries.map((entry) => entryContent(shared, entry, columnsOf(entry))))
  const isLongOne = (group: string): boolean => {
    const part = card.parts.find(({ name }) => name === group)
    // however much of it this person sees
    return (
      part !== undefined &&
      isLong(
        part,
        part.columns.filter(({ neverGiven }) => !neverGiven),
      )
    )
  }
  const drawn = (box: ArrangedBox): readonly CardBox[] => {
    const lists = box.entries.flatMap((entry) => {
      const set = setOf(entry)
      return set === undefined ? [] : [{ ...linkedBox(set), label: box.label ?? set.label }]
    })
    const made: readonly CardBox[] = [...headed(box.id, box.label, contentIn(box)), ...lists]
    return made.map((one, at) => {
      // under the two that are always there every table has a heading of its own
      const own = at === 0 && !(box.id === 'rest' || box.id === 'custom') ? { id: box.id } : {}
      const filled =
        one.kind === 'group' && isLongOne(one.group) ? { onlyFilled: true as const } : {}
      return { ...one, ...own, ...filled }
    })
  }

  const off = all.filter(({ isOff }) => isOff)
  const closed = [...hidden, ...off.flatMap(({ entries }) => entries)]
  const closedColumns = [
    ...closed.flatMap(columnsOf),
    ...off.flatMap((box) => card.parts.flatMap((part) => atHome(box, part))),
  ]
  return {
    tabs: tabs.flatMap(({ id, label, boxes }): readonly CardTab[] => {
      const shown = boxes.filter(({ isOff }) => !isOff).flatMap(drawn)
      if (id === 'general') return [{ id, label: null, boxes: shown }]
      return shown.length === 0
        ? []
        : [{ id, label: label ?? shown[0]?.label ?? null, boxes: shown }]
    }),
    closed: new Set([
      ...closedColumns.flatMap(closedNames),
      ...closed.flatMap((entry) => {
        const set = setOf(entry)
        return set === undefined ? [] : [linkedId(set)]
      }),
    ]),
  }
}

// ----------------------------------------------------------------------------- the first one that is written
/** The owner of an account, from whom no field is closed. */
const SEES_ALL: AccessPerson = {
  ...{ accountOwner: true, isMember: false, roleKeys: [], partyId: null, people: 'owner' },
}

type WrittenBox = WrittenTab['boxes'][number]
type Unnumbered = Omit<WrittenBox, 'id'> & { readonly id?: string }

const isSame = (one: Label, other: Label): boolean =>
  Object.keys(one).length === Object.keys(other).length &&
  Object.entries(one).every(([language, name]) => other[language] === name)

/** What stands in a box, by which it is known in another reading of the same card. */
function cellsOf(box: CardBox): readonly string[] {
  switch (box.kind) {
    case 'group':
      return box.rows.flatMap(({ item }) => box.columns.map(({ path }) => `${item}.${path}`))
    case 'rows':
      return [box.field]
    case 'linked':
    case 'history':
      return [box.id]
    default:
      return box.fields.map(({ path }) => path)
  }
}

/** Whether a section names this column with its neighbours, and not the whole field. */
const isNamedApart = ({ sections }: CompiledCard, name: string, path: string): boolean =>
  (sections ?? []).some(({ entries }) =>
    entries.some(
      (entry) => entry.is === 'part' && entry.name === name && entry.only?.includes(path) === true,
    ),
  )

/** As a section would write it, and the name it has by itself. */
function nameOf(
  { card, sets }: Shared,
  box: CardBox,
): { readonly name: string; readonly label: Label } | null {
  const labelOf = (name: string): Label => card.parts.find((one) => one.name === name)?.label ?? {}
  switch (box.kind) {
    case 'group': {
      const [row, ...others] = box.rows
      const cell = `${row?.item ?? ''}.${box.columns[0]?.path ?? ''}`
      const isApart = others.length === 0 && isNamedApart(card, box.group, cell)
      const name = `group:${box.group}${isApart ? `:${row?.item ?? ''}` : ''}`
      return { name, label: labelOf(box.group) }
    }
    case 'places': {
      const [place, ...others] = box.fields
      const isApart =
        place !== undefined && others.length === 0 && isNamedApart(card, box.field, place.path)
      return { name: isApart ? place.path : box.field, label: labelOf(box.field) }
    }
    case 'rows':
      return { name: box.field, label: labelOf(box.field) }
    case 'links': {
      const name = box.fields[0]?.path ?? ''
      return { name, label: labelOf(name) }
    }
    case 'linked': {
      const set = sets.find(({ type, field }) => type === box.type && field === box.field)
      return { name: `${box.type}.${box.field}`, label: set?.label ?? {} }
    }
    case 'facts':
    case 'history':
      return null
  }
}

const twelve = (n: number): string => n.toString(16).padStart(12, '0')

/**
 * The card of the type as nobody has arranged it, written down with every field: also what is not drawn yet, what is
 * closed to whoever arranges it, and files. It says the same as leaving it out (criterion D1). The ids are numbers in
 * turn: whoever keeps it gives it others. Null: there is no such type.
 */
export function readyLayout(compiled: CompiledAccess, type: string): CardLayout | null {
  const reader = readerOf(effectiveAccess(compiled, SEES_ALL), type)
  if (reader === null) return null
  const shared = sharedOf({ ...reader, writer: null })
  const every = sharedOf({ ...reader, writer: null, isWhole: true })
  if (shared === null || every === null) return null
  const today = readyCard(shared)
  const now = [
    ...[...today.before, ...today.sections, ...today.rest, ...today.custom],
    ...today.tabs.flatMap(({ boxes }) => boxes),
  ].filter(({ kind }) => kind !== 'facts')

  const written = (box: CardBox): Unnumbered => {
    const own = nameOf(every, box)
    if (own === null) {
      const label = box.label === null ? {} : { label: box.label }
      const id = box.id === 'parents' ? { id: box.id } : {}
      return { ...id, ...label, fields: cellsOf(box) }
    }
    // what is not drawn today has no part in the name a table has today
    const cells = new Set(cellsOf(box))
    const drawn = now.find((one) => cellsOf(one).some((cell) => cells.has(cell)))
    const label = drawn?.label ?? box.label ?? own.label
    return { ...(isSame(label, own.label) ? {} : { label }), fields: [own.name] }
  }
  const all = readyCard(every)
  const tables = (boxes: readonly CardBox[]): readonly Unnumbered[] =>
    boxes.filter(({ kind }) => kind !== 'facts').map(written)
  const general: readonly Unnumbered[] = [
    ...[...all.before, ...all.sections].map(written),
    ...[{ id: 'rest', fields: [] }, ...tables(all.rest)],
    ...[{ id: 'custom', fields: [] }, ...tables(all.custom)],
  ]
  const numbered = (boxes: readonly Unnumbered[], from: number): readonly WrittenBox[] =>
    boxes.map((box, at) => ({ ...box, id: box.id ?? `box_${twelve(from + at + 1)}` }))
  return {
    tabs: [
      { id: 'general', boxes: numbered(general, 0) },
      ...all.tabs.map(({ boxes }, at) => ({
        id: `tab_${twelve(at + 1)}`,
        boxes: numbered(boxes.map(written), general.length + at),
      })),
    ],
    hidden: [],
  }
}
