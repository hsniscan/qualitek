// @vitest-environment node
import { expect, it } from 'vitest'
import type { CompareAnswer } from '../api/imports-schema.ts'
import type { TableView } from '../api/views-client.ts'
import { columnsToExport } from '../export/plan.ts'
import { RowMarks } from '../export/row-mark.ts'
import { ExportSheet } from '../export/sheet.ts'
import { link, planOf, readBack, rowOf } from '../export/test-export.ts'
import { AS_DEFINED } from '../grid/columns/arrangement.ts'
import { compareAll, workOn } from './problems/test-problems.ts'
import { writeXlsx } from './problems/xlsx-writer.ts'
import type { CellValue } from './read/contract.ts'
import type { SheetWork } from './sheet-work.ts'
import { ENTRY, SETUP } from './test-import.ts'

// A file that was taken out of the table and comes back (decision 0035 §5). The marks are opened as the server does it.

const { lists, recordType } = SETUP.table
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
  ...{ recordType, columns, lists, arrangement: AS_DEFINED },
  imports: { entries: [ENTRY], others: [], rights: {} },
  exports: { columns: columns.map(({ path }) => path) },
} as unknown as TableView
const PLAN = planOf(columnsToExport(view, ENTRY, AS_DEFINED, 'all'))
const PATHS = PLAN.columns.map(({ path }) => path)
const KINDS = ['oak', 'pine']
type Cells = CellValue[]
/** The file with so many trees, as the person leaves it. Row 4 is the first of them. */
async function edited(
  count: number,
  change: (rows: Cells[]) => Cells[],
  type = recordType,
): Promise<Blob> {
  const sheet = new ExportSheet({ ...PLAN, type, words: { ...PLAN.words, lists } })
  sheet.add(
    Array.from({ length: count }, (_, i) =>
      rowOf(String(i), {
        ...{ forest: link('F-1'), tree: `T-${String(i)}`, height: i + 1, kind: KINDS[i % 2] },
        sides: { north: { report: `N-${String(i)}` } },
      }),
    ),
  )
  const { rows } = await readBack(sheet.end())
  const all = rows.map(({ cells }): Cells =>
    Array.from({ length: PATHS.length + 1 }, (_, i) => cells[i] ?? null),
  )
  return writeXlsx({
    ...{ name: 'Trees', wide: 1 },
    rows: [...all.slice(0, 3), ...change(all.slice(3))].map((cells) => ({ cells })),
  })
}
const at = (path: string): number => PATHS.indexOf(path) + 1
const KEY = 'AAECAwQFBgcICQoLDA0ODw'
/** `closed`: fields this person does not see all of; `gone`: marks nobody knows. */
function open(work: SheetWork, closed: readonly string[] = [], gone: readonly string[] = []): void {
  const marks = new RowMarks()
  marks.setRow(KEY)
  const keys = PATHS.map((path) => (closed.includes(path) ? null : marks.fieldKey(path)))
  for (let next = work.nextMarks(); next !== null; next = work.nextMarks())
    work.marksTold({
      paths: PATHS,
      rows: next.marks.map((one) => (gone.includes(one) ? null : keys)),
    })
}
interface Sent {
  readonly row: number
  readonly own?: {
    readonly mark: string
    readonly touched: readonly string[]
    readonly answer?: object
  }
}
async function back(
  file: Blob,
  closed: readonly string[] = [],
  gone: readonly string[] = [],
): Promise<SheetWork> {
  const { work } = await workOn(file, { ...SETUP, projectId: 'p1' })
  open(work, closed, gone)
  await work.recognise([])
  return work
}
const found = (is: string, more: object = {}): Partial<CompareAnswer> =>
  ({
    is,
    id: 'r',
    version: 1,
    key: 'F-1 / T',
    formerKey: null,
    cells: [],
    locked: [],
    ...more,
  }) as never
const cell = (path: string, now: unknown, next: unknown, more: object = {}): object => ({
  ...{ path, now: now === null ? null : { value: now }, next: { value: next } },
  ...{ wasEmpty: now === null, changedSince: false, approval: null, ...more },
})
const ask = (work: SheetWork, more: (one: Sent) => object = () => found('same')): readonly Sent[] =>
  compareAll(work, more)

it('sends nothing of a file nobody has touched', async () => {
  const work = await back(await edited(5, (rows) => rows))
  expect(ask(work)).toEqual([])
  expect(work.settle().own).toMatchObject({ day: '2027-01-02', rows: 0, cells: 0, untouched: 5 })
})

it('sends a touched row with all its cells, and says which were touched; the order of the rows is nothing', async () => {
  const file = await edited(5, (rows) => {
    rows[2]?.splice(at('height'), 1, 99)
    return rows.toReversed()
  })
  const work = await back(file)
  const [only, ...others] = ask(work)
  expect(others).toEqual([])
  expect(only).toMatchObject({ row: 6, own: { mark: 'MARK-2', touched: ['height'] } })
  expect(only).toMatchObject({
    cells: { tree: { value: 'T-2' }, 'north.report': { value: 'N-2' } },
  })
  expect(work.settle().own).toMatchObject({ rows: 1, cells: 1, untouched: 4 })
})

it('takes the number that stands on a touched link for touched', async () => {
  const work = await back(
    await edited(2, (rows) => {
      rows[0]?.splice(at('forest'), 1, 'F-2')
      return rows
    }),
  )
  const [one] = ask(work, () => found('moved', { canRenumber: true, canOpen: true, holders: [] }))
  expect(one?.own?.touched).toContain('forest')
  const { groups, toSend } = work.settle()
  expect([groups.renumbered.count, toSend]).toEqual([1, 0])
  expect(work.sayMoved({ group: 'renumbered' }, { do: 'renumber' })).toEqual({ rows: 1 })
  expect(JSON.parse(work.nextCompare(null, 9)?.text ?? '{}')).toMatchObject({
    rows: [{ own: { answer: { do: 'renumber' } } }],
  })
})

