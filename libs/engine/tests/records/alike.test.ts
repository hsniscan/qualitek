// Two numbers that may mean one record (decision 0027 §3): what is taken for the same spelling, what an optional part
// that is left out does, and that whoever is alike is also found by the ends the database is asked with.
import { describe, expect, it } from 'vitest'
import { alikeBy, askedEnds, endsAs, endsOf, isSpelledLike } from '../../src/records/model/alike.ts'
import type { AskedPart } from '../../src/records/model/alike.ts'
import { random } from '../db/random-world.ts'

describe('two spellings of one part', () => {
  it.each([
    ['w1', 'w01'],
    ['w1', 'w-01'],
    ['w01', 'w 01'],
    ['w01', 'w001'],
    ['01', 'w01'],
    ['1', 'w-01'],
    ['w10', 'w010'],
    ['iso-1012', 'iso 1012'],
    ['iso-1012', '1012'],
    ['s-1-w01', 's1w1'],
    // the zero is at the beginning of a number to one reader, and within one to the other
    ['1-01', '1-1'],
    ['1-01', '101'],
    ['w0', 'w00'],
    ['0', 'w0'],
    ['a', 'a'],
  ])('%s and %s', (a, b) => {
    expect([isSpelledLike(a, b), isSpelledLike(b, a)]).toEqual([true, true])
  })

  it.each([
    ['w1', 'w10'],
    ['w01', 'w100'],
    ['w1', 'w1a'],
    ['w1', 'v1'],
    // the letters after a number say which weld it is
    ['1', 'w1a'],
    ['41', 'w04r1'],
    ['w1.2', 'w12'],
    ['w0', 'w'],
    ['', 'w1'],
    ['-', ''],
    ['', '0'],
    // the key of a company is no number
    ['@co-1', '@co-01'],
    ['@co1', 'co1'],
    ['@1', '1'],
  ])('%s and %s are two', (a, b) => {
    expect([isSpelledLike(a, b), isSpelledLike(b, a)]).toEqual([false, false])
  })
})

type Kind = 'value' | 'link' | 'party'
const part = (
  texts: readonly string[] | null,
  more: { required?: boolean; as?: Kind; empties?: number; isText?: boolean } = {},
): AskedPart => ({
  part: { field: 'x', as: more.as ?? 'value', repeats: null, empties: more.empties ?? 1 },
  ...{ texts, required: more.required ?? true, isText: more.isText ?? true },
})
/** On a plan, on a piece of it or on none, with a number. */
const joint = (plan: string, piece: string | null, no: string): readonly AskedPart[] => [
  part([plan], { as: 'link' }),
  part(piece === null ? null : [piece], { as: 'link', required: false }),
  part([no]),
]

describe('two numbers', () => {
  it.each([
    [joint('p1', 'a', 'w1'), 'p1|a|w1', 'spelling'],
    [joint('p1', 'a1', 'w1'), 'p-01|a-1|w01', 'spelling'],
    [joint('p1', null, 'w1'), 'p1||w01', 'spelling'],
    [joint('p1', null, 'w1'), 'p1|a|w1', 'empty'],
    [joint('p1', 'a', 'w1'), 'p1||w1', 'empty'],
    [joint('p1', 'a', 'w1'), 'p01||w-1', 'empty'],
    // both are filled in, and are two
    [joint('p1', 'a', 'w1'), 'p1|b|w1', null],
    [joint('p1', 'a', 'w1'), 'p2|a|w1', null],
    [joint('p1', null, 'w1'), 'p1|a|w2', null],
    [joint('p1', null, 'w1'), 'p1|w1', null],
  ] as const)('%#: %j beside %s: %s', (asked, key, why) => {
    expect(alikeBy(asked, key.split('|'))).toBe(why)
  })

  it('a required part is never left out, and what is no text has one spelling', () => {
    expect(alikeBy([part(['a']), part(['1'])], ['a', ''])).toBeNull()
    const day = part(['2026-01-02'], { isText: false })
    expect(alikeBy([day], ['2026-01-02'])).toBe('spelling')
    expect(alikeBy([day], ['2026-1-2'])).toBeNull()
  })

  it('a link that is left out stands for as many parts as it gives', () => {
    const two = [
      part(['p1']),
      part(null, { as: 'link', required: false, empties: 2 }),
      part(['w1']),
    ]
    expect(alikeBy(two, ['p1', '', '', 'w1'])).toBe('spelling')
    expect(alikeBy(two, ['p1', 'a', 'b', 'w1'])).toBe('empty')
    const filled = [
      part(['p1']),
      part(['a', 'b'], { as: 'link', required: false, empties: 2 }),
      part(['w1']),
    ]
    expect(alikeBy(filled, ['p1', '', '', 'w1'])).toBe('empty')
    expect(alikeBy(filled, ['p1', 'a', 'c', 'w1'])).toBeNull()
  })
})

it('whatever is alike has an end the database is asked for', () => {
  const next = random(7)
  const pick = <T>(from: readonly T[]): T => from[Math.floor(next() * from.length)] as T
  const LETTERS = ['w', '0', '0', '1', '2', '-', ' ', '.', 'a', '\\\\', '\\|', '\\@']
  const text = (): string =>
    Array.from({ length: 1 + Math.floor(next() * 4) }, () => pick(LETTERS)).join('')
  const counts = { spelling: 0, empty: 0, none: 0 }
  for (let n = 0; n < 60_000; n += 1) {
    const [a, b, c] = [text(), text(), text()]
    const shuffled = (one: string): string =>
      next() < 0.5 ? one : one.replace(/[0 -]/gu, () => pick(['', '0', '-', ' ']))
    const middle = next() < 0.3 ? null : b
    const asked = [
      part([a], { as: 'link' }),
      part(middle === null ? null : [middle], { required: false }),
      part([c]),
    ]
    const other = [shuffled(a), next() < 0.3 ? '' : shuffled(b), shuffled(c)]
    const why = alikeBy(asked, other)
    counts[why ?? 'none'] += 1
    if (why === null) continue
    for (const some of [asked, asked.slice(0, 2), asked.slice(1)]) {
      const from = some[0] === asked[0] ? 0 : 1
      const ends = endsOf(some)
      const { as, names } = askedEnds(some.map(({ texts }) => texts?.[0] ?? '').join('|'), ends)
      const stored = endsAs(other.slice(from, from + some.length).join('|'), ends, as)
      expect([asked, other, names], stored).toEqual([
        asked,
        other,
        expect.arrayContaining([stored]),
      ])
    }
  }
  expect(Math.min(...Object.values(counts))).toBeGreaterThan(2000)
})
