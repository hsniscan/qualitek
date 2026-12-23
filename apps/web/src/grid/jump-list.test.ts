import { expect, it } from 'vitest'
import { TREE_COLUMNS } from '../test/grid-fixtures.ts'
import { jumpList } from './jump-list.ts'

const found = (search: string): readonly string[] =>
  jumpList(TREE_COLUMNS, search, 'tr').flatMap(({ columns }) => columns.map(({ path }) => path))

it('lists every column under its group, in the order of the table', () => {
  expect(found('')).toEqual(TREE_COLUMNS.map(({ path }) => path))
  expect(jumpList(TREE_COLUMNS, '', 'tr').map(({ name }) => name)).toEqual([
    null,
    'Budama',
    'Sulama',
    'Alt',
    'Üst',
    null,
  ])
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
