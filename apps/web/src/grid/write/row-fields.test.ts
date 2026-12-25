import { describe, expect, it } from 'vitest'
import { both, column } from '../../test/grid-fixtures.ts'
import type { GridColumn, GridCreate, GridRow } from '../types.ts'
import { rowFields } from './row-fields.ts'

const typed = (
  path: string,
  more: Partial<NonNullable<GridColumn['write']>> = {},
  top?: string,
): GridColumn => ({
  ...column(path, path, 'text'),
  write: { field: path, required: false, ...more },
  ...(top === undefined ? {} : { top: { id: top, label: both(top) } }),
})
const COLUMNS = [
  ...[column('seen', 'seen', 'text'), typed('company'), typed('stage'), typed('later')],
  ...[
    typed('drawing', { key: true }),
    typed('no', { key: true }),
    typed('day', { required: true }),
  ],
  ...[typed('size'), typed('rt.no', {}, 'rt'), typed('note'), typed('rt.day', {}, 'rt')],
  typed('old', { only: 'update' }),
]
const CREATE: GridCreate = {
  label: both('Weld'),
  carry: [{ path: 'company' }, { path: 'drawing', with: ['size'] }],
  next: 'no',
  preset: [{ path: 'stage', value: 'new', locked: true }],
}
const ROW: GridRow = {
  ...{ id: 'r1', version: 0, key: '', values: {}, closed: [], isNew: 'draft' },
  can: {
    ...{ delete: false, assign: false },
    writable: COLUMNS.map(({ path }) => path).filter((path) => path !== 'stage'),
  },
}
const paths = (columns: readonly GridColumn[]): readonly string[] => columns.map(({ path }) => path)

describe('the fields of a new row', () => {
  const { first, more } = rowFields(COLUMNS, CREATE, ROW, new Set())

  it('are first the number, then what comes along and what is required, in the order of the table', () => {
    expect(paths(first)).toEqual(['drawing', 'no', 'company', 'day', 'size'])
  })

  it('and then all others this person writes, with the headings of the table', () => {
    expect(more.map(({ top, columns }) => [top?.id ?? null, paths(columns)])).toEqual([
      [null, ['stage', 'later', 'note']],
      ['rt', ['rt.no', 'rt.day']],
    ])
  })

  it('what came with the row is seen at once, whichever field it is: it is saved', () => {
    const came = rowFields(COLUMNS, CREATE, ROW, new Set(['later', 'rt.day']))
    expect(paths(came.first)).toEqual([
      ...['drawing', 'no', 'company', 'later', 'day', 'size', 'rt.day'],
    ])
    expect(came.more.flatMap(({ columns }) => paths(columns))).toEqual(['stage', 'note', 'rt.no'])
  })
})
