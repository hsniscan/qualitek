import { describe, expect, it } from 'vitest'
import type { TableView } from '../api/views-client.ts'
import { columnsAdded } from './columns-added.ts'

const columns = (...paths: readonly string[]): TableView['columns'] =>
  paths.map((path) => ({ path })) as unknown as TableView['columns']

describe('what was added, in the table', () => {
  const table = columns(
    'no',
    'left.field_a1',
    'left.grade',
    'right.field_a1',
    'crew[4]',
    'field_b2',
  )

  it.each<readonly [string, readonly string[], readonly string[]]>([
    ['a column', ['field_b2'], ['field_b2']],
    [
      'a field of a group, in each of its items',
      ['parts.field_a1'],
      ['left.field_a1', 'right.field_a1'],
    ],
    ['a place of a link', ['crew[4]'], ['crew[4]']],
    ['nothing', [], []],
    ['what the table does not have yet', ['field_c3', 'crew[5]'], []],
  ])('finds %s', (_what, added, found) => {
    expect(columnsAdded(table, added)).toEqual(found)
  })
})
