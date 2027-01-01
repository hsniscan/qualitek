import { describe, expect, it } from 'vitest'
import type { CompareAnswer } from '../api/imports-schema.ts'
import { AlreadyWork } from './already-work.ts'
import type { Answer } from './groups.ts'

// What is said of rows that may be a record that is there (decision 0034 §4).

type Similar = Answer<'new'>['similar'][number]
const like = (id: string, more: Partial<Similar> = {}): Similar => ({
  ...{ id, key: `No ${id}`, why: 'stand_in', stoodIn: true, canWrite: true },
  ...more,
})
const row = (...similar: Similar[]): Answer<'new'> => ({
  ...{ row: 1, links: {}, texts: {}, many: [], kept: [], doubts: [] },
  ...{ is: 'new', similar },
})
const workOn = (rows: readonly Answer<'new'>[], found: [number, string][] = []): AlreadyWork => {
  const work = new AlreadyWork()
  rows.forEach((one, index) => work.hear(index, one))
  work.settled(found)
  return work
}
const indexes = (work: AlreadyWork, part: 'together' | 'alone'): readonly number[] =>
  work.list(part, 0, 99).map(({ index }) => index)

describe('what is asked together', () => {
  it('is only what is one to one, has the stand-in and may be written', () => {
    const work = workOn(
      [
        row(like('a')),
        row(like('b'), like('c')),
        row(like('d')),
        row(like('d')),
        row(like('e', { stoodIn: false })),
        row(like('f', { canWrite: false })),
        row(like('g', { why: 'spelling', stoodIn: false })),
        row(like('h', { why: 'no_part', stoodIn: false })),
        row(like('i')),
        row(),
      ],
      [[20, 'i']],
    )
    expect(indexes(work, 'together')).toEqual([0])
    expect(indexes(work, 'alone')).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect(work.view()).toEqual({
      together: { count: 1, said: null },
      alone: { count: 8, open: 8 },
      moved: 0,
    })
  })

  it('is written or left as a whole, and one answer takes the other back', () => {
    const [one, two] = [row(like('a')), row(like('b'))]
    const work = workOn([one, two])
    expect(work.sayTogether(true)).toEqual({ again: [0, 1], back: [] })
    expect([work.asFor(0), work.asFor(1), work.view().together.said]).toEqual(['a', 'b', 'yes'])
    expect(work.sayTogether(false)).toEqual({
      again: [],
      back: [
        [0, one],
        [1, two],
      ],
    })
    expect([work.asFor(0), work.view().together.said]).toEqual([null, 'no'])
  })
})

describe('what is asked by itself', () => {
  it('takes no second row for one record, until the first one lets it go', () => {
    const work = workOn([row(like('a')), row(like('a'), like('b'))])
    expect(work.say(0, { as: 'a' }).again).toEqual([0])
    expect(work.say(1, { as: 'a' })).toEqual({ again: [], back: [] })
    expect(work.asFor(1)).toBeNull()
    expect(work.list('alone', 1, 1)[0]).toMatchObject({
      said: null,
      similar: [{ takenBy: 0 }, { takenBy: null }],
    })
    expect(work.say(1, { as: 'b' }).again).toEqual([1])
    expect(work.say(0, 'apart').back).toHaveLength(1)
    expect(work.isApart(0)).toBe(true)
    expect(work.say(1, { as: 'a' }).again).toEqual([1])
    // The one it let go is free again.
    expect(work.list('alone', 1, 1)[0]?.similar.map(({ takenBy }) => takenBy)).toEqual([null, null])
  })

  it('takes no record another row has by its number, none it may not write and none it was not offered', () => {
    const work = workOn([row(like('a'), like('b', { canWrite: false }))], [[7, 'a']])
    for (const as of ['a', 'b', 'z']) expect(work.say(0, { as })).toEqual({ again: [], back: [] })
    expect(work.list('alone', 0, 1)[0]?.similar[0]?.takenBy).toBe(7)
    expect(work.view().alone).toEqual({ count: 1, open: 1 })
  })
})

describe('compared once more', () => {
  it('says again what is still asked, and forgets what is not', () => {
    const work = workOn([row(like('a')), row(like('b')), row(like('c')), row(like('d'))])
    work.sayTogether(true)
    work.restart()
    expect(work.asFor(0)).toBeNull()
    expect(work.hear(0, row(like('a')))).toBe(true)
    expect(work.asFor(0)).toBe('a')
    expect(work.hear(1, row())).toBe(false)
    expect(work.hear(2, row(like('c', { canWrite: false })))).toBe(false)
    // What it names is not opened yet: it may be asked again.
    const base = { row: 1, links: {}, texts: {}, many: [], kept: [], doubts: [] }
    expect(work.hear(3, { ...base, is: 'refused', code: 'key_text', fields: [] })).toBe(false)
    expect(work.hear(3, row(like('d')))).toBe(true)
    work.settled([])
    expect(work.list('alone', 0, 9)).toMatchObject([{ index: 2, said: null }])
    work.forget()
    expect(work.hear(0, row(like('a')))).toBe(false)
  })
})

describe('a record that somebody has moved since it was asked about (212)', () => {
  const found = (id: string, key: string): CompareAnswer => ({
    ...{ row: 1, links: {}, texts: {}, many: [], kept: [], doubts: [], party: null },
    ...{ is: 'same', id, key, version: 2 },
  })
  it('takes the answer back, asks again and says so until the row is answered', () => {
    const work = workOn([row(like('a')), row(like('b'))])
    work.sayTogether(true)
    expect(work.hear(0, found('a', 'No a'))).toBe(false)
    expect(work.hear(1, found('b', 'No other'))).toBe(true)
    expect([work.asFor(0), work.asFor(1)]).toEqual(['a', null])
    expect(work.hear(1, row(like('b', { key: 'No other' })))).toBe(false)
    work.settled([[0, 'a']])
    expect(work.view()).toMatchObject({ together: { count: 2, said: null }, moved: 1 })
    expect(work.say(1, { as: 'b' }).again).toEqual([1])
    expect(work.hear(1, found('b', 'No other'))).toBe(false)
    expect(work.view().moved).toBe(0)
  })
  it('does not say an old answer again for another number', () => {
    const work = workOn([row(like('a'))])
    work.say(0, { as: 'a' })
    work.restart()
    expect(work.hear(0, row(like('a', { key: 'No other' })))).toBe(false)
    work.settled([])
    expect(work.list('together', 0, 1)).toMatchObject([{ said: null }])
    expect(work.view().moved).toBe(1)
  })
})

it('answers a group of thousands at once', () => {
  const work = workOn(Array.from({ length: 20_000 }, (_, i) => row(like(`r${String(i)}`))))
  const began = performance.now()
  work.sayTogether(true)
  work.view()
  expect(work.list('together', 19_990, 50)).toHaveLength(10)
  expect(performance.now() - began).toBeLessThan(500)
})
