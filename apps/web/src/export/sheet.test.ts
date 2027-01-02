// @vitest-environment node
import { strFromU8, unzipSync } from 'fflate'
import { expect, it } from 'vitest'
import { MAX_TEXT } from '../import/problems/xlsx-writer.ts'
import type { CellValue } from '../import/read/contract.ts'
import { exportsEn, exportsTr } from '../messages-export.ts'
import { messages } from '../messages.ts'
import { CLOSED_WORDS, ownRows } from './own-sheet.ts'
import { RowMarks, saidBy } from './row-mark.ts'
import { ExportSheet } from './sheet.ts'
import { COLUMNS, link, planOf, readBack, rowOf } from './test-export.ts'

const fileOf = (rows: Parameters<ExportSheet['add']>[0], columns = COLUMNS): Blob => {
  const sheet = new ExportSheet(planOf(columns))
  sheet.add(rows)
  return sheet.end()
}
const partsOf = async (file: Blob): Promise<string> =>
  Object.values(unzipSync(new Uint8Array(await file.arrayBuffer())))
    .map((bytes) => strFromU8(bytes))
    .join('\n')

const FULL = {
  box: link('ISO-1'),
  shelf: link(['ISO-1 / SP-01', 'SP-01']),
  no: '001',
  sides: { left: { grade: 'a', heat: '=1+1' } },
  day: '2026-03-01',
  size: 0.75,
  crew: link('K-014'),
  tags: ['a', 'b'],
  docs: link(['WPS-1 / Örnek', 'WPS-1'], 'WPS-2'),
  firm: { id: 'f', name: 'Örnek İnşaat' },
  isDone: true,
}

it('writes each value as an upload reads it', async () => {
  const { rows } = await readBack(fileOf([rowOf('1', FULL)]))
  expect(rows[3]?.cells.slice(1)).toEqual([
    ...['ISO-1', 'SP-01', '001', 'İyi', '=1+1', { date: '2026-03-01' }, 0.75, 'K-014'],
    ...['İyi; Kötü', 'WPS-1 / Örnek; WPS-2', 'Örnek İnşaat', 'Evet'],
  ])
})

it('has the row of the program, the groups and the names over the records, and column A for itself', async () => {
  const file = fileOf([rowOf('1', FULL), rowOf('2', FULL)])
  const { rows, end } = await readBack(file)
  expect(rows[0]).toMatchObject({ number: 1, hidden: true })
  expect(rows[0]?.cells.slice(0, 2)).toEqual(['qualitek:1;p1;tree;trees;tr;2027-01-02', 'qk:box'])
  expect(rows[1]?.cells[0]).toBe('SEALED')
  expect(rows[1]?.cells[4]).toBe('Sol')
  expect(rows[2]?.cells.slice(0, 5)).toEqual(['Qualitek', 'box', 'shelf', 'no', 'Sınıf'])
  expect(rows[2]?.cells[7]).toBe('size (in)')
  expect(end.hiddenColumns).toEqual([{ from: 1, to: 1 }])
  expect(end.merges).toEqual([{ fromRow: 2, toRow: 2, fromColumn: 5, toColumn: 6 }])
  const parts = await partsOf(file)
  expect(parts).toContain('<autoFilter ref="A3:N5"/>')
  expect(parts).toContain('xSplit="4" ySplit="3" topLeftCell="E4"')
  // The last column is not read back: its heading is another one.
  expect(parts).toMatch(/r="M3" s="5"/u)
  expect(parts).toMatch(/r="N3" s="6"/u)
})

it('marks every cell by what the reader gives back, also one that is empty, closed or too long', async () => {
  const long = `${'x'.repeat(MAX_TEXT)}yz`
  const records = [
    rowOf('1', FULL),
    rowOf('2', {
      no: 'a\r\nb ',
      sides: { left: { heat: '  ' } },
      day: '1850-01-01',
      size: 0.1 + 0.2,
    }),
    rowOf('3', { no: long, sides: {} }, { closed: ['day', 'sides.heat'] }),
    rowOf('4', { no: '4' }, { texts: { day: 'dün', size: '12 mm' } }),
  ]
  const { rows } = await readBack(fileOf(records))
  const marks = new RowMarks()
  for (const [at, { mark, cellKey }] of records.entries()) {
    const [own, ...cells] = rows[3 + at]?.cells ?? []
    marks.setRow(cellKey)
    const digests = COLUMNS.map(({ path }, i) => {
      const value: CellValue = cells[i] ?? null
      const state =
        value === CLOSED_WORDS.tr
          ? 'closed'
          : typeof value === 'string' && value.length >= MAX_TEXT
            ? 'cut'
            : 'value'
      return marks.digest(path, saidBy(value, state))
    })
    expect(own).toBe(`${mark} ${digests.join('')}`)
  }
  expect(rows[5]?.cells[6]).toBe(CLOSED_WORDS.tr)
  expect(rows[6]?.cells.slice(6, 8)).toEqual(['dün', '12 mm'])
})

it('writes a text that does not fit in red, and keeps what looks like a formula a text', async () => {
  const parts = await partsOf(
    fileOf([rowOf('1', { no: '+1', sides: { left: { heat: '@x' } } }, { texts: { day: '-dün' } })]),
  )
  expect(parts).toMatch(/r="G4" s="7" t="inlineStr"/u)
  expect(parts.match(/<xf [^>]*xfId[^>]*>/gu)?.[7]).toMatch(/fontId="2".*quotePrefix="1"/u)
  expect(parts).not.toMatch(/<f[ >]/u)
})

it('says what this person may not see, and beside it what they may', async () => {
  const hidden = { ...link('WPS-1'), hasHidden: true }
  const values = {
    no: '1',
    docs: hidden,
    box: { items: [], hasHidden: true },
    firm: { other: true },
  }
  const { rows } = await readBack(fileOf([rowOf('1', values)]))
  const cells = rows[3]?.cells ?? []
  expect([cells[1], cells[10], cells[11]]).toEqual([
    CLOSED_WORDS.tr,
    `WPS-1; ${CLOSED_WORDS.tr}`,
    CLOSED_WORDS.tr,
  ])
})

it('names an option by its id where its name is that of another one', async () => {
  const { rows } = await readBack(fileOf([rowOf('1', { no: '1', tags: ['old'] })]))
  expect(rows[3]?.cells[9]).toBe('old')
})

it('holds no name of a column that is not in the file, in none of its bytes', async () => {
  const columns = COLUMNS.filter(({ path }) => path !== 'left.heat' && path !== 'size')
  const row = rowOf('1', FULL, { closed: ['secret_field'] })
  const parts = await partsOf(fileOf([row], columns))
  for (const word of ['heat', 'size', 'secret_field', row.cellKey])
    expect(parts).not.toContain(word)
})

it('writes the words the table says, which the reader knows in both languages', () => {
  expect(CLOSED_WORDS).toEqual({
    tr: messages.tr.grid_closed_long,
    en: messages.en.grid_closed_long,
  })
  expect(Object.keys(exportsEn)).toEqual(Object.keys(exportsTr))
})

it('takes no other file for one of its own', () => {
  const row = (cells: readonly CellValue[], number = 1): Parameters<typeof ownRows>[0][number] => ({
    ...{ number, hidden: false, cells },
  })
  expect(ownRows([row(['ISO', 'Weld'])], [])).toBeNull()
  expect(ownRows([row(['qualitek:1;p'], 2)], [])).toBeNull()
  expect(ownRows([], [])).toBeNull()
})
