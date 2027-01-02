// @vitest-environment node
import { expect, it } from 'vitest'
import { compareAll, workOn } from '../import/problems/test-problems.ts'
import { writeXlsx } from '../import/problems/xlsx-writer.ts'
import type { CellValue } from '../import/read/contract.ts'
import { ENTRY, SETUP } from '../import/test-import.ts'
import type { TableView } from '../api/views-client.ts'
import { AS_DEFINED } from '../grid/columns/arrangement.ts'
import { CLOSED_WORDS } from './own-sheet.ts'
import { columnsToExport } from './plan.ts'
import { ExportSheet } from './sheet.ts'
import { link, planOf, readBack, rowOf } from './test-export.ts'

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

/** The table as an upload into the project the file comes from has it. */
const HERE = { ...SETUP, projectId: 'p1' }
/** The same file after somebody has changed its rows, each with the cells of the program's own row and column. */
async function changed(
  change: (cells: readonly CellValue[], row: number) => CellValue[],
): Promise<Blob> {
  const { rows } = await readBack(fileOf([rowOf('1', OAK)]))
  const wide = Math.max(...rows.map(({ cells }) => cells.length))
  return writeXlsx({
    ...{ name: 'Liste', wide },
    rows: rows.map(({ cells, number }) => ({
      cells: change(
        Array.from({ length: wide }, (_, at) => cells[at] ?? null),
        number,
      ),
    })),
  })
}
const PATHS = columns.map(({ path }) => path)
const atOf = (path: string): number => PATHS.indexOf(path) + 1

it('asks nothing of its columns: each goes where its own row says, whatever the headings say', async () => {
  const north = atOf('north.report')
  // Every column has one name, and two of them have changed places.
  const file = await changed((cells, row) => {
    const named = row === 2 || row === 3 ? cells.map((_, at) => (at === 0 ? null : 'No')) : cells
    return [named[0] ?? null, ...named.slice(1).toReversed()]
  })
  const { work, mapping } = await workOn(file, HERE)
  const places = [null, ...PATHS.toReversed()]
  expect(mapping.columns.map(({ path }) => path)).toEqual(places)
  expect(mapping).toMatchObject({ isReady: true, open: [], own: { closed: 0 } })
  expect(places[north]).not.toBe('north.report')
  const [asked] = compareAll(work)
  expect(asked?.cells).toMatchObject({
    forest: { ref: 'F-1' },
    'north.report': { value: 'N-1' },
    'south.report': { value: 'S-1' },
  })
})

it('is not known by an earlier upload, and leaves nothing for the next one', async () => {
  const { work } = await workOn(await changed((cells) => [...cells]), HERE)
  expect((await work.recognise([])).columns.map(({ path }) => path)).toEqual([null, ...PATHS])
  expect(await work.mappingToKeep(null)).toBeNull()
})

it('counts the columns that are not read, and says the same of one the table does not have', async () => {
  const file = await changed((cells, row) =>
    cells.map((cell, at) => {
      if (row !== 1) return cell
      if (at === atOf('kind')) return 'qk:gone'
      return at === atOf('south.report') ? 'qk:locked' : cell
    }),
  )
  // It only shows what is worked out.
  const closed = { path: 'locked', label: named('Locked'), name: named('Locked'), type: 'text' }
  const setup = { ...HERE, table: { ...HERE.table, columns: [...HERE.table.columns, closed] } }
  const { mapping } = await workOn(file, setup)
  expect(mapping).toMatchObject({ isReady: true, own: { closed: 2 } })
  const [gone, locked] = [mapping.columns[atOf('kind')], mapping.columns[atOf('south.report')]]
  for (const one of [gone, locked])
    expect(one).toMatchObject({ path: null, isSaid: true, isTwice: false })
})

it('asks about a column that was copied with its path, and reads neither by itself', async () => {
  const from = atOf('kind')
  const { work, mapping } = await workOn(
    await changed((cells) => [...cells, cells[from] ?? null]),
    HERE,
  )
  const copy = PATHS.length + 1
  expect(mapping.open).toEqual([from, copy])
  expect(mapping.isReady).toBe(false)
  expect([from, copy].map((at) => mapping.columns[at]?.path)).toEqual([null, null])
  work.setColumn(copy, 'kind')
  expect(work.setColumn(from, null).isReady).toBe(true)
})

it('matches a column the person has added by its heading, and asks where its place is taken', async () => {
  const added = (heading: string, without: string | null): Promise<Blob> =>
    changed((cells, row) => [
      ...cells.map((cell, at) => (without !== null && at === atOf(without) ? null : cell)),
      row === 3 ? heading : row === 4 ? 'pine' : null,
    ])
  const last = PATHS.length + 1
  const free = (await workOn(await added('Kind', 'kind'), HERE)).mapping
  expect(free.columns[last]?.path).toBe('kind')
  expect(free.isReady).toBe(true)
  const taken = (await workOn(await added('Kind', null), HERE)).mapping
  expect(taken.columns[atOf('kind')]?.path).toBe('kind')
  expect(taken.columns[last]?.path).toBeNull()
  expect(taken.open).toEqual([last])
})

it.each([
  ['another project', { ...SETUP, projectId: 'p2' }],
  ['another table', { ...HERE, table: { ...HERE.table, recordType: 'bush' } }],
])('is a file like any other in %s', async (_, setup) => {
  const { mapping } = await workOn(fileOf([rowOf('1', OAK)]), setup)
  expect(mapping.own).toBeNull()
  expect(mapping.place).toEqual({ first: 0, rows: 2 })
})
