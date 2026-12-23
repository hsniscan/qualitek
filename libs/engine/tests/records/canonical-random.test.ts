// What is stored of a value is stored again unchanged (decision 0019 §2): on values made at random, good and bad, with a
// fixed seed. Whatever comes, the check answers and does not throw.
import { describe, expect, it } from 'vitest'
import type { JsonValue } from '@qualitek/definition'
import { buildKey, checkValue, LIMITS, splitKey } from '../../src/index.ts'
import type { RecordField } from '../../src/index.ts'
import { create, errorsOf, id, thing, update, valuesOf } from './made-up.ts'
import { VALUE_FIELDS } from './value-cases.ts'

type Random = () => number
/** Mulberry32: the same numbers on every machine. */
function randomFrom(seed: number): Random {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
  }
}
const pick = <T>(random: Random, list: readonly T[]): T =>
  list[Math.floor(random() * list.length)] as T

const LETTERS = [
  ...['a', 'B', 'İ', 'ı', 'ş', 'S\u0327', '\u0307', '\u0301', '1', '-', '|', '\\', '@', '/', '😀'],
  ...[
    ' ',
    '\u00a0',
    '\t',
    '\n',
    '\r\n',
    '\u2028',
    '\u3000',
    '\u200b',
    '\u200d',
    '\ufe0f',
    '\u0344',
    '\ud800',
  ],
]
const text = (random: Random): string =>
  Array.from({ length: Math.floor(random() * 8) }, () => pick(random, LETTERS)).join('')
const digits = (random: Random, n: number): string =>
  String(Math.floor(random() * 10 ** n)).padStart(n, '0')
const number = (random: Random): number =>
  pick(random, [1, -1]) * Number((random() * 10 ** Math.floor(random() * 18 - 3)).toFixed(3))
const day = (random: Random): string =>
  `${pick(random, ['19', '20', '20', '22'])}${digits(random, 2)}-${pick(random, ['02', '04', '12'])}-${pick(random, ['01', '28', '29', '31', '99'])}`
const moment = (random: Random): string => {
  const [hour, second] = [pick(random, ['00', '09', '23', '24']), pick(random, ['00', '59', '60'])]
  const zone = pick(random, ['Z', '+03:00', '-11:30', ''])
  return `${day(random)}T${hour}:15:${second}.${digits(random, 4)}${zone}`
}
const small = (random: Random): number => Math.round(random() * 1000) / pick(random, [1, 10, 100])
const span = (random: Random): object => ({ from: small(random), to: small(random) })
const code = (random: Random): string =>
  ` ${pick(random, ['AB', 'ÇĞ', 'I\u0307S', 'a'])}-${digits(random, 3)}\n`
const options = (random: Random): string[] =>
  ['red', 'blue', 'old', 'x'].filter(() => random() < 0.4).sort(() => random() - 0.5)

function anything(random: Random): unknown {
  return pick<(r: Random) => unknown>(random, [
    ...[text, text, number, day, moment, options],
    (r) => pick(r, ['red', 'blue', 'old']),
    ...[span, small, code],
    (r) => id(Math.floor(r() * 10)).toUpperCase(),
    (r) => pick(r, [null, true, false, {}, [], [null], { a: {} }, 0, -0, '']),
  ])(random)
}

const fieldNamed = (name: string): RecordField | undefined => thing.fields.get(name)
const names = [...VALUE_FIELDS, 'mark', 'any_number']
const RUNS = 30_000

