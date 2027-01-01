import { describe, expect, it } from 'vitest'
import type { CompareAnswer } from '../api/imports-schema.ts'
import type { CellValue } from './read/contract.ts'
import { SheetWork, type WorkSetup } from './sheet-work.ts'
import { bookOf, FILE, HEADINGS, SETUP } from './test-import.ts'

// What does not fit its field is written as it stands, and stays red (decision 0034 §4a; X15, X42).

interface Row {
  readonly row: number
  readonly cells: Record<string, unknown>
  readonly op?: string
  readonly values?: object
  readonly changes?: object
  readonly texts?: Record<string, string>
}
const rowsIn = (text: string | undefined): readonly Row[] =>
  (JSON.parse(text ?? '{"rows":[]}') as { rows: Row[] }).rows
const workOn = (...rows: readonly (readonly CellValue[])[]): Promise<SheetWork> =>
  workOf('Keeper 1', rows)
async function workOf(last: string, rows: readonly (readonly CellValue[])[]): Promise<SheetWork> {
  const work = new SheetWork(bookOf([[...HEADINGS, last], ...rows]))
  await work.openFile(FILE, SETUP)
  await work.readSheet(0)
  work.startCompare()
  return work
}
const asked = (work: SheetWork): readonly Row[] => rowsIn(work.nextCompare(null, 400)?.text)
const sent = (work: SheetWork): readonly Row[] => {
  work.startWriting()
  return rowsIn(work.nextChunk('me', 1, 400).text)
}
const base = { links: { forest: 'f' }, texts: {}, many: [], kept: [], doubts: [] }
const isNew = (row: number, more: object = {}): CompareAnswer => ({
  ...base,
  row,
  is: 'new',
  similar: [],
  ...more,
})
const isThere = (row: number, more: object): CompareAnswer =>
  ({
    ...{ ...base, row, id: `t${String(row)}`, version: 3, key: 'F-1/T1', formerKey: null },
    ...{ locked: [], cells: [], ...more },
  }) as unknown as CompareAnswer
const error = { error: '#N/A' } as const

