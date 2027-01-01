import { describe, expect, it } from 'vitest'
import type { CompareAnswer } from '../api/imports-schema.ts'
import type { CellValue } from './read/contract.ts'
import { SheetWork } from './sheet-work.ts'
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
async function workOn(...rows: readonly (readonly CellValue[])[]): Promise<SheetWork> {
  const work = new SheetWork(bookOf([[...HEADINGS, 'Keeper 1'], ...rows]))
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

  it('that names several records is written as a text in a new one where nobody chooses', async () => {
    const work = await workOn(['F-1', 'T1', null, 3, 'Oak', 'Ann'])
    asked(work)
    work.compared([isNew(2, { many: [{ path: 'keepers[0]', text: 'Ann', ids: ['a', 'b'] }] })])
    expect(work.settle()).toMatchObject({ red: 1, left: 0, many: [{ count: 1 }] })
    expect(sent(work)[0]?.texts).toEqual({ 'keepers[0]': 'Ann' })
  })

  it('is never a part of the number: nothing of that row is written', async () => {
    const work = await workOn(['F-1', error, null, 3, 'Oak', null])
    expect(asked(work)).toEqual([])
    expect(work.settle()).toMatchObject({ red: 0, groups: { refused: { count: 1 } } })
  })
})
