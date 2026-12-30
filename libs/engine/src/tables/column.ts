/**
 * A column somebody asks for (decision 0031 §3): an intent, not a part of the definition. It carries no id: the server
 * makes that, and never from the name, so that what was once written under a name does not come back with it.
 */
import { schemaProblems } from '@qualitek/definition'
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { get, has, isObject, isString } from '@qualitek/definition/json'
import { looks } from './names.ts'
import { invalid, refused } from './refusal.ts'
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
  /** `list`: one of choiceLists. */
  | (Wanted & { readonly type: 'choice'; readonly list: string; readonly options?: undefined })
  /** `options`: the names of its own options, in their order. */
  | (Wanted & {
      readonly type: 'choice'
      readonly options: readonly string[]
      readonly list?: undefined
    })
  /** A person of the project, or a party: neither says anything of whose the record is. */
  | (Wanted & { readonly type: 'user' | 'party' })

type Placeless<C> = C extends unknown ? Omit<C, 'after'> : never
/** Of a field of a group: it goes behind the others, wherever the group stands (group-field.ts). */
export type WithoutPlace = Placeless<NewColumn>

export interface AddColumn {
  /** The table it is added to. */
  readonly view: string
  readonly column: NewColumn
  /** The roles outside the house that get it too; every other of them does not see it. */
  readonly open?: readonly OpenColumn[]
}

/** What a role outside the house gets of a column that is added; `write` is seeing it as well. */
export type ColumnRight = 'see' | 'write'
export interface OpenColumn {
  readonly role: string
  readonly may: ColumnRight
}

/** Counted as a JSON Schema counts them: a letter beyond the first plane is one. */
export const MAX_COLUMN_LABEL = 60
export const MAX_DECIMALS = 3
/** Of a list that is written for one column. */
export const MIN_OPTIONS = 2
export const MAX_OPTIONS = 30
export const COLUMN_UNITS: readonly string[] = ['mm', 'in', 'm', 'kg', '°C', 'bar', '%']

const OWN: Readonly<Record<NewColumn['type'], JsonObject>> = {
  text: {},
  number: {
    unit: { enum: COLUMN_UNITS },
    decimals: { type: 'integer', minimum: 0, maximum: MAX_DECIMALS },
  },
  date: { happened: { const: true } },
  boolean: {},
  choice: {
    list: { type: 'string' },
    options: {
      ...{ type: 'array', items: { type: 'string' } },
      ...{ minItems: MIN_OPTIONS, maxItems: MAX_OPTIONS },
    },
  },
  user: {},
  party: {},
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

/** The options without space around them, or everything that is wrong with them. */
function parseOptions(
  given: readonly string[],
): { readonly ok: true; readonly options: readonly string[] } | Refused {
  const options = given.map((name) => name.trim())
  const seen = options.map(looks)
  const problems = options.flatMap((name, i) => {
    const isTwice = seen.indexOf(seen[i] ?? '') < i
    const rule = labelProblem(name) ?? (isTwice ? 'uniqueItems' : null)
    return rule === null ? [] : [{ at: `options/${String(i)}`, rule }]
  })
  return problems.length > 0
    ? refused({ code: 'validation_failed', problems })
    : { ok: true, options }
}

/** The column in a request body, or which part of it is wrong. Whether its place and its list are there, planAddColumn says. */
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
  if (wrong !== null) return invalid('label', wrong)
  if (column.type !== 'choice') return { ok: true, column: { ...column, label } }
  if ((column.list === undefined) === (column.options === undefined)) return invalid('$', 'oneOf')
  if (column.options === undefined) return { ok: true, column: { ...column, label } }
  const own = parseOptions(column.options)
  return own.ok ? { ok: true, column: { ...column, label, options: own.options } } : own
}

/** The same of a field that is added to a group, which has no place to say. */
export function parseGroupField(
  input: JsonValue,
): { readonly ok: true; readonly column: WithoutPlace } | Refused {
  if (has(input, 'after')) return invalid('$', 'additionalProperties')
  const parsed = parseNewColumn(isObject(input) ? { ...input, after: '' } : input)
  if (!parsed.ok) return parsed
  const own = Object.entries(parsed.column).filter(([key]) => key !== 'after')
  return { ok: true, column: Object.fromEntries(own) as unknown as WithoutPlace }
}
