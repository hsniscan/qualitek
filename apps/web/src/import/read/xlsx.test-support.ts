import { strToU8, zipSync, type Zippable } from 'fflate'
import type { SheetEnd, SheetRow } from './contract.ts'
import type { Workbook } from './workbook.ts'

// Small invented .xlsx files, made from their parts.

const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006/relationships'

export const SHEET_PATH = 'xl/worksheets/sheet1.xml'

const relations = (...list: readonly (readonly [string, string])[]): string =>
  `<Relationships xmlns="${PACKAGE}">${list
    .map(
      ([type, to], i) =>
        `<Relationship Id="r${String(i)}" Type="${OFFICE}/${type}" Target="${to}"/>`,
    )
    .join('')}</Relationships>`

export const sheetXml = (rows: string, after = '', before = ''): string =>
  `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="${MAIN}">${before}<sheetData>${rows}</sheetData>${after}</worksheet>`

/** One row for every item, with a number in column A. */
export const plainRows = (count: number, from = 1): string =>
  Array.from({ length: count }, (_, i) => {
    const row = String(i + from)
    return `<row r="${row}"><c r="A${row}"><v>${row}</v></c></row>`
  }).join('')

export interface XlsxParts {
  readonly sheet?: string | Uint8Array
  /** The `si` elements. */
  readonly texts?: string
  /** Number formats: style 1 is the first. */
  readonly formats?: readonly string[]
  readonly workbookPr?: string
  readonly parts?: Readonly<Record<string, string | Uint8Array>>
  readonly without?: readonly string[]
  readonly level?: 0 | 6
}

export function xlsxBytes({
  sheet = sheetXml(plainRows(1)),
  texts = '',
  formats = [],
  workbookPr = '',
  parts = {},
  without = [],
  level = 6,
}: XlsxParts = {}): Uint8Array<ArrayBuffer> {
  const codes = formats.map(
    (code, i) => `<numFmt numFmtId="${String(164 + i)}" formatCode="${code}"/>`,
  )
  const styles = formats.map((_, i) => `<xf numFmtId="${String(164 + i)}"/>`)
  const all: Record<string, string | Uint8Array> = {
    '_rels/.rels': relations(['officeDocument', 'xl/workbook.xml']),
    'xl/workbook.xml': `<workbook xmlns="${MAIN}" xmlns:r="${OFFICE}">${workbookPr}<sheets><sheet name="A &amp; B" sheetId="1" r:id="r0"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': relations(
      ['worksheet', 'worksheets/sheet1.xml'],
      ['styles', '/xl/styles.xml'],
      ['sharedStrings', 'sharedStrings.xml'],
    ),
    'xl/styles.xml': `<styleSheet xmlns="${MAIN}"><numFmts>${codes.join('')}</numFmts><cellStyleXfs><xf numFmtId="14"/></cellStyleXfs><cellXfs><xf numFmtId="0"/>${styles.join('')}</cellXfs></styleSheet>`,
    'xl/sharedStrings.xml': `<sst xmlns="${MAIN}">${texts}</sst>`,
    [SHEET_PATH]: sheet,
    ...parts,
  }
  const kept: Zippable = {}
  for (const [path, content] of Object.entries(all)) {
    if (without.includes(path)) continue
    kept[path] = typeof content === 'string' ? strToU8(content) : content
  }
  return new Uint8Array(zipSync(kept, { level }))
}

export const xlsx = (parts?: XlsxParts): Blob => new Blob([xlsxBytes(parts)])

/** Where the zip directory describes the part, to change one of its numbers. */
export function directoryEntry(
  bytes: Uint8Array<ArrayBuffer>,
  path: string,
): DataView<ArrayBuffer> {
  const view = new DataView(bytes.buffer)
  const name = strToU8(path)
  for (let at = bytes.length - 46; at >= 0; at--) {
    if (view.getUint32(at, true) !== 0x02014b50) continue
    if (view.getUint16(at + 28, true) !== name.length) continue
    if (name.every((byte, i) => bytes[at + 46 + i] === byte)) return new DataView(bytes.buffer, at)
  }
  throw new Error(`${path} is not in the zip`)
}

export async function readAll(
  workbook: Workbook,
  sheet = 0,
): Promise<SheetEnd & { readonly rows: readonly SheetRow[] }> {
  const rows: SheetRow[] = []
  const end = await workbook.read(sheet, (batch) => {
    rows.push(...batch)
  })
  return { ...end, rows }
}

/** A sheet as somebody typed it: texts, numbers, days (`{ date }`, with an hour or without), errors, empty cells. */
export function xlsxOf(
  rows: readonly (readonly (
    string | number | null | { readonly date: string } | { readonly error: string }
  )[])[],
): Uint8Array<ArrayBuffer> {
  const plain = (text: string): string =>
    text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  const letters = (at: number): string =>
    (at < 26 ? '' : letters(Math.floor(at / 26) - 1)) + String.fromCharCode(65 + (at % 26))
  const sheet = rows.map((cells, i) => {
    const row = String(i + 1)
    const inside = cells.map((cell, at) => {
      const place = `r="${letters(at)}${row}"`
      if (cell === null) return ''
      if (typeof cell === 'string')
        return `<c ${place} t="inlineStr"><is><t>${plain(cell)}</t></is></c>`
      if (typeof cell === 'number') return `<c ${place}><v>${String(cell)}</v></c>`
      if ('error' in cell) return `<c ${place} t="e"><v>${plain(cell.error)}</v></c>`
      const time = cell.date.includes('T') ? `${cell.date}Z` : `${cell.date}T00:00:00Z`
      const serial = Date.parse(time) / 86_400_000 + 25_569
      return `<c ${place} s="1"><v>${String(serial)}</v></c>`
    })
    return `<row r="${row}">${inside.join('')}</row>`
  })
  return xlsxBytes({ sheet: sheetXml(sheet.join('')), formats: ['dd.mm.yyyy'] })
}
