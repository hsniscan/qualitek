// @vitest-environment node
import { expect, it } from 'vitest'
import type { CompareAnswer } from '../api/imports-schema.ts'
import type { TableColumn } from '../api/views-client.ts'
import { link } from '../export/test-export.ts'
import { compareAll, openHere, workOn } from './problems/test-problems.ts'
import { writeXlsx } from './problems/xlsx-writer.ts'
import type { OpenWorkbook } from './read/client.ts'
import type { CellValue } from './read/contract.ts'
import { SheetWork, type WorkSetup } from './sheet-work.ts'
import { OPENING, SETUP } from './test-import.ts'
import { edited, openedMarks, PATHS, pathsOf, SOURCE, type Cells } from './test-own.ts'

// A file that was taken out of the table and comes back (decision 0035 §5). The marks are opened as the server does it.

const at = (path: string): number => PATHS.indexOf(path) + 1
/** `closed`: fields this person does not see all of; `gone`: marks nobody knows. */
type Again = Readonly<Record<string, readonly string[]>>
function open(
  work: SheetWork,
  closed: readonly string[] = [],
  gone: readonly string[] = [],
  paths: readonly string[] = PATHS,
  again?: Again,
): void {
  for (let next = work.nextMarks(); next !== null; next = work.nextMarks())
    work.marksTold(openedMarks(next, { closed, gone, paths, again }))
}
interface Sent {
  readonly row: number
  readonly own?: {
    readonly mark: string
    readonly touched: readonly string[]
    readonly again?: readonly string[]
    readonly empty?: readonly string[]
    readonly answer?: object
  }
}
async function back(
  file: Blob,
  closed: readonly string[] = [],
  gone: readonly string[] = [],
  setup: WorkSetup = SETUP,
  again?: Again,
): Promise<SheetWork> {
  const { work } = await workOn(file, { ...setup, projectId: 'p1' })
  open(work, closed, gone, pathsOf(setup), again)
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

it('never writes a text Excel could not hold, however short it was made, and says so', async () => {
  const long = 'x'.repeat(40_000)
  const reports = [long, long, long]
  const file = await edited(
    3,
    (rows) => {
      rows[1]?.splice(at('north.report'), 1, 'kisa')
      const copy = (rows[2] ?? []).with(at('tree'), 'T-9')
      return [...rows, copy]
    },
    { reports },
  )
  const work = await back(file)
  const sent = ask(work, ({ row }) =>
    row === 5
      ? found('same')
      : { is: 'new', similar: [], links: {}, texts: {}, many: [], kept: [], doubts: [] },
  )
  // Nobody has touched the first one and the third one; of the others nothing of the text is even asked about.
  expect(sent.map(({ row }) => row)).toEqual([5, 7])
  for (const one of sent) expect(one).not.toHaveProperty(['cells', 'north.report'])
  expect(work.settle()).toMatchObject({ left: 2, own: { cut: 4, untouched: 2 } })
  expect(work.leftCells(0, 9)).toMatchObject([
    { row: 5, path: 'north.report', code: 'cut', text: 'kisa' },
    { row: 7, path: 'north.report', code: 'cut' },
  ])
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
  const other = await edited(1, (rows) => rows, { type: 'bush' })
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

/** A row as it is pasted without the hidden column. */
const pasted = (row: Cells | undefined, path = 'height', value: CellValue = 77): Cells =>
  (row ?? []).with(0, null).with(at(path), value)
const same = (row: Cells | undefined): Cells => (row ?? []).with(0, null)

it.each<readonly [string, number, (rows: Cells[]) => Cells[]]>([
  ['beside its source that nobody touched', 2, (rows) => [...rows, pasted(rows[0])]],
  ['above its source', 2, (rows) => [pasted(rows[0]), ...rows]],
  [
    'beside its source that was touched',
    2,
    (rows) => {
      const copy = pasted(rows[0])
      rows[0]?.splice(at('height'), 1, 55)
      return [...rows, copy]
    },
  ],
  [
    'beside its source that cannot be written itself',
    2,
    (rows) => {
      const copy = pasted(rows[0])
      rows[0]?.splice(at('owner'), 1, { error: '#N/A' })
      return [...rows, copy]
    },
  ],
  ['as often as it is there', 3, (rows) => [...rows, pasted(rows[0]), pasted(rows[0])]],
  [
    'with its number written otherwise',
    2,
    (rows) => [...rows, pasted(rows[0]).with(at('tree'), ' t-0 ')],
  ],
  [
    'beside two that are already apart',
    3,
    (rows) => [...rows, (rows[0] ?? []).with(at('height'), 66), pasted(rows[0])],
  ],
  [
    'of a number nobody has, in two rows',
    2,
    (rows) =>
      [1, 2].reduce(
        (all, n) => [...all, pasted(rows[0], 'height', n).with(at('tree'), 'T-9')],
        rows,
      ),
  ],
  [
    'and another row was given the same number',
    2,
    (rows) => {
      const copy = pasted(rows[0]).with(at('tree'), 'T-9')
      rows[1]?.splice(at('tree'), 1, 'T-9')
      return [...rows, copy]
    },
  ],
])('writes no row without a mark %s', async (_, count, change) => {
  const work = await back(await edited(3, change))
  expect(ask(work, () => found('differs', { cells: [cell('height', 1, 77)] }))).toEqual([])
  expect(work.settle()).toMatchObject({
    ...{ toSend: 0, groups: { refused: { count }, repeated: { count: 0 } } },
    refusals: [{ code: 'key_twice', count }],
  })
})

it('takes a copy without a mark that says the same for its source, touched or not', async () => {
  const still = await back(await edited(3, (rows) => [...rows, same(rows[0])]))
  expect(ask(still).filter(({ own }) => own === undefined)).toEqual([])
  expect(still.settle()).toMatchObject({
    ...{ toSend: 0, own: { untouched: 3, added: 1 } },
    groups: { repeated: { count: 1 }, refused: { count: 0 }, same: { count: 0 } },
  })
  const touched = await back(
    await edited(3, (rows) => {
      rows[0]?.splice(at('height'), 1, 55)
      return [same(rows[0]), ...rows]
    }),
  )
  const [only, ...others] = ask(touched, () => found('differs', { cells: [cell('height', 1, 55)] }))
  expect([only?.row, only?.own?.mark, others]).toEqual([5, 'MARK-0', []])
  expect(touched.settle()).toMatchObject({ toSend: 1, groups: { repeated: { count: 1 } } })
})

it('finds the source of a copy by its record as well, and lists no row nobody touched', async () => {
  const file = await edited(3, (rows) => [...rows, pasted(rows[0]).with(at('forest'), 'The first')])
  const work = await back(file)
  // The program knows the forest by another name too: both are one record.
  const sent = ask(work, ({ own }) =>
    own === undefined ? found('differs', { cells: [cell('height', 1, 77)] }) : found('same'),
  )
  expect(sent.map(({ row, own }) => [row, own?.touched])).toEqual([
    [4, []],
    [7, undefined],
  ])
  expect(work.settle()).toMatchObject({ toSend: 0, refusals: [{ code: 'key_same', count: 2 }] })

  // Its record is gone by now: that is told of no row nobody has touched.
  const other = await back(file)
  ask(other, ({ own }) => (own === undefined ? {} : { lost: true }))
  expect(other.settle()).toMatchObject({
    ...{ toSend: 1, own: { untouched: 3 } },
    groups: { new: { count: 1 }, lost: { count: 0 } },
  })
  expect(other.list('same', 0, 9)).toEqual([])
})

it('takes copies for two where only a column the person has added sets them apart', async () => {
  const file = await edited(
    2,
    (rows) => {
      const first = (rows[0] ?? []).with(at('height'), 55)
      return [[...first, 30], [...first, 40], ...rows.slice(1)]
    },
    { added: ['Shade of it'] },
  )
  const work = await back(file)
  // What goes nowhere says nothing of the record.
  expect(ask(work)).toHaveLength(1)
  expect(work.settle().groups.repeated.count).toBe(1)
  work.setColumn(at('shade'), null)
  work.setColumn(PATHS.length + 1, 'shade')
  expect(ask(work)).toEqual([])
  expect(work.settle().refusals).toMatchObject([{ code: 'key_twice', count: 2 }])
})

it('forgets the rows of a sheet when another one of the file is chosen', async () => {
  const twice = await edited(2, (rows) => [...rows, (rows[0] ?? []).with(at('height'), 77)])
  const plain = writeXlsx({
    ...{ name: 'Plain', wide: 1 },
    rows: [
      ['Forest', 'Tree no', 'Height', 'Kind'],
      ...[1, 2, 3, 4, 5, 6].map((n) => ['F-1', `T-${String(n)}`, n, 'Oak']),
    ].map((cells) => ({ cells })),
  })
  const books = await Promise.all([openHere(twice), openHere(plain)])
  const work = new SheetWork(() =>
    Promise.resolve({
      sheets: books.flatMap(({ sheets }) => sheets),
      read: (sheet, ...rest) => (books[sheet] as OpenWorkbook).read(0, ...rest),
      close: () => undefined,
    }),
  )
  await work.openFile(twice, { ...SETUP, projectId: 'p1' })
  await work.readSheet(0)
  open(work)
  await work.recognise([])
  expect(ask(work)).toEqual([])
  await work.readSheet(1)
  expect(ask(work, ({ row }) => found('same', { id: String(row) }))).toHaveLength(6)
  expect(work.settle()).toMatchObject({ own: null, refusals: [] })
})

it('takes the piece that stands on a touched link for touched, and no other', async () => {
  const paths = pathsOf(OPENING)
  const place = (path: string): number => paths.indexOf(path) + 1
  const file = await edited(
    2,
    (rows) => {
      rows[0]?.splice(place('forest'), 1, 'F-2')
      return rows
    },
    { setup: OPENING, values: { grove: link('G-1'), seed: link('S-1') } },
  )
  const work = await back(file, [], [], OPENING)
  const [one] = ask(work, () => found('moved', { holders: [], canOpen: true, canRenumber: true }))
  expect(one?.own?.touched.toSorted()).toEqual(['forest', 'grove'])
})

it('ticks nothing of a record that has the number of a lost row', async () => {
  const work = await back(await edited(2, (rows) => rows), [], ['MARK-1'])
  ask(work, () => found('differs', { lost: true, cells: [cell('height', 1, 2)] }))
  const view = work.settle()
  expect(view).toMatchObject({ toSend: 0, groups: { lost: { count: 1 }, differs: { count: 0 } } })
  expect(work.tick({ group: 'lost' }, true).toSend).toBe(1)
})

it('tells of a touched cell whose column is not uploaded, and of a link that was taken out', async () => {
  const { table } = SETUP
  const age = { ...table.columns.find(({ path }) => path === 'height'), path: 'age' } as TableColumn
  const closed = Object.fromEntries(
    Object.entries(age).filter(([name]) => name !== 'write'),
  ) as TableColumn
  const setup = { ...SETUP, table: { ...table, columns: [...table.columns, closed] } }
  const last = pathsOf(setup).indexOf('age') + 1
  const file = await edited(
    3,
    (rows) => {
      rows[0]?.splice(last, 1, 99)
      rows[1]?.splice(at('keepers[0]'), 1, 'Ann')
      return rows
    },
    { setup, values: { age: 7 } },
  )
  const work = await back(file, [], [], setup)
  ask(work, ({ row }) =>
    row === 4
      ? found('same', { id: 'r4' })
      : found('same', { takenOut: [{ path: 'keepers[0]', links: [{ id: 'k', key: 'K-7' }] }] }),
  )
  expect(work.settle()).toMatchObject({ left: 2, toSend: 0 })
  expect(work.leftCells(0, 9)).toMatchObject([
    { row: 4, column: last + 1, path: 'age', code: 'not_loaded', text: '99' },
    { row: 5, path: 'keepers[0]', code: 'taken_out', text: 'K-7' },
  ])
})

it('says which values of a copy the new record does not get, and only of copies', async () => {
  const { table } = SETUP
  const closed = (path: string, more: Partial<TableColumn> = {}): TableColumn => ({
    ...{ path, type: 'number', label: { tr: path, en: path }, name: { tr: path, en: path } },
    ...more,
  })
  const columns = [
    ...table.columns,
    ...[closed('rate'), closed('sum', { type: 'computed' }), closed('forest.size'), closed('none')],
  ]
  const setup = { ...SETUP, table: { ...table, columns } }
  const values = { rate: 20, sum: 5, 'forest.size': 3 }
  const copied = await back(
    await edited(2, (rows) => [...rows, (rows[0] ?? []).with(at('tree'), 'T-9')], {
      setup,
      values,
    }),
    ...([[], [], setup] as const),
  )
  ask(copied, () => found('moved', { holders: [], canOpen: true, canRenumber: true }))
  expect(copied.settle().notCopied).toEqual(['rate'])
  copied.sayMoved({ group: 'copied' }, { do: 'new' })
  copied.nextCompare(null, 9)
  copied.compared([
    { row: 6, links: {}, texts: {}, many: [], kept: [], doubts: [], is: 'new', similar: [] },
  ] as never)
  expect(copied.settle()).toMatchObject({ toSend: 1, notCopied: ['rate'] })

  const renumbered = await back(
    await edited(1, (rows) => rows.map((row) => row.with(at('height'), 50)), { setup, values }),
    ...([[], [], setup] as const),
  )
  ask(renumbered, () => found('differs', { cells: [cell('height', 1, 50)] }))
  expect(renumbered.settle().notCopied).toEqual([])
})

it('counts of rows with another number only those that may have it, and says what is empty of it', async () => {
  const place = (path: string): number => pathsOf(OPENING).indexOf(path) + 1
  const file = await edited(
    3,
    (rows) => {
      rows[0]?.splice(place('tree'), 1, 'T-7')
      rows[1]?.splice(place('tree'), 1, 'T-8')
      rows[2]?.splice(place('grove'), 1, null)
      return rows
    },
    { setup: OPENING, values: { grove: link('G-1') } },
  )
  const work = await back(file, [], [], OPENING)
  ask(work, ({ row }) =>
    found('moved', {
      ...{ holders: [], canOpen: true, canRenumber: row === 4 },
      ...(row === 5 ? { kept: [{ path: 'tree', text: 'T-8' }] } : {}),
    }),
  )
  expect(work.settle()).toMatchObject({
    ...{ groups: { renumbered: { count: 3 } }, moved: { renumber: 1, open: 0 } },
  })
  const [, held, short] = work.list('renumbered', 0, 9).map(({ answer }) => answer)
  expect(held).toMatchObject({ isHeldBeside: true })
  expect(short).toMatchObject({ emptied: ['grove'] })
  expect(work.leftCells(0, 9)).toMatchObject([{ row: 5, path: 'tree', code: 'number_kept' }])
  expect(work.sayMoved({ group: 'renumbered' }, { do: 'renumber' })).toEqual({ rows: 1 })
})

it('asks about a cell an earlier upload of the file has changed, and ticks it only when the person does', async () => {
  const again = { 'MARK-2': ['height'] }
  const as = await back(await edited(3, (rows) => rows), [], [], SETUP, again)
  as.startCompare(false)
  const first = JSON.parse(as.nextCompare(null, 9)?.text ?? '{}') as { fileSource?: string }
  expect(first.fileSource).toBe(SOURCE)
  const work = await back(await edited(3, (rows) => rows), [], [], SETUP, again)
  const [one, ...others] = ask(work, () =>
    found('differs', { cells: [cell('height', 7, 4, { changedSince: true, isAgain: true })] }),
  )
  expect(others).toEqual([])
  expect(one).toMatchObject({ row: 6, own: { touched: ['height'], again: ['height'] } })
  // nobody has touched it, and it is not said that somebody did
  expect(work.settle()).toMatchObject({ toSend: 0, own: { rows: 0, cells: 0, untouched: 2 } })
  // one that was written anew is as any other
  const other = await edited(3, (rows) => {
    rows[2]?.splice(at('height'), 1, 99)
    return rows
  })
  const [touched] = ask(await back(other, [], [], SETUP, again))
  expect(touched?.own).toMatchObject({ touched: ['height'] })
  expect(touched?.own?.again).toBeUndefined()
})

it('says nothing of an empty cell the file had filled before but that it stays', async () => {
  const empty = await edited(2, (rows) => rows)
  const work = await back(empty, [], [], SETUP, { 'MARK-0': ['tree', 'height'] })
  const [one] = ask(work)
  // the old number of the file is no question which record the row is
  expect(one?.own).toMatchObject({ touched: ['tree', 'height'], again: ['tree', 'height'] })
  expect(one?.own?.empty).toBeUndefined()
  expect(work.settle().groups.renumbered.count).toBe(0)
})

it('takes a copied row for the record an earlier upload has opened, with all its cells', async () => {
  const file = await edited(3, (rows) => [
    ...rows,
    (rows[0] ?? []).with(at('tree'), 'T-8').with(at('height'), null),
  ])
  const work = await back(file)
  const [one] = ask(work, () =>
    found('differs', {
      cells: [cell('north.report', 'N-9', 'N-0')],
      fromFile: true,
      clears: [{ path: 'height', now: { value: 1 }, changedSince: false, approval: null }],
    }),
  )
  expect(one?.own?.empty).toContain('height')
  const settled = work.settle()
  expect(settled.groups.copied.count).toBe(0)
  expect(settled).toMatchObject({ toSend: 1, own: { emptied: 1 } })
  // where nothing stands by now, nothing is said of the empty cell
  const other = await back(file)
  ask(other, () => found('same', { fromFile: true }))
  expect(other.settle()).toMatchObject({ toSend: 0, own: { emptied: 0 } })
})

it('writes no row without a mark over a record an earlier upload of the file has changed or opened', async () => {
  const changed = await back(
    await edited(3, (rows) => [...rows, pasted(rows[0])]),
    ...([[], [], SETUP, { 'MARK-0': ['height'] }] as const),
  )
  expect(ask(changed)).toEqual([])
  expect(changed.settle()).toMatchObject({
    ...{ toSend: 0, own: { untouched: 2, added: 1 } },
    refusals: [{ code: 'key_twice', count: 2 }],
  })

  const opened = (rows: Cells[], height: number): Cells[] => {
    const copy = (rows[0] ?? []).with(at('tree'), 'T-8')
    return [...rows, copy, pasted(copy, 'height', height)]
  }
  const apart = await back(await edited(3, (rows) => opened(rows, 77)))
  expect(ask(apart)).toEqual([])
  expect(apart.settle()).toMatchObject({
    ...{ toSend: 0, refusals: [{ code: 'key_twice', count: 2 }] },
  })
  // the same values: one of them is enough, and the record is not asked about
  const alike = await back(await edited(3, (rows) => opened(rows, 1)))
  expect(ask(alike, () => found('same', { fromFile: true }))).toHaveLength(1)
  expect(alike.settle()).toMatchObject({
    ...{ toSend: 0, groups: { repeated: { count: 1 }, copied: { count: 0 } } },
  })
})
