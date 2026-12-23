// The name of a record (decision 0019 §3): its parts, what is escaped, the head that is not written twice, how it is
// shown, and in which order the names of a definition are worked out.
import { describe, expect, it } from 'vitest'
import type { JsonValue } from '@qualitek/definition'
import { buildKey, compileRecords, foldKey, shortKey, showKey, splitKey } from '../../src/index.ts'
import type { BuiltKey, RecordModel } from '../../src/index.ts'
import { change } from '../support.ts'
import { compiled, f, modelOf, RECORDS, thing } from './made-up.ts'

interface Given {
  readonly values?: Readonly<Record<string, JsonValue>>
  readonly links?: Readonly<Record<string, string>>
}
const build = (model: RecordModel, { values = {}, links = {} }: Given): BuiltKey =>
  buildKey(model, {
    value: (field) => values[field],
    partyKey: (party) => `key of ${party}`,
    targetKey: (field) => links[field] ?? null,
  })
const keyOf = (model: RecordModel, given: Given): string => {
  const built = build(model, given)
  return 'key' in built ? built.key : built.code
}

/** A type whose key has a part of every kind. */
const label = { tr: 'x', en: 'x' }
const typeOf = (key: string[], fields: object): object => ({ label, module: 'jobs', key, fields })
const withType = (name: string, type: object): ReturnType<typeof compileRecords> =>
  compileRecords(change(RECORDS, { at: ['record_types', name], set: type }))
const all = modelOf(
  'all',
  withType(
    'all',
    typeOf(['no', 'day', 'n', 'colour', 'who', 'seq'], {
      ...{ no: f('text'), day: f('date'), n: f('number'), who: f('party') },
      ...{ colour: f('choice', { options: 'colours' }), seq: f('sequence', { pattern: 'S-{00}' }) },
    }),
  ),
)

describe('the parts of a key', () => {
  it('each kind of field as it is written', () => {
    const values = {
      no: 'ISO-1',
      day: '2026-12-23',
      n: 1e-7,
      colour: 'red',
      who: 'p1',
      seq: 'S-01',
    }
    expect(keyOf(all, { values })).toBe('ISO-1|2026-12-23|0.0000001|red|@key of p1|S-01')
    expect(keyOf(all, { values: { ...values, n: 123_456_789_012_345 } })).toContain(
      '|123456789012345|',
    )
    expect(keyOf(all, { values: { ...values, n: -0.5 } })).toContain('|-0.5|')
  })

  it('an empty part keeps its place', () => {
    expect(keyOf(all, { values: { no: 'A', seq: 'S-01' } })).toBe('A|||||S-01')
    expect(keyOf(thing, { values: { mark: 'W01' }, links: { box: 'ISO-1' } })).toBe('ISO-1||W01')
  })

  it('what looks like the key itself is escaped, so no two different records get one key', () => {
    const texts = ['a|b', 'a\\', '\\|', '@x', '\\@x', 'a@b', '||', '\\\\', 'a\\|b', '@@']
    const keys = texts.map((no) => keyOf(all, { values: { no, seq: '1' } }))
    expect(new Set(keys).size).toBe(texts.length)
    keys.forEach((key, i) => {
      expect(splitKey(key)).toHaveLength(6)
      expect(showKey(key, () => 'PARTY')).toBe(`${texts[i] ?? ''} / 1`)
    })
    expect(keyOf(all, { values: { no: '@key of p1' } })).not.toBe(
      keyOf(all, { values: { who: 'p1' } }),
    )
  })

  it('empty, and too long', () => {
    expect(build(all, {})).toEqual({ code: 'key_empty' })
    expect(build(thing, {})).toEqual({ code: 'key_empty' })
    const mark = 'x'.repeat(498)
    expect(keyOf(thing, { values: { mark } })).toBe(`||${mark}`)
    expect(build(thing, { values: { mark: `${mark}x` } })).toEqual({ code: 'key_too_long' })
  })

  it('is folded only for comparing', () => {
    const key = keyOf(thing, { values: { mark: 'İ–1' }, links: { box: 'KUTU' } })
    expect([key, foldKey(key)]).toEqual(['KUTU||İ–1', 'kutu||i-1'])
  })
})

