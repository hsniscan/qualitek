// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { CellValue, ReadProgress, RefusalCode, SheetRow } from './contract.ts'
import { IMPORT_LIMITS, type ImportLimits } from './limits.ts'
import { Workbook } from './workbook.ts'
import {
  directoryEntry,
  plainRows,
  readAll,
  SHEET_PATH,
  sheetXml,
  xlsx,
  xlsxBytes,
  type XlsxParts,
} from './xlsx.test-support.ts'

const fixture = (name: string): Blob =>
  new Blob([readFileSync(join(import.meta.dirname, 'fixtures', name))])

/** Opens and reads the first sheet; the code of the refusal, or `read`. */
async function outcome(file: Blob, limits?: Partial<ImportLimits>): Promise<RefusalCode | 'read'> {
  try {
    const all = limits && { ...IMPORT_LIMITS, ...limits }
    await readAll(await Workbook.open(file, { limits: all }))
    return 'read'
  } catch (error) {
    if (error instanceof Error && 'code' in error) return error.code as RefusalCode
    throw error
  }
}

const cellsOf = async (parts: XlsxParts): Promise<readonly (readonly CellValue[])[]> =>
  (await readAll(await Workbook.open(xlsx(parts)))).rows.map(({ cells }) => cells)
const firstRow = async (cells: string, parts: XlsxParts = {}): Promise<unknown> =>
  (await cellsOf({ ...parts, sheet: sheetXml(`<row r="1">${cells}</row>`) }))[0]

describe('files that Excel itself saved', () => {
  it.each(['excel-1900.xlsx', 'excel-strict.xlsx', 'excel-1904.xlsx'])('%s', async (name) => {
    const workbook = await Workbook.open(fixture(name))
    expect(workbook.sheets).toEqual([
      { name: 'Liste', hidden: false },
      { name: 'Boş', hidden: true },
    ])
    expect(await readAll(workbook)).toEqual({
      rows: [
        { number: 1, hidden: false, cells: ['Grup 1', null, null, 'Grup 2'] },
        { number: 2, hidden: false, cells: ['No', 'Tarih', 'Saat', 'Sonuc', 'Gizli', 'Adet'] },
        {
          number: 3,
          hidden: false,
          cells: ['001', { date: '2026-02-28' }, '13:30', { error: '#N/A' }, 'saklı', 2.5],
        },
        {
          number: 4,
          hidden: false,
          cells: ['iki\nsatır', { date: '2026-03-01' }, null, 'A-2,5', true, 5],
        },
        { number: 6, hidden: true, cells: ['gizli satır'] },
        { number: 8, hidden: false, cells: ['İğüşöç & <x>', null, null, { error: '#DIV/0!' }] },
      ],
      rowCount: 6,
      merges: [
        { fromRow: 1, fromColumn: 1, toRow: 1, toColumn: 3 },
        { fromRow: 1, fromColumn: 4, toRow: 1, toColumn: 6 },
      ],
      hiddenColumns: [{ from: 5, to: 5 }],
    })
    expect((await readAll(workbook, 1)).rows).toEqual([])
  })

  it.each([
    ['excel.xls', 'legacy_xls'],
    ['excel.xlsb', 'binary_xlsb'],
    ['excel-password.xlsx', 'encrypted'],
  ])('%s is refused as %s', async (name, code) => {
    expect(await outcome(fixture(name))).toBe(code)
  })
})

