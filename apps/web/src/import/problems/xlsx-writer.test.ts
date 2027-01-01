// @vitest-environment node
import { unzipSync, strFromU8 } from 'fflate'
import { expect, it } from 'vitest'
import type { CellValue } from '../read/contract.ts'
import { openHere, rowsOf } from './test-problems.ts'
import { MAX_TEXT, writeXlsx } from './xlsx-writer.ts'

const fileOf = (...cells: readonly CellValue[]): Blob =>
  writeXlsx({ name: 'Sheet', rows: [{ cells }], wide: 40 })
const back = async (...cells: readonly CellValue[]): Promise<readonly CellValue[]> =>
  (await rowsOf(fileOf(...cells)))[0]?.cells ?? []
const partsOf = async (file: Blob): Promise<Readonly<Record<string, string>>> =>
  Object.fromEntries(
    Object.entries(unzipSync(new Uint8Array(await file.arrayBuffer()))).map(([path, bytes]) => [
      path,
      strFromU8(bytes),
    ]),
  )

it('writes every kind of cell so that it is read as the one it was', async () => {
  const cells: readonly CellValue[] = [
    ...['Ağaç: ışık, ŞİŞLİ', 'two\nlines\tand a tab', ' spaces around ', '<a & "b">', '_x0041_'],
    ...['001', '3/4', '🌲', 'e\u0301'],
    ...[12, -0.125, 1e-7, 1e21, 0, true, false],
    ...[{ date: '2026-03-01' }, { date: '2026-03-01T14:05:09' }, { date: '1900-01-05' }],
    ...[{ date: '1900-02-28' }, { date: '1900-03-01' }, { date: '9999-12-31' }],
    ...[{ error: '#N/A' }, { error: '#DIV/0!' }],
    ...[
      { text: '001', number: 1 },
      { text: 'K-014', number: 14 },
      { text: 'A & "B" 07', number: 7 },
    ].slice(0, 2),
    { number: 12.5, format: '"<K>-"0.00' },
    { number: -3, format: '000' },
  ]
  expect(await back(...cells)).toEqual(cells)
})

it('keeps what is seen where the cell itself cannot be made again', async () => {
  expect(
    await back(
      { text: 'A "B" 07', number: 7 },
      { text: '12-34', number: 1234 },
      { date: '1850-01-01' },
    ),
  ).toEqual(['A "B" 07', '12-34', '1850-01-01'])
  // A formula without its result, and an error older programs do not know: still errors, so never written.
  expect(await back({ error: 'no_value' }, { error: '#SPILL!' })).toEqual([
    { error: '#N/A' },
    { error: '#N/A' },
  ])
})

it('makes no formula of a text that looks like one (X31)', async () => {
  const texts = ['=1+1', '+90 5', '-3 mm', '@name', '=HYPERLINK("http://example.test","x")']
  const file = fileOf(...texts)
  const { 'xl/worksheets/sheet1.xml': sheet = '', 'xl/styles.xml': styles = '' } =
    await partsOf(file)
  expect(sheet).not.toMatch(/<f[ >]/u)
  // Typed as a text, so that it stays one when somebody edits the cell.
  expect(sheet.match(/s="3" t="inlineStr"/gu)).toHaveLength(texts.length)
  expect(styles.match(/<xf [^>]*xfId[^>]*>/gu)?.[3]).toContain('quotePrefix="1"')
  expect((await rowsOf(file))[0]?.cells).toEqual(texts)
})

it('cuts a text at what Excel takes, and no character in two', async () => {
  const [long, last] = await back('x'.repeat(MAX_TEXT + 5), `${'x'.repeat(MAX_TEXT - 1)}🌲`)
  expect(long).toBe('x'.repeat(MAX_TEXT))
  expect(last).toBe('x'.repeat(MAX_TEXT - 1))
})

it('gives the sheet the name it had, as far as Excel takes it', async () => {
  const nameOf = async (name: string): Promise<string | undefined> =>
    (await openHere(writeXlsx({ name, rows: [{ cells: ['a'] }], wide: 1 }))).sheets[0]?.name
  expect(await nameOf('Kaynak & Boru')).toBe('Kaynak & Boru')
  expect(await nameOf(`a/b${'c'.repeat(40)}`)).toBe(`a b${'c'.repeat(28)}`)
  expect(await nameOf('')).toBe('Sheet1')
})