describe('a stored value', () => {
  it('is what is stored of it', () => {
    const random = randomFrom(20_261_223)
    const kept = new Map<string, number>()
    for (let i = 0; i < RUNS; i++) {
      const name = pick(random, names)
      const field = fieldNamed(name)
      if (field === undefined || 'to' in field || field.type === 'closed') throw new Error(name)
      if (field.type === 'group' || field.type === 'table') throw new Error(name)
      const raw = anything(random)
      const first = checkValue(field, raw, undefined)
      if ('code' in first || first.value === null) continue
      kept.set(name, (kept.get(name) ?? 0) + 1)
      const again = checkValue(field, JSON.parse(JSON.stringify(first.value)), undefined)
      expect(again, `${name}: ${JSON.stringify(raw)}`).toStrictEqual(first)
    }
    // the numbers above are worth nothing if every value was refused
    const never = names.filter((name) => (kept.get(name) ?? 0) < 20)
    expect(never).toEqual(['picture'])
  })
})

describe('a whole record', () => {
  /** Mostly what the field wants. */
  const fitting: Readonly<Record<string, (r: Random) => unknown>> = {
    ...{ mark: (r) => `M${text(r)}`, size: text, remark: text, code, weight: small, span, moment },
    ...{
      any_number: number,
      day,
      sure: (r) => r() < 0.5,
      colour: () => 'red',
      colours: () => ['blue'],
    },
    ...{ maker: () => id(1), by: () => id(2), reason: () => 'r', late_reason: () => 'l' },
    ...{ picture: () => null, twin: () => ({ id: id(3) }), box: () => null, part: () => null },
    ...{ friends: () => ({ replace: [{ id: id(4) }] }), crew: () => ({ add: [] }) },
    ...{
      places: () => ({ set: [{ slot: 1, id: id(4) }] }),
      readings: () => ({ add: [{ point: 'p' }] }),
    },
    ...{
      limits: () => ({ set: {} }),
      ends: (r) => ({ left: { heat: text(r), only_left: small(r) } }),
    },
  }
  const record = (random: Random): Record<string, unknown> =>
    Object.fromEntries(
      [...thing.fields.keys(), 'nope']
        .filter((name) => name === 'mark' || random() < (Object.hasOwn(fitting, name) ? 0.3 : 0.01))
        .map((name) => [name, (random() < 0.05 ? anything : (fitting[name] ?? anything))(random)]),
    )
  const noNull = (value: JsonValue): boolean =>
    value !== null && (typeof value !== 'object' || Object.values(value).every(noNull))

  it('is refused with codes or stored without an empty value, never an exception', () => {
    const random = randomFrom(7)
    let stored = 0
    for (let i = 0; i < 5000; i++) {
      const raw = record(random)
      const checked = create(raw)
      expect(errorsOf(checked).length).toBeLessThanOrEqual(LIMITS.errors)
      if (!checked.ok) continue
      stored += 1
      const data = valuesOf(checked).data as Record<string, JsonValue>
      expect(Object.values(data).every(noNull)).toBe(true)
      // sent again as it stands it changes nothing
      const links = { links: {}, rows: {} }
      const own = Object.fromEntries(Object.entries(data).filter(([name]) => name !== 'ends'))
      expect(valuesOf(update(own, { data, ...links })).data).toStrictEqual({})
    }
    expect(stored).toBeGreaterThan(100)
  })
})

describe('a key', () => {
  it('tells its parts apart again, whatever is in them', () => {
    const random = randomFrom(11)
    const seen = new Map<string, string>()
    for (let i = 0; i < RUNS; i++) {
      const parts = [text(random), text(random)].map((part) => part.replace(/\s/gu, ''))
      const [box = '', mark = ''] = parts
      const target = buildKey(
        { ...thing, key: [{ field: 'mark', as: 'value', repeats: null }] },
        { value: () => box, partyKey: String, targetKey: () => null },
      )
      if (!('key' in target)) continue
      const source = { value: () => mark, partyKey: String }
      const key = buildKey(thing, {
        ...source,
        targetKey: (field) => (field === 'box' ? target.key : null),
      })
      if (!('key' in key)) continue
      expect(splitKey(key.key)).toHaveLength(3)
      const of = JSON.stringify(parts)
      expect(seen.get(key.key) ?? of).toBe(of)
      seen.set(key.key, of)
    }
    expect(seen.size).toBeGreaterThan(5000)
  })
})
