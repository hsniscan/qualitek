import type { Label } from '../types.ts'
import type { GivenSpot } from './given.ts'
import type { CellValue } from './read-cell.ts'

// Where the value of a cell stands in its record, how it is read from there and how a request writes it
// (decision 0024, sections 4 and 7; the forms are those of decision 0019, section 2). No field is known
// here: the server says all of this with the column.

export interface CellSpot {
  /** As in the list of fields of a role: 'weld_date', 'sides.heat_no', 'welders'. */
  readonly field: string
  /** The item of the group the field stands in. */
  readonly item?: string | undefined
  /** The place of a link that has places, from 0. */
  readonly slot?: number | undefined
  /** The value is the id of a record; several of them when `many`. */
  readonly link?: true | undefined
  readonly many?: true | undefined
  /** A part of the number people know the record by. */
  readonly key?: true | undefined
  /** It says which company the record is of, and so who sees it. */
  readonly shares?: true | undefined
  /** Links of the same record that say among which records this one is looked for, by their fields. */
  readonly within?: readonly string[] | undefined
  /** Of a link in a new row: the cells that begin with what the linked record has. */
  readonly gives?: readonly GivenSpot[] | undefined
}

/** One text for each spot of a record, the same in every view. */
export const spotKey = ({ field, item = '', slot }: CellSpot): string =>
  [field, item, slot === undefined ? '' : String(slot)].join('|')

type Values = Readonly<Record<string, unknown>>
const isValues = (value: unknown): value is Values =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const own = (values: unknown, name: string): unknown =>
  isValues(values) && Object.hasOwn(values, name) ? values[name] : undefined

/** 'sides.heat_no' of an item: the group, and the field in it. */
function inGroup(field: string): readonly [group: string, name: string] {
  const at = field.indexOf('.')
  return at === -1 ? [field, ''] : [field.slice(0, at), field.slice(at + 1)]
}

/** What stands there, as the server sent it. Undefined: nothing is said of the spot; an empty one is null. */
export function valueAt(values: Values, { field, item, slot }: CellSpot): unknown {
  if (item !== undefined) {
    const [group, name] = inGroup(field)
    return own(own(own(values, group), item), name)
  }
  const whole = own(values, field)
  if (slot === undefined) return whole
  if (whole === undefined) return undefined
  const items = own(whole, 'items')
  const hidden = own(whole, 'hiddenSlots')
  return {
    items: Array.isArray(items) ? items.filter((one) => own(one, 'slot') === slot) : [],
    hasHidden: Array.isArray(hidden) && hidden.includes(slot),
  }
}

/** Whether anything is said of the field or the group it is in; of an empty group nothing is said of its cells. */
export const isToldOf = (values: Values, { field, item }: CellSpot): boolean =>
  own(values, item === undefined ? field : inGroup(field)[0]) !== undefined

/** The values with `value` in the spot, as `valueAt` gave it of another answer; null empties it. */
export function withValueAt(
  values: Values,
  { field, item, slot }: CellSpot,
  value: unknown,
): Values {
  if (item !== undefined) {
    const [group, name] = inGroup(field)
    const items = own(values, group) as object
    const inside = { ...(own(items, item) as object), [name]: value }
    return { ...values, [group]: { ...items, [item]: inside } }
  }
  if (slot === undefined) return { ...values, [field]: value }
  const whole = own(values, field)
  const others = (name: string, isOther: (one: unknown) => boolean): readonly unknown[] => {
    const all = own(whole, name)
    return Array.isArray(all) ? all.filter(isOther) : []
  }
  const items = [
    ...others('items', (one) => own(one, 'slot') !== slot),
    ...((own(value, 'items') ?? []) as readonly unknown[]),
  ].toSorted((a, b) => Number(own(a, 'slot')) - Number(own(b, 'slot')))
  const isHidden = own(value, 'hasHidden') === true
  const hiddenSlots = [...others('hiddenSlots', (one) => one !== slot), ...(isHidden ? [slot] : [])]
  return { ...values, [field]: { ...(whole as object), items, hiddenSlots } }
}

const EMPTY = ''
const HIDDEN = 'hidden'

/**
 * What a value is, without what it is called: of a linked record, a person or a party its id alone. The
 * number of a record may change while the cell goes on pointing to it, and a name is not to be kept in the
 * storage of the tab. Only compared with others of the same spot.
 */
export function plainOf(value: unknown): string {
  if (value === undefined || value === null || value === '') return EMPTY
  if (Array.isArray(value)) return listed(value.map(plainOf))
  if (!isValues(value)) return JSON.stringify(value)
  const items = own(value, 'items')
  if (Array.isArray(items)) {
    return listed([...items.map(plainOf), ...(own(value, 'hasHidden') === true ? [HIDDEN] : [])])
  }
  if (own(value, 'other') === true) return HIDDEN
  const id = own(value, 'id')
  if (typeof id === 'string') return JSON.stringify(id)
  const names = Object.keys(value).toSorted()
  return JSON.stringify(names.map((name) => [name, plainOf(value[name])]))
}

/** Whom the plain value of a cell with several links names. */
export function idsInPlain(plain: string): readonly string[] {
  const all = plain.startsWith('[') ? (JSON.parse(plain) as readonly string[]) : [plain]
  return all.filter((one) => one.startsWith('"')).map((one) => JSON.parse(one) as string)
}

/** One in a list is as good as that one: a spot always has the same of the two. */
const listed = (all: readonly string[]): string =>
  all.length > 1 ? JSON.stringify(all) : (all[0] ?? EMPTY)

