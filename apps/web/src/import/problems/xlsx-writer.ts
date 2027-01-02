import { strToU8, Zip, ZipDeflate } from 'fflate'
import { letterOf } from '../read/cells.ts'
import type { CellValue } from '../read/contract.ts'
import { cellFormat, formattedCell, type CellFormat } from '../read/format.ts'

// A worksheet out of cells as the reader gives them (decision 0034 §8): what is read from the file is the cell that was
// written. No formula is ever written. A text is stored as a text, whatever it begins with.

/** What Excel takes in one cell. */
export const MAX_TEXT = 32_767
/** `day` and `moment` are shown as the person's own Excel writes days. */
const STYLES = { plain: 0, day: 1, moment: 2, quoted: 3, wrapped: 4 } as const
const OWN_STYLES = Object.keys(STYLES).length
/**
 * How a cell looks beside its value: the two kinds of headings (`closed`: what stands under it is not read back), and a
 * text that does not fit its field. Only a file that says so has these styles (`isStyled`).
 */
export type Look = 'heading' | 'closed' | 'misfit'
const LOOKS: Readonly<Record<Look, number>> = {
  heading: OWN_STYLES,
  closed: OWN_STYLES + 1,
  misfit: OWN_STYLES + 2,
}
/** Number formats below it are Excel's own. */
const FIRST_FORMAT = 164
const PIECE = 500_000

const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006'
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'

