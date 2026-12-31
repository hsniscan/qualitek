/**
 * The conditions of a definition, read once per version (decision 0019 §1, §2): references to settings are replaced by
 * their value, what cannot be decided from one record alone becomes 'unknown', and each question carries the type of the
 * field it asks. evaluate.ts decides one in memory; the lists turn the same form into SQL (5-3b), and both must give the
 * same answer.
 */
import { GROUP_ITEM } from '@qualitek/definition'
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { arr, get, has, isArray, isObject } from '@qualitek/definition/json'
import { checkDay, checkMoment } from './times.ts'
import type { ReadAs } from './types.ts'

export const FIELD_OPS = ['is', 'is_not', 'in', 'gt', 'gte', 'lt', 'lte', 'contains'] as const
export type FieldOp = (typeof FIELD_OPS)[number]

/** What a value is compared with. */
export type Operand =
  /** Null: "no value". Never a list: each value of one stands on its own (operandsOf). */
  | { readonly is: 'fixed'; readonly value: JsonValue }
  /** A day beside a moment: the moment counts as the day it falls on in the project. */
  | { readonly is: 'day'; readonly value: string }
  | { readonly is: 'today' }
  /** A field of the same record. */
  | { readonly is: 'field'; readonly path: string; readonly as: ReadAs }
  | { readonly is: 'unknown' }

export type Condition =
  | { readonly op: 'all' | 'any'; readonly of: readonly Condition[] }
  | { readonly op: 'not'; readonly of: Condition }
  /** `path` as in a view: 'iso.revision', 'k1.result'; the item at hand of a group is GROUP_ITEM. */
  | {
      readonly op: FieldOp
      readonly path: string
      readonly as: ReadAs
      readonly to: readonly Operand[]
    }
  /** A text that does not fit stands in one of these fields (decision 0034 §4a); only the filter of a person asks it. */
  | { readonly op: 'has_text'; readonly paths: readonly string[] }
  /** Something in one of these fields is doubtful (doubts.ts); null: in any. Only the filter of a person asks it. */
  | { readonly op: 'has_doubt'; readonly paths: readonly string[] | null }
  | { readonly op: 'unknown' }

const UNKNOWN = { op: 'unknown' } as const
/** Other records than the one at hand; only a rule or a rollup has them. */
const ELSEWHERE = /^(?:source|item|lookup|link)(?:\.|$)/u
const SETTING = 'settings.'
const THIS = 'this'

export interface ConditionPlace {
  /** The settings of the project: id -> { value }. */
  readonly settings: JsonObject
  /** The fields of the group the condition stands in: a bare name means the same item. */
  readonly siblings: ReadonlySet<string>
  /** The type of the field at the end of a path. */
  readonly asOf: (path: string) => ReadAs
}

/** A literal in the form values of the field are stored in. */
function fixed(value: JsonValue, as: ReadAs): Operand {
  if (as !== 'datetime' || typeof value !== 'string') return { is: 'fixed', value }
  if (checkDay(value) !== null) return { is: 'day', value }
  // a moment that does not say its zone is another one on every server
  const moment = checkMoment(value)
  return moment === null ? { is: 'unknown' } : { is: 'fixed', value: moment }
}

function operand(value: JsonValue, as: ReadAs, { settings, asOf }: ConditionPlace): Operand {
  if (typeof value !== 'string') return fixed(value, as)
  if (value.startsWith(SETTING)) {
    const setting = get(get(settings, value.slice(SETTING.length)), 'value')
    return setting === undefined ? { is: 'unknown' } : fixed(setting, as)
  }
  if (value === 'today') return { is: 'today' }
  if (value.startsWith(`${THIS}.`)) {
    const path = value.slice(THIS.length + 1)
    return { is: 'field', path, as: asOf(path) }
  }
  if (value === THIS || value === GROUP_ITEM || ELSEWHERE.test(value)) return { is: 'unknown' }
  return fixed(value, as)
}

/**
 * A setting that is a list stands for each of its values. Nobody is `in` one with nothing in it: whoever empties the
 * list means none, and not the records without a value. Compared with as a whole it has no value.
 */
function operandsOf(
  value: JsonValue,
  as: ReadAs,
  place: ConditionPlace,
  op: FieldOp,
): readonly Operand[] {
  const one = operand(value, as, place)
  if (one.is !== 'fixed' || !isArray(one.value)) return [one]
  if (one.value.length === 0) return op === 'in' ? [] : [{ is: 'fixed', value: null }]
  return one.value.map((each) => fixed(each, as))
}

function fieldCondition(c: JsonObject, place: ConditionPlace): Condition {
  const ops = FIELD_OPS.filter((op) => has(c, op))
  const [op] = ops
  const field = get(c, 'field')
  if (op === undefined || ops.length > 1 || typeof field !== 'string' || has(c, 'each'))
    return UNKNOWN
  const path = place.siblings.has(field) ? `${GROUP_ITEM}.${field}` : field
  const as = place.asOf(path)
  const value = get(c, op) ?? null
  // a list of values, or the setting that is one
  const values = op === 'in' && Array.isArray(value) ? arr(value) : [value]
  return { op, path, as, to: values.flatMap((x) => operandsOf(x, as, place, op)) }
}

/** The condition of a definition that has passed the validator; what this engine cannot decide is 'unknown'. */
export function compileCondition(c: JsonValue, place: ConditionPlace): Condition {
  if (!isObject(c)) return UNKNOWN
  for (const op of ['all', 'any'] as const) {
    if (has(c, op)) return { op, of: arr(get(c, op)).map((sub) => compileCondition(sub, place)) }
  }
  if (has(c, 'not')) return { op: 'not', of: compileCondition(get(c, 'not') ?? null, place) }
  return fieldCondition(c, place)
}

/** The paths a condition asks, of this record and of those linked to it. */
export function pathsRead(when: Condition): readonly string[] {
  switch (when.op) {
    case 'unknown':
    case 'has_text':
    case 'has_doubt':
      return []
    case 'not':
      return pathsRead(when.of)
    case 'all':
    case 'any':
      return when.of.flatMap(pathsRead)
    default:
      return [when.path, ...when.to.flatMap((to) => (to.is === 'field' ? [to.path] : []))]
  }
}

/**
 * Whether a list can filter by it (condition-sql.ts). It has no SQL yet for a question over other records or the fields
 * of the same one, and nobody knows which moment is meant by one without a zone. The validator refuses such a filter of
 * a view (list-conditions.ts there); a project keeps the definition it was installed with.
 */
export function isListable(c: Condition): boolean {
  switch (c.op) {
    case 'unknown':
      return false
    case 'has_text':
    case 'has_doubt':
      return true
    case 'not':
      return isListable(c.of)
    case 'all':
    case 'any':
      return c.of.every(isListable)
    default:
      return c.to.every(({ is }) => is !== 'unknown' && is !== 'field')
  }
}
