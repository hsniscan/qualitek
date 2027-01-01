import { describe, expect, it } from 'vitest'
import type { CompareAnswer } from '../api/imports-schema.ts'
import type { CellValue } from './read/contract.ts'
import { SheetWork, type MappingView } from './sheet-work.ts'
import { bookOf, FILE, HEADINGS, SETUP, trees } from './test-import.ts'

type Cells = readonly CellValue[]
async function workOn(
  ...rows: readonly (Cells | null)[]
): Promise<{ readonly work: SheetWork; readonly mapping: MappingView }> {
  const work = new SheetWork(bookOf(rows))
  await work.openFile(FILE, SETUP)
  return { work, mapping: await work.readSheet(0) }
}
interface Asked {
  readonly row: number
  readonly cells: Record<string, unknown>
}
const asked = (work: SheetWork): readonly Asked[] =>
  (JSON.parse(work.nextCompare(null, 400)?.text ?? '{"rows":[]}') as { rows: Asked[] }).rows
const base = { links: {}, texts: {}, many: [], kept: [], doubts: [] }
const isNew = (row: number, more: Partial<CompareAnswer> = {}): CompareAnswer =>
  ({ ...base, row, is: 'new', similar: [], ...more }) as CompareAnswer
interface Sent {
  readonly op: string
  readonly values?: object
  readonly changes?: object
}
const sent = (work: SheetWork): readonly Sent[] => {
  work.startWriting()
  return (JSON.parse(work.nextChunk('me', 1, 400).text) as { rows: Sent[] }).rows
}

describe('the heading and where the columns go', () => {
  it('finds the heading under a title, by the names of the table and of the entry', async () => {
    const { mapping } = await workOn(
      ['Trees of the north'],
      ['Forest', 'TREE NUMBER', 'mt.', 'Colour'],
      ['F-1', 'T1', 3, 'red'],
    )
    expect(mapping.place).toEqual({ first: 1, rows: 1 })
    expect(mapping.columns.map(({ path, why }) => path ?? why)).toEqual([
      ...['forest', 'tree', 'height', 'no_such_column'],
    ])
    expect(mapping).toMatchObject({ isReady: true, dataRows: 1 })
  })

  it('tells two columns of one name apart by the heading over them', async () => {
    const { mapping } = await workOn(
      ['Forest', 'Tree no', 'North', 'South', null],
      [null, null, 'Report no', 'Report no', 'Height'],
      ['F-1', 'T1', 'R-1', 'R-2', 3],
    )
    expect(mapping.columns.slice(0, 4).map(({ path }) => path)).toEqual([
      ...['forest', 'tree', 'north.report', 'south.report'],
    ])
    expect(mapping.isReady).toBe(true)
  })

  it('does not go on past a heading that several columns of the table are called', async () => {
    const { work, mapping } = await workOn(['Forest', 'Tree no', 'Report no'], ['F-1', 'T1', 'R-1'])
    expect(mapping.columns[2]).toMatchObject({ path: null, why: 'twice_in_table' })
    expect(mapping).toMatchObject({ isReady: false, open: [2] })
    expect(work.setColumn(2, 'south.report')).toMatchObject({ isReady: true, open: [] })
    expect(work.setColumn(2, null)).toMatchObject({ isReady: true, open: [] })
  })

  it('asks about a further name of the entry that stands under the heading of other columns', async () => {
    const rows = (over: string): readonly (Cells | null)[] => [
      ['Forest', 'Tree no', over, null],
      [null, null, 'Mt.', 'Kind'],
      ['F-1', 'T1', 3, 'Oak'],
    ]
    const { work, mapping } = await workOn(...rows('South'))
    expect(mapping.columns[2]).toMatchObject({
      path: null,
      why: 'under_another',
      isElsewhere: true,
    })
    expect(mapping).toMatchObject({ isReady: false, open: [2] })
    expect(work.setColumn(2, 'height')).toMatchObject({ isReady: true, open: [] })
    // A heading the table does not have says nothing against it.
    const { mapping: other } = await workOn(...rows('Measured'))
    expect(other.columns[2]).toMatchObject({ path: 'height', isElsewhere: false })
    expect(other.isReady).toBe(true)
    // Its own one is no other.
    const own = new SheetWork(bookOf(rows('South')))
    const entry = { ...SETUP.entry, columns: { 'TREE NUMBER': 'tree', 'MT.': 'south.report' } }
    await own.openFile(FILE, { ...SETUP, entry })
    expect((await own.readSheet(0)).columns[2]?.path).toBe('south.report')
  })

  it('asks about every column of a heading that comes twice, with its first values', async () => {
    const { work, mapping } = await workOn(
      ['Forest', 'Tree no', 'Report no', 'Report no'],
      ['F-1', 'T1', 'R-1', null],
      ['F-1', 'T2', 'R-3', 'R-4'],
    )
    expect(mapping).toMatchObject({ isReady: false, open: [2, 3] })
    expect(mapping.columns[2]).toMatchObject({ path: null, samples: ['R-1', 'R-3'] })
    expect(work.setColumn(2, 'north.report').isReady).toBe(false)
    expect(work.setColumn(3, null).isReady).toBe(true)
  })
})

