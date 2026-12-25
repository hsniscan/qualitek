/**
 * What a rule writes into a record by itself (decision 0030 §2): from the rows of its table the one that counts, and
 * from whose value stands there whether it may be written over. Pure, and the only place this is worked out: writing
 * and undoing both ask here.
 *
 * A rule writes a value and, beside it, further fields of the row the value came from. The first of these is never
 * empty in a row, so it says that a rule wrote the value; here it is called the number. They are one thing, a pair:
 * written together, emptied together.
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { arr, get } from '@qualitek/definition/json'
import type { ChangePlace } from './change-path.ts'
import { dataAfter } from './data.ts'
import { foldKey } from './fold.ts'
import { keyParts } from './key.ts'
import { storedValue } from './stored.ts'
import type { PartField, ValueField } from './types.ts'
import { checkValue, isEmpty, sameValue } from './values.ts'

/** A field of the record itself, or of one item of a group. */
export type ValuePlace = Extract<ChangePlace, { readonly at: 'field' | 'group' }>

export interface FieldAt<F extends PartField = PartField> {
  readonly place: ValuePlace
  readonly field: F
}

/** One field a rule writes, and the field of the row it is read from. */
export interface PairPart extends FieldAt<ValueField> {
  readonly from: FieldAt
}

export interface FillPair {
  /** The value, the number, and what else is copied. */
  readonly parts: readonly [PairPart, PairPart, ...PairPart[]]
  /** False: the item is out of use, and nothing is written into it. */
  readonly active: boolean
}

/** One criterion: the field of the record, and the fields of the row it is compared with. */
export type Compared = { readonly of: FieldAt<ValueField> } & (
  | { readonly same: FieldAt }
  | { readonly in: FieldAt }
  | { readonly from: FieldAt | null; readonly to: FieldAt | null }
)

export interface Fill {
  readonly rule: string
  readonly table: string
  /** It may be put to the records that stand as well, when somebody asks for that (decision 0030 §5). */
  readonly bulk: boolean
  readonly onCreate: boolean
  /** The fields a change of which makes it run; null: any change does. */
  readonly onUpdate: readonly ValuePlace[] | null
  readonly criteria: readonly Compared[]
  readonly pairs: readonly FillPair[]
}

/** A row of a rule table. */
export interface RuleRow {
  readonly id: string
  readonly type: string
  /** Null: rows of the table have no key. */
  readonly key: string | null
  readonly data: JsonObject
}

/** The values of a pair in the order of its parts. */
export type PairValues = readonly (JsonValue | null)[]

/**
 * Who a value belongs to. `rule`: the number says so. `nobody`: there is none. `default`: the engine wrote it as the
 * field's default. `person`: anybody else; nothing is written over it.
 */
export type Owner = 'rule' | 'nobody' | 'default' | 'person'

export const samePlace = (a: ChangePlace, b: ChangePlace): boolean =>
  a.at === 'group' && b.at === 'group'
    ? a.field === b.field && a.groupItem === b.groupItem && a.part === b.part
    : a.at === 'field' && b.at === 'field' && a.field === b.field

/** What stands at a place of `data`. */
export const valueAt = (data: JsonObject, place: ValuePlace): JsonValue | null =>
  (place.at === 'field'
    ? get(data, place.field)
    : get(get(get(data, place.field), place.groupItem), place.part)) ?? null

/** `data` with these values written; null: the place is emptied, and a group or an item with nothing in it goes. */
export function withValues(
  data: JsonObject,
  values: readonly (readonly [ValuePlace, JsonValue | null])[],
): JsonObject {
  // a record has a hundred fields and more, and each step makes a copy of what it is given
  const touched = new Set(values.map(([{ field }]) => field))
  const apart = Object.groupBy(Object.entries(data), ([name]) =>
    touched.has(name) ? 'touched' : 'others',
  )
  const after = dataAfter(
    Object.fromEntries(apart.touched ?? []),
    values.map(([place, value]) =>
      place.at === 'group'
        ? {
            ...{ group: place.field, item: place.groupItem },
            parts: { written: { [place.part]: value }, filled: {} },
          }
        : { group: null, item: null, parts: { written: { [place.field]: value }, filled: {} } },
    ),
  )
  return { ...Object.fromEntries(apart.others ?? []), ...after }
}

