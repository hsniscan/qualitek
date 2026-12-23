/**
 * The values that stand together: the plain fields of a record, those of one item of a group, the extra fields of a
 * link, the cells of a table row. One rule for all of them (decision 0019 §2).
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { get } from '@qualitek/definition/json'
import { askOf } from './asks.ts'
import type { Ask } from './asks.ts'
import { errorAt, nameTold } from './errors.ts'
import type { FieldError, Place } from './errors.ts'
import type { PartField, PartFields, ValueField } from './types.ts'
import { checkValue } from './values.ts'

/** A required field that ends up without a value; whether it is asked for is decided with the whole record. */
export interface Missing {
  readonly place: Place
  readonly field: ValueField
}

export interface Parts {
  readonly errors: readonly FieldError[]
  /** What the request says; null empties the field. */
  readonly written: Readonly<Record<string, JsonValue | null>>
  /** Defaults the engine adds; never beside a value of the request. */
  readonly filled: JsonObject
  readonly missing: readonly Missing[]
  readonly asks: readonly Ask[]
}

export interface PartsPlace {
  readonly fields: PartFields
  /** Before the name of a part: 'group.', 'link.', 'table.', or nothing. */
  readonly prefix: string
  readonly at: Omit<Place, 'path'>
  readonly sees: (path: string) => boolean
}

type One =
  { readonly error: FieldError } | { readonly value: JsonValue | null; readonly ask: Ask | null }

/** First whether there is such a field for this person, then whether anybody writes it, then its value. */
function readOne(
  { fields, prefix, at, sees }: PartsPlace,
  [name, raw]: readonly [string, unknown],
  standing: JsonObject,
): One {
  const field: PartField | undefined = fields.get(name)
  const place = { path: field?.path ?? `${prefix}${nameTold(name)}`, ...at }
  if (field === undefined || !sees(field.path)) return { error: errorAt(place, 'unknown_field') }
  if (field.type === 'closed') return { error: errorAt(place, field.code) }
  const before = get(standing, name)
  const checked = checkValue(field, raw, before)
  if ('code' in checked) return { error: errorAt(place, checked.code) }
  return { value: checked.value, ask: askOf(field, checked.value, before, place) }
}

/** The fields of a new row that the request leaves out get their default. */
function presets(fields: PartFields, raw: Readonly<Record<string, unknown>>): JsonObject {
  const filled = [...fields].flatMap(([name, field]) => {
    if (field.type === 'closed' || field.preset === null || Object.hasOwn(raw, name)) return []
    return [[name, field.preset] as const]
  })
  return Object.fromEntries(filled)
}

/**
 * `now`: the values as they stand; null: there is no such row yet, so defaults are added and every required field must
 * have a value. Of a row that is there only a field the request empties can be missing. `standing`: the values that may
 * stay although they could not be chosen any more.
 */
export function readParts(
  place: PartsPlace,
  raw: Readonly<Record<string, unknown>>,
  now: JsonObject | null,
  standing: JsonObject = now ?? {},
): Parts {
  const read = Object.entries(raw).map(
    (entry) => [entry[0], readOne(place, entry, standing)] as const,
  )
  const good = read.flatMap(([name, one]) => ('error' in one ? [] : [[name, one] as const]))
  const written = Object.fromEntries(good.map(([name, { value }]) => [name, value]))
  const filled = now === null ? presets(place.fields, raw) : {}
  const isMissing = (name: string): boolean =>
    Object.hasOwn(raw, name)
      ? Object.hasOwn(written, name) && written[name] === null
      : now === null && !Object.hasOwn(filled, name)
  return {
    errors: read.flatMap(([, one]) => ('error' in one ? [one.error] : [])),
    written,
    filled,
    missing: [...place.fields].flatMap(([name, field]) =>
      field.type !== 'closed' && field.required && isMissing(name)
        ? [{ place: { path: field.path, ...place.at }, field }]
        : [],
    ),
    asks: good.flatMap(([, { ask }]) => (ask === null ? [] : [ask])),
  }
}
