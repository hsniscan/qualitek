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
 * the rest. A value this record alone does not tell is unknown, and so is every condition whose answer hangs on it.
 */
import type { JsonValue } from '@qualitek/definition'
import { isArray } from '@qualitek/definition/json'
import type { Condition, FieldOp, Operand } from './condition.ts'
import type { Clock } from './clock.ts'
import { foldKey } from './fold.ts'
import { withoutJoiners } from './text.ts'

export const UNKNOWN = Symbol('unknown')
/** The value of a path as it is stored: undefined or null when there is none, an array when there are several. */
export type ReadValue = (path: string) => JsonValue | undefined | typeof UNKNOWN

export interface Surroundings {
  readonly read: ReadValue
  /** Says which day it is and on which day a moment falls: there is no zone to fall back on. */
  readonly clock: Clock
}

type Several = readonly JsonValue[] | typeof UNKNOWN

function severalOf(value: JsonValue | undefined | typeof UNKNOWN): Several {
  if (value === UNKNOWN) return UNKNOWN
  if (value === undefined || value === null) return []
  return isArray(value) ? value : [value]
}

function operandValues(to: Operand, { read, clock }: Surroundings): Several {
  if (to.is === 'fixed') return severalOf(to.value)
  if (to.is === 'today') return [clock.today]
  return to.is === 'field' ? severalOf(read(to.path)) : UNKNOWN
}

const DAY = /^\d{4}-\d{2}-\d{2}$/u
const MOMENT = /^\d{4}-\d{2}-\d{2}T/u

/** Null for a text that only looks like a moment. */
function momentOf(text: string): Date | null {
  const moment = MOMENT.test(text) ? new Date(text) : null
  return moment === null || Number.isNaN(moment.getTime()) ? null : moment
}

/**
 * Two values in one form. Beside a day a moment counts as the day it falls on in the project: "until the 23rd" has the
 * whole of the 23rd in it.
 */
function comparable(a: JsonValue, b: JsonValue, clock: Clock): readonly [JsonValue, JsonValue] {
  if (typeof a !== 'string' || typeof b !== 'string') return [a, b]
  const [x, y] = [momentOf(a), momentOf(b)]
  if (x !== null && y !== null) return [x.getTime(), y.getTime()]
  if (x !== null && DAY.test(b)) return [clock.dayOf(x), b]
  return y !== null && DAY.test(a) ? [a, clock.dayOf(y)] : [a, b]
}

/** Null: they have no order between them. */
function order(a: JsonValue, b: JsonValue, clock: Clock): number | null {
  const [x, y] = comparable(a, b, clock)
  if (typeof x === 'number' && typeof y === 'number') return x - y
  if (typeof x !== 'string' || typeof y !== 'string') return null
  return x === y ? 0 : x < y ? -1 : 1
}

const equal = (a: JsonValue, b: JsonValue, clock: Clock): boolean => {
  const [x, y] = comparable(a, b, clock)
  return x === y
}

const lookedUp = (text: string): string => foldKey(withoutJoiners(text))

/** Of a text: as keys are compared, and as if the joiners of an emoji were not there. */
const contains = (value: JsonValue, part: JsonValue): boolean =>
  typeof value === 'string' && typeof part === 'string' && lookedUp(value).includes(lookedUp(part))

const ORDERED: Readonly<Partial<Record<FieldOp, (o: number) => boolean>>> = {
  gt: (o) => o > 0,
  gte: (o) => o >= 0,
  lt: (o) => o < 0,
  lte: (o) => o <= 0,
}

function decideField(
  op: FieldOp,
  value: JsonValue | undefined,
  to: readonly JsonValue[],
  { asksEmpty, clock }: { readonly asksEmpty: boolean; readonly clock: Clock },
): boolean {
  const values = severalOf(value) as readonly JsonValue[]
  if (op === 'is' || op === 'in' || op === 'is_not') {
    const found =
      (asksEmpty && values.length === 0) || values.some((v) => to.some((x) => equal(v, x, clock)))
    return op === 'is_not' ? !found : found
  }
  // an option is asked for as a whole, a text by a part of it
  if (op === 'contains')
    return values.some((v) => to.some((x) => (isArray(value) ? v === x : contains(v, x))))
  return values.some((v) =>
    to.some((x) => {
      const o = order(v, x, clock)
      return o !== null && ORDERED[op]?.(o) === true
    }),
  )
}

/** Null: it cannot be told. */
export function evaluate(c: Condition, around: Surroundings): boolean | null {
  switch (c.op) {
    case 'unknown':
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
    default: {
      const value = around.read(c.path)
      const to = c.to.map((x) => operandValues(x, around))
      if (value === UNKNOWN || to.includes(UNKNOWN)) return null
      const known = to as readonly (readonly JsonValue[])[]
      const asksEmpty = known.some((x) => x.length === 0)
      return decideField(c.op, value, known.flat(), { asksEmpty, clock: around.clock })
    }
  }
}