export const pairValues = ({ parts }: FillPair, data: JsonObject): PairValues =>
  parts.map(({ place }) => valueAt(data, place))

export const samePair = (a: PairValues, b: PairValues): boolean =>
  a.length === b.length && a.every((value, i) => sameValue(value ?? undefined, b[i] ?? undefined))

const read = (data: JsonObject, { place, field }: FieldAt): JsonValue | null =>
  storedValue(field, valueAt(data, place) ?? undefined)

// ------------------------------------------------------------------ which rows fit
/** Numbers, or days and moments as they are stored: both stand in their own order. Null: they have none. */
function compare(a: JsonValue, b: JsonValue): number | null {
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return typeof a === 'string' && typeof b === 'string' ? (a < b ? -1 : a > b ? 1 : 0) : null
}

type Fits = (value: JsonValue | null) => boolean

/** What a row asks of the value of one criterion; null: it leaves it empty, and that fits every record. */
function askedBy(one: Compared, row: JsonObject): Fits | null {
  if ('same' in one) {
    const asked = read(row, one.same)
    return isEmpty(asked) ? null : (value) => sameValue(asked ?? undefined, value ?? undefined)
  }
  if ('in' in one) {
    const listed = read(row, one.in)
    if (isEmpty(listed)) return null
    const all = new Set(arr(listed ?? undefined))
    return (value) => value !== null && all.has(value)
  }
  const end = (at: FieldAt | null, isWithin: (order: number) => boolean): Fits | null => {
    const limit = at === null ? null : read(row, at)
    if (isEmpty(limit) || limit === null) return null
    return (value) => {
      const order = value === null ? null : compare(value, limit)
      return order !== null && isWithin(order)
    }
  }
  const [from, to] = [end(one.from, (order) => order >= 0), end(one.to, (order) => order <= 0)]
  return from === null || to === null ? (from ?? to) : (value) => from(value) && to(value)
}

// ------------------------------------------------------------------ which of them counts
/** A run of digits is one piece, every other letter another. */
const PIECES = /\d+|\D/gu
const isNumber = (piece: string): boolean => piece >= '0' && piece < ':'

/** Runs of digits as numbers, the rest folded and letter by letter (docs/03, "Hangi satır sayılır"). */
function comparePart(a: string, b: string): number {
  const [left, right] = [foldKey(a).match(PIECES) ?? [], foldKey(b).match(PIECES) ?? []]
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const [x, y] = [left[i], right[i]]
    // the one that is the beginning of the other comes before it, and so does an empty part
    if (x === undefined || y === undefined) return x === undefined ? -1 : 1
    if (isNumber(x) && isNumber(y)) {
      const [m, n] = [BigInt(x), BigInt(y)]
      if (m !== n) return m < n ? -1 : 1
    } else if (x !== y) return x < y ? -1 : 1
  }
  return 0
}

const partsOf = (key: string): readonly string[] =>
  keyParts(key).map((part) => ('party' in part ? part.party : part.text))

/** In the order of their keys, part after part; a row without a key comes last, and the id decides in the end. */
export function inKeyOrder<R extends RuleRow>(rows: readonly R[]): readonly R[] {
  const all = rows.map((row) => ({ row, parts: row.key === null ? null : partsOf(row.key) }))
  return all
    .toSorted((a, b) => {
      if (a.parts === null || b.parts === null) {
        if (a.parts !== b.parts) return a.parts === null ? 1 : -1
      } else
        for (let i = 0; i < Math.max(a.parts.length, b.parts.length); i++) {
          const order = comparePart(a.parts[i] ?? '', b.parts[i] ?? '')
          if (order !== 0) return order
        }
      return a.row.id < b.row.id ? -1 : 1
    })
    .map(({ row }) => row)
}

