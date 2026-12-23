/**
 * The conditions of a definition, read once per version (decision 0019 §1, §2): references to settings are replaced by
 * their value, what cannot be decided from one record alone becomes 'unknown'. evaluate.ts decides one in memory; the
 * lists turn the same form into SQL (5-3b), and both must give the same answer.
 */
import { GROUP_ITEM } from '@qualitek/definition'
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { arr, get, has, isObject } from '@qualitek/definition/json'

export const FIELD_OPS = ['is', 'is_not', 'in', 'gt', 'gte', 'lt', 'lte', 'contains'] as const
export type FieldOp = (typeof FIELD_OPS)[number]

/** What a value is compared with. */
export type Operand =
  /** Null: "no value"; an array only where a setting is a list. */
  | { readonly is: 'fixed'; readonly value: JsonValue }
  | { readonly is: 'today' }
  /** A field of the same record. */
  | { readonly is: 'field'; readonly path: string }
  | { readonly is: 'unknown' }

export type Condition =
  | { readonly op: 'all' | 'any'; readonly of: readonly Condition[] }
  | { readonly op: 'not'; readonly of: Condition }
  /** `path` as in a view: 'iso.revision', 'k1.result'; the item at hand of a group is GROUP_ITEM. */
  | { readonly op: FieldOp; readonly path: string; readonly to: readonly Operand[] }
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
}

function operand(value: JsonValue, { settings }: ConditionPlace): Operand {
  if (typeof value !== 'string') return { is: 'fixed', value }
  if (value.startsWith(SETTING)) {
    const setting = get(get(settings, value.slice(SETTING.length)), 'value')
    return setting === undefined ? { is: 'unknown' } : { is: 'fixed', value: setting }
  }
  if (value === 'today') return { is: 'today' }
  if (value.startsWith(`${THIS}.`)) return { is: 'field', path: value.slice(THIS.length + 1) }
  if (value === THIS || value === GROUP_ITEM || ELSEWHERE.test(value)) return { is: 'unknown' }
  return { is: 'fixed', value }
}

function fieldCondition(c: JsonObject, place: ConditionPlace): Condition {
  const ops = FIELD_OPS.filter((op) => has(c, op))
  const [op] = ops
  const field = get(c, 'field')
  if (op === undefined || ops.length > 1 || typeof field !== 'string' || has(c, 'each'))
    return UNKNOWN
  const path = place.siblings.has(field) ? `${GROUP_ITEM}.${field}` : field
  const value = get(c, op) ?? null
  // a list of values, or the setting that is one
  const values = op === 'in' && Array.isArray(value) ? arr(value) : [value]
  return { op, path, to: values.map((x) => operand(x, place)) }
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
