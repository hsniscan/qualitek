// What is moved as one (decision 0021 §2): neighbours under one heading, whatever order is asked for. How a person arranges
// a table with it is tried in the page (apps/web/src/grid/columns/arrangement.test.ts).
import { describe, expect, it } from 'vitest'
import { arrangedBlocks, blocksOf, inOrder } from '../../src/arrange/index.ts'
import type { Arrangeable } from '../../src/arrange/index.ts'
import { pick, randomFrom } from '../records/random.ts'
import { shuffled } from './support.ts'

const one = (path: string, top?: string): Arrangeable => ({
  path,
  ...(top === undefined ? {} : { top: { id: top, label: { en: top } } }),
})
const pathsOf = (columns: readonly Arrangeable[]): readonly string[] =>
  columns.map(({ path }) => path)

const COLUMNS = [
  { ...one('no'), frozen: true },
  one('kind'),
  ...['day', 'by', 'why'].map((name) => one(`cut.${name}`, 'cut')),
  { ...one('height'), top: null },
  ...['day', 'by'].map((name) => one(`water.${name}`, 'water')),
]

describe('the blocks of a table', () => {
  it('are the columns by themselves and the neighbours under one heading, without the frozen ones', () => {
    expect(blocksOf(COLUMNS).map(({ id, group }) => [id, group])).toEqual([
      ['kind', null],
      ['cut.day', { en: 'cut' }],
      ['height', null],
      ['water.day', { en: 'water' }],
    ])
  })

  it('are two where another column stands between, though the heading is the same', () => {
    const between = [one('a', 'top'), one('x'), one('b', 'top')]
    expect(blocksOf(between).map(({ id }) => id)).toEqual(['a', 'x', 'b'])
  })

  it('stay whole in an order that takes them apart', () => {
    const order = ['cut.why', 'water.by', 'height', 'cut.day', 'water.day', 'kind', 'cut.by']
    const blocks = arrangedBlocks(COLUMNS, { order })
    expect(blocks.map(({ columns }) => pathsOf(columns))).toEqual([
      ['cut.why', 'cut.day', 'cut.by'],
      ['water.by', 'water.day'],
      ['height'],
      ['kind'],
    ])
    // the name of a block is that of the definition, wherever the column stands in it
    expect(blocks[0]?.id).toBe('cut.day')
  })

  it('end with what was added to the group, where no order names it', () => {
    const added = ['a', 'b'].map((name) => ({ ...one(`cut.${name}`, 'cut'), comesLast: true }))
    const columns = COLUMNS.toSpliced(5, 0, ...added)
    const inside = (order: readonly string[]): readonly string[] =>
      pathsOf(arrangedBlocks(columns, { order })[1]?.columns ?? [])
    // behind the last one that is named, not behind the one it follows as it is written
    expect(inside(['kind', 'cut.why', 'cut.by', 'cut.day'])).toEqual([
      ...['cut.why', 'cut.by', 'cut.day', 'cut.a', 'cut.b'],
    ])
    // named, it stands where it was put; the other one is still the last
    expect(inside(['kind', 'cut.a', 'cut.why', 'cut.by', 'cut.day'])).toEqual([
      ...['cut.a', 'cut.why', 'cut.by', 'cut.day', 'cut.b'],
    ])
  })

  it('stay whole in 2.000 orders at random, with every column once', () => {
    const next = randomFrom(6)
    for (let round = 0; round < 2000; round += 1) {
      const tops = ['a', 'b', 'c', undefined, undefined]
      const columns = Array.from({ length: 12 }, (_, i) => one(`c${String(i)}`, pick(next, tops)))
      const order = shuffled(next, [...pathsOf(columns), 'gone']).filter(() => next() < 0.8)
      const after = arrangedBlocks(columns, { order }).flatMap((block) => block.columns)
      const at = JSON.stringify([columns, order])
      expect(pathsOf(after).toSorted(), at).toEqual(pathsOf(columns).toSorted())
      for (const { columns: inside } of blocksOf(columns)) {
        const places = inside.map((column) => after.indexOf(column)).toSorted((a, b) => a - b)
        expect((places.at(-1) ?? 0) - (places[0] ?? 0), at).toBe(inside.length - 1)
      }
    }
  })
})

it('one without a place goes behind the one it follows, or where it is told to', () => {
  const places = new Map([
    ['c', 0],
    ['a', 1],
  ])
  const placeOf = (name: string): number | undefined => places.get(name)
  expect(inOrder(['x', 'a', 'b', 'c'], placeOf)).toEqual(['x', 'c', 'a', 'b'])
  expect(inOrder(['x', 'a', 'b', 'c'], placeOf, (all) => all.length)).toEqual(['c', 'a', 'x', 'b'])
})