describe('a cell that does not fit its column', () => {
  it('is asked about and written as the text it is, apart from what is not written', async () => {
    const work = await workOn(
      ['F-1', 'T1', error, 'tall', 'Palm', 'Nobody'],
      ['F-1', 'T2', null, { error: 'no_value' }, 'Oak', null],
    )
    const [first, second] = asked(work)
    expect(first?.cells).toMatchObject({
      ...{ planted: { text: '#N/A' }, height: { text: 'tall' }, kind: { text: 'Palm' } },
      'keepers[0]': { ref: 'Nobody' },
    })
    // There is nothing to write of a formula without its result.
    expect(second?.cells).not.toHaveProperty('height')
    const texts = { planted: '#N/A', height: 'tall', kind: 'Palm', 'keepers[0]': 'Nobody' }
    work.compared([isNew(2, { texts }), isNew(3)])
    // A required field with a text is not an empty one.
    expect(work.settle()).toMatchObject({ toWrite: 2, red: 4, left: 1, required: [] })
    expect(work.leftCells(0, 5)).toMatchObject([{ row: 3, path: 'height', code: 'no_value' }])
    expect(work.redCells(0, 9).map(({ path, code }) => [path, code])).toEqual([
      ...[
        ['planted', 'formula_error'],
        ['height', 'wrong_type'],
        ['kind', 'unknown_option'],
        ['keepers[0]', 'undefined'],
      ],
    ])
    expect(work.redCells(1, 1)).toMatchObject([{ row: 2, column: 4, text: 'tall' }])
    const [row] = sent(work)
    expect(row?.texts).toEqual(texts)
    expect(Object.keys(row?.values ?? {})).toEqual(['forest', 'tree'])
  })

  it('leaves a value that stands there alone, and is the same the second time (X15)', async () => {
    const work = await workOn(
      ['F-1', 'T1', 'soon', null, 'Oak', null],
      ['F-1', 'T2', 'soon', null, 'Oak', null],
    )
    asked(work)
    work.compared([
      isThere(2, { is: 'same', kept: [{ path: 'planted', text: 'soon' }] }),
      isThere(3, { is: 'same' }),
    ])
    expect(work.settle()).toMatchObject({
      toWrite: 0,
      red: 0,
      left: 1,
      groups: { same: { count: 2 } },
    })
    expect(work.leftCells(0, 5)).toMatchObject([{ row: 2, code: 'kept' }])
  })

  it('in a record that is there is ticked like a value, and unticked it is not written', async () => {
    const work = await workOn(['F-1', 'T1', 'soon', 3, 'Oak', null])
    asked(work)
    const more = { wasEmpty: true, changedSince: false, approval: null, now: null }
    work.compared([
      isThere(2, {
        ...{ is: 'differs', texts: { planted: 'soon' } },
        cells: [
          { ...more, path: 'planted', next: { text: 'soon' } },
          { ...more, path: 'height', next: { value: 3 } },
        ],
      }),
    ])
    expect(work.settle()).toMatchObject({ red: 1, left: 0 })
    expect(sent(work)[0]).toMatchObject({ texts: { planted: 'soon' }, changes: { height: 3 } })
    expect(work.tick({ group: 'differs', path: 'planted' }, false)).toMatchObject({ red: 0 })
    expect(sent(work)[0]).not.toHaveProperty('texts')
  })

  it('is listed as not written when a value came there meanwhile', async () => {
    const work = await workOn(['F-1', 'T1', 'soon', 3, 'Oak', null])
    asked(work)
    work.compared([isNew(2, { texts: { planted: 'soon' } })])
    expect(work.settle()).toMatchObject({ red: 1, left: 0 })
    sent(work)
    const nothing = { written: [], unchanged: [], refused: [], proposed: 0, replayed: false }
    const kept = [{ id: 'x', row: 2, path: 'planted' }]
    work.chunkWritten({ ...nothing, part: 1, kept } as unknown as Parameters<
      typeof work.chunkWritten
    >[0])
    expect(work.view()).toMatchObject({ red: 0, left: 1 })
  })

  it('of a row that was refused is not among those that were written', async () => {
    const work = await workOn(
      ['F-1', 'T1', 'soon', 3, 'Oak', null],
      ['F-1', 'T2', 'later', 3, 'Oak', null],
    )
    asked(work)
    const texts = (planted: string): object => ({ texts: { planted } })
    work.compared([isNew(2, texts('soon')), isNew(3, texts('later'))])
    expect(work.settle()).toMatchObject({ red: 2 })
    sent(work)
    const refused = [{ id: 'x', row: 2, code: 'version_conflict', fields: [] }]
    const answer = { ...{ written: ['y'], unchanged: [], kept: [], proposed: 0 }, replayed: false }
    work.chunkWritten({ ...answer, part: 1, refused } as unknown as Parameters<
      typeof work.chunkWritten
    >[0])
    expect(work.view()).toMatchObject({ red: 1 })
    expect(work.redCells(0, 9)).toMatchObject([{ row: 3, text: 'later' }])
    // Sent once more it has its text.
    expect(sent(work)[0]?.texts).toEqual({ planted: 'soon' })
  })

  it('that names several records is written as a text in a new one where nobody chooses', async () => {
    const work = await workOn(['F-1', 'T1', null, 3, 'Oak', 'Ann'])
    asked(work)
    work.compared([isNew(2, { many: [{ path: 'keepers[0]', text: 'Ann', ids: ['a', 'b'] }] })])
    expect(work.settle()).toMatchObject({ red: 1, left: 0, many: [{ count: 1 }] })
    expect(sent(work)[0]?.texts).toEqual({ 'keepers[0]': 'Ann' })
  })

  it('that a new record cannot hold as a text is listed as not written', async () => {
    const work = await workOf('North, Report no', [['F-1', 'T1', null, 3, 'Oak', 'R-1']])
    asked(work)
    work.compared([isNew(2, { texts: { 'north.report': 'R-1' } })])
    expect(work.settle()).toMatchObject({ toWrite: 1, red: 0, left: 1 })
    expect(work.leftCells(0, 5)).toMatchObject([{ path: 'north.report', code: 'unfit' }])
  })

  it('is never a part of the number: nothing of that row is written', async () => {
    const work = await workOn(['F-1', error, null, 3, 'Oak', null])
    expect(asked(work)).toEqual([])
    expect(work.settle()).toMatchObject({ red: 0, groups: { refused: { count: 1 } } })
  })
})

