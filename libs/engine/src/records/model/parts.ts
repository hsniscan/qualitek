/**
 * The values that stand together: the plain fields of a record, those of one item of a group, the extra fields of a
 * link, the cells of a table row. One rule for all of them (decision 0019 §2).
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { get } from '@qualitek/definition/json'
import type { Condition } from './condition.ts'
import { errorAt, nameTold } from './errors.ts'
import type { Place, Problem } from './errors.ts'
import { givenField, readField } from './place-field.ts'
import { askOf } from './questions.ts'
import type { Question } from './questions.ts'
import type { PartField, PartFields, RecordField } from './types.ts'
import { checkValue } from './values.ts'

/** A required field that ends up without a value; whether it is asked for is decided with the whole record. */
export interface Missing {
  readonly place: Place
  readonly when: Condition | null
  /** Files cannot be sent yet: a warning, not an error. */
  readonly isFile: boolean
  readonly unseen: boolean
}

export const missingField = (
  field: RecordField,
  at: Omit<Place, 'path'>,
  sees: (path: string) => boolean,
): Missing => ({
  place: { path: field.path, ...at },
  when: field.visibleWhen,
  isFile: field.type === 'file',
  unseen: !sees(field.path),
})

export interface Parts {
  readonly problems: readonly Problem[]
  /** What the request says; null empties the field. */
  readonly written: Readonly<Record<string, JsonValue | null>>
  /** Defaults the engine adds; never beside a value of the request. */
  readonly filled: JsonObject
  readonly missing: readonly Missing[]
  readonly questions: readonly Question[]
}

export interface PartsPlace {
  readonly fields: PartFields
  /** Before the name of a part: 'group.', 'link.', 'table.', or nothing. */
  readonly prefix: string
  readonly at: Omit<Place, 'path'>
  readonly sees: (path: string) => boolean
  /** An upload writes: also what is gathered from other records, where it may be uploaded (decision 0034 §5). */
  readonly loads: boolean
  /** Numbers the program gives otherwise and this new record brings with it; left out: none (WriteRequest.gives). */
  readonly gives?: ReadonlySet<string> | undefined
}

type One =
  | { readonly problem: Problem }
  | { readonly value: JsonValue | null; readonly question: Question | null }

/** First whether there is such a field for this person, then whether anybody writes it, then its value. */
function readOne(
  { fields, prefix, at, sees, loads, gives }: PartsPlace,
  [name, raw]: readonly [string, unknown],
  standing: JsonObject,
): One {
  const own: PartField | undefined = fields.get(name)
  const given = gives?.has(name) === true ? givenField(own) : null
  const field = given ?? (loads && own !== undefined ? readField(own) : own)
  const place = { path: field?.path ?? `${prefix}${nameTold(name)}`, ...at }
  if (field === undefined || !sees(field.path)) return { problem: errorAt(place, 'unknown_field') }
  if (field.type === 'closed') return { problem: errorAt(place, field.code) }
  if (field.byRule === true) return { problem: errorAt(place, 'field_read_only') }
  const before = get(standing, name)
  const checked = checkValue(field, raw, before)
  if ('code' in checked) return { problem: errorAt(place, checked.code) }
  return { value: checked.value, question: askOf(field, checked.value, before, place) }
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
  const { fields, at, sees, gives } = place
  const read = Object.entries(raw).map((e) => [e[0], readOne(place, e, standing)] as const)
  const good = read.flatMap(([name, one]) => ('problem' in one ? [] : [[name, one] as const]))
  const written = Object.fromEntries(good.map(([name, { value }]) => [name, value]))
  // a name the person does not see counts as not named: what follows must not tell that it is one
  const isNamed = (name: string, { path }: PartField): boolean =>
    Object.hasOwn(raw, name) && sees(path)
  const filled = Object.fromEntries(
    [...fields].flatMap(([name, field]) =>
      now !== null || field.type === 'closed' || field.preset === null || isNamed(name, field)
        ? []
        : [[name, field.preset] as const],
    ),
  )
  const isMissing = (name: string, field: PartField): boolean =>
    isNamed(name, field)
      ? Object.hasOwn(written, name) && written[name] === null
      : now === null && !Object.hasOwn(filled, name)
  const isNeeded = (name: string, field: PartField): boolean =>
    field.type === 'closed' ? gives?.has(name) === true : field.required
  return {
    problems: read.flatMap(([, one]) => ('problem' in one ? [one.problem] : [])),
    written,
    filled,
    missing: [...fields].flatMap(([name, field]) =>
      isNeeded(name, field) && isMissing(name, field) ? [missingField(field, at, sees)] : [],
    ),
    questions: good.flatMap(([, { question }]) => (question === null ? [] : [question])),
  }
}