it('writes neither of two copies with one number, and asks about those with another', async () => {
  const copy = (rows: Cells[], path: string, value: CellValue): Cells =>
    (rows[0] ?? []).with(at(path), value)
  const same = await back(await edited(3, (rows) => [...rows, copy(rows, 'height', 77)]))
  expect(ask(same)).toEqual([])
  expect(same.settle().refusals).toMatchObject([{ code: 'key_twice', count: 2 }])
  const twice = await back(await edited(3, (rows) => [...rows, [...(rows[0] ?? [])]]))
  expect(ask(twice)).toEqual([])
  expect(twice.settle().groups.refused.count).toBe(0)
  const other = await back(
    await edited(3, (rows) => [...rows, copy(rows, 'tree', 'T-8'), copy(rows, 'tree', 'T-9')]),
  )
  ask(other, () => found('moved', { canRenumber: true, canOpen: true, holders: [] }))
  expect(other.settle().groups.copied.count).toBe(2)
  // Two rows are never the one record with another number.
  expect(other.sayMoved({ group: 'copied' }, { do: 'renumber' }).rows).toBe(0)
  expect(other.sayMoved({ group: 'copied' }, { do: 'new' }).rows).toBe(2)
})

it('asks about a column that was sorted by itself, blanks and all, and ticks none of it', async () => {
  const file = await edited(6, (rows) => {
    const values = rows.map((row) => row[at('height')] ?? null).toReversed()
    return rows.map((row, i) => row.with(at('height'), values[i] ?? null))
  })
  const work = await back(file)
  ask(work, ({ row }) =>
    found('differs', { id: String(row), cells: [cell('height', row - 3, 10 - row)] }),
  )
  const view = work.settle()
  expect(view.own?.mixed).toEqual([{ path: 'height', count: 6, isRight: false }])
  expect(view.toSend).toBe(0)
  expect(work.tick({ group: 'differs' }, true).toSend).toBe(0)
  expect(work.sayMixed('height', true).toSend).toBe(6)
})

it('tells of what is touched and not written, and never of what is not touched', async () => {
  const work = await back(
    await edited(3, (rows) => {
      rows[1]?.splice(at('height'), 1, null)
      return rows
    }),
  )
  ask(work)
  expect(work.settle()).toMatchObject({ left: 1, own: { emptied: 1, untouched: 2 } })
  expect(work.leftCells(0, 9)).toMatchObject([{ row: 5, path: 'height', code: 'emptied' }])
})

it('lets a cell come unticked where nobody can say that it was touched', async () => {
  const work = await back(await edited(1, (rows) => rows), ['kind'])
  const [one] = ask(work, () => found('differs', { cells: [cell('kind', 'pine', 'oak')] }))
  expect(one?.own?.touched).toEqual(['kind'])
  expect(work.settle()).toMatchObject({ since: 1, toSend: 0, own: { cells: 0 } })
  expect(work.lines('since', 0, 9)).toMatchObject([{ cell: { isTouchUnknown: true } }])
})

it('ticks no row whose mark is not known, and sends all its paths', async () => {
  const work = await back(await edited(2, (rows) => rows), [], ['MARK-1'])
  const [one, ...others] = ask(work, () => ({ is: 'new', similar: [], lost: true }))
  expect([one?.row, others]).toEqual([5, []])
  expect(one?.own?.touched).toEqual(expect.arrayContaining(['forest', 'tree', 'height', 'kind']))
  expect(work.settle()).toMatchObject({ toSend: 0, groups: { lost: { count: 1, ticked: 0 } } })
})

it('knows a file of another project, and one of another table', async () => {
  const file = await edited(1, (rows) => rows)
  expect((await workOn(file, { ...SETUP, projectId: 'p2' })).mapping.madeFor).toBe('project')
  const other = await edited(1, (rows) => rows, 'bush')
  expect((await workOn(other, { ...SETUP, projectId: 'p1' })).mapping.madeFor).toBe('table')
})

it('loses no touched cell without a word, whatever the person does', async () => {
  let seed = 7
  const random = (most: number): number => {
    seed = (seed * 48_271) % 2_147_483_647
    return seed % most
  }
  for (let world = 0; world < 30; world += 1) {
    const touched = new Set<string>()
    const file = await edited(8, (rows) => {
      for (let i = 0; i < 6; i += 1) {
        const [row, path] = [random(8), ['height', 'north.report', 'tree'][random(3)] ?? 'tree']
        const value =
          path !== 'tree' && random(3) === 0 ? null : path === 'height' ? 50 + i : `X-${String(i)}`
        rows[row]?.splice(at(path), 1, value)
        touched.add(`${String(row)} ${path}`)
      }
      const order = rows.map((_, i) => i).toSorted(() => random(3) - 1)
      return order.map((i) => rows[i] ?? [])
    })
    const work = await back(file)
    const told = new Set<string>()
    const rowOfMark = new Map<number, string>()
    for (const { row, own } of ask(work)) {
      const of = (own?.mark ?? '').replace('MARK-', '')
      rowOfMark.set(row, of)
      for (const path of own?.touched ?? []) told.add(`${of} ${path}`)
    }
    work.settle()
    for (const { row, path, code } of work.leftCells(0, 99)) {
      expect(code).toBe('emptied')
      told.add(`${rowOfMark.get(row) ?? ''} ${path}`)
    }
    expect([...told].toSorted()).toEqual([...touched].toSorted())
  }
})