// Column A has a number with a format; column B has the text that Excel showed for it.
describe('numbers that Excel shows as a name', () => {
  it('are read as they are shown, or with their format, never as a wrong name', async () => {
    const { rows } = await readAll(await Workbook.open(fixture('excel-number-formats.xlsx')))
    const read: Record<'named' | 'unclear' | 'other', unknown[]> = {
      named: [],
      unclear: [],
      other: [],
    }
    for (const { cells } of rows) {
      const [cell, shown = null] = cells
      if (typeof cell !== 'object' || cell === null || !('number' in cell)) read.other.push(cell)
      else if ('text' in cell) {
        expect(cell.text).toBe(typeof shown === 'string' ? shown.trim() : shown)
        read.named.push(cell.text)
      } else read.unclear.push(`${String(cell.number)} in ${cell.format}`)
    }
    expect(read).toMatchInlineSnapshot(`
      {
        "named": [
          "001",
          "1234",
          "K-014",
          "K-14",
          "K-014",
          "Ş-014",
          "001",
          "007",
          "K-014",
          "007",
          "K007",
          "A-014",
          "B-140",
          "K-005",
          "K-005",
          "001-234",
          "555-1234",
          "1-23",
          "0-05",
          "K-14",
          "K-",
          "K-  1",
          "007",
          "007",
          "2026",
          "214",
          "005",
          "1/A23",
          "001 mm",
          "K-007",
          "123456789012345",
          "000123456789012345",
          "1 234",
          "0 001",
          "a;b01",
          "K-003 B",
        ],
        "other": [
          14,
          1,
          1,
          1234,
          6,
          6,
          0.1,
          5,
          5,
          5,
          {
            "date": "2026-02-28",
          },
          {
            "date": "2026-02-28",
          },
          0,
          {
            "date": "2026-02-28",
          },
          14,
          0,
          7,
        ],
        "unclear": [
          "0 in 000;\\-000;""",
          "-1 in 000;\\-000;""",
          "-1 in 000",
          "1.5 in 000",
          "1 in 000.0",
          "5 in [=0]"";"K-"000;"Z-"000",
          "-5 in [=0]"";"K-"000;"Z-"000",
          "0 in [=0]"";"K-"000;"Z-"000",
          "0 in "K-"000;[=0]""",
          "7 in * 000",
          "14 in "-"0",
          "14 in \\-000",
          "1 in 0,000",
          "-5 in 000;"K-"@",
          "46081 in [=0]"";dd/mm/yyyy;",
          "-5 in [=0]"";000",
          "1 in "Yes";"Yes";"No"",
          "0 in "K-"000;;",
        ],
      }
    `)
  })

  it('come with the number of the cell', async () => {
    expect(
      await firstRow('<c r="A1" s="1"><v>1</v></c><c r="B1" s="2"><v>14</v></c>', {
        formats: ['000', '&quot;K-&quot;000'],
      }),
    ).toEqual([
      { text: '001', number: 1 },
      { text: 'K-014', number: 14 },
    ])
  })
})

describe('cells', () => {
  it('tells the error, the formula without its result and the empty cell apart', async () => {
    expect(
      await firstRow(
        '<c r="A1" t="e"><v>#N/A</v></c><c r="B1"/><c r="C1"><f>1+1</f></c><c r="D1" t="str"><f>""</f><v></v></c><c r="E1"><f>1+1</f><v>2</v></c>',
      ),
    ).toEqual([{ error: '#N/A' }, null, { error: 'no_value' }, null, 2])
  })

  it('joins the runs of a text and leaves out how it is pronounced', async () => {
    const text = '<r><t>ka</t></r><r><t>lın</t></r><rPh><t>ZZ</t></rPh>'
    expect(
      await firstRow(
        `<c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is>${text}</is></c><c r="C1" t="s"><v>1</v></c>`,
        { texts: `<si>${text}</si><si><t><![CDATA[a<b]]> &amp; &#304;</t></si>` },
      ),
    ).toEqual(['kalın', 'kalın', 'a<b & İ'])
  })

  it('keeps the place of a shared text that is empty', async () => {
    expect(
      await firstRow('<c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c>', {
        texts: '<si/><si><t>K-014</t></si>',
      }),
    ).toEqual([null, 'K-014'])
  })

  it('reads numbers, booleans and dates by the format of the cell', async () => {
    expect(
      await firstRow(
        '<c r="A1"><v>-1.25E-7</v></c><c r="B1" t="b"><v>0</v></c><c r="C1" s="1"><v>46081</v></c><c r="D1" s="2"><v>46081</v></c><c r="E1" s="3"><v>0.5</v></c><c r="F1" s="1"><v>0.5</v></c><c r="G1" s="3"><v>0.5</v></c>',
        { formats: ['dd/mm/yyyy', '0', 'hh:mm'] },
      ),
    ).toEqual([-1.25e-7, false, { date: '2026-02-28' }, 46081, '12:00', 0.5, '12:00'])
  })

  it('counts from 1904 if the file says so', async () => {
    const parts = { formats: ['dd/mm/yyyy'], workbookPr: '<workbookPr date1904="true"/>' }
    expect(await firstRow('<c r="A1" s="1"><v>44619</v></c>', parts)).toEqual([
      { date: '2026-02-28' },
    ])
  })

  it('finds the place of cells and rows that have no address', async () => {
    const sheet = sheetXml(
      '<row><c><v>1</v></c><c/><c><v>3</v></c></row><row><c><v>4</v></c></row>',
    )
    expect((await readAll(await Workbook.open(xlsx({ sheet })))).rows).toEqual([
      { number: 1, hidden: false, cells: [1, null, 3] },
      { number: 2, hidden: false, cells: [4] },
    ])
  })

  it('reads names with a prefix, and takes nothing after the rows for a cell', async () => {
    const sheet =
      '<x:worksheet xmlns:x="m" xmlns:d="d"><x:sheetData><x:row r="2"><x:c r="B2"><x:v>5</x:v></x:c></x:row></x:sheetData><d:from><d:col>1</d:col><d:row>9</d:row></d:from></x:worksheet>'
    expect(await cellsOf({ sheet })).toEqual([[null, 5]])
  })
})

