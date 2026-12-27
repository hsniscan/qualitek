/**
 * A column somebody asks for (decision 0031 §3): an intent, not a part of the definition. It carries no id: the server
 * makes that, and never from the name, so that what was once written under a name does not come back with it.
 */
import { schemaProblems } from '@qualitek/definition'
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { get, isObject, isString } from '@qualitek/definition/json'
import { refused } from './refusal.ts'
import type { Refused } from './refusal.ts'

interface Wanted {
  /** One name for all languages of the project, without space around it. */
  readonly label: string
  /** The place it stands to the right of (columnPlaces). */
  readonly after: string
}
export type NewColumn =
  | (Wanted & { readonly type: 'text' | 'boolean' })
  | (Wanted & {
      readonly type: 'number'
      /** One of COLUMN_UNITS; left out: none. */
      readonly unit?: string
      readonly decimals?: number
    })
  /** `happened`: the day of something that was done, not of something planned. */
  | (Wanted & { readonly type: 'date'; readonly happened?: true })

export interface AddColumn {
  /** The table it is added to. */
  readonly view: string
  readonly column: NewColumn
}

/** Counted as a JSON Schema counts them: a letter beyond the first plane is one. */
export const MAX_COLUMN_LABEL = 60
export const MAX_DECIMALS = 3
export const COLUMN_UNITS: readonly string[] = ['mm', 'in', 'm', 'kg', '°C', 'bar', '%']

const OWN: Readonly<Record<NewColumn['type'], JsonObject>> = {
  text: {},
  number: {
    unit: { enum: COLUMN_UNITS },
    decimals: { type: 'integer', minimum: 0, maximum: MAX_DECIMALS },
  },
  date: { happened: { const: true } },
  boolean: {},
}
export const COLUMN_TYPES = Object.keys(OWN) as readonly NewColumn['type'][]

const isType = (type: JsonValue | undefined): type is NewColumn['type'] =>
  isString(type) && Object.hasOwn(OWN, type)

const shapeOf = (type: NewColumn['type']): JsonObject => ({
  $id: `https://qualitek.example/schema/new-column.${type}.json`,
  type: 'object',
  properties: { label: { type: 'string' }, type: true, after: { type: 'string' }, ...OWN[type] },
  required: ['label', 'type', 'after'],
  additionalProperties: false,
})

/**
 * A break of the line, or a character that cannot be seen or is drawn as nothing (the fillers of Hangul, the empty cell
 * of Braille): a name of these alone would be an empty heading, and with one two names would look the same.
 */
const UNSEEN = /[\p{C}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]/u

/** Of a name without space around it; the one measure for every name a column is given. */
export function labelProblem(label: string): string | null {
  if (label === '') return 'minLength'
  if (Array.from(label).length > MAX_COLUMN_LABEL) return 'maxLength'
  return UNSEEN.test(label) ? 'pattern' : null
}

const invalid = (at: string, rule: string): Refused =>
  refused({ code: 'validation_failed', problems: [{ at, rule }] })

/** The column in a request body, or which part of it is wrong. Whether its place is there, planAddColumn says. */
export function parseNewColumn(
  input: JsonValue,
): { readonly ok: true; readonly column: NewColumn } | Refused {
  if (!isObject(input)) return invalid('$', 'type')
  const type = get(input, 'type')
  if (!isType(type)) return invalid('type', 'enum')
  const problems = schemaProblems(shapeOf(type), input)
  if (problems.length > 0)
    return refused({
      code: 'validation_failed',
      problems: problems.map(({ loc, keyword }) => ({ at: loc, rule: keyword })),
    })
  const column = input as unknown as NewColumn
  const label = column.label.trim()
  const wrong = labelProblem(label)
  return wrong === null ? { ok: true, column: { ...column, label } } : invalid('label', wrong)
}
