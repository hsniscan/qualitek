import { builtInKind, cellText, cleanText, columnOf, isoCell, rangeOf, rowNumber } from './cells.ts'
import {
  ReadRefusal,
  type CellRange,
  type CellValue,
  type ReadOptions,
  type RowsReceiver,
  type SheetEnd,
  type SheetInfo,
  type SheetRow,
} from './contract.ts'
import { cellFormat, formattedCell, type CellFormat } from './format.ts'
import { IMPORT_LIMITS, type ImportLimits } from './limits.ts'
import { parseXml, type XmlHandlers } from './xml.ts'
import { ZipFile } from './zip.ts'

interface Relation {
  readonly id: string
  readonly type: string
  readonly path: string
}
/** What the cells point to; read once, with the first sheet. */
interface Shared {
  readonly texts: readonly (string | null)[]
  readonly formats: readonly CellFormat[]
}
/** One call of `open` or `read`. */
interface Run {
  readonly budget: { inflated: number }
  readonly signal: AbortSignal | undefined
  readonly onBytes?: (count: number) => void
}

const BATCH_ROWS = 1000
/** Dates repeat; the same day is made once. */
const KEPT_DATES = 50_000
const isOn = (value: string | undefined): boolean => value === '1' || value === 'true'

/**
 * Reads an .xlsx piece by piece. It needs no browser window: the Worker runs it, and so do the tests.
 * It never runs a formula, opens no link, and keeps no row.
 */
export class Workbook {
  readonly sheets: readonly SheetInfo[]
  private readonly zip: ZipFile
  private readonly limits: ImportLimits
  private readonly paths: readonly string[]
  private readonly relations: readonly Relation[]
  private readonly from1904: boolean
  private shared: Shared | undefined

  private constructor(
    zip: ZipFile,
    limits: ImportLimits,
    found: {
      sheets: readonly (SheetInfo & { path: string })[]
      relations: readonly Relation[]
      from1904: boolean
    },
  ) {
    this.zip = zip
    this.limits = limits
    this.sheets = found.sheets.map(({ name, hidden }) => ({ name, hidden }))
    this.paths = found.sheets.map(({ path }) => path)
    this.relations = found.relations
    this.from1904 = found.from1904
  }

  /** Reads the list of the sheets only, so it is quick for a large file too. */
  static async open(
    file: Blob,
    options: { limits?: ImportLimits | undefined; signal?: AbortSignal | undefined } = {},
  ): Promise<Workbook> {
    const { limits = IMPORT_LIMITS, signal } = options
    signal?.throwIfAborted()
    const zip = await ZipFile.open(file, limits)
    const run: Run = { budget: { inflated: 0 }, signal }
    if (!zip.has('_rels/.rels')) throw new ReadRefusal('not_xlsx')
    const root = (await readRelations(zip, '', run)).find(({ type }) => type === 'officeDocument')
    if (!root) throw new ReadRefusal('not_xlsx')
    if (root.path.endsWith('.bin')) throw new ReadRefusal('binary_xlsb')
    const relations = await readRelations(zip, root.path, run)
    const sheets: (SheetInfo & { path: string })[] = []
    let from1904 = false
    await parsePart(zip, root.path, run, {
      open: (name, attributes) => {
        // Excel repeats this name in its extensions, without the calendar.
        if (name === 'workbookPr' && isOn(attributes.date1904)) from1904 = true
        if (name !== 'sheet') return
        const key = Object.keys(attributes).find((each) => each.endsWith(':id'))
        const id = key === undefined ? undefined : attributes[key]
        const relation = relations.find((each) => each.id === id)
        if (relation?.type !== 'worksheet') return // a sheet with only a chart has no rows
        const { name: label = '', state } = attributes
        sheets.push({
          name: cleanText(label),
          hidden: state === 'hidden' || state === 'veryHidden',
          path: relation.path,
        })
      },
    })
    if (sheets.length === 0) throw new ReadRefusal('not_xlsx')
    return new Workbook(zip, limits, { sheets, relations, from1904 })
  }