describe('sheets', () => {
  it('knows the two ways to hide one', async () => {
    const sheet = (state: string): string => `<sheet name="${state}" state="${state}" r:id="r0"/>`
    const list = ['visible', 'hidden', 'veryHidden'].map(sheet).join('')
    const file = xlsx({
      parts: { 'xl/workbook.xml': `<workbook xmlns:r="r"><sheets>${list}</sheets></workbook>` },
    })
    expect((await Workbook.open(file)).sheets.map(({ hidden }) => hidden)).toEqual([
      false,
      true,
      true,
    ])
  })
})

describe('rows', () => {
  it('does not count rows with a colour, a space or nothing', async () => {
    const empty = Array.from({ length: 500 }, (_, i) => {
      const row = String(i + 2)
      return `<row r="${row}"><c r="A${row}" s="1"/><c r="XFD${row}" s="1"/><c r="A${row}" t="inlineStr"><is><t> </t></is></c></row>`
    }).join('')
    const sheet = sheetXml(plainRows(1) + empty + plainRows(1, 900))
    const file = xlsx({ sheet, formats: ['0'] })
    const read = await readAll(await Workbook.open(file))
    expect(read.rows.map(({ number }) => number)).toEqual([1, 900])
    expect(read.rowCount).toBe(2)
    expect(await outcome(file, { rows: 2, headingRows: 0 })).toBe('read')
  })

  it('gives them a batch at a time and waits for the receiver', async () => {
    const workbook = await Workbook.open(xlsx({ sheet: sheetXml(plainRows(60_000)) }))
    const batches: (readonly SheetRow[])[] = []
    let busy = false
    const end = await workbook.read(0, async (rows) => {
      expect(busy).toBe(false)
      busy = true
      await new Promise((resolve) => setTimeout(resolve, 1))
      busy = false
      batches.push(rows)
    })
    expect(batches.length).toBeGreaterThan(3)
    expect(batches.flat().map(({ number }) => number)).toEqual(
      Array.from({ length: 60_000 }, (_, i) => i + 1),
    )
    expect(end.rowCount).toBe(60_000)
  })

  it('says how far it is', async () => {
    const workbook = await Workbook.open(
      xlsx({ sheet: sheetXml(plainRows(60_000)), texts: '<si><t>a</t></si>' }),
    )
    const seen: ReadProgress[] = []
    await workbook.read(0, () => undefined, { onProgress: (progress) => seen.push(progress) })
    expect(seen.length).toBeGreaterThan(2)
    expect(seen.map(({ bytes }) => bytes)).toEqual(
      seen.map(({ bytes }) => bytes).toSorted((a, b) => a - b),
    )
    expect(seen.at(-1)?.bytes).toBe(seen[0]?.totalBytes)
    expect(seen.at(-1)?.rows).toBeGreaterThan(0)
  })

  it('stops when it is aborted, and can read again', async () => {
    const workbook = await Workbook.open(xlsx({ sheet: sheetXml(plainRows(60_000)) }))
    const stop = new AbortController()
    const onRows = vi.fn(() => {
      stop.abort()
    })
    await expect(workbook.read(0, onRows, { signal: stop.signal })).rejects.toThrow('aborted')
    expect(onRows).toHaveBeenCalledTimes(1)
    expect((await readAll(workbook)).rowCount).toBe(60_000)
    await expect(Workbook.open(xlsx(), { signal: stop.signal })).rejects.toThrow('aborted')
  })

  it('gives the error of the receiver on as it is', async () => {
    const workbook = await Workbook.open(xlsx())
    await expect(
      workbook.read(0, () => {
        throw new TypeError('receiver')
      }),
    ).rejects.toThrow(new TypeError('receiver'))
  })
})

