import { describe, expect, it } from 'vitest'
import type { TableColumn } from '../api/views-client.ts'
import type { CompareAnswer } from '../api/imports-schema.ts'
import { targetsOf } from '../grid/paste/targets.ts'
import type { CellValue } from './read/contract.ts'
import { SheetWork, type MappingView, type WorkSetup } from './sheet-work.ts'
import { importTargets } from './targets.ts'
import { bookOf, ENTRY, FILE, SETUP } from './test-import.ts'

// A list whose numbers the program gives and a file brings with it (decision 0034 §3, 230).

const named = (en: string): { readonly tr: string; readonly en: string } => ({ tr: en, en })
const NO: TableColumn = {
  ...{ path: 'no', label: named('No'), name: named('No'), type: 'sequence' },
  ...{ key: true, keyPlace: 0 },
}
const SHARE: TableColumn = {
  ...{ path: 'share', label: named('Share'), name: named('Share'), type: 'number' },
  write: { field: 'share', required: false },
}
const RULES: WorkSetup = {
  ...SETUP,
  table: { recordType: 'rule', columns: [NO, SHARE], lists: {} },
  entry: { ...ENTRY, match: ['no'], columns: {}, isNumbered: true },
}
async function workOn(
  ...rows: readonly (readonly CellValue[])[]
): Promise<{ readonly work: SheetWork; readonly mapping: MappingView }> {
  const work = new SheetWork(bookOf(rows))
  await work.openFile(FILE, RULES)
  return { work, mapping: await work.readSheet(0) }
}
const base = { links: {}, texts: {}, many: [], kept: [], doubts: [] }
const differs = (row: number): CompareAnswer => ({
  ...{ ...base, row, is: 'differs', id: `r${String(row)}`, version: 1, key: 'N-1' },
  ...{ formerKey: null, locked: [] },
  cells: [
    {
      ...{ path: 'share', now: { value: 5 }, next: { value: 10 } },
      ...{ wasEmpty: false, changedSince: false, approval: null },
    },
  ],
})
const sent = (work: SheetWork): readonly object[] => {
  work.startWriting()
  return (JSON.parse(work.nextChunk('me', 1, 400).text) as { rows: object[] }).rows
}

describe('a list whose numbers the program gives', () => {
  it('takes the number of a file for a new record, which no other way of writing does', () => {
    const [no] = importTargets(RULES.table, RULES.entry)
    expect(no).toMatchObject({ only: 'create', spot: { field: 'no' }, rule: { type: 'text' } })
    // an entry that finds its records by something else brings none
    const other = { ...RULES.entry, match: ['share'] }
    expect(importTargets(RULES.table, other)[0]?.spot).toBeNull()
    expect(targetsOf({ columns: [NO], lists: {} })[0]?.canWrite).toBe(false)
  })

  it('cannot be uploaded without the column of its number', async () => {
    const { mapping } = await workOn(['Share', 'Height'], [10, 1])
    expect(mapping.isReady).toBe(false)
  })

  it('sends it with a new one, and lists a row that has none', async () => {
    const { work } = await workOn(['No', 'Share'], ['N-7', 10], [null, 20], [8, 30])
    for (const { question } of work
      .questions()
      .questions.map((one, question) => ({ one, question })))
      work.answer(question, 'leave_rows')
    expect(work.startCompare()).toEqual({ rows: 2 })
    const { rows } = JSON.parse(work.nextCompare(null, 400)?.text ?? '') as {
      rows: readonly { readonly cells: object }[]
    }
    expect(rows.map(({ cells }) => cells)).toEqual([
      { no: { value: 'N-7' }, share: { value: 10 } },
      { no: { value: '8' }, share: { value: 30 } },
    ])
    work.compared([2, 4].map((row) => ({ ...base, row, is: 'new', similar: [] })))
    work.settle()
    const [without] = work.list('refused', 0, 5)
    expect(without).toMatchObject({ row: 3, answer: { code: 'key_none', paths: ['no'] } })
    expect(sent(work)).toMatchObject([
      { values: { no: 'N-7', share: 10 } },
      { values: { no: '8' } },
    ])
  })

  it('offers what differs unticked, and all of it is ticked at once', async () => {
    const { work } = await workOn(['No', 'Share'], ['N-1', 10], ['N-2', 10])
    work.startCompare()
    work.nextCompare(null, 400)
    work.compared([differs(2), differs(3)])
    expect(work.settle()).toMatchObject({ toWrite: 0, groups: { differs: { count: 2 } } })
    expect(work.tick({ group: 'differs' }, true)).toMatchObject({ toWrite: 2 })
    expect(sent(work)).toMatchObject([
      { op: 'update', id: 'r2', changes: { share: 10 } },
      { op: 'update', id: 'r3', changes: { share: 10 } },
    ])
  })
})
