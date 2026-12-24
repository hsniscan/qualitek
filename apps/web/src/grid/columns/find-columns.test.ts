import { expect, it } from 'vitest'
import { TREE_COLUMNS } from '../../test/grid-fixtures.ts'
import { findColumns } from './find-columns.ts'

const found = (search: string): readonly string[] =>
  findColumns(TREE_COLUMNS, search, 'tr').map(({ path }) => path)

it('without a word there is nothing to leave out', () => {
  expect(found('')).toEqual(TREE_COLUMNS.map(({ path }) => path))
})

it.each([
  ['budama', ['prune.share', 'prune.day', 'prune.result']],
  ['BUD son', ['prune.result']],
  ['son bud', ['prune.result']],
  ['ust', ['keepers[2].no', 'keepers[3].no']],
  ['koru', ['grove', 'grove.soil']],
  ['sonuc', ['prune.result', 'water.result']],
  // At the start of a word only: "la" is in the middle of others.
  ['ama', []],
  ['yok böyle', []],
])('finds by the beginnings of words, however they are typed: %s', (search, paths) => {
  expect(found(search)).toEqual(paths)
})