/** A link that stands, by its own id and that of the record it points to. */
export interface StandingLink {
  readonly link: string
  readonly id: string
}
/** Those in the spot that this person sees. */
export function linksAt(values: Values, spot: CellSpot): readonly StandingLink[] {
  const items = own(valueAt(values, spot), 'items')
  return (Array.isArray(items) ? (items as readonly unknown[]) : []).flatMap((one) => {
    const [link, id] = [own(one, 'link'), own(one, 'id')]
    return typeof link === 'string' && typeof id === 'string' ? [{ link, id }] : []
  })
}

/** What changes in a cell with several links: those that are not seen stay as they are. */
export interface LinkEdit {
  readonly add: readonly string[]
  /** By the ids of the links. */
  readonly remove: readonly string[]
  /** The text that stands there, where the person agreed that what it names besides goes with it (decision 0034 §4a). */
  readonly drops?: string | undefined
}
export function linkEdit(value: CellValue | null, stand: readonly StandingLink[]): LinkEdit {
  const ids = idsOf(value)
  return {
    add: ids.filter((id) => !stand.some((one) => one.id === id)),
    remove: stand.filter(({ id }) => !ids.includes(id)).map(({ link }) => link),
  }
}

/**
 * Of more links than a cell takes nobody has written the whole: only what they added to `before` and took from it is
 * theirs. What somebody else has linked or taken away since stays so.
 */
export function ownLinkEdit(
  value: CellValue | null,
  before: readonly StandingLink[],
  now: readonly StandingLink[],
): LinkEdit {
  const ids = new Set(idsOf(value))
  const [was, stands] = [before, now].map((all) => new Set(all.map(({ id }) => id)))
  return {
    add: [...ids].filter((id) => was?.has(id) !== true && stands?.has(id) !== true),
    remove: now.filter(({ id }) => was?.has(id) === true && !ids.has(id)).map(({ link }) => link),
  }
}

/** A change of a list: whom it named in the end, and who stood there for whoever made it. */
export interface MadeOf {
  readonly before: readonly StandingLink[]
  readonly meant: readonly string[]
}
const setsOf = ({ before, meant }: MadeOf): readonly [ReadonlySet<string>, ReadonlySet<string>] => [
  new Set(before.map(({ id }) => id)),
  new Set(meant),
]
const asLinks = (ids: Iterable<string>): readonly StandingLink[] =>
  [...ids].map((id) => ({ link: '', id }))

/**
 * What stood there for a change that says also what the one before it said, of which nobody knows any more that it
 * stands. Of a link that both have touched the later one says what becomes of it.
 */
export function beneathBoth(first: MadeOf, then: MadeOf): readonly StandingLink[] {
  const [[stood, came], [stands, meant]] = [setsOf(first), setsOf(then)]
  const isNew = (id: string): boolean => !stands.has(id) || (came.has(id) && !stood.has(id))
  const [stay, go] = [
    [...meant].filter((id) => !isNew(id)),
    [...stands, ...[...stood].filter((id) => !came.has(id))].filter((id) => !meant.has(id)),
  ]
  return asLinks(new Set([...stay, ...go]))
}
/** The same where `then` began with what `first` said: what it does not say any more was taken back, and is a word too. */
export function beneathTaken(first: MadeOf, then: MadeOf): readonly StandingLink[] {
  const [[stood, came], [stands, meant]] = [setsOf(first), setsOf(then)]
  const isBack = (id: string): boolean => stood.has(id) && !came.has(id) && meant.has(id)
  const out = [...came].filter((id) => !stood.has(id) && !meant.has(id))
  return asLinks(new Set([...[...stands].filter((id) => !isBack(id)), ...out]))
}

export interface SpotValue {
  readonly spot: CellSpot
  /** Null: the cell is emptied. */
  readonly value: CellValue | null
  /** Of a cell with several links in a record that is there. */
  readonly edit?: LinkEdit | undefined
  /** Of one that is emptied: as in LinkEdit. */
  readonly drops?: string | undefined
  /** Of a place: what it was called when this was typed. The server writes nothing under another name. */
  readonly heading?: Label | undefined
}

export const idsOf = (value: CellValue | null): readonly string[] =>
  [value].flat().filter((one) => typeof one === 'string')

/** As a request has it. */
function written({ spot: { link, many }, value, edit, drops }: SpotValue): unknown {
  if (link !== true) return value
  if (many === true && edit !== undefined) return { ...edit, add: edit.add.map((id) => ({ id })) }
  const agreed = drops === undefined ? {} : { drops }
  if (many === true) return { replace: idsOf(value).map((id) => ({ id })), ...agreed }
  return value === null ? null : { id: value }
}

/** `changes` of a request, and `values` of one that opens a record. */
export const changesOf = (cells: readonly SpotValue[]): Values =>
  cells.reduce<Values>((all, cell) => {
    const { field, item, slot } = cell.spot
    if (item !== undefined) {
      const [group, name] = inGroup(field)
      const items = own(all, group)
      const inside = { ...(own(items, item) as object), [name]: written(cell) }
      return { ...all, [group]: { ...(items as object), [item]: inside } }
    }
    if (slot === undefined) return { ...all, [field]: written(cell) }
    const set = own(own(all, field), 'set')
    const others: readonly unknown[] = Array.isArray(set) ? set : []
    const name = cell.heading === undefined ? {} : { name: cell.heading }
    return { ...all, [field]: { set: [...others, { slot, id: cell.value, ...name }] } }
  }, {})

/** Whether two spots have a meaning together: a material and its heat number, on the same side of a weld. */
export const isBeside = (one: CellSpot, other: CellSpot): boolean =>
  one.item !== undefined &&
  one.item === other.item &&
  inGroup(one.field)[0] === inGroup(other.field)[0]

/** What gives the record its number, or says whose it is. */
export const isWeighty = ({ key, shares }: CellSpot): boolean => key === true || shares === true
