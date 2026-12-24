import { expect, it } from 'vitest'
import { column } from '../../test/grid-fixtures.ts'
import { givenValues } from './given-values.ts'
import type { FilterValue } from './query.ts'

const list = (...ids: readonly string[]): FilterValue => ({ kind: 'list', ids, empty: false })

it('is what every row of the table has: one value, and never an empty cell beside it', () => {
  const columns = [
    column('grove', 'Koru', 'link'),
    column('line', 'Sıra', 'link'),
    column('birds', 'Kuşlar', 'choice', { write: { field: 'birds', required: false, many: true } }),
    column('felled', 'Kesildi', 'boolean'),
    ...['height', 'depth', 'width'].map((path) => column(path, path, 'number')),
    ...['note', 'planted', 'owner'].map((path) => column(path, path)),
  ]
  const filters: Readonly<Record<string, FilterValue>> = {
    ...{ grove: list('g1'), line: list('l1', 'l2'), birds: list('owl'), felled: list('no') },
    height: { kind: 'between', from: 4, to: 4, empty: false },
    depth: { kind: 'between', from: 4, to: 5, empty: false },
    width: { kind: 'between', from: null, to: null, empty: true },
    note: { kind: 'text', text: 'x', empty: false },
    planted: { kind: 'presence', filled: true },
    owner: { kind: 'list', ids: ['o1'], empty: true },
    elsewhere: list('e1'),
  }
  expect(givenValues(columns, { filters })).toEqual({
    ...{ grove: 'g1', birds: ['owl'], felled: false, height: 4 },
  })
})