  /**
   * Gives the rows of one sheet that have a value, a batch at a time. A file can turn out to be
   * damaged at its end: the rows are certain only when this has returned.
   */
  async read(sheet: number, onRows: RowsReceiver, options: ReadOptions = {}): Promise<SheetEnd> {
    const path = this.paths[sheet]
    if (path === undefined) throw new RangeError('no such sheet')
    const { signal, onProgress } = options
    const textsPath = this.shared ? undefined : this.pathOf('sharedStrings')
    const totalBytes = this.zip.packedSize(path) + this.zip.packedSize(textsPath ?? '')
    let bytes = 0
    const rows = new RowReader(this.limits, this.from1904)
    const run: Run = {
      budget: { inflated: 0 },
      signal,
      onBytes: (count) => {
        bytes += count
        onProgress?.({ bytes, totalBytes, rows: rows.count })
      },
    }
    this.shared ??= {
      formats: await this.readFormats({ ...run, onBytes: () => undefined }),
      texts: await this.readTexts(textsPath, run),
    }
    await parsePart(this.zip, path, run, {
      ...rows.handlers(this.shared),
      afterPiece: () => {
        const batch = rows.take(BATCH_ROWS)
        return batch && Promise.resolve(onRows(batch))
      },
    })
    signal?.throwIfAborted()
    const rest = rows.take(1)
    if (rest) await onRows(rest)
    return { rowCount: rows.count, merges: rows.merges, hiddenColumns: rows.hiddenColumns }
  }

  private pathOf(type: string): string | undefined {
    return this.relations.find((each) => each.type === type)?.path
  }

  private async readFormats(run: Run): Promise<readonly CellFormat[]> {
    const path = this.pathOf('styles')
    const formats: CellFormat[] = []
    if (path === undefined) return formats
    const custom = new Map<number, CellFormat>()
    let inCellFormats = false
    await parsePart(this.zip, path, run, {
      open: (name, { numFmtId = '0', formatCode = '' }) => {
        if (name === 'numFmt') custom.set(Number(numFmtId), cellFormat(cleanText(formatCode)))
        else if (name === 'cellXfs') inCellFormats = true
        else if (name === 'xf' && inCellFormats) {
          const id = Number(numFmtId)
          formats.push(custom.get(id) ?? builtInKind(id))
        }
      },
      close: (name) => {
        if (name === 'cellXfs') inCellFormats = false
      },
    })
    return formats
  }

  private async readTexts(path: string | undefined, run: Run): Promise<(string | null)[]> {
    const texts: (string | null)[] = []
    if (path === undefined) return texts
    const { sharedTexts, sharedTextChars, cellChars } = this.limits
    let current = ''
    let chars = 0
    let inText = false
    let inPhonetic = false
    await parsePart(this.zip, path, run, {
      open: (name) => {
        if (name === 'si') current = ''
        else if (name === 'rPh') inPhonetic = true
        else if (name === 't') inText = !inPhonetic
      },
      text: (text) => {
        if (!inText) return
        current += text
        if (current.length > cellChars) throw new ReadRefusal('too_large_inside')
      },
      close: (name) => {
        if (name === 't') inText = false
        else if (name === 'rPh') inPhonetic = false
        else if (name === 'si') {
          chars += current.length
          texts.push(cellText(current))
          if (texts.length > sharedTexts || chars > sharedTextChars) {
            throw new ReadRefusal('too_many_texts')
          }
        }
      },
    })
    return texts
  }
}

/** Turns the tags of a sheet into rows. */
class RowReader {
  count = 0
  readonly merges: CellRange[] = []
  readonly hiddenColumns: { from: number; to: number }[] = []
  private readonly limits: ImportLimits
  private readonly from1904: boolean
  private readonly dates = new Map<number, CellValue>()
  private batch: SheetRow[] = []

  constructor(limits: ImportLimits, from1904: boolean) {
    this.limits = limits
    this.from1904 = from1904
  }

  /** The rows that wait, if there are at least `least` of them. */
  take(least: number): readonly SheetRow[] | undefined {
    if (this.batch.length < least) return undefined
    const batch = this.batch
    this.batch = []
    return batch
  }