describe('a head two parts share', () => {
  const key = (box: string, part: string): string =>
    keyOf(thing, { values: { mark: 'W01' }, links: { box, part } })

  it('is written once', () => {
    expect(key('B1', 'B1|P1')).toBe('B1|P1|W01')
    expect(key('B\\|1', 'B\\|1|P1')).toBe('B\\|1|P1|W01')
  })

  it('stays when the part stands on another box: that is another name', () => {
    expect(key('B1', 'B2|P1')).toBe('B1|B2|P1|W01')
    expect(key('B1', 'B10|P1')).toBe('B1|B10|P1|W01')
    expect(key('B1', '|P1')).toBe('B1||P1|W01')
  })

  it('is only looked for where the key of the target begins with the same type', () => {
    expect(thing.key.map(({ repeats }) => repeats)).toEqual([null, 0, null])
    const records = withType(
      'pair',
      typeOf(['part', 'box', 'part_too'], {
        ...{ box: f('link', { to: 'box' }), part: f('link', { to: 'part' }) },
        ...{ part_too: f('link', { to: 'part' }) },
      }),
    )
    const pair = modelOf('pair', records)
    expect(pair.key.map(({ repeats }) => repeats)).toEqual([null, null, 1])
    expect(keyOf(pair, { links: { part: 'B1|P1', box: 'B1', part_too: 'B1|P2' } })).toBe(
      'B1|P1|B1|P2',
    )
  })

  it('the name beside others leaves out what they say already', () => {
    expect(shortKey('ISO-1|SP01', ['ISO-1'])).toBe('SP01')
    expect(shortKey('ISO-1|SP01', ['ISO-10', 'SP01'])).toBe('ISO-1|SP01')
    expect(shortKey('A|B|C', ['A', 'A|B'])).toBe('C')
    expect(shortKey('ISO-1', ['ISO-1'])).toBe('ISO-1')
  })
})

describe('a key as people read it', () => {
  it('names the party, and leaves empty parts out', () => {
    const names = (key: string): string => (key === 'acme' ? 'Deneme A.Ş.' : '?')
    expect(showKey('ISO-1||W01', names)).toBe('ISO-1 / W01')
    expect(showKey('Ayşe|@acme', names)).toBe('Ayşe / Deneme A.Ş.')
    expect(showKey('\\@acme|a\\|b', names)).toBe('@acme / a|b')
  })
})

describe('the order of the keys', () => {
  it('a type comes after those its key goes through', () => {
    const { keyOrder, keyUses } = compiled
    const place = (type: string): number => keyOrder.indexOf(type)
    expect(place('box')).toBeLessThan(place('part'))
    expect(place('part')).toBeLessThan(place('thing'))
    expect(keyUses.get('box')).toEqual([
      { type: 'part', field: 'box' },
      { type: 'thing', field: 'box' },
    ])
    expect(keyUses.get('part')).toEqual([{ type: 'thing', field: 'part' }])
    expect(keyUses.has('thing')).toBe(false)
  })

  it('a circle closes every type in it and every type that hangs on it', () => {
    const box = typeOf(['thing'], { thing: f('link', { to: 'part' }) })
    const records = withType('box', box)
    expect(['box', 'part', 'thing', 'job'].map((t) => modelOf(t, records).ready)).toEqual([
      ...[false, false, false, true],
    ])
    expect(records.problems.map(({ type, reason }) => `${type}: ${reason}`).sort()).toEqual([
      ...['box: key_cycle', 'part: key_cycle', 'thing: key_cycle'],
    ])
    const self = withType('box', typeOf(['up'], { up: f('link', { to: 'box' }) }))
    expect(modelOf('box', self).ready).toBe(false)
  })
})