describe('the cells of a file', () => {
  it('are sent as the field takes them, an empty one not at all, and what does not fit is listed (X17)', async () => {
    const { work } = await workOn(
      [...HEADINGS, 'Keeper 1'],
      ['F-1', { text: '001', number: 1 }, { date: '2026-03-01' }, 1.125, 'Oak', 'Ann'],
      ['F-1', 7, 'soon', { number: 5, format: '0.0"x"' }, 'Oak', null],
      ['F-1', 'T3', { error: '#N/A' }, { error: 'no_value' }, 'Palm', '#'],
    )
    // "Palm" is asked about first (spelling-work.test.ts).
    const [palm] = work.questions().spellings.lists.flatMap((list) => list.asked)
    expect(work.saySpelling(palm?.id ?? '', null).isReady).toBe(true)
    work.startCompare()
    const rows = asked(work)
    expect(rows[0]).toEqual({
      ...{ row: 2, as: null },
      cells: {
        ...{ forest: { ref: 'F-1' }, tree: { value: '001' }, planted: { value: '2026-03-01' } },
        ...{ height: { value: 1.125 }, kind: { value: 'oak' }, 'keepers[0]': { ref: 'Ann' } },
      },
    })
    expect(rows[1]?.cells).toMatchObject({ tree: { value: '7' }, height: { value: 5 } })
    expect(Object.keys(rows[1]?.cells ?? {})).toEqual([
      ...['forest', 'tree', 'planted', 'height', 'kind'],
    ])
    expect(rows[1]?.cells.planted).toEqual({ text: 'soon' })
    work.compared([
      isNew(2, { links: { forest: 'f', 'keepers[0]': 'k' } }),
      isNew(3, { links: { forest: 'f' } }),
      {
        ...base,
        row: 4,
        is: 'refused',
        code: 'required',
        fields: [{ path: 'height', code: 'required' }],
      },
    ])
    const view = work.settle()
    expect(view).toMatchObject({ toWrite: 2, groups: { refused: { count: 1 } } })
    expect(work.leftCells(0, 10).map(({ row, column, code }) => [row, column, code])).toEqual([
      ...[
        [4, 3, 'formula_error'],
        [4, 4, 'no_value'],
        [4, 5, 'unknown_option'],
        [4, 6, 'too_narrow'],
      ],
    ])
    expect(sent(work)[0]).toMatchObject({
      ...{ op: 'create', type: 'tree', row: 2 },
      values: {
        ...{ forest: { id: 'f' }, tree: '001', planted: '2026-03-01', height: 1.125, kind: 'oak' },
        keepers: { set: [{ slot: 0, id: 'k', name: { tr: 'Keeper 1 tr', en: 'Keeper 1' } }] },
      },
    })
  })

  it('asks what is asked of a paste: the order of the days, and whether 0.25 is a quarter', async () => {
    const { work } = await workOn(
      ['Forest', 'Tree no', 'Planted', 'Shade'],
      ['F-1', 'T1', '03.04.2026', 0.25],
      ['F-1', 'T2', '05.04.2026', '%40'],
    )
    const { questions } = work.questions()
    expect(questions.map(({ doubt }) => doubt.kind)).toEqual(['date_order', 'percent'])
    work.answer(0, 'day')
    expect(work.answer(1, 'share').isReady).toBe(true)
    work.startCompare()
    expect(asked(work).map(({ cells }) => [cells.planted, cells.shade])).toEqual([
      [{ value: '2026-04-03' }, { value: 25 }],
      [{ value: '2026-04-05' }, { value: 40 }],
    ])
  })

  it('writes a number that names nothing as it stands, and shows it red', async () => {
    const { work } = await workOn(
      [...HEADINGS, 'Keeper 1'],
      ['F-1', 'T1', null, null, 'Oak', 'Nobody'],
      ['F-1', 'T2', null, null, 'Oak', null],
    )
    work.startCompare()
    asked(work)
    work.compared([
      isNew(2, { links: { forest: 'f' }, texts: { 'keepers[0]': 'Nobody' } }),
      isNew(3, { links: { forest: 'f' }, texts: { kind: 'Oak' } }),
    ])
    expect(work.settle()).toMatchObject({ toWrite: 2, red: 2, left: 0 })
    expect(work.redCells(0, 5)[0]).toMatchObject({ row: 2, code: 'undefined', text: 'Nobody' })
    expect(sent(work)[0]?.values).not.toHaveProperty('keepers')
  })
})

