// @vitest-environment node
import { expect, it } from 'vitest'
import type { SavedMapping } from '../../api/imports-schema.ts'
import { xlsxOf } from '../read/xlsx.test-support.ts'
import type { SheetWork } from '../sheet-work.ts'
import { HEADINGS, sheetOf } from '../test-import.ts'
import { REASON_HEADINGS, withoutReasons } from './reason-column.ts'
import { compareAll, fileOf, rowsOf, workOn } from './test-problems.ts'

// The file of the rows of which something is not written, read by the reader of the upload (decision 0034, X31).

type Rows = Parameters<typeof xlsxOf>[0]
const WHY = REASON_HEADINGS.tr
const made = (...rows: Rows): Blob => new Blob([xlsxOf(rows)])

/** The mapping as the server keeps it for the next upload. */
async function savedOf(work: SheetWork): Promise<SavedMapping> {
  const kept = await work.mappingToKeep(null)
  if (kept === null) throw new Error('nothing to keep')
  const { headerHash, document } = kept
  const usedAt = '2026-12-31T09:00:00Z'
  return { id: 'm', name: 'trees.xlsx', sheetName: null, usedAt, version: 1, headerHash, document }
}

it('has the heading, only the rows of which something is not written, and why (X31)', async () => {
  const day = { date: '2026-03-01' }
  const { work } = await workOn(
    made(
      ['Trees of the north'],
      HEADINGS as Rows[number],
      ['F-1', 'T1', day, 3, 'Oak'],
      ['F-1', '001', day, '=1+1', 'Oak'],
      ['F-1', 'T3', { error: '#N/A' }, 4.5, 'Oak'],
      ['F-9', 'T4', day, 5, 'Oak'],
      ['F-1', 'T5', day, 6, 'Oak'],
    ),
  )
  compareAll(work, ({ row }) => (row === 6 ? { is: 'refused', code: 'key_text', fields: [] } : {}))
  const rows = await rowsOf(fileOf(work))
  expect(rows.map(({ cells }) => cells)).toEqual([
    ['Trees of the north'],
    [...HEADINGS, WHY],
    ['F-9', 'T4', day, 5, 'Oak', 'row: key_text'],
  ])
})

it('is uploaded again as the file it came from: the added column is not there for the upload', async () => {
  const file = made(HEADINGS as Rows[number], ['F-1', 'T1', 'soon', 3, 'Oak'])
  const { work, mapping } = await workOn(file)
  compareAll(work)
  const kept = await work.mappingToKeep(null)
  const again = await workOn(fileOf(work))
  expect(again.mapping.columns.map(({ name, path }) => [name, path])).toEqual(
    mapping.columns.map(({ name, path }) => [name, path]),
  )
  compareAll(again.work)
  expect((await again.work.mappingToKeep(null))?.headerHash).toBe(kept?.headerHash)
  // As it is known already nothing is asked about its columns.
  expect((await again.work.recognise([await savedOf(work)])).known).toMatchObject({
    kind: 'exact',
    goesOn: true,
  })
  // The file of that file has the column once, and not twice.
  const [heading] = await rowsOf(fileOf(again.work))
  expect(heading?.cells).toEqual([...HEADINGS, WHY])
})

it('keeps a heading of two rows, and columns that only it tells apart', async () => {
  const { work } = await workOn(
    made(
      ['Forest', 'Tree no', 'North', 'South'],
      [null, null, 'Report no', 'Report no'],
      ['F-1', 'T1', { error: '#N/A' }, 'R-2'],
    ),
  )
  // The person says that both rows are the heading.
  expect(work.setHeading({ first: 0, rows: 2 }).isReady).toBe(true)
  compareAll(work)
  const file = fileOf(work)
  expect((await rowsOf(file)).map(({ cells }) => cells)).toEqual([
    ['Forest', 'Tree no', 'North', 'South'],
    [null, null, 'Report no', 'Report no', WHY],
    ['F-1', 'T1', { error: '#N/A' }, 'R-2', 'north.report: formula_error'],
  ])
  const again = await workOn(file)
  const mapping = await again.work.recognise([await savedOf(work)])
  expect(mapping).toMatchObject({
    ...{ isReady: true, place: { first: 0, rows: 2 } },
    known: { kind: 'exact', goesOn: true },
  })
  expect(mapping.columns.map(({ path }) => path)).toEqual([
    ...['forest', 'tree', 'north.report', 'south.report'],
  ])
})

