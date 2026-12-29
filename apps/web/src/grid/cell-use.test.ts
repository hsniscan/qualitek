import { describe, expect, it } from 'vitest'
import { columnUse } from './cell-use.ts'
import type { CellWrite, GridColumn, GridRow } from './types.ts'

// Which cells with links somebody can type into (decision 0024, sections 2, 3 and 6).

const link = (write: Partial<CellWrite> = {}): GridColumn => ({
  ...{ path: 'part', label: {}, name: {}, type: 'link' },
  write: { field: 'part', required: false, link: true, ...write },
})
const row = (part: unknown): GridRow => ({
  ...{ id: 'r1', version: 1, key: 'R', closed: [], values: { part } },
  can: { delete: true, assign: true, writable: ['part'] },
})
const items = (n: number): readonly object[] =>
  Array.from({ length: n }, (_, i) => ({ link: `l${String(i)}`, id: `p${String(i)}` }))

describe('a cell with a record that this person does not see', () => {
  it('that takes one is locked: what they type would take its place unseen', () => {
    expect(columnUse(row({ items: [], hasHidden: true }), link())).toBe('locked')
    expect(columnUse(row({ items: [], hasHidden: false }), link())).toBe('open')
  })

  it('that takes several is not: those that are not seen stay', () => {
    expect(columnUse(row({ items: items(1), hasHidden: true }), link({ many: true }))).toBe('open')
  })

  it('in its places: only the one that is taken', () => {
    const places = row({ items: [], hasHidden: true, hiddenSlots: [1] })
    expect([0, 1].map((slot) => columnUse(places, link({ slot })))).toEqual(['open', 'locked'])
  })
})

it('more than twenty records are not changed in a cell', () => {
  const several = link({ many: true })
  const used = [20, 21].map((n) => columnUse(row({ items: items(n), hasHidden: false }), several))
  expect(used).toEqual(['open', 'in_record'])
})

it('a link that says something itself is changed nowhere yet, however few there are', () => {
  const several = link({ many: true, through: true })
  const used = [0, 21].map((n) => columnUse(row({ items: items(n), hasHidden: false }), several))
  expect(used).toEqual(['apart', 'apart'])
  expect(columnUse(undefined, several)).toBe('apart')
})