describe('one number in several rows', () => {
  it('is found 5,000 rows apart before anything is sent: none is written where they differ (X16)', async () => {
    const rows = trees(5002).map((cells, at) => {
      if (at === 5001) return ['f-1', 't1', { date: '2026-03-01' }, 44, 'Oak']
      return at === 5000 ? (trees(2)[1] ?? cells) : cells
    })
    const { work } = await workOn(HEADINGS, ...rows)
    expect(work.startCompare()).toEqual({ rows: 4999 })
    const { groups } = work.settle()
    expect(groups.refused.count).toBe(2)
    expect(groups.repeated.count).toBe(1)
    const list = work.list('refused', 0, 10)
    expect(list.map(({ row, answer }) => [row, 'code' in answer && answer.code])).toEqual([
      [2, 'key_twice'],
      [5003, 'key_twice'],
    ])
  }, 20_000)

  it('is also found when two spellings turn out to be one record', async () => {
    const { work } = await workOn(
      HEADINGS,
      ['F-1', 'T1', null, 1, 'Oak'],
      ['Forest 1', 'T1', null, 2, 'Oak'],
    )
    expect(work.startCompare().rows).toBe(2)
    asked(work)
    work.compared([isNew(2, { links: { forest: 'f' } }), isNew(3, { links: { forest: 'f' } })])
    expect(work.settle()).toMatchObject({ toWrite: 0, groups: { refused: { count: 2 } } })
  })
})

