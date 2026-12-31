/**
 * A condition decided in memory, from the values of one record (decision 0019 §1).
 *
 * | condition      | record has no value | record has several (many options, many links) |
 * | -------------- | ------------------- | --------------------------------------------- |
 * | is null        | true                | false                                         |
 * | is x, in [x]   | false; `in [null]` true | one of them is x                          |
 * | is_not x       | true                | none of them is x                             |
 * | gt, gte, lt, lte, contains | false   | one of them                                   |
 *
 * A comparison with an empty value (a setting or a field without one) is `is null` for is, is_not and in, and false for
 * the rest; nothing is `in` a list, or a setting that is one, with nothing in it. A value this record alone does not tell is unknown, and so is every condition whose answer hangs on it.
 *
 * What a value is, its field says and not how it looks: a text that reads like a moment is a text. A stored value of
 * another type, left from an older definition, counts as none.
 */
import type { JsonValue } from '@qualitek/definition'
import { isArray } from '@qualitek/definition/json'
import type { Clock } from './clock.ts'
import type { Condition, FieldOp, Operand } from './condition.ts'
import { foldKey } from './fold.ts'
import { withoutJoiners } from './text.ts'
import { checkDay, checkMoment } from './times.ts'
import type { ReadAs } from './types.ts'

export const UNKNOWN = Symbol('unknown')
/** The value of a path as it is stored: undefined or null when there is none, an array when there are several. */
export type ReadValue = (path: string) => JsonValue | undefined | typeof UNKNOWN

export interface Surroundings {
  readonly read: ReadValue
  /** Says which day it is and on which day a moment falls: there is no zone to fall back on. */
  readonly clock: Clock
}

const isScalar = (value: JsonValue): boolean => typeof value !== 'object'

/** Whether a stored value is one of its field. */
function isOf(as: ReadAs, value: JsonValue): boolean {
  switch (as) {
    case null:
      return true
    case 'any':
      return isScalar(value)
    case 'number':
    case 'boolean':
      return typeof value === as
    case 'date':
      return typeof value === 'string' && checkDay(value) !== null
    case 'datetime':
      return typeof value === 'string' && checkMoment(value) === value
    default:
      return typeof value === 'string'
  }
}

type Several = readonly JsonValue[] | typeof UNKNOWN

function severalOf(value: JsonValue | undefined | typeof UNKNOWN, as: ReadAs): Several {
  if (value === UNKNOWN) return UNKNOWN
  if (value === undefined || value === null) return []
  return (isArray(value) ? value : [value]).filter((one) => isOf(as, one))
}

/** What a value is compared with; `day`: it is a day, `moment`: it is a moment. */
interface Compared {
  readonly value: JsonValue
  readonly is: 'day' | 'moment' | 'other'
}

const kindOf = (as: ReadAs): Compared['is'] =>
  as === 'date' ? 'day' : as === 'datetime' ? 'moment' : 'other'

function comparedWith(to: Operand, { read, clock }: Surroundings): readonly Compared[] | null {
  switch (to.is) {
    case 'unknown':
      return null
    case 'today':
      return [{ value: clock.today, is: 'day' }]
    case 'day':
      return [{ value: to.value, is: 'day' }]
    case 'fixed':
      return to.value === null ? [] : [{ value: to.value, is: 'other' }]
    case 'field': {
      const values = severalOf(read(to.path), to.as)
      return values === UNKNOWN ? null : values.map((value) => ({ value, is: kindOf(to.as) }))
    }
  }
}

type Pair = readonly [JsonValue, JsonValue]

/**
 * A value and what it is compared with in one form. Beside a day a moment counts as the day it falls on in the project:
 * "until the 23rd" has the whole of the 23rd in it.
 */
function pairOf(value: JsonValue, to: Compared, as: ReadAs, clock: Clock): Pair {
  const dayOf = (moment: JsonValue): JsonValue =>
    typeof moment === 'string' ? clock.dayOf(new Date(moment)) : moment
  if (as === 'datetime' && to.is === 'day') return [dayOf(value), to.value]
  return as === 'date' && to.is === 'moment' ? [value, dayOf(to.value)] : [value, to.value]
}

/** By the numbers of the characters, as `collate "C"` puts texts in order; not by the halves of a pair. */
function textOrder(a: string, b: string): number {
  const [x, y] = [Array.from(a), Array.from(b)]
  const at = x.findIndex((c, i) => c !== y[i])
  if (at < 0) return x.length - y.length
  return (x[at]?.codePointAt(0) ?? 0) - (y[at]?.codePointAt(0) ?? -1)
}

/** Null: they have no order between them. */
function order([a, b]: Pair): number | null {
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return typeof a === 'string' && typeof b === 'string' ? textOrder(a, b) : null
}

const lookedUp = (text: string): string => foldKey(withoutJoiners(text))

/**
 * Of a text a part, as keys are compared and as if the joiners of an emoji were not there; of the rest the whole. Of
 * several values of no known type each is one that was chosen; of several texts, those of linked records, each a text.
 */
function contains([value, part]: Pair, as: ReadAs, isMany: boolean): boolean {
  const isText = as === 'text' || (as === 'any' && !isMany)
  if (!isText || typeof value !== 'string' || typeof part !== 'string') return value === part
  const asked = lookedUp(part)
  // to look for nothing finds nothing
  return asked !== '' && lookedUp(value).includes(asked)
}

const ORDERED: Readonly<Partial<Record<FieldOp, (o: number) => boolean>>> = {
  gt: (o) => o > 0,
  gte: (o) => o >= 0,
  lt: (o) => o < 0,
  lte: (o) => o <= 0,
}

function decideField(
  { op, as, path, to }: Extract<Condition, { path: string }>,
  around: Surroundings,
): boolean | null {
  const stored = around.read(path)
  const values = severalOf(stored, as)
  const asked = to.map((x) => comparedWith(x, around))
  if (values === UNKNOWN || asked.includes(null)) return null
  const known = asked as readonly (readonly Compared[])[]
  const some = (test: (pair: Pair) => boolean): boolean =>
    values.some((v) => known.flat().some((x) => test(pairOf(v, x, as, around.clock))))
  if (op === 'is' || op === 'in' || op === 'is_not') {
    const asksEmpty = known.some((x) => x.length === 0)
    const found = (asksEmpty && values.length === 0) || some(([a, b]) => a === b)
    return op === 'is_not' ? !found : found
  }
  if (op === 'contains') return some((pair) => contains(pair, as, isArray(stored)))
  return some((pair) => {
    const o = order(pair)
    return o !== null && ORDERED[op]?.(o) === true
  })
}

/** Null: it cannot be told. */
export function evaluate(c: Condition, around: Surroundings): boolean | null {
  switch (c.op) {
    case 'unknown':
    case 'has_text':
    case 'has_doubt':
      return null
    case 'not': {
      const inner = evaluate(c.of, around)
      return inner === null ? null : !inner
    }
    case 'all':
    case 'any': {
      const decides = c.op === 'any'
      const answers = c.of.map((sub) => evaluate(sub, around))
      if (answers.includes(decides)) return decides
      return answers.includes(null) ? null : !decides
    }
    default:
      return decideField(c, around)
  }
}
