import { rowsToDraw } from '@qualitek/engine/cards'
import type {
  CardBox,
  CardLayout,
  CardRecord,
  CardTab,
  LinkedGroup,
  LinkedRecords,
} from '../api/card-schemas.ts'
import type { Label } from '../grid/types.ts'
import type { CellSpot } from '../grid/write/cell-spot.ts'
import { linksOf } from './card-links.ts'

// What of a card is drawn on one record (decision 0032, sections 1 and 2). Which tabs, boxes and fields there are the
// server has said; here it is only told what of them says nothing on this record, and how much stands in a tab.

type BoxOf<K extends CardBox['kind']> = Extract<CardBox, { readonly kind: K }>
export interface GroupLine {
  readonly item: string
  readonly label: Label
  readonly short?: Label | undefined
  /** Columns that are not there for this item. */
  readonly without?: readonly string[] | undefined
}

/** The record as far as a card needs it. */
export type RecordOnCard = Pick<
  CardRecord,
  'id' | 'version' | 'key' | 'values' | 'closed' | 'unmet' | 'texts' | 'doubts' | 'approved'
>

/** A group with the rows of the record. `isClosed`: nothing of it is told, which is not that there is nothing. */
export type DrawnGroup = Omit<BoxOf<'group'>, 'rows'> & {
  readonly rows: readonly GroupLine[]
  readonly isClosed: boolean
}
export type DrawnBox = Exclude<CardBox, BoxOf<'group'>> | DrawnGroup

const NONE: ReadonlySet<string> = new Set()
const own = (values: unknown, name: string): unknown =>
  typeof values === 'object' && values !== null && Object.hasOwn(values, name)
    ? (values as Record<string, unknown>)[name]
    : undefined

/** Of a place of a link the whole link. */
const withoutPlace = (path: string): string => path.replace(/\[\d+\]$/, '')

export const isUnmet = (unmet: readonly string[], path: string): boolean =>
  unmet.includes(path) || unmet.includes(withoutPlace(path))

const metFields = <F extends { readonly path: string }>(
  fields: readonly F[],
  unmet: readonly string[],
): F[] => fields.filter(({ path }) => !isUnmet(unmet, path))

/** The cell is there for the row: another item has the field, or its condition does not hold here. */
export const hasCell = (
  { item, without = [] }: GroupLine,
  { path }: { readonly path: string },
  unmet: readonly string[],
): boolean => !without.includes(path) && !unmet.includes(`${item}.${path}`)

/** zod says of a part that may be left out that it may also be undefined; in JSON it never is. */
const asGroup = (box: BoxOf<'group'>): Parameters<typeof rowsToDraw>[0] =>
  box as Parameters<typeof rowsToDraw>[0]

/** A closed field may be what a row would be drawn for. */
const isGroupClosed = (
  { group, columns }: BoxOf<'group'>,
  { closed }: Pick<RecordOnCard, 'closed'>,
): boolean =>
  closed.includes(group) ||
  columns.some(({ path, aside }) => aside !== true && closed.includes(`${group}.${path}`))

/** With the rows a text is in that is not saved yet, empty as they are without it. */
function withHeld(
  { rows, columns }: BoxOf<'group'>,
  filled: readonly GroupLine[],
  held: ReadonlySet<string>,
): readonly GroupLine[] {
  if (held.size === 0) return filled
  const own = new Set(filled.map(({ item }) => item))
  return rows.filter(
    ({ item }) => own.has(item) || columns.some(({ path }) => held.has(`${item}.${path}`)),
  )
}

/** A text of an upload stands in its row as a value does. */
const withTexts = (
  held: ReadonlySet<string>,
  { texts }: Pick<RecordOnCard, 'texts'>,
): ReadonlySet<string> => (texts === undefined ? held : new Set([...held, ...Object.keys(texts)]))

/** Without those of values that are drawn whatever their condition says. */
export function unmetWithout(unmet: readonly string[], held: ReadonlySet<string>): string[] {
  const all = new Set([...held].flatMap((path) => [path, withoutPlace(path)]))
  return unmet.filter((path) => !all.has(path))
}

function drawnGroup(
  box: BoxOf<'group'>,
  record: RecordOnCard | null,
  unmet: readonly string[],
  held: ReadonlySet<string>,
): readonly DrawnGroup[] {
  // Before the record is read nobody knows which rows it has: those that always stand are drawn.
  const chosen: readonly GroupLine[] =
    record === null
      ? box.onlyFilled === true
        ? []
        : box.rows
      : withHeld(box, rowsToDraw(asGroup(box), record.values, unmet), withTexts(held, record))
  const rows = chosen.filter((row) => box.columns.some((column) => hasCell(row, column, unmet)))
  const columns = box.columns.filter((column) => rows.some((row) => hasCell(row, column, unmet)))
  // A small one is a part of the first tab, which does without it; the other is a tab, which says so.
  if (rows.length === 0 && box.onlyFilled !== true) return []
  const isClosed = rows.length === 0 && record !== null && isGroupClosed(box, record)
  return [{ ...box, columns, rows, isClosed }]
}

