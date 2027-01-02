// @vitest-environment node
import { expect, it } from 'vitest'
import { compareAll, workOn } from '../import/problems/test-problems.ts'
import { writeXlsx } from '../import/problems/xlsx-writer.ts'
import { ENTRY, SETUP } from '../import/test-import.ts'
import type { TableView } from '../api/views-client.ts'
import { AS_DEFINED } from '../grid/columns/arrangement.ts'
import { CLOSED_WORDS } from './own-sheet.ts'
import { columnsToExport } from './plan.ts'
import { ExportSheet } from './sheet.ts'
import { link, planOf, rowOf } from './test-export.ts'

// The file as the window of an upload reads it (decision 0035 §3): as any other file, but for what is the program's own.

const named = (text: string): { readonly tr: string; readonly en: string } => ({
  tr: text,
  en: text,
})
const columns = SETUP.table.columns.map((column) => {
  const [side = '', field] = column.path.split('.')
  if (field === undefined) return column
  return { ...column, label: named('Report no'), top: { id: `sides.${side}`, label: named(side) } }
})
const view = {
  ...{ recordType: 'tree', columns, lists: SETUP.table.lists },
  ...{ imports: { entries: [ENTRY], others: [], rights: {} }, arrangement: AS_DEFINED },
  exports: { columns: columns.map(({ path }) => path) },
} as unknown as TableView

function fileOf(rows: Parameters<ExportSheet['add']>[0]): Blob {
  const plan = planOf(columnsToExport(view, ENTRY, AS_DEFINED, 'all'))
  const sheet = new ExportSheet({
    ...plan,
    words: { ...plan.words, lists: SETUP.table.lists },
  })
  sheet.add(rows)
  return sheet.end()
}
const OAK = {
  ...{ forest: link('F-1'), tree: '001', planted: '2026-03-01', height: 0.75, kind: 'oak' },
  ...{ keepers: link('K-1'), sides: { north: { report: 'N-1' }, south: { report: 'S-1' } } },
}

it('passes over the row and the column of the program, and knows the heading without being told', async () => {
  const { work, mapping } = await workOn(fileOf([rowOf('1', OAK)]))
  expect(mapping.place).toEqual({ first: 0, rows: 2 })
  expect(mapping.dataRows).toBe(1)
  expect(mapping.columns[0]).toMatchObject({ name: '', path: null, samples: [] })
  const paths = mapping.columns.flatMap(({ path }) => path ?? [])
  expect(paths).toEqual(
    expect.arrayContaining([
      'forest',
      'tree',
      'kind',
      'keepers[0]',
      'owner',
      'north.report',
      'south.report',
    ]),
  )
  // Nor by another way: the place of the heading in an earlier file, or what the person says of it.
  expect((await work.recognise([], { first: 1, rows: 1 })).place).toEqual({ first: 0, rows: 2 })
  expect(work.setHeading({ first: 1, rows: 1 }).place).toEqual({ first: 0, rows: 2 })
  const [asked] = compareAll(work)
  expect(asked).toMatchObject({
    row: 4,
    cells: {
      forest: { ref: 'F-1' },
      tree: { value: '001' },
      kind: { value: 'oak' },
      'keepers[0]': { ref: 'K-1' },
      'north.report': { value: 'N-1' },
    },
  })
})

it('passes over a cell the person may not see, and takes no record for the one above', async () => {
  const closed = rowOf('2', { ...OAK, tree: '002' }, { closed: ['kind', 'keepers'] })
  const nameless = rowOf('3', { ...OAK, forest: { items: [], hasHidden: true }, tree: '003' })
  const { work } = await workOn(fileOf([rowOf('1', OAK), closed, nameless]))
  const asked = compareAll(work)
  expect(asked.map(({ row }) => row)).toEqual([4, 5])
  expect(Object.keys(asked[1]?.cells ?? {})).not.toContain('kind')
  expect(Object.keys(asked[1]?.cells ?? {})).not.toContain('keepers[0]')
})

it.each(Object.values(CLOSED_WORDS))(
  'does so in any file, in either language: %s',
  async (words) => {
    const file = writeXlsx({
      ...{ name: 'Liste', wide: 9 },
      rows: [
        { cells: ['Forest', 'Tree no', 'Kind', 'Owner'] },
        { cells: ['F-1', '001', words, `Ece; ${words}`] },
      ],
    })
    const { work } = await workOn(file)
    const [asked] = compareAll(work)
    expect(Object.keys(asked?.cells ?? {})).not.toContain('kind')
    expect(JSON.stringify(asked)).not.toContain(words)
  },
)