// Whose a record is says who sees it: where that is not known for certain nothing of a new record is written (§4).
describe('whose a new record is', () => {
  it('cannot be read: the row is not asked about and not written', async () => {
    const work = await workOf('Owner', [['F-1', 'T1', null, 3, 'Oak', error]])
    expect(asked(work)).toEqual([])
    const refusals = [{ code: 'party_unknown', fields: [{ path: 'owner' }], count: 1 }]
    expect(work.settle()).toMatchObject({ toWrite: 0, red: 0, refusals })
  })

  it('is never written as a text', async () => {
    const work = await workOf('Owner', [['F-1', 'T1', null, 3, 'Oak', 'Nobody Co']])
    asked(work)
    work.compared([isNew(2, { texts: { owner: 'Nobody Co' } })])
    expect(work.settle()).toMatchObject({ red: 0, left: 1 })
    expect(sent(work)[0]).not.toHaveProperty('texts')
  })

  it('fits several companies: the row is written only when somebody says which', async () => {
    const work = await workOf('Owner', [
      ['F-1', 'T1', null, 3, 'Oak', 'North'],
      ['F-1', 'T2', null, 3, 'Oak', null],
    ])
    asked(work)
    const many = [{ path: 'owner', text: 'North', ids: ['n1', 'n2'] }]
    work.compared([isNew(2, { party: null, many }), isNew(3, { party: null })])
    const view = work.settle()
    const refusals = [{ code: 'party_many', fields: [{ path: 'owner' }], count: 1 }]
    expect(view).toMatchObject({ toWrite: 1, red: 0, refusals })
    expect(view.many).toMatchObject([{ path: 'owner', text: 'North', count: 1, chosen: null }])
    expect(sent(work).map(({ row }) => row)).toEqual([3])
    work.choose(view.many[0]?.key ?? '', 'n2')
    expect(asked(work)[0]?.cells['owner']).toEqual({ value: 'n2' })
    work.compared([isNew(2, { party: 'n2', links: { forest: 'f', owner: 'n2' } })])
    expect(work.settle()).toMatchObject({ toWrite: 2, refusals: [] })
    expect(sent(work)[0]?.values).toMatchObject({ owner: 'n2' })
  })

  it('is another one than the company of a record that is there: nothing of the row is ticked', async () => {
    const work = await workOf('Owner', [['F-1', 'T1', null, 3, 'Oak', 'North']])
    asked(work)
    const more = { wasEmpty: true, changedSince: false, approval: null, now: null }
    work.compared([
      isThere(2, {
        ...{ is: 'differs', many: [{ path: 'owner', text: 'North', ids: ['n1', 'n2'] }] },
        cells: [{ ...more, path: 'height', next: { value: 3 } }],
      }),
    ])
    expect(work.settle()).toMatchObject({
      ...{ toWrite: 0, left: 1, groups: { elsewhere: { count: 1, ticked: 0 } } },
    })
    expect(work.leftCells(0, 5)).toMatchObject([{ path: 'owner', code: 'many' }])
  })
})