describe('files that are refused, each with its own reason', () => {
  const patched = (change: (entry: DataView) => void, parts?: XlsxParts): Blob => {
    const bytes = xlsxBytes(parts)
    change(directoryEntry(bytes, SHEET_PATH))
    return new Blob([bytes])
  }
  const sheetOf = (start: string | Uint8Array): Blob => xlsx({ sheet: start })

  it.each<[string, () => Blob, RefusalCode]>([
    ['an empty file', () => new Blob([]), 'not_xlsx'],
    ['a text file', () => new Blob(['a;b;c\n1;2;3\n']), 'not_xlsx'],
    ['another zip', () => xlsx({ without: ['_rels/.rels'] }), 'not_xlsx'],
    ['a file cut in half', () => new Blob([xlsxBytes().slice(0, 900)]), 'damaged'],
    ['a missing sheet', () => xlsx({ without: [SHEET_PATH] }), 'damaged'],
    ['an XML that ends early', () => sheetOf('<worksheet><sheetData><row>'), 'damaged'],
    ['a wrong close tag', () => sheetOf('<worksheet><a></b></worksheet>'), 'damaged'],
    [
      'a text that is not there',
      () => sheetOf(sheetXml('<row><c t="s"><v>7</v></c></row>')),
      'damaged',
    ],
    ['a number that is none', () => sheetOf(sheetXml('<row><c><v>x</v></c></row>')), 'damaged'],
    [
      'a wrong checksum',
      () =>
        patched((e) => {
          e.setUint32(16, 1, true)
        }),
      'damaged',
    ],
    [
      'a wrong checksum, not packed',
      () =>
        patched(
          (e) => {
            e.setUint32(16, 1, true)
          },
          { level: 0 },
        ),
      'damaged',
    ],
    [
      'a wrong size',
      () =>
        patched((e) => {
          e.setUint32(24, 9, true)
        }),
      'damaged',
    ],
    [
      'a part with a password',
      () =>
        patched((e) => {
          e.setUint16(8, 1, true)
        }),
      'encrypted',
    ],
    [
      'another way of packing',
      () =>
        patched((e) => {
          e.setUint16(10, 93, true)
        }),
      'unsupported_zip',
    ],
    [
      'zip64',
      () =>
        patched((e) => {
          e.setUint32(24, 0xffffffff, true)
        }),
      'unsupported_zip',
    ],
    [
      'a DOCTYPE',
      () => sheetOf('<!DOCTYPE w [<!ENTITY a "aaa">]><worksheet>&a;</worksheet>'),
      'unsafe_xml',
    ],
    [
      'a DOCTYPE from outside',
      () => sheetOf('<!DOCTYPE w SYSTEM "http://localhost/x.dtd"><worksheet/>'),
      'unsafe_xml',
    ],
    [
      'an unknown entity',
      () => sheetOf(sheetXml('<row><c t="str"><v>&a;</v></c></row>')),
      'damaged',
    ],
    [
      'an HTML entity',
      () => sheetOf(sheetXml('<row><c t="str"><v>&nbsp;</v></c></row>')),
      'damaged',
    ],
    [
      'UTF-16',
      () => sheetOf(new Uint8Array(Buffer.from('\ufeff<worksheet/>', 'utf16le'))),
      'unsupported_encoding',
    ],
    [
      'UTF-16 without its mark',
      () => sheetOf(new Uint8Array(Buffer.from('<worksheet/>', 'utf16le'))),
      'unsupported_encoding',
    ],
    [
      'windows-1254',
      () =>
        sheetOf(
          new Uint8Array(
            Buffer.from(
              '<?xml version="1.0" encoding="windows-1254"?><worksheet a="\xfe"/>',
              'latin1',
            ),
          ),
        ),
      'unsupported_encoding',
    ],
    [
      'bytes that are not UTF-8',
      () => sheetOf(new Uint8Array(Buffer.from('<worksheet a="\xfe"/>', 'latin1'))),
      'damaged',
    ],
  ])('%s', async (_, file, code) => {
    expect(await outcome(file())).toBe(code)
  })

  it('a zip64 that says so only at its end', async () => {
    const bytes = xlsxBytes()
    new DataView(bytes.buffer).setUint32(bytes.length - 6, 0xffffffff, true)
    expect(await outcome(new Blob([bytes]))).toBe('unsupported_zip')
  })

  it('a byte changed inside a part, although every tag is still right', async () => {
    const bytes = xlsxBytes({ level: 0, sheet: sheetXml('<row><c><v>12345</v></c></row>') })
    const at = Buffer.from(bytes).indexOf('12345')
    bytes[at] = 57
    expect(await outcome(new Blob([bytes]))).toBe('damaged')
  })

  it('a file that the browser can no longer read', async () => {
    const file = xlsx()
    const workbook = await Workbook.open(file)
    file.slice = () => ({ arrayBuffer: () => Promise.reject(new Error('changed')) }) as Blob
    await expect(readAll(workbook)).rejects.toThrow('file_unavailable')
  })
})