const ORDERED: readonly string[] = ['number', 'date', 'datetime']

/**
 * What the rules give each pair of a rule on a record. A winner whose values the fields do not take, or that has no
 * number, gives `misfit`.
 */
export type Given = { readonly row: PairValues } | 'none' | 'misfit'

/** What a row gives a pair when it wins. */
interface Offer {
  readonly value: JsonValue
  readonly given: Given
}

/** Null: the row leaves the value empty, and is none of those that may win. */
function offerOf({ parts }: FillPair, { data }: RuleRow): Offer | null {
  const value = read(data, parts[0].from)
  if (value === null) return null
  const checked = parts.map(({ field, from }) => checkValue(field, read(data, from), undefined))
  const values = checked.flatMap((one) => ('code' in one ? [] : [one.value]))
  const isWhole = values.length === checked.length && values[0] !== null && values[1] !== null
  return { value, given: isWhole ? { row: values } : 'misfit' }
}

/** Among the offers of the rows that fit, in the order of their keys, the highest; the first of those. */
function winnerOf({ parts: [value] }: FillPair, offers: readonly (Offer | null)[]): Given {
  const isOrdered = ORDERED.includes(value.field.type)
  const best = offers.reduce<Offer | null>((highest, own) => {
    if (own === null || highest === null) return highest ?? own
    return isOrdered && (compare(own.value, highest.value) ?? 0) > 0 ? own : highest
  }, null)
  return best === null ? 'none' : best.given
}

/**
 * What these rows give each pair of the rule on any record. `rows`: of its table, in the order of their keys. They are
 * read once, however many records are asked for.
 */
export function giver(
  { criteria, pairs }: Fill,
  rows: readonly RuleRow[],
): (data: JsonObject) => readonly Given[] {
  const asking = rows.map((row) => ({
    asks: criteria.flatMap((one, i) => {
      const fits = askedBy(one, row.data)
      return fits === null ? [] : [{ i, fits }]
    }),
    offers: pairs.map((pair) => offerOf(pair, row)),
  }))
  return (data) => {
    const values = criteria.map(({ of }) => read(data, of))
    const fitting = asking.filter(({ asks }) =>
      asks.every(({ i, fits }) => fits(values[i] ?? null)),
    )
    return pairs.map((pair, n) =>
      winnerOf(
        pair,
        fitting.map(({ offers }) => offers[n] ?? null),
      ),
    )
  }
}

/** Of the rows of the table those that may have given a pair its value, by the number they write beside it. */
export function rowsByNumber(
  { parts }: FillPair,
  rows: readonly RuleRow[],
): ReadonlyMap<JsonValue, readonly string[]> {
  const { field, from } = parts[1]
  const numbered = rows.flatMap((row): readonly (readonly [JsonValue, string])[] => {
    const checked = checkValue(field, read(row.data, from), undefined)
    return 'code' in checked || checked.value === null ? [] : [[checked.value, row.id]]
  })
  const grouped = Map.groupBy(numbered, ([number]) => number)
  return new Map([...grouped].map(([number, all]) => [number, all.map(([, id]) => id)]))
}

// ------------------------------------------------------------------ whose value it is
/** Null: the value is the default of the field, and only its history can tell who wrote it (fill-history.ts). */
export function ownerOf({ parts: [value] }: FillPair, values: PairValues): Owner | null {
  const [now = null, number = null] = values
  if (number !== null) return 'rule'
  if (now === null) return 'nobody'
  const { preset } = value.field
  return preset !== null && sameValue(now, preset) ? null : 'person'
}

/** The pair as the rules leave it. */
export function filledPair(
  pair: FillPair,
  now: PairValues,
  owner: Owner,
  given: Given,
): PairValues {
  if (!pair.active || owner === 'person' || given === 'misfit') return now
  if (given !== 'none') return given.row
  return owner === 'rule' ? pair.parts.map(({ field }, i) => (i === 0 ? field.preset : null)) : now
}