it('writes out what a merged cell above said, and lends no row the number of another', async () => {
  const { work } = await workOn(
    made(
      ['Forest', 'Tree no', 'Height'],
      ['F-1', 'T1', 3],
      [null, 'T2', 'tall'],
      ['F-2', 'T3', 'taller'],
      [],
      [null, 'T4', 5],
    ),
  )
  const above = work.questions().questions.findIndex(({ doubt }) => doubt.kind === 'empty_part')
  work.answer(above, 'above')
  compareAll(work, () => ({ is: 'refused', code: 'closed', fields: [] }))
  const rows = await rowsOf(fileOf(work))
  expect(rows.map(({ number, cells }) => [number, ...cells.slice(0, 3)])).toEqual([
    [1, 'Forest', 'Tree no', 'Height'],
    [2, 'F-1', 'T1', 3],
    [3, 'F-1', 'T2', 'tall'],
    [4, 'F-2', 'T3', 'taller'],
    // Its forest is not known: the empty row keeps it from being that of T3.
    [6, null, 'T4', 5],
  ])
  const again = await workOn(fileOf(work))
  const asked = again.work
    .questions()
    .questions.findIndex(({ doubt }) => doubt.kind === 'empty_part')
  again.work.answer(asked, 'above')
  expect(compareAll(again.work).map(({ cells }) => cells.forest?.ref)).toEqual([
    ...['F-1', 'F-1', 'F-2'],
  ])
})

it('has the rows the server did not take, once it is written', async () => {
  const { work } = await workOn(
    made(
      HEADINGS as Rows[number],
      ...[1, 2, 3].map((n) => ['F-1', `T${String(n)}`, null, n, 'Oak']),
    ),
  )
  compareAll(work)
  expect((await rowsOf(fileOf(work))).length).toBe(1)
  work.startWriting()
  const { rows } = JSON.parse(work.nextChunk('me', 3, 400).text) as { rows: { id: string }[] }
  work.chunkWritten({
    ...{ written: [], unchanged: [], kept: [] },
    refused: [{ id: rows[1]?.id, row: 3, code: 'version_conflict', fields: [] }],
  } as never)
  expect((await rowsOf(fileOf(work))).map(({ cells }) => cells.at(-1))).toEqual([
    WHY,
    'row: version_conflict',
  ])
  // Compared once more it is no longer known to be refused.
  compareAll(work)
  expect((await rowsOf(fileOf(work))).length).toBe(1)
})

it('takes out its own column only, in either language and wherever it was moved', () => {
  const rows = sheetOf([
    ['A', REASON_HEADINGS.en, 'Neden'],
    ['1', 'x', 'mine'],
    [null, 'only the reason'],
  ])
  expect(withoutReasons(rows, 21).map(({ cells }) => cells)).toEqual([
    ['A', null, 'Neden'],
    ['1', null, 'mine'],
  ])
  const plain = sheetOf([['A', 'Neden']])
  expect(withoutReasons(plain, 21)).toBe(plain)
})

it('is made of 10,000 rows of 60 columns in seconds', async () => {
  const { work } = await workOn(made(HEADINGS as Rows[number], ['F-1', 'T1', null, 'x', 'Oak']))
  // The rows stand in the work already: what is measured is the making of the file.
  const wide = Array.from({ length: 55 }, (_, i) => `Colour ${String(i)}`)
  const big = await workOn(
    made(
      [...HEADINGS, ...wide] as Rows[number],
      ...Array.from({ length: 10_000 }, (_, i) => [
        ...['F-1', `T${String(i)}`, { date: '2026-03-01' }, 'tall', 'Oak'],
        ...wide.map((text, at) => (at % 2 === 0 ? `${text} ığüşöç` : at * 1.5)),
      ]),
    ),
  )
  compareAll(work)
  compareAll(big.work, () => ({ is: 'refused', code: 'closed', fields: [] }))
  const begun = performance.now()
  const file = fileOf(big.work)
  const took = performance.now() - begun
  expect(took).toBeLessThan(15_000)
  expect((await rowsOf(file)).length).toBe(10_001)
}, 60_000)
