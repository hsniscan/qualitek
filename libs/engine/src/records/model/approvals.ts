/**
 * That somebody has said of a doubtful value that it is right (decision 0034 §4c): `data.$ok`, by the key of the doubt.
 * What stands there is a copy of every value the rule asks, as `data` has it, with the digest of the rule's condition.
 * While the copy is the same as the record of today the mark is not drawn: nothing takes an approval away when a value
 * or the rule changes, and nothing brings it back. Pure. No id begins with `$`. read/doubts.ts asks the same in SQL.
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { get, isObject } from '@qualitek/definition/json'
import type { Condition, Operand } from './condition.ts'
import type { Doubt, DoubtAsked } from './types.ts'
import { sameValue } from './values.ts'

export const OKS = '$ok'
/** Beside the values of a copy: the digest of the condition it was approved under. */
export const WHEN = '$when'

/** Where the value stands in `data`. */
export function placeInData({ field, item }: DoubtAsked): readonly string[] {
  const [head = '', part = ''] = field.path.split('.')
  return item === null ? [head] : [head, item, part]
}

const rawIn = (data: JsonObject, asked: DoubtAsked): JsonValue =>
  placeInData(asked).reduce<JsonValue | undefined>((value, name) => get(value, name), data) ?? null

/** What is approved with a yes: an empty value is written too, as null. */
export const copyOf = (data: JsonObject, { digest, asks }: Doubt): JsonObject => ({
  [WHEN]: digest,
  ...Object.fromEntries(asks.map((asked) => [asked.path, rawIn(data, asked)])),
})

/** The approvals of a record by key, also those that count no more. */
export function oksOf(data: JsonObject): JsonObject {
  const oks = Object.hasOwn(data, OKS) ? data[OKS] : undefined
  return isObject(oks) ? oks : {}
}

export const okAt = (data: JsonObject, key: string): JsonValue | null => {
  const oks = oksOf(data)
  return Object.hasOwn(oks, key) ? (oks[key] ?? null) : null
}

export const isApproved = (data: JsonObject, doubt: Doubt): boolean =>
  sameValue(okAt(data, doubt.key) ?? undefined, copyOf(data, doubt))

/** `data` with this approval, or without it; without the name when none is left. */
export function withOk(data: JsonObject, key: string, copy: JsonValue | null): JsonObject {
  const without = (values: JsonObject, name: string): JsonObject =>
    Object.fromEntries(Object.entries(values).filter(([one]) => one !== name))
  const others = without(oksOf(data), key)
  const oks = copy === null ? others : { ...others, [key]: copy }
  return Object.keys(oks).length === 0 ? without(data, OKS) : { ...data, [OKS]: oks }
}

function spelledOperand(to: Operand): JsonValue {
  switch (to.is) {
    case 'field':
      return ['field', to.path, to.as]
    case 'fixed':
    case 'day':
      return [to.is, to.value]
    default:
      return [to.is]
  }
}

/** Written out here and not as the compiler has it: another shape of its objects must not take the approvals away. */
function spelled(c: Condition): JsonValue {
  if (c.op === 'not') return ['not', spelled(c.of)]
  if (c.op === 'all' || c.op === 'any') return [c.op, ...c.of.map(spelled)]
  return 'to' in c ? [c.op, c.path, c.as, ...c.to.map(spelledOperand)] : [c.op]
}

/** FNV-1a, 64 bits: it tells one condition from another and keeps nothing secret. Stored: it may never change. */
export function digestOf(when: Condition): string {
  let hash = 0xcbf29ce484222325n
  for (const byte of new TextEncoder().encode(JSON.stringify(spelled(when))))
    hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n)
  return hash.toString(16).padStart(16, '0')
}