/**
 * The boxes of a tab that say something on the record. `record` null: it is still being read. `unmet`: what of it is not
 * drawn; meanwhile that of the record before, by which most of the card stays where it is.
 */
export function boxesToDraw(
  { boxes }: CardTab,
  record: RecordOnCard | null,
  unmet: readonly string[],
  /** Values somebody is writing, or that are not saved: they are drawn all the same. */
  held: ReadonlySet<string> = NONE,
): readonly DrawnBox[] {
  return boxes.flatMap((box): readonly DrawnBox[] => {
    switch (box.kind) {
      case 'group':
        return drawnGroup(box, record, unmet, held)
      case 'facts':
      case 'links':
      case 'places': {
        const fields = metFields(box.fields, unmet)
        return fields.length === 0 ? [] : [{ ...box, fields }]
      }
      case 'rows': {
        const columns = isUnmet(unmet, box.field) ? [] : metFields(box.columns, unmet)
        return columns.length === 0 ? [] : [{ ...box, columns }]
      }
      case 'linked':
      case 'history':
        return [box]
    }
  })
}

/**
 * What stays of a box that is folded: the values that wait for this person, where they are written; null: nothing. A
 * value may stand in another box too, where nobody can answer it.
 */
export function heldIn(box: DrawnBox, held: ReadonlySet<string>): DrawnBox | null {
  switch (box.kind) {
    case 'facts':
    case 'links':
    case 'places': {
      const fields = box.fields.filter(({ path, write }) => write !== undefined && held.has(path))
      return fields.length === 0 ? null : { ...box, fields }
    }
    case 'group': {
      const rows = box.rows.map((row) => ({
        ...row,
        without: box.columns
          .filter(({ path, write }) => write === undefined || !held.has(`${row.item}.${path}`))
          .map(({ path }) => path),
      }))
      const columns = box.columns.filter(({ path }) =>
        rows.some(({ without }) => !without.includes(path)),
      )
      if (columns.length === 0) return null
      const own = rows.filter(({ without }) => without.length < box.columns.length)
      return { ...box, columns, rows: own }
    }
    case 'rows':
    case 'linked':
    case 'history':
      return null
  }
}

/** Whether one of the values of the box is pressed to be changed. */
export function hasPressed(box: DrawnBox, isPressed: (path: string) => boolean): boolean {
  if (box.kind === 'group')
    return box.rows.some(({ item }) => box.columns.some(({ path }) => isPressed(`${item}.${path}`)))
  if (box.kind !== 'facts' && box.kind !== 'places' && box.kind !== 'links') return false
  return box.fields.some(({ path, write }) => write !== undefined && isPressed(path))
}

/** The tab with whatever stands in no other: it has no number. */
const FIRST_TAB = 'general'
/** The tab in which the links of the record itself stand beside those that point to it. */
export const LINKS_TAB = 'links'

export interface TabCount {
  readonly n: number
  /** There are more: "1.000+". */
  readonly isMore: boolean
}

type Linked = readonly LinkedGroup[]

export const groupOfBox = (
  { type, field }: BoxOf<'linked'>,
  linked: Linked,
): LinkedGroup | undefined => linked.find((one) => one.type === type && one.field === field)

/** Of every record once in each field, however often it stands there: one welder at two places is one. */
const ownCount = (box: CardBox, record: RecordOnCard): number =>
  box.kind !== 'links'
    ? 0
    : box.fields
        .filter(({ path }) => !isUnmet(record.unmet, path))
        .reduce((sum, { path }) => sum + linksOf(record, path).found.length, 0)

/**
 * What stands beside the name of a tab: the filled rows of its long groups and the linked records in it. Null: nothing
 * does, also where there is nothing in it. 'coming': it will be known. `linked` null: it is still being read; 'failed':
 * nobody could say.
 */