  handlers({ texts, formats }: Shared): XmlHandlers {
    const { limits } = this
    let inRows = false
    let row = 0
    let hidden = false
    let cells: CellValue[] = []
    let column = 0
    let type = ''
    let style = 0
    let value = ''
    let hasFormula = false
    let inCell = false
    let inPhonetic = false
    /** Inside the `v` of a cell, or the `t` of a text written in the cell itself. */
    let inValue = false

    const cell = (): CellValue => {
      if (type === 'inlineStr') return cellText(value)
      if (value === '') return hasFormula && type !== 'str' ? { error: 'no_value' } : null
      switch (type) {
        case 's': {
          const text = texts[Number(value)]
          if (text === undefined) throw new ReadRefusal('damaged')
          return text
        }
        case 'str':
          return cellText(value)
        case 'b':
          return isOn(value)
        case 'e':
          return { error: cleanText(value) }
        case 'd':
          return isoCell(value)
        default:
          return this.number(value, formats[style] ?? 'number')
      }
    }

    return {
      open: (name, attributes) => {
        if (inRows) {
          if (name === 'c') {
            inCell = true
            column = attributes.r === undefined ? column + 1 : columnOf(attributes.r)
            type = attributes.t ?? 'n'
            style = Number(attributes.s ?? 0)
            value = ''
            hasFormula = false
          } else if (name === 'v') inValue = inCell
          else if (name === 'f') hasFormula = true
          else if (name === 't') inValue = inCell && !inPhonetic
          else if (name === 'rPh') inPhonetic = true
          else if (name === 'row') {
            row = attributes.r === undefined ? row + 1 : rowNumber(attributes.r)
            hidden = isOn(attributes.hidden)
            cells = []
            column = 0
          }
        } else if (name === 'sheetData') inRows = true
        else if (name === 'mergeCell') this.merges.push(rangeOf(attributes.ref ?? ''))
        else if (name === 'col' && isOn(attributes.hidden)) {
          this.hiddenColumns.push({ from: Number(attributes.min), to: Number(attributes.max) })
        }
      },
      text: (text) => {
        if (!inValue) return
        value += text
        if (value.length > limits.cellChars) throw new ReadRefusal('too_large_inside')
      },
      close: (name) => {
        if (!inRows) return
        if (name === 'v' || name === 't') inValue = false
        else if (name === 'rPh') inPhonetic = false
        else if (name === 'c') {
          inCell = false
          const found = cell()
          if (found === null) return
          if (column > limits.columns) throw new ReadRefusal('too_many_columns')
          while (cells.length < column - 1) cells.push(null)
          cells[column - 1] = found
        } else if (name === 'row') {
          // Excel can keep a million rows that have a colour but no value.
          if (cells.length === 0) return
          if (++this.count > limits.rows + limits.headingRows) {
            throw new ReadRefusal('too_many_rows')
          }
          this.batch.push({ number: row, hidden, cells })
        } else if (name === 'sheetData') inRows = false
      },
    }
  }

  private number(text: string, format: CellFormat): CellValue {
    const value = Number(text)
    if (!Number.isFinite(value)) throw new ReadRefusal('damaged')
    // Two formats can show the same number differently: only days are kept.
    if (format !== 'date') return formattedCell(value, format, this.from1904)
    const known = this.dates.get(value)
    if (known !== undefined) return known
    const made = formattedCell(value, format, this.from1904)
    if (this.dates.size < KEPT_DATES) this.dates.set(value, made)
    return made
  }
}

async function parsePart(
  zip: ZipFile,
  path: string,
  run: Run,
  handlers: XmlHandlers,
): Promise<void> {
  await parseXml(zip.read(path, run.budget, run.onBytes), {
    ...handlers,
    afterPiece: () => {
      run.signal?.throwIfAborted()
      return handlers.afterPiece?.()
    },
  })
}

/** Where the parts are. The links that lead out of the file are left out, never opened. */
async function readRelations(zip: ZipFile, part: string, run: Run): Promise<Relation[]> {
  const slash = part.lastIndexOf('/') + 1
  const folder = part.slice(0, slash)
  const relations: Relation[] = []
  await parsePart(zip, `${folder}_rels/${part.slice(slash)}.rels`, run, {
    open: (name, { Id = '', Type = '', Target = '', TargetMode }) => {
      if (name !== 'Relationship' || TargetMode === 'External') return
      const type = Type.slice(Type.lastIndexOf('/') + 1)
      relations.push({ id: Id, type, path: partPath(Target, folder) })
    },
  })
  return relations
}

function partPath(target: string, folder: string): string {
  try {
    const { pathname } = new URL(target, `http://file/${folder}`)
    return decodeURIComponent(pathname.slice(1)).toLowerCase()
  } catch {
    throw new ReadRefusal('damaged')
  }
}
