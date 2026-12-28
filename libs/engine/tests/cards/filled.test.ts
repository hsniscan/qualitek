// Which rows of a big group are drawn (decision 0032 §2, K11), and what goes to the browser with that.
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { rowsToDraw } from '../../src/cards/filled.ts'
import type { GroupBox } from '../../src/index.ts'
import { loadedWith } from '../loaded-with.ts'
import { ROOT } from '../support.ts'

const label = { en: 'x' }
const column = (path: string, more: object = {}): object => ({ path, label, type: 'text', ...more })
const box = (more: object = {}): GroupBox =>
  ({
    ...{ kind: 'group', id: 'group:g', label, group: 'g' },
    columns: [column('a'), column('b'), column('by', { aside: true })],
    rows: ['x', 'y'].map((item) => ({ item, label })),
    ...more,
  }) as unknown as GroupBox
const drawn = (own: object, unmet?: readonly string[]): boolean =>
  rowsToDraw(box({ onlyFilled: true }), { g: { x: own } }, unmet).length === 1

describe('a row of a big group', () => {
  it.each([
    [{ a: 1 }, true],
    [{ a: 'yes' }, true],
    [{ a: null, b: ['one'] }, true],
    [{ a: { items: [{ id: '1' }], hasHidden: false } }, true],
    // the cell says that there is one the person does not see
    [{ a: { items: [], hasHidden: true } }, true],
    [{ a: { items: [], hasHidden: false } }, false],
    [{ a: 0 }, false],
    [{ a: '' }, false],
    [{ a: [] }, false],
    [{ a: null, b: null }, false],
    [{}, false],
    // what the program writes beside a value is none
    [{ a: 0, by: 'R-1' }, false],
    [{ a: 5, by: 'R-1' }, true],
  ])('%j: %s', (own, expected) => {
    expect(drawn(own)).toBe(expected)
  })

  it('does not count a value whose condition does not hold', () => {
    expect([drawn({ a: 1 }, ['x.a']), drawn({ a: 1, b: 2 }, ['x.a'])]).toEqual([false, true])
  })
})

it('of a small group all are drawn, but for an item that is out of use and empty', () => {
  const items = (values: object): readonly string[] =>
    rowsToDraw(box(), values as Record<string, unknown>).map(({ item }) => item)
  expect(items({ g: { x: { a: null }, y: { a: 0 } } })).toEqual(['x', 'y'])
  expect(items({ g: { x: { a: null } } })).toEqual(['x'])
  // the group is closed on this record: every row stands, and says so
  expect(items({})).toEqual(['x', 'y'])
})

it('`@qualitek/engine/cards` brings nothing to the browser but itself', () => {
  const entry = join(ROOT, 'libs', 'engine', 'src', 'cards', 'web.ts')
  expect(loadedWith(entry)).toEqual({
    files: ['web', 'filled'].map((name) => `libs/engine/src/cards/${name}.ts`),
    others: [],
  })
})