describe('limits', () => {
  it('has the numbers of decision 0034', () => {
    expect(IMPORT_LIMITS).toMatchObject({ rows: 100_000, columns: 500 })
  })

  it('refuses more rows than the limit and the longest heading', async () => {
    const limits = { rows: 50, headingRows: 3 }
    expect(await outcome(xlsx({ sheet: sheetXml(plainRows(53)) }), limits)).toBe('read')
    expect(await outcome(xlsx({ sheet: sheetXml(plainRows(54)) }), limits)).toBe('too_many_rows')
  })

  it('refuses a value beyond the last column', async () => {
    const at = (address: string): Blob =>
      xlsx({ sheet: sheetXml(`<row r="1"><c r="${address}"><v>1</v></c></row>`) })
    expect(await outcome(at('SF1'))).toBe('read')
    expect(await outcome(at('SG1'))).toBe('too_many_columns')
  })

  it('refuses a file that is too large, before it reads it', async () => {
    expect(await outcome(xlsx(), { fileBytes: 100 })).toBe('file_too_large')
  })

  it('counts what is unpacked: a small file cannot fill the memory', async () => {
    const sheet = sheetXml(' '.repeat(30_000_000))
    const file = xlsx({ sheet })
    expect(file.size).toBeLessThan(100_000)
    expect(await outcome(file, { inflatedBytes: 10_000_000 })).toBe('too_large_inside')
    expect(await outcome(file)).toBe('read')
  })

  it('refuses one endless text, in the cell and among the shared ones', async () => {
    const long = 'a'.repeat(3000)
    const inCell = xlsx({ sheet: sheetXml(`<row><c t="str"><v>${long}</v></c></row>`) })
    expect(await outcome(inCell, { cellChars: 2999 })).toBe('too_large_inside')
    const shared = xlsx({ texts: `<si><t>${long}</t></si>` })
    expect(await outcome(shared, { cellChars: 2999 })).toBe('too_large_inside')
    expect(await outcome(shared, { sharedTextChars: 2999 })).toBe('too_many_texts')
  })

  it('refuses too many different texts', async () => {
    const file = xlsx({ texts: '<si><t>a</t></si>'.repeat(5) })
    expect(await outcome(file, { sharedTexts: 4 })).toBe('too_many_texts')
    expect(await outcome(file, { sharedTexts: 5 })).toBe('read')
  })
})
