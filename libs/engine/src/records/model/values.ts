/**
 * One value of a request in the form it is stored in, or what is wrong with it (decision 0019 §2). Whether a person, a
 * party or a file exists is not known here: asks.ts.
 */
import type { JsonValue } from '@qualitek/definition'
import { jsonEqual } from '@qualitek/definition'
import { isObject } from '@qualitek/definition/json'
import type { FieldCode } from './errors.ts'
import { rowId } from './ids.ts'
import { numberProblem, oneZero } from './numbers.ts'
import { checkText, isBlank } from './text.ts'
import { checkDay, checkMoment } from './times.ts'
import type { ChoiceField, RangeField, ValueField } from './types.ts'

/** `value` null: the field is emptied. */
export type CheckedValue = { readonly value: JsonValue | null } | { readonly code: FieldCode }

const no = (code: FieldCode): CheckedValue => ({ code })
const WRONG = no('wrong_type')
const EMPTY: CheckedValue = { value: null }

/** The one thing "no value" is, however it is written. False and zero are values. */
export function isEmpty(raw: unknown): boolean {
  if (raw === null || raw === undefined) return true
  if (typeof raw === 'string') return isBlank(raw)
  if (Array.isArray(raw)) return raw.length === 0
  return typeof raw === 'object' && Object.keys(raw).length === 0
}

function checkOptions(field: ChoiceField, raw: unknown, now: JsonValue | undefined): CheckedValue {
  const chosen: readonly unknown[] = field.many && Array.isArray(raw) ? raw : [raw]
  if (field.many !== Array.isArray(raw)) return WRONG
  const kept: readonly JsonValue[] = Array.isArray(now) ? now : [now ?? null]
  const taken = new Set<string>()
  for (const id of chosen) {
    if (typeof id !== 'string') return WRONG
    if (taken.has(id)) return no('duplicate')
    const active = field.options.get(id)
    if (active === undefined) return no('unknown_option')
    // one that can no longer be chosen stays where it already is
    if (!active && !kept.includes(id)) return no('inactive_option')
    taken.add(id)
  }
  const [only = null] = taken
  return { value: field.many ? [...taken] : only }
}

const RANGE_KEYS = ['from', 'to']

function checkRange({ decimals }: RangeField, raw: unknown): CheckedValue {
  if (!isObject(raw) || Object.keys(raw).some((key) => !RANGE_KEYS.includes(key))) return WRONG
  const { from, to } = raw
  if (typeof from !== 'number' || typeof to !== 'number') return WRONG
  const rules = { min: null, max: null, decimals }
  const problem = numberProblem(from, rules) ?? numberProblem(to, rules)
  if (problem !== null) return no(problem)
  return from > to ? no('too_small') : { value: { from: oneZero(from), to: oneZero(to) } }
}

function checkTime(type: 'date' | 'datetime', raw: unknown): CheckedValue {
  if (typeof raw !== 'string') return WRONG
  const value = type === 'date' ? checkDay(raw) : checkMoment(raw)
  return value === null ? no('invalid_date') : { value }
}

function checkId(raw: unknown): CheckedValue {
  const value = rowId(raw)
  return value === null ? WRONG : { value }
}

/** `now`: the value the record has, as it is stored; undefined when it has none. */
export function checkValue(
  field: ValueField,
  raw: unknown,
  now: JsonValue | undefined,
): CheckedValue {
  if (isEmpty(raw)) return EMPTY
  switch (field.type) {
    case 'text':
    case 'long_text': {
      if (typeof raw !== 'string') return WRONG
      const checked = checkText(raw, field)
      return 'code' in checked ? checked : { value: checked.text }
    }
    case 'number': {
      if (typeof raw !== 'number') return WRONG
      const problem = numberProblem(raw, field)
      return problem === null ? { value: oneZero(raw) } : no(problem)
    }
    case 'date':
    case 'datetime':
      return checkTime(field.type, raw)
    case 'boolean':
      return typeof raw === 'boolean' ? { value: raw } : WRONG
    case 'choice':
      return checkOptions(field, raw, now)
    case 'party':
    case 'user':
      return checkId(raw)
    case 'range':
      return checkRange(field, raw)
    case 'file':
      // files come with their own part (5-7)
      return no('not_supported')
  }
}

/** Whether a stored value is this one; both null and undefined are "none". */
export const sameValue = (a: JsonValue | undefined, b: JsonValue | undefined): boolean =>
  jsonEqual(a ?? null, b ?? null)
