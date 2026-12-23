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

function partsOf(types: Types, type: TypeWithKey): readonly KeyPart[] {
  return Object.freeze(
    type.keyFields.flatMap((field, i) => {
      const as = partAs(type.fields.get(field))
      return as === null ? [] : [Object.freeze({ field, as, repeats: repeatsOf(types, type, i) })]
    }),
  )
}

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
  const problems = [...types.values()].flatMap((type): RecordProblem[] => {
    const { id, keyFields, fields } = type
    const wrong = keyFields.filter((name) => partAs(fields.get(name)) === null)
    const nameless = linkedTypes(type).filter((to) => types.get(to)?.keyFields.length === 0)
    const stuck = keyFields.length > 0 && !order.includes(id) && nameless.length === 0
    return [
      ...wrong.map((path) => ({ type: id, path, reason: 'key_field' as const })),
      ...nameless.map((path) => ({ type: id, path, reason: 'key_target' as const })),
      ...(stuck ? [{ type: id, path: keyFields.join(','), reason: 'key_cycle' as const }] : []),
    ]
  })
  return {
    parts: frozenMap([...types].map(([id, type]) => [id, partsOf(types, type)] as const)),
    order: Object.freeze([...order]),
    uses: usesOf(types),
    problems,
  }
}