// One cell may name several records of a list of links (8-7d).
describe('a cell of a list of links', () => {
  const both = { tr: 'Woods', en: 'Woods' }
  const LISTED: WorkSetup = {
    ...SETUP,
    table: {
      ...SETUP.table,
      columns: [
        ...SETUP.table.columns,
        {
          ...{ path: 'woods', label: both, name: both, type: 'link' },
          write: { field: 'woods', required: false, link: true, many: true },
        },
      ],
    },
  }
  const woodsOf = async (...texts: readonly string[]): Promise<SheetWork> => {
    const rows = texts.map((text, at) => ['F-1', `T${String(at)}`, null, null, 'Oak', text])
    const work = new SheetWork(bookOf([[...HEADINGS, 'Woods'], ...rows]))
    await work.openFile(FILE, LISTED)
    await work.readSheet(0)
    work.startCompare()
    return work
  }
  const cell = (more: object): object => ({
    ...{ path: 'woods', now: null, next: { value: ['a'] }, wasEmpty: true, changedSince: false },
    ...{ approval: null, ...more },
  })
  const asks = (...texts: readonly string[]): object => ({
    many: texts.map((text) => ({
      path: 'woods',
      text,
      ids: [1, 2].map((n) => `${text.toUpperCase()} ${String(n)}`),
    })),
  })

  it('goes as it is written, also on several lines, and all it names is linked', async () => {
    const work = await woodsOf('W-1\nW-2', 'W-1, W-2')
    expect(asked(work).map(({ cells }) => cells['woods'])).toEqual([
      { ref: 'W-1\nW-2' },
      { ref: 'W-1, W-2' },
    ])
    work.compared([
      isNew(2, { links: { forest: 'f', woods: ['a', 'b'] } }),
      isThere(3, { is: 'differs', cells: [cell({ next: { value: ['b'] } })] }),
    ])
    expect(work.settle()).toMatchObject({ toWrite: 2, red: 0, left: 0, drops: 0 })
    const [first, second] = sent(work)
    expect(first?.values).toMatchObject({ woods: { replace: [{ id: 'a' }, { id: 'b' }] } })
    expect(second?.changes).toEqual({ woods: { add: [{ id: 'b' }], remove: [] } })
  })

  it('stays red as a whole where one of them is not found, and is the same the second time', async () => {
    const work = await woodsOf('W-1, W-9', 'W-1, W-9', 'W-1, W-9')
    asked(work)
    const text = 'W-1, W-9'
    work.compared([
      isNew(2, { texts: { woods: text } }),
      isThere(3, { is: 'differs', texts: { woods: text }, cells: [cell({ next: { text } })] }),
      isThere(4, { is: 'same' }),
    ])
    expect(work.settle()).toMatchObject({ toWrite: 2, red: 2, left: 0 })
    expect(work.redCells(0, 5)).toMatchObject([
      { row: 2, path: 'woods', text, code: 'undefined' },
      { row: 3, path: 'woods', text, code: 'undefined' },
    ])
    expect(sent(work).map(({ texts }) => texts)).toEqual([{ woods: text }, { woods: text }])
  })

  it('asks for each part that several are called by, and goes with all that was chosen', async () => {
    const work = await woodsOf('W-1, W-2', 'w-2')
    asked(work)
    work.compared([isNew(2, asks('W-1', 'W-2')), isNew(3, asks('w-2'))])
    const view = work.settle()
    expect(view).toMatchObject({
      ...{
        red: 2,
        many: [
          { text: 'W-1', count: 1 },
          { text: 'W-2', count: 2 },
        ],
      },
    })
    // Nobody has chosen: the whole of the cell is written, not the part.
    expect(sent(work)[0]?.texts).toEqual({ woods: 'W-1, W-2' })
    work.choose(view.many[0]?.key ?? '', 'W-1 1')
    // However the text is written (the server reads it so).
    const chosen = { 'w-1': 'W-1 1' }
    expect(asked(work)[0]?.cells['woods']).toEqual({ ref: 'W-1, W-2', chosen })
    work.compared([isNew(2, asks('W-2'))])
    const [, second] = work.settle().many
    expect(second).toMatchObject({ text: 'W-2', count: 2 })
    work.choose(second?.key ?? '', 'W-2 1')
    expect(asked(work).map(({ cells }) => cells['woods'])).toEqual([
      { ref: 'W-1, W-2', chosen: { ...chosen, 'w-2': 'W-2 1' } },
      { ref: 'w-2', chosen: { 'w-2': 'W-2 1' } },
    ])
    work.compared([
      isNew(2, { links: { forest: 'f', woods: ['W-1 1', 'W-2 1'] } }),
      isNew(3, { links: { forest: 'f', woods: ['W-2 1'] } }),
    ])
    expect(work.settle()).toMatchObject({
      ...{ red: 0, many: [{ chosen: 'W-1 1' }, { chosen: 'W-2 1' }] },
    })
  })

  it('is not asked about for ever where the server does not take what was chosen', async () => {
    const work = await woodsOf('W-1, W-2')
    asked(work)
    work.compared([isNew(2, asks('W-1'))])
    work.choose(work.settle().many[0]?.key ?? '', 'W-1 1')
    asked(work)
    work.compared([isNew(2, asks('W-1'))])
    expect(asked(work)).toEqual([])
  })

  it('that would take a number out of the red text is ticked by itself alone, and says so', async () => {
    const work = await woodsOf('W-1, W-2', 'W-1')
    asked(work)
    const now = { text: 'W-1, W-9' }
    work.compared([
      isThere(2, { is: 'differs', cells: [cell({ now, drops: ['W-9'] })] }),
      isThere(3, { is: 'differs', cells: [cell({ now: { text: 'W-1' } })] }),
    ])
    expect(work.settle()).toMatchObject({ drops: 1, toWrite: 1 })
    expect(work.tick({ group: 'differs' }, true)).toMatchObject({ toWrite: 1 })
    const [line] = work.lines('drops', 0, 5)
    expect(line).toMatchObject({ row: 2, isTicked: false, cell: { drops: ['W-9'] } })
    expect(work.lines('empty', 0, 5)).toHaveLength(1)
    expect(work.tick({ index: 0, path: 'woods' }, true)).toMatchObject({ toWrite: 2 })
    expect(sent(work).map(({ changes }) => changes)).toEqual([
      { woods: { add: [{ id: 'a' }], remove: [], drops: 'W-1, W-9' } },
      { woods: { add: [{ id: 'a' }], remove: [] } },
    ])
  })
})