const ESCAPED: Readonly<Record<string, string>> = {
  ...{ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\n': '&#10;', '\t': '&#9;' },
}
/** `_x0041_` is how Excel writes a character: a text that has it as such says so. */
const xml = (text: string): string =>
  text
    .replace(/_(?=x[\da-f]{4}_)/giu, '_x005F_')
    .replace(/[&<>"\n\t]/gu, (one) => ESCAPED[one] ?? one)
    .replace(/[^\P{Cc}\t\n]|[\uFFFE\uFFFF]/gu, '')
    .toWellFormed()

/** Half of a character is none. */
const cut = (text: string): string =>
  text.length <= MAX_TEXT ? text : text.slice(0, MAX_TEXT).replace(/[\uD800-\uDBFF]$/u, '')

/** Errors the file format knows; a newer one would make Excel repair the file. */
const ERRORS = new Set(['#NULL!', '#DIV/0!', '#VALUE!', '#REF!', '#NAME?', '#NUM!', '#N/A'])

/** Null: Excel has no such day. */
export function serialOf(date: string): number | null {
  const time = Date.parse(date.includes('T') ? `${date}Z` : `${date}T00:00:00Z`) / 86_400_000
  const serial = time + 25_569
  // Before March 1900 its days are one off (read/cells.ts).
  const own = serial < 61 ? serial - 1 : serial
  return own >= 1 ? own : null
}

export interface WrittenSheet {
  readonly name: string
  readonly rows: Iterable<WrittenRow>
  /** From 1: a column of long texts of several lines. */
  readonly wide: number
}

export interface SheetLook {
  /** Of each column, in letters; null: it is hidden. */
  readonly widths: readonly (number | null)[]
  /** So many rows and columns stay in sight. */
  readonly frozen: { readonly rows: number; readonly columns: number }
  /** From 1: the row of the headings that Excel filters by, from column A to the last. */
  readonly filterRow: number
  /** As Excel writes them: 'B2:D2'. */
  readonly merges: readonly string[]
}
export interface WrittenRow {
  readonly cells: readonly CellValue[]
  /** An empty row stands over it. */
  readonly isApart?: boolean
  readonly isHidden?: boolean
  /** By the place of the cell. */
  readonly looks?: readonly (Look | undefined)[]
}

class Cells {
  readonly #isStyled: boolean
  readonly #first: number
  constructor(isStyled: boolean) {
    this.#isStyled = isStyled
    this.#first = OWN_STYLES + (isStyled ? Object.keys(LOOKS).length : 0)
  }
  readonly formats = new Map<string, { readonly style: number; readonly format: CellFormat }>()

  #formatOf(code: string): { readonly style: number; readonly format: CellFormat } {
    const known = this.formats.get(code)
    if (known !== undefined) return known
    const made = { style: this.#first + this.formats.size, format: cellFormat(code) }
    this.formats.set(code, made)
    return made
  }
  #number(place: string, value: number, style: number): string {
    return `<c ${place}${style === 0 ? '' : ` s="${String(style)}"`}><v>${String(value)}</v></c>`
  }
  #text(place: string, value: string, isWide: boolean, look?: Look): string {
    // Marked as one that was typed as a text: it stays one, and no formula, when somebody edits the cell.
    const quoted = /^[=+\-@\d]/u.test(value) ? STYLES.quoted : STYLES.plain
    const style = look === undefined ? (isWide ? STYLES.wrapped : quoted) : LOOKS[look]
    const inside = `<is><t xml:space="preserve">${xml(cut(value))}</t></is>`
    return `<c ${place}${style === 0 ? '' : ` s="${String(style)}"`} t="inlineStr">${inside}</c>`
  }
  of(value: CellValue, at: string, isWide: boolean, look?: Look): string {
    const place = `r="${at}"`
    if (value === null) return ''
    if (typeof value === 'string') return this.#text(place, value, isWide, look)
    if (typeof value === 'number') return this.#number(place, value, STYLES.plain)
    if (typeof value === 'boolean') return `<c ${place} t="b"><v>${value ? '1' : '0'}</v></c>`
    if ('error' in value) {
      const error = ERRORS.has(value.error) ? value.error : '#N/A'
      return `<c ${place} t="e"><v>${error}</v></c>`
    }
    if ('date' in value) {
      const serial = serialOf(value.date)
      if (serial === null) return this.#text(place, value.date, isWide)
      return this.#number(place, serial, value.date.includes('T') ? STYLES.moment : STYLES.day)
    }
    if ('format' in value)
      return this.#number(place, value.number, this.#formatOf(value.format).style)
    return this.#named(place, value, isWide)
  }
  /** 1 that is shown as 001: the number with a format that shows it so, or else what is shown. */
  #named(
    place: string,
    { text, number }: { readonly text: string; readonly number: number },
    isWide: boolean,
  ): string {
    const [, lead = '', digits = ''] = /^([^"]*?)(\d+)$/u.exec(text) ?? []
    if (digits !== '' && Number(digits) === number) {
      const { style, format } = this.#formatOf(
        `${lead === '' ? '' : `"${lead}"`}${'0'.repeat(digits.length)}`,
      )
      const shown = formattedCell(number, format, false)
      if (shown !== null && typeof shown === 'object' && 'text' in shown && shown.text === text)
        return this.#number(place, number, style)
    }
    return this.#text(place, text, isWide)
  }

  styles(): string {
    const formats = [...this.formats.keys()].map(
      (code, at) => `<numFmt numFmtId="${String(FIRST_FORMAT + at)}" formatCode="${xml(code)}"/>`,
    )
    const xf = (format: number, more = '', font = 0, fill = 0): string =>
      `<xf numFmtId="${String(format)}" fontId="${String(font)}" fillId="${String(fill)}" borderId="0" xfId="0" applyNumberFormat="1"${more}`
    const heading = (fill: number): string =>
      `${xf(0, ' applyFont="1" applyFill="1" applyAlignment="1"', 1, fill)}><alignment horizontal="center" vertical="center" wrapText="1"/></xf>`
    const looks = [heading(0), heading(2), `${xf(0, ' applyFont="1" quotePrefix="1"', 2)}/>`]
    const font = (more: string): string => `<font>${more}<name val="Calibri"/></font>`
    const all = [
      ...[`${xf(0)}/>`, `${xf(14)}/>`, `${xf(22)}/>`, `${xf(0, ' quotePrefix="1"')}/>`],
      `${xf(0, ' applyAlignment="1"')}><alignment vertical="top" wrapText="1"/></xf>`,
      ...(this.#isStyled ? looks : []),
      ...formats.map((_, at) => `${xf(FIRST_FORMAT + at)}/>`),
    ]
    const list = (name: string, items: readonly string[]): string =>
      `<${name} count="${String(items.length)}">${items.join('')}</${name}>`
    return [
      ...[HEAD, `<styleSheet xmlns="${MAIN}">`],
      formats.length === 0 ? '' : list('numFmts', formats),
      list('fonts', [
        font('<sz val="11"/>'),
        ...(this.#isStyled
          ? [font('<b/><sz val="11"/>'), font('<sz val="11"/><color rgb="FFC00000"/>')]
          : []),
      ]),
      list('fills', [
        ...['none', 'gray125'].map((kind) => `<fill><patternFill patternType="${kind}"/></fill>`),
        ...(this.#isStyled
          ? [
              '<fill><patternFill patternType="solid"><fgColor rgb="FFD9D9D9"/><bgColor indexed="64"/></patternFill></fill>',
            ]
          : []),
      ]),
      list('borders', ['<border><left/><right/><top/><bottom/><diagonal/></border>']),
      list('cellStyleXfs', ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>']),
      list('cellXfs', all),
      list('cellStyles', ['<cellStyle name="Normal" xfId="0" builtinId="0"/>']),
      '</styleSheet>',
    ].join('')
  }
}

/** Excel refuses a longer name, or one with these signs. */
const sheetName = (name: string): string =>
  xml(
    name
      .replace(/[[\]:*?/\\]/gu, ' ')
      .slice(0, 31)
      .trim() || 'Sheet1',
  )

/** A worksheet that is written row by row, as they come; `end` gives the file. */
export interface SheetWriter {
  readonly add: (row: WrittenRow) => void
  readonly end: () => Blob
}

/** A plain one has one `wide` column, a laid out one its `look`. */
export function sheetWriter(
  name: string,
  { wide = 0, look }: { readonly wide?: number; readonly look?: SheetLook },
): SheetWriter {
  const pieces: Uint8Array<ArrayBuffer>[] = []
  const zip = new Zip((error, piece) => {
    if (error !== null) throw error
    pieces.push(piece)
  })
  const begin = (path: string): ZipDeflate => {
    const part = new ZipDeflate(path)
    zip.add(part)
    return part
  }
  const whole = (path: string, text: string): void => {
    begin(path).push(strToU8(HEAD + text), true)
  }
  const type = (part: string, kind: string): string =>
    `<Override PartName="/xl/${part}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${kind}+xml"/>`
  const relation = (id: string, kind: string, to: string): string =>
    `<Relationship Id="${id}" Type="${OFFICE}/${kind}" Target="${to}"/>`
  const relations = (...all: readonly string[]): string =>
    `<Relationships xmlns="${PACKAGE}/relationships">${all.join('')}</Relationships>`
  whole(
    '[Content_Types].xml',
    `<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${type('workbook', 'sheet.main')}${type('worksheets/sheet1', 'worksheet')}${type('styles', 'styles')}</Types>`,
  )
  whole('_rels/.rels', relations(relation('r1', 'officeDocument', 'xl/workbook.xml')))
  whole(
    'xl/workbook.xml',
    `<workbook xmlns="${MAIN}" xmlns:r="${OFFICE}"><sheets><sheet name="${sheetName(name)}" sheetId="1" r:id="r1"/></sheets></workbook>`,
  )
  whole(
    'xl/_rels/workbook.xml.rels',
    relations(
      relation('r1', 'worksheet', 'worksheets/sheet1.xml'),
      relation('r2', 'styles', 'styles.xml'),
    ),
  )

  const cells = new Cells(look !== undefined)
  const sheet = begin('xl/worksheets/sheet1.xml')
  const column = (from: number, to: number, width: number, more = ''): string =>
    `<col min="${String(from)}" max="${String(to)}" width="${String(width)}"${more} customWidth="1"/>`
  // Wide enough for a day: a narrower one shows #### in its place.
  const columns =
    look === undefined
      ? `${wide > 1 ? column(1, wide - 1, 14) : ''}${column(wide, wide, 70)}`
      : look.widths
          .map((width, i) =>
            width === null ? column(i + 1, i + 1, 0, ' hidden="1"') : column(i + 1, i + 1, width),
          )
          .join('')
  let text = `${HEAD}<worksheet xmlns="${MAIN}">${look === undefined ? '' : paneOf(look)}<cols>${columns}</cols><sheetData>`
  let number = 0
  // A piece at a time: the whole of it as one text would not fit where there are many rows.
  const letters: string[] = []
  const add = ({ cells: own, isApart = false, isHidden = false, looks }: WrittenRow): void => {
    number += isApart ? 2 : 1
    const row = String(number)
    let inside = ''
    own.forEach((cell, i) => {
      const letter = (letters[i] ??= letterOf(i + 1))
      inside += cells.of(cell, `${letter}${row}`, i + 1 === wide, looks?.[i])
    })
    text += `<row r="${row}"${isHidden ? ' hidden="1"' : ''}>${inside}</row>`
    if (text.length < PIECE) return
    sheet.push(strToU8(text))
    text = ''
  }
  const end = (): Blob => {
    const after = look === undefined ? '' : filterAndMerges(look, number)
    sheet.push(strToU8(`${text}</sheetData>${after}</worksheet>`), true)
    // Last: only now is it known which formats there are.
    begin('xl/styles.xml').push(strToU8(cells.styles()), true)
    zip.end()
    return new Blob(pieces, {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
  }
  return { add, end }
}

function paneOf({ frozen: { rows, columns } }: SheetLook): string {
  const split = (name: string, by: number): string => (by === 0 ? '' : ` ${name}="${String(by)}"`)
  const pane = columns === 0 ? 'bottomLeft' : 'bottomRight'
  const first = `${letterOf(columns + 1)}${String(rows + 1)}`
  return `<sheetViews><sheetView workbookViewId="0"><pane${split('xSplit', columns)}${split('ySplit', rows)} topLeftCell="${first}" activePane="${pane}" state="frozen"/><selection pane="${pane}" activeCell="${first}" sqref="${first}"/></sheetView></sheetViews>`
}

function filterAndMerges({ widths, filterRow, merges }: SheetLook, lastRow: number): string {
  const filter = `<autoFilter ref="A${String(filterRow)}:${letterOf(widths.length)}${String(lastRow)}"/>`
  if (merges.length === 0) return filter
  const all = merges.map((ref) => `<mergeCell ref="${ref}"/>`).join('')
  return `${filter}<mergeCells count="${String(merges.length)}">${all}</mergeCells>`
}

export function writeXlsx({ name, rows, wide }: WrittenSheet): Blob {
  const sheet = sheetWriter(name, { wide })
  for (const row of rows) sheet.add(row)
  return sheet.end()
}