describe('the groups', () => {
  const found = (row: number, more: object): CompareAnswer => ({
    ...{ ...base, row, is: 'differs', id: `t${String(row)}`, version: 3, key: 'k' },
    ...{ formerKey: null, cells: [], locked: [], ...more },
  })
  const cell = (path: string, next: unknown, changedSince = false): object => ({
    ...{ path, now: null, next: { value: next }, wasEmpty: true, changedSince, approval: null },
  })

  it('come unticked where the person has to look: old numbers, alike ones, the bin, changed since (X19, X37)', async () => {
    const { work } = await workOn(HEADINGS, ...trees(6))
    work.startCompare()
    asked(work)
    const alike = { id: 'x', key: 'T-1', why: 'spelling', stoodIn: false, canWrite: true } as const
    work.compared([
      isNew(2),
      isNew(3, { similar: [alike] }),
      { ...base, row: 4, is: 'binned', key: 'k' },
      found(5, { formerKey: 'old', cells: [cell('height', 1)] }),
      found(6, { cells: [cell('height', 1), cell('kind', 'pine', true)] }),
      found(7, { cells: [], locked: ['height'] }),
    ])
    const one = { count: 1, ticked: 0 }
    expect(work.settle()).toMatchObject({
      groups: {
        ...{ new: { count: 1, ticked: 1 }, similar: one, binned: one, former: one, same: one },
        differs: { count: 1, ticked: 1 },
      },
      ...{ toWrite: 2, left: 1 },
    })
    expect(sent(work)[1]).toEqual({
      ...{ op: 'update', id: 't6', type: 'tree', version: 3, row: 6, changes: { height: 1 } },
    })
    // The last word counts: the whole group, then one cell of it.
    work.tick({ group: 'differs' }, true)
    work.tick({ index: 4, path: 'height' }, false)
    // What somebody has changed since is ticked by itself only.
    expect(work.list('differs', 0, 5)[0]?.tickedCells).toEqual([])
    expect(work.lines('since', 0, 5)).toMatchObject([
      { index: 4, row: 6, key: ['F-1', 'T5'], text: 'Oak', isTicked: false },
    ])
    expect(work.tick({ index: 4, path: 'kind' }, true).since).toBe(1)
    expect(work.lines('since', 0, 5)[0]?.isTicked).toBe(true)
    expect(work.lines('empty', 0, 5)).toMatchObject([{ index: 4, cell: { path: 'height' } }])
    expect(work.lines('changed', 0, 5)).toEqual([])
    expect(work.lines('former', 0, 5)).toMatchObject([{ index: 3, row: 5, keyNow: 'k' }])
    expect(work.tick({ group: 'binned' }, true).toWrite).toBe(3)
    expect(work.tick({ group: 'same' }, true).toWrite).toBe(3)
  })

  it('tell of an hour that a field of days does not keep, and write the day', async () => {
    const { work } = await workOn(
      HEADINGS,
      ['F-1', 'T1', { date: '2026-03-01T14:30:00' }, 1, 'Oak'],
      ['F-1', 'T2', { date: '2026-03-01T00:00:00' }, 1, 'Oak'],
    )
    work.startCompare()
    asked(work)
    work.compared([isNew(2, { links: { forest: 'f' } }), isNew(3, { links: { forest: 'f' } })])
    expect(work.settle()).toMatchObject({ toWrite: 2, left: 1 })
    expect(work.leftCells(0, 5)).toEqual([
      {
        ...{ row: 2, column: 3, path: 'planted', code: 'hour_dropped' },
        text: '2026-03-01 14:30:00',
      },
    ])
    expect(sent(work)[0]).toMatchObject({ values: { planted: '2026-03-01' } })
  })

  it('asks once for a field that new rows need, and asks the server about those rows only', async () => {
    const { work } = await workOn(['Forest', 'Tree no'], ['F-1', 'T1'], ['F-1', 'T2'])
    work.startCompare()
    asked(work)
    const fields = [{ path: 'kind', code: 'required' }]
    work.compared([
      { ...base, row: 2, is: 'same', id: 'a', version: 1, key: 'k' },
      { ...base, row: 3, is: 'refused', code: 'required', fields },
    ])
    expect(work.settle().required).toEqual([{ path: 'kind', count: 1, given: null }])
    expect(work.fillRequired('kind', 'palm')).toBe(false)
    expect(work.fillRequired('kind', 'Pine')).toBe(true)
    expect(asked(work)).toMatchObject([{ row: 3, cells: { kind: { value: 'pine' } } }])
    work.compared([isNew(3, { links: { forest: 'f' } })])
    expect(work.settle()).toMatchObject({
      ...{ toWrite: 1, required: [{ path: 'kind', count: 1, given: 'Pine' }] },
    })
    expect(sent(work)[0]?.values).toEqual({ forest: { id: 'f' }, tree: 'T2', kind: 'pine' })
    // It may be another one until it is written.
    expect(work.fillRequired('kind', 'Oak')).toBe(true)
    expect(asked(work)).toMatchObject([{ row: 3, cells: { kind: { value: 'oak' } } }])
  })

  it('writes the record the person chose of several that have the number', async () => {
    const { work } = await workOn(
      [...HEADINGS, 'Keeper 1'],
      [...['F-1', 'T1', null, null, 'Oak', 'Ann']],
    )
    work.startCompare()
    asked(work)
    const many = [{ path: 'keepers[0]', text: 'Ann', ids: ['k1', 'k2'] }]
    work.compared([isNew(2, { links: { forest: 'f' }, many })])
    const [question] = work.settle().many
    expect(question).toMatchObject({ ...many[0], count: 1, company: null, chosen: null })
    expect(work.redCells(0, 1)).toMatchObject([{ code: 'many' }])
    work.choose(question?.key ?? '', 'k2')
    expect(asked(work)[0]?.cells['keepers[0]']).toEqual({ value: 'k2' })
    work.compared([isNew(2, { links: { forest: 'f' } })])
    expect(work.settle()).toMatchObject({ left: 0, many: [{ count: 1, chosen: 'k2' }] })
    expect(sent(work)[0]?.values).toMatchObject({ keepers: { set: [{ slot: 0, id: 'k2' }] } })
  })

  it('applies an answer to the records it was given for only, when another answer leaves fewer', async () => {
    const { work } = await workOn(
      [...HEADINGS, 'Keeper 1'],
      [...['Wood', 'T1', null, null, 'Oak', 'Ann']],
    )
    const forest = { path: 'forest', text: 'Wood', ids: ['f1', 'f2'] }
    const keeper = (...ids: string[]): typeof forest => ({ path: 'keepers[0]', text: 'Ann', ids })
    /** Of the forest `f1` two of the three keepers. */
    const say = (): Record<string, unknown> => {
      const cells = asked(work)[0]?.cells ?? {}
      const isChosen = 'value' in (cells.forest as object)
      const isKept = 'value' in (cells['keepers[0]'] as object)
      const many = [
        ...(isChosen ? [] : [forest]),
        ...(isKept ? [] : [isChosen ? keeper('k1', 'k2') : keeper('k1', 'k2', 'k3')]),
      ]
      const found = { is: 'same', id: 't', version: 1, key: 'k', party: 'o' } as const
      work.compared([{ ...base, ...found, row: 2, many }])
      return cells
    }
    const whole = (): Record<string, unknown> => {
      let last: Record<string, unknown> = {}
      while (work.nextCompare(null, 400) !== null) last = say()
      return last
    }
    const choose = (path: string, id: string): void => {
      const all = work.settle().many
      work.choose(all.find((one) => one.path === path)?.key ?? '', id)
      whole()
    }
    work.startCompare()
    whole()
    choose('keepers[0]', 'k3')
    choose('forest', 'f1')
    expect(work.settle().many.map(({ ids, chosen }) => [ids.length, chosen])).toEqual([
      [2, 'f1'],
      [2, null],
    ])
    choose('keepers[0]', 'k1')
    work.startCompare()
    expect(whole()).toMatchObject({ forest: { value: 'f1' }, 'keepers[0]': { value: 'k1' } })
  })
})