export function tabCount(
  tab: CardTab,
  record: RecordOnCard | null,
  linked: Linked | 'failed' | null,
): TabCount | 'coming' | null {
  const isOfLinks = tab.id === LINKS_TAB
  const long = tab.boxes.flatMap((box) =>
    box.kind === 'group' && box.onlyFilled === true ? [box] : [],
  )
  const hasLinked = tab.boxes.some(({ kind }) => kind === 'linked')
  if (tab.id === FIRST_TAB || !(isOfLinks || hasLinked || long.length > 0)) return null
  if (record === null || (hasLinked && linked === null)) return 'coming'
  if (hasLinked && linked === 'failed') return null
  const known = linked === null || linked === 'failed' ? [] : linked
  const groups = tab.boxes.flatMap((box) =>
    box.kind === 'linked' ? (groupOfBox(box, known) ?? []) : [],
  )
  const filled = long.flatMap((box) => drawnGroup(box, record, record.unmet, NONE))
  const own = isOfLinks ? tab.boxes : []
  const n =
    filled.reduce((sum, { rows }) => sum + rows.length, 0) +
    own.reduce((sum, box) => sum + ownCount(box, record), 0) +
    groups.reduce((sum, { count, records }) => sum + (count ?? records.length), 0)
  return n === 0 ? null : { n, isMore: groups.some(({ isMore }) => isMore === true) }
}

export const readsLinked = ({ tabs }: CardLayout): boolean =>
  tabs.some(({ boxes }) => boxes.some(({ kind }) => kind === 'linked'))

/** The value is written in the box: of a cell of a group the path is `<item>.<path>`. */
function isWrittenIn(box: CardBox, path: string): boolean {
  if (box.kind === 'group')
    return box.rows.some(({ item }) =>
      box.columns.some((column) => `${item}.${column.path}` === path),
    )
  if (box.kind !== 'facts' && box.kind !== 'places' && box.kind !== 'links') return false
  return box.fields.some((field) => field.path === path && field.write !== undefined)
}

/** Where the value is written; undefined: nowhere on this card. */
export function placeWith(
  { tabs }: CardLayout,
  path: string,
): { readonly tab: string; readonly box: string } | undefined {
  for (const tab of tabs) {
    const box = tab.boxes.find((one) => isWrittenIn(one, path))
    if (box !== undefined) return { tab: tab.id, box: box.id }
  }
  return undefined
}

/** The value has a place on this card, whether this person writes it there or not, and whatever its condition says. */
export const isShownOn = ({ tabs }: CardLayout, { field, item }: CellSpot): boolean =>
  tabs.some(({ boxes }) =>
    boxes.some((box) => {
      if (box.kind === 'group')
        return box.columns.some(
          ({ path }) =>
            `${box.group}.${path}` === field &&
            box.rows.some((row) => row.item === item && row.without?.includes(path) !== true),
        )
      if (box.kind !== 'facts' && box.kind !== 'places' && box.kind !== 'links') return false
      return box.fields.some(({ path }) => withoutPlace(path) === field)
    }),
  )

/** The tab that is open: the chosen one, or the first where there is no such tab on this card. */
export const openTab = ({ tabs }: CardLayout, chosen: string): CardTab | undefined =>
  tabs.find(({ id }) => id === chosen) ?? tabs[0]

/** Of a type without a number: that of the first link that is there. */
export function nameByLinks({ header }: CardLayout, record: RecordOnCard): string | null {
  for (const path of header.namedBy ?? []) {
    const name = linksOf(record, path).found.find((one) => one.name !== null)?.name
    if (name !== undefined && name !== null) return name
  }
  return null
}

/** The name of a field of the record itself, where the card has it. */
export function fieldLabel({ tabs }: CardLayout, field: string): Label | null {
  const boxes = tabs.flatMap((tab) => tab.boxes)
  const fields = boxes.flatMap((box) => ('fields' in box ? box.fields : []))
  return fields.find(({ path }) => path === field)?.label ?? null
}

/** The groups with what was read after them in one. */
export const withMore = (all: Linked, { groups }: LinkedRecords): Linked =>
  all.map((one) => {
    const more = groups.find(({ type, field }) => type === one.type && field === one.field)
    if (more === undefined) return one
    const known = new Set(one.records.map(({ id }) => id))
    const come = more.records.filter(({ id }) => !known.has(id))
    return { ...one, records: [...one.records, ...come], hasMore: more.hasMore }
  })

/** The rows of a table inside the record, by their keys. */
export function rowsInside(
  { values }: Pick<RecordOnCard, 'values'>,
  field: string,
): readonly { readonly row: string; readonly values: Readonly<Record<string, unknown>> }[] {
  const rows = own(values, field)
  if (!Array.isArray(rows)) return []
  return (rows as readonly unknown[]).flatMap((one) => {
    const [row, inside] = [own(one, 'row'), own(one, 'values')]
    if (typeof row !== 'string' || typeof inside !== 'object' || inside === null) return []
    return [{ row, values: inside as Readonly<Record<string, unknown>> }]
  })
}
