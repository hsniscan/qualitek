/** The key of each record type, and in which order keys are worked out (decision 0019 §3). */
import { frozenMap } from './frozen.ts'
import type { KeyPart, KeyUse, RecordField, RecordProblem } from './types.ts'

export interface TypeWithKey {
  readonly id: string
  readonly keyFields: readonly string[]
  readonly fields: ReadonlyMap<string, RecordField>
}

export interface CompiledKeys {
  readonly parts: ReadonlyMap<string, readonly KeyPart[]>
  readonly order: readonly string[]
  readonly uses: ReadonlyMap<string, readonly KeyUse[]>
  readonly problems: readonly RecordProblem[]
}

type Types = ReadonlyMap<string, TypeWithKey>

/** Null: a value of this field cannot name a record. */
function partAs(field: RecordField | undefined): KeyPart['as'] | null {
  switch (field?.type) {
    case 'text':
    case 'date':
    case 'number':
      return 'value'
    case 'party':
      return 'party'
    case 'choice':
      return field.many ? null : 'value'
    case 'link':
      return field.many ? null : 'link'
    case 'closed':
      return field.numbered === null ? null : 'value'
    default:
      return null
  }
}

const targetOf = ({ fields }: TypeWithKey, name: string | undefined): string | null => {
  const field = name === undefined ? undefined : fields.get(name)
  return field?.type === 'link' ? field.to : null
}

/** The link before `at` that goes to the same type as the first key field of its target does. */
function repeatsOf(types: Types, type: TypeWithKey, at: number): number | null {
  const target = types.get(targetOf(type, type.keyFields[at]) ?? '')
  const first = target === undefined ? null : targetOf(target, target.keyFields[0])
  const before = type.keyFields.slice(0, at).findIndex((name) => targetOf(type, name) === first)
  return first === null || before < 0 ? null : before
}

/** How many parts something gives; more than one number: not always the same. */
type Lengths = ReadonlySet<number>
const ONE: Lengths = new Set([1])

interface MeasuredPart {
  readonly part: KeyPart
  readonly lengths: Lengths
}
const varies = ({ lengths }: MeasuredPart): boolean => lengths.size > 1

/**
 * `before`: the parts to the left of it. A head is left out only in the first part whose length varies by that, and
 * only of a target that always gives the same number of parts: a second one is written whole, so that the key can still
 * be read back.
 */
function measured(
  { type, at }: { readonly type: TypeWithKey; readonly at: number },
  as: KeyPart['as'],
  types: Types,
  {
    lengths,
    before,
  }: { readonly lengths: ReadonlyMap<string, Lengths>; readonly before: readonly MeasuredPart[] },
): MeasuredPart {
  const field = type.keyFields[at] ?? ''
  const whole = as === 'link' ? (lengths.get(targetOf(type, field) ?? '') ?? ONE) : ONE
  const mayVary = whole.size === 1 && !before.some(varies)
  const repeats = mayVary ? repeatsOf(types, type, at) : null
  const heads = repeats === null ? [] : [...(before[repeats]?.lengths ?? [])]
  const without = heads.flatMap((head) => [...whole].map((n) => n - head)).filter((n) => n > 0)
  return {
    part: Object.freeze({
      field,
      as,
      repeats,
      empties: Math.min(...(without.length > 0 ? without : whole)),
    }),
    lengths: new Set([...whole, ...without]),
  }
}

interface MeasuredKey {
  readonly parts: readonly KeyPart[]
  readonly lengths: Lengths
  /**
   * Nothing in a key says where a part ends, and it is kept for ever. It can be read back while at most one of its parts
   * gives now more, now fewer.
   */
  readonly isAmbiguous: boolean
}

function keyOf(
  types: Types,
  type: TypeWithKey,
  lengths: ReadonlyMap<string, Lengths>,
): MeasuredKey {
  const parts = type.keyFields.reduce<readonly MeasuredPart[]>((before, field, at) => {
    const as = partAs(type.fields.get(field)) ?? 'value'
    return [...before, measured({ type, at }, as, types, { lengths, before })]
  }, [])
  const sums = parts.reduce<Lengths>(
    (all, part) => new Set([...all].flatMap((n) => [...part.lengths].map((m) => n + m))),
    new Set([0]),
  )
  return {
    parts: Object.freeze(parts.map(({ part }) => part)),
    lengths: sums,
    isAmbiguous: parts.filter(varies).length > 1,
  }
}

/** In `order`, so that the keys a key goes through are measured before it. */
const keysOf = (types: Types, order: readonly string[]): ReadonlyMap<string, MeasuredKey> =>
  order.reduce<ReadonlyMap<string, MeasuredKey>>((done, id) => {
    const type = types.get(id)
    const lengths = new Map([...done].map(([one, key]) => [one, key.lengths]))
    return type === undefined ? done : new Map([...done, [id, keyOf(types, type, lengths)]])
  }, new Map())

const linkedTypes = (type: TypeWithKey): readonly string[] =>
  type.keyFields.map((name) => targetOf(type, name)).filter((to) => to !== null)

/** Types in rounds: each after all its key goes through. What is left over goes in a circle or hangs on one. */
function orderOf(types: Types): readonly string[] {
  const keyed = [...types.values()].filter(({ keyFields }) => keyFields.length > 0)
  const next = (done: readonly string[]): readonly string[] => {
    const ready = keyed.filter(
      (type) => !done.includes(type.id) && linkedTypes(type).every((to) => done.includes(to)),
    )
    return ready.length === 0 ? done : next([...done, ...ready.map(({ id }) => id)])
  }
  return next([])
}

function usesOf(types: Types): ReadonlyMap<string, readonly KeyUse[]> {
  const uses = [...types.values()].flatMap((type) =>
    type.keyFields.flatMap((field) => {
      const to = targetOf(type, field)
      return to === null ? [] : [{ to, use: Object.freeze({ type: type.id, field }) }]
    }),
  )
  const byTarget = Map.groupBy(uses, ({ to }) => to)
  return frozenMap(
    [...byTarget].map(([to, all]) => [to, Object.freeze(all.map(({ use }) => use))] as const),
  )
}

export function compileKeys(types: Types): CompiledKeys {
  const order = orderOf(types)
  const keys = keysOf(types, order)
  const problems = [...types.values()].flatMap((type): RecordProblem[] => {
    const { id, keyFields, fields } = type
    const wrong = keyFields.filter((name) => partAs(fields.get(name)) === null)
    const nameless = linkedTypes(type).filter((to) => types.get(to)?.keyFields.length === 0)
    const stuck = keyFields.length > 0 && !order.includes(id) && nameless.length === 0
    return [
      ...wrong.map((path) => ({ type: id, path, reason: 'key_field' as const })),
      ...nameless.map((path) => ({ type: id, path, reason: 'key_target' as const })),
      ...(keys.get(id)?.isAmbiguous === true
        ? [{ type: id, path: keyFields.join(','), reason: 'key_ambiguous' as const }]
        : []),
      ...(stuck ? [{ type: id, path: keyFields.join(','), reason: 'key_cycle' as const }] : []),
    ]
  })
  return {
    parts: frozenMap([...types.keys()].map((id) => [id, keys.get(id)?.parts ?? []] as const)),
    order: Object.freeze([...order]),
    uses: usesOf(types),
    problems,
  }
}
