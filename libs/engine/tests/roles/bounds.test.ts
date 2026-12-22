// A request is measured before its shape is looked at (decision 0014 §15): anybody with an account can send one, to a
// project he has nothing to do with, and the schema does the more work the more is in it.
import { accessModel } from '@qualitek/definition'
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { describe, expect, it } from 'vitest'
import {
  MAX_CHANGE_DEPTH,
  MAX_CHANGE_KEY,
  MAX_CHANGE_KEYS,
  MAX_CHANGE_PARTS,
  parseRoleChange,
  RECORD_ACTIONS,
} from '../../src/index.ts'
import type { FieldsByType } from '../../src/index.ts'
import { readRealDefinition } from '../support.ts'
import { grantsOf, names } from './support.ts'

const problems = (input: unknown): unknown => {
  const parsed = parseRoleChange(input as JsonValue)
  return parsed.ok || parsed.code !== 'invalid_change' ? parsed : parsed.problems
}
const deep = (levels: number, open = '[', close = ']'): unknown =>
  JSON.parse(`${open.repeat(levels)}1${close.repeat(levels)}`)
const inGrants = (more: object): object => ({
  kind: 'grants',
  role: 'clerk',
  grants: { ...grantsOf('clerk'), ...more },
})
const ids = (count: number): readonly string[] =>
  Array.from({ length: count }, (_, i) => `f${String(i)}`)

describe('a request that is too large', () => {
  const MANY = [{ at: '$', rule: 'too_many_parts' }]

  it.each<[string, (count: number) => object]>([
    ['names that are all different', (n) => inGrants({ modules: ids(n) })],
    ['fields of one type', (n) => inGrants({ hidden_fields: { job: ids(n) } })],
    ['wrong items', (n) => inGrants({ modules: ids(n).map(() => 1) })],
    ['types', (n) => inGrants({ records: Object.fromEntries(ids(n).map((id) => [id, []])) })],
    [
      'keys nobody knows',
      (n) => ({ kind: 'remove', role: 'x', ...Object.fromEntries(ids(n).map((id) => [id, 1])) }),
    ],
    [
      'a few in many lists',
      (n) =>
        inGrants({
          hidden_fields: Object.fromEntries(ids(n / 4).map((id) => [id, ['a', 'b', 'c']])),
        }),
    ],
  ])('%s: one answer, before the shape', (_name, of) => {
    expect(problems(of(MAX_CHANGE_PARTS))).toEqual(MANY)
  })

  it('one record type more than an object may have', () => {
    const types = (count: number): object =>
      inGrants({ records: Object.fromEntries(ids(count).map((id) => [id, ['read']])) })
    expect(parseRoleChange(types(MAX_CHANGE_KEYS) as JsonValue).ok).toBe(true)
    expect(problems(types(MAX_CHANGE_KEYS + 1))).toEqual(MANY)
  })

  it('is not read to its end', () => {
    let read = 0
    const list = new Proxy(ids(50_000) as string[], {
      get: (target, key, self): unknown => {
        if (typeof key === 'string' && /^\d+$/.test(key)) read += 1
        return Reflect.get(target, key, self)
      },
    })
    expect(problems(inGrants({ modules: list }))).toEqual(MANY)
    expect(read).toBeLessThanOrEqual(MAX_CHANGE_PARTS)
  })

  it.each<[string, unknown]>([
    ['lists in lists', inGrants({ modules: deep(30_000) })],
    ['objects in objects', inGrants({ records: deep(10_000, '{"a":', '}') })],
    ['in a name', { kind: 'rename', role: 'clerk', label: { tr: deep(30_000) } }],
    ['where the kind stands', { kind: deep(30_000) }],
    ['the whole of it', deep(30_000)],
    ['twice, so that the two are compared', inGrants({ modules: [deep(15_000), deep(15_000)] })],
  ])('too deep: %s', (_name, input) => {
    expect(problems(input)).toEqual([{ at: '$', rule: 'too_deep' }])
  })

  it('with a key as long as the body: it would be in every problem below it', () => {
    const key = 'k'.repeat(MAX_CHANGE_KEY + 1)
    const told = problems(inGrants({ hidden_fields: { [key]: [1, 1, 1] } }))
    expect(told).toEqual([{ at: '$', rule: 'long_key' }])
    expect(JSON.stringify(told)).not.toContain('kkk')
  })
})

describe('what fits', () => {
  it('goes up to the limits, and then the shape is looked at', () => {
    const levels = MAX_CHANGE_DEPTH - 2
    expect(problems(inGrants({ modules: deep(levels) }))).not.toContainEqual({
      at: '$',
      rule: 'too_deep',
    })
    expect(problems(inGrants({ modules: deep(levels + 1) }))).toEqual([
      { at: '$', rule: 'too_deep' },
    ])
    // kind, role and the grants with what is in them stand beside the list
    const own = JSON.stringify(inGrants({ modules: [] })).length
    expect(own).toBeLessThan(MAX_CHANGE_PARTS)
    const key = 'k'.repeat(MAX_CHANGE_KEY)
    expect(problems(inGrants({ hidden_fields: { [key]: [] } }))).not.toContainEqual({
      at: '$',
      rule: 'long_key',
    })
  })

  it('a role that names every field of the ready packages in every list', () => {
    const definition = readRealDefinition()
    const { recordTypes } = accessModel(definition)
    const all: FieldsByType = Object.fromEntries(
      [...recordTypes].map(([type, { fields }]) => [
        type,
        [...fields.values()].flatMap(({ path, inner }) => [
          path,
          ...[...inner.values()].map((part) => part.path),
        ]),
      ]),
    )
    const change = {
      kind: 'create',
      label: names('Everything'),
      party_kind: 'any',
      grants: {
        ...grantsOf('viewer'),
        modules: Object.keys(definition['modules'] as JsonObject),
        records: Object.fromEntries(
          [...recordTypes.keys()].map((type) => [type, [...RECORD_ACTIONS]]),
        ),
        hidden_fields: all,
        readonly_fields: all,
        visible_fields: all,
      },
      editable_fields: all,
      open_fields: all,
    }
    const parts = (value: unknown): number =>
      typeof value === 'object' && value !== null
        ? Object.values(value).reduce<number>((sum, one) => sum + 1 + parts(one), 0)
        : 0
    expect(parseRoleChange(change).ok).toBe(true)
    expect(parts(change)).toBeLessThan(MAX_CHANGE_PARTS)
  })
})
