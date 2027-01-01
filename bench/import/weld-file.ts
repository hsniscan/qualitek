/**
 * A made-up weld log as an .xlsx file, of any length (decision 0034, X33). Every name and number in it is invented
 * (rule 9). The same rows, columns and seed give the same bytes. What the file says is counted while it is written, so
 * that whoever uploads it can compare.
 *
 *   node bench/import/weld-file.ts <file> [rows] [columns] [seed]
 */
import { createHash } from 'node:crypto'
import { closeSync, openSync, writeSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const web = fileURLToPath(new URL('../../apps/web/package.json', import.meta.url))
const { Zip, ZipDeflate, strToU8 } = createRequire(web)('fflate')

/** A day: how many days after the first one. */
type Cell = string | number | { readonly day: number } | null

const COMPANIES = ['Taşeron A', 'Taşeron B', 'Taşeron C', 'Taşeron D', 'Taşeron E', 'Taşeron F']
const ON_SPOOL = 4
const ON_DRAWING = 4 * ON_SPOOL
const ON_LINE = 5 * ON_DRAWING
/** So many welds to a welder; never under three of them in a company. */
const OF_WELDER = 400
const WPS = 12
const FIRST_DAY = Date.UTC(2025, 0, 6)
const DAYS = 500

interface Weld {
  readonly n: number
  readonly company: number
  readonly drawing: number
  readonly day: number
  /** Between 0 and 1, another one at every asking. */
  readonly any: () => number
}
interface Column {
  readonly heading: string
  /** Where the program writes it; null: the program has no such column. */
  readonly path: string | null
  readonly of: (weld: Weld, filled: Map<string, Cell>) => Cell
}

const padded = (n: number, digits: number): string => String(n).padStart(digits, '0')
const pick = <T>(list: readonly T[], share: number): T => list[Math.floor(share * list.length)] as T
const column = (heading: string, path: string | null, of: Column['of']): Column => ({
  heading,
  path,
  of,
})
const sometimes = (share: number, { any }: Weld, make: () => Cell): Cell =>
  any() < share ? make() : null

/** What is known of one method: nothing of it for most welds, and of the defect only where it was refused. */
function method(name: string, id: string, share: number, more: readonly string[]): Column[] {
  const was = (filled: Map<string, Cell>, what: string): boolean =>
    filled.get(`${id}.${what}`) != null
  const isBad = (filled: Map<string, Cell>): boolean => filled.get(`${id}.result`) === 'Rejected'
  const all: Record<string, Column['of']> = {
    'RATE (%)': (weld) => sometimes(Math.min(1, share * 2), weld, () => pick([5, 10, 20, 100], weld.any())),
    REQUEST: (weld) =>
      sometimes(share, weld, () => `${name}-REQ-${padded(1 + Math.floor(weld.n / 60), 5)}`),
    'REPORT NO': ({ n }, filled) =>
      was(filled, 'request') ? `${name}-REP-${padded(1 + Math.floor(n / 40), 5)}` : null,
    'REPORT DATE': ({ day }, filled) => (was(filled, 'request') ? { day: day + 3 } : null),
    TECHNIQUE: ({ any }, filled) => (was(filled, 'request') ? pick(['MT', 'PT'], any()) : null),
    RESULT: ({ any }, filled) =>
      was(filled, 'request') ? (any() < 0.03 ? 'Rejected' : 'Accepted') : null,
    'DEFECT TYPE': ({ any }, filled) =>
      isBad(filled) ? pick(['Porosity', 'Slag inclusion', 'Lack of fusion'], any()) : null,
    'DEFECT LENGTH (MM)': ({ any }, filled) => (isBad(filled) ? 1 + Math.floor(any() * 40) : null),
    'DEFECT DETAIL': (_weld, filled) => (isBad(filled) ? 'Made up for the measurement' : null),
    'FILM NO': ({ n }, filled) => (was(filled, 'request') ? `F-${padded(n + 1, 6)}` : null),
  }
  const paths: Record<string, string> = {
    ...{ 'RATE (%)': 'group_rate', REQUEST: 'request', 'REPORT NO': 'report', RESULT: 'result' },
    ...{ 'REPORT DATE': 'report_date', TECHNIQUE: 'technique', 'DEFECT TYPE': 'defect_type' },
    ...{ 'DEFECT LENGTH (MM)': 'defect_length_mm', 'DEFECT DETAIL': 'defect', 'FILM NO': 'film_no' },
  }
  const usual = ['RATE (%)', 'REQUEST', 'REPORT NO', 'REPORT DATE', 'RESULT', 'DEFECT DETAIL']
  return Object.entries(all).flatMap(([what, of]) =>
    usual.includes(what) || more.includes(what)
      ? [column(`${name} ${what}`, `${id}.${paths[what] ?? ''}`, of)]
      : [],
  )
}

const DEFECT = ['DEFECT TYPE', 'DEFECT LENGTH (MM)']
const drawingOf = ({ drawing }: Weld): string =>
  `L-${padded(1 + Math.floor(drawing / (ON_LINE / ON_DRAWING)), 4)}-${padded(1 + (drawing % (ON_LINE / ON_DRAWING)), 2)}`
const MATERIALS = ['A106 Gr.B', 'A312 TP316L', 'A333 Gr.6']

/** In the order in which they stand in the file; those that every weld has come first. */
function columnsOf(welders: number): readonly Column[] {
  const welder = ({ company, any }: Weld): string =>
    `K-${String(company + 1)}${padded(1 + Math.floor(any() * welders), 3)}`
  const heat = ({ any }: Weld): string => `H-${padded(1 + Math.floor(any() * 3000), 5)}`
  return [
    column('COMPANY', 'company', ({ company }) => COMPANIES[company] ?? ''),
    column('AREA', 'area', ({ drawing }) => `Area 0${String(1 + (drawing % 3))}`),
    column('LINE NO', 'line', (weld) => drawingOf(weld).slice(0, -3)),
    column('ISO NO', 'iso', drawingOf),
    column('SPOOL', 'spool', ({ n }) => `SP-0${String(1 + Math.floor((n % ON_DRAWING) / ON_SPOOL))}`),
    column('WELD NO', 'weld_no', ({ n }) => `W${padded(1 + (n % ON_DRAWING), 2)}`),
    column('WELD TYPE', 'weld_type', ({ n }) => pick(['BW', 'BW', 'BW', 'FW', 'SW'], (n % 5) / 5)),
    column('SHOP/FIELD', 'location', ({ n }) => (n % 4 === 3 ? 'Field' : 'Shop')),
    column('SIZE (IN)', 'size_inch', ({ drawing }) => pick([1, 2, 4, 6, 8, 12], (drawing % 6) / 6)),
    column('THK (MM)', 'thickness_mm', ({ drawing }) => pick([3.91, 5.54, 7.11, 8.18], (drawing % 4) / 4)),
    column('PIPING CLASS', 'piping_class', ({ drawing }) => `Piping class 0${String(1 + (drawing % 3))}`),
    column('FLUID', 'fluid_code', ({ drawing }) => `Fluid 0${String(1 + (drawing % 3))}`),
    column('MATERIAL 1', 'side_1.material_grade', ({ drawing }) => pick(MATERIALS, (drawing % 3) / 3)),
    column('MATERIAL 2', 'side_2.material_grade', ({ drawing }) => pick(MATERIALS, (drawing % 3) / 3)),
    column('FIT-UP DATE', 'fitup_date', ({ day }) => ({ day: day - 1 })),
    column('WELD DATE', 'weld_date', ({ day }) => ({ day })),
    column('WPS', 'wps', ({ any }) => `WPS-${padded(1 + Math.floor(any() * WPS), 3)}`),
    column('WELDER 1', 'welders[0]', welder),
    column('WELDER 2', 'welders[1]', (weld) => sometimes(0.3, weld, () => welder(weld))),
    column('WELDER 3', 'welders[2]', welder),
    column('WELDER 4', 'welders[3]', (weld) => sometimes(0.3, weld, () => welder(weld))),
    column('HEAT NO 1', 'side_1.heat_no', heat),
    column('HEAT NO 2', 'side_2.heat_no', heat),
    column('RT CATEGORY', 'rt_category', () => 'Process'),
    column('VT RATE (%)', 'vt_rate', () => 100),
    column('VT REPORT NO', 'vt_report_no', ({ n }) => `VT-${padded(1 + Math.floor(n / 30), 5)}`),
    column('VT DATE', 'vt_date', ({ day }) => ({ day: day + 1 })),
    column('VT RESULT', 'vt_result', () => 'Accepted'),
    ...method('MT/PT', 'mt_pt', 0.3, ['TECHNIQUE']),
    ...method('RT', 'rt', 0.15, [...DEFECT, 'FILM NO']),
    ...method('UT', 'ut', 0.05, DEFECT),
    ...method('PAUT', 'paut', 0.05, DEFECT),
    ...method('PMI', 'pmi', 0.1, []),
    ...method('FERRITE', 'ferrite', 0.05, []),
    ...method('PWHT', 'pwht', 0.05, []),
    ...method('HT', 'ht', 0.05, []),
    // The program has these in its table; the entry of the upload does not name them.
    column('NOI NO', 'noi_no', ({ n }) => `NOI-${padded(1 + Math.floor(n / 100), 4)}`),
    column('NOI DATE', 'noi_date', ({ day }) => ({ day: day + 1 })),
    // And these it does not have.
    column('SHEET NO', null, ({ drawing }) => 1 + (drawing % 4)),
    column('PAINT SYSTEM', null, ({ drawing }) => `PS-0${String(1 + (drawing % 6))}`),
    column('INSULATION', null, ({ drawing }) => pick(['Yes', 'No'], (drawing % 2) / 2)),
    column('SHIFT', null, ({ any }) => pick(['Day', 'Night'], any())),
    column('FOREMAN NO', null, ({ company }) => `FM-${padded(company + 1, 2)}`),
    column('CONSUMABLE LOT', null, ({ any }) => `LOT-${padded(Math.floor(any() * 900), 4)}`),
    column('PREHEAT (C)', null, ({ any }) => 10 + Math.floor(any() * 90)),
    column('INTERPASS (C)', null, ({ any }) => 100 + Math.floor(any() * 90)),
    column('MAP NO', null, ({ n }) => `M-${padded(1 + Math.floor(n / 25), 5)}`),
    column('TRANSMITTAL', null, ({ n }) => `TR-${padded(1 + Math.floor(n / 500), 4)}`),
    column('WEEK', null, ({ day }) => 1 + Math.floor(day / 7)),
    column('ITEM 1', null, ({ any }) => `IT-${padded(Math.floor(any() * 400), 4)}`),
    column('ITEM 2', null, ({ any }) => `IT-${padded(Math.floor(any() * 400), 4)}`),
    column('REMARKS', null, (weld) => sometimes(0.05, weld, () => 'Checked on site')),
  ]
}

/** mulberry32: the same numbers from the same seed, everywhere. */
function numbersFrom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const letters = (at: number): string =>
  (at < 26 ? '' : letters(Math.floor(at / 26) - 1)) + String.fromCharCode(65 + (at % 26))
const plain = (text: string): string =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

export interface WeldFile {
  readonly rows: number
  readonly columns: readonly { readonly heading: string; readonly path: string | null }[]
  /** Different ones, and the welds of each company and welder. */
  readonly has: {
    readonly weld: number
    readonly line: number
    readonly isometric: number
    readonly spool: number
    readonly welder: number
    readonly company: number
  }
  readonly weldsOf: Readonly<Record<string, number>>
  /** Filled places of all welders. */
  readonly welderPlaces: number
  /** Filled cells by the path they go to; of the others only how many there are. */
  readonly filled: Readonly<Record<string, number>>
  readonly cells: number
  readonly bytes: number
  readonly inflated: number
  readonly digest: string
}

export const COMPANY_NAMES: readonly string[] = COMPANIES

export function writeWeldFile(
  file: string,
  { rows, columns: width, seed = 1 }: { rows: number; columns: number; seed?: number },
): WeldFile {
  const welders = Math.max(3, Math.ceil(rows / OF_WELDER / COMPANIES.length))
  const all = columnsOf(welders)
  if (width < 28 || width > all.length)
    throw new Error(`between 28 and ${String(all.length)} columns`)
  const columns = all.slice(0, width)
  const any = numbersFrom(seed)
  const out = openSync(file, 'w')
  const hash = createHash('sha256')
  let [bytes, inflated, cells] = [0, 0, 0]
  const zip = new Zip((error: Error | null, data: Uint8Array) => {
    if (error !== null) throw error
    writeSync(out, data)
    hash.update(data)
    bytes += data.length
  })
  const part = (name: string): { push: (text: string, isLast?: boolean) => void } => {
    const one = new ZipDeflate(name, { level: 6 })
    one.mtime = '2026-01-05T12:00:00'
    zip.add(one)
    return {
      push(text, isLast = false) {
        const data = strToU8(text)
        inflated += data.length
        one.push(data, isLast)
      },
    }
  }
  const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
  const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const relations = (...list: readonly (readonly [string, string])[]): string =>
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list
      .map(([type, to], i) => `<Relationship Id="r${String(i)}" Type="${OFFICE}/${type}" Target="${to}"/>`)
      .join('')}</Relationships>`
  part('_rels/.rels').push(relations(['officeDocument', 'xl/workbook.xml']), true)
  part('xl/workbook.xml').push(
    `<workbook xmlns="${MAIN}" xmlns:r="${OFFICE}"><sheets><sheet name="Weld log" sheetId="1" r:id="r0"/></sheets></workbook>`,
    true,
  )
  part('xl/_rels/workbook.xml.rels').push(
    relations(
      ['worksheet', 'worksheets/sheet1.xml'],
      ['styles', 'styles.xml'],
      ['sharedStrings', 'sharedStrings.xml'],
    ),
    true,
  )
  part('xl/styles.xml').push(
    `<styleSheet xmlns="${MAIN}"><numFmts><numFmt numFmtId="164" formatCode="dd.mm.yyyy"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="164"/></cellXfs></styleSheet>`,
    true,
  )

  // Texts are shared, as Excel itself writes them.
  const shared = new Map<string, number>()
  const numberOf = (text: string): number => {
    const known = shared.get(text)
    if (known !== undefined) return known
    shared.set(text, shared.size)
    return shared.size - 1
  }
  const names = columns.map((_, at) => letters(at))
  const rowXml = (number: number, values: readonly Cell[]): string => {
    let inside = ''
    for (const [at, value] of values.entries()) {
      if (value === null) continue
      cells += 1
      const place = `r="${names[at] ?? ''}${String(number)}"`
      if (typeof value === 'string') inside += `<c ${place} t="s"><v>${String(numberOf(value))}</v></c>`
      else if (typeof value === 'number') inside += `<c ${place}><v>${String(value)}</v></c>`
      else inside += `<c ${place} s="1"><v>${String(FIRST_DAY / 86_400_000 + 25_569 + value.day)}</v></c>`
    }
    return `<row r="${String(number)}">${inside}</row>`
  }
  const seen = { line: new Set(), isometric: new Set(), spool: new Set(), welder: new Set() }
  const weldsOf: Record<string, number> = {}
  const filled: Record<string, number> = {}
  let welderPlaces = 0
  const sheet = part('xl/worksheets/sheet1.xml')
  let text = `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="${MAIN}"><sheetData>`
  text += rowXml(1, columns.map(({ heading }) => heading))
  const headingCells = cells
  for (let n = 0; n < rows; n += 1) {
    const drawing = Math.floor(n / ON_DRAWING)
    const company = drawing % COMPANIES.length
    const weld: Weld = { n, drawing, company, day: Math.floor((n / rows) * DAYS) + 5, any }
    const made = new Map<string, Cell>()
    const values = columns.map(({ path, of }) => {
      const value = of(weld, made)
      if (path !== null) made.set(path, value)
      if (path !== null && value !== null) filled[path] = (filled[path] ?? 0) + 1
      return value
    })
    const [line, iso, spool] = ['line', 'iso', 'spool'].map((path) => String(made.get(path)))
    seen.line.add(line)
    seen.isometric.add(iso)
    seen.spool.add(`${iso ?? ''}|${spool ?? ''}`)
    for (const place of [0, 1, 2, 3]) {
      const one = made.get(`welders[${String(place)}]`)
      if (one == null) continue
      seen.welder.add(one)
      welderPlaces += 1
    }
    const name = COMPANIES[company] ?? ''
    weldsOf[name] = (weldsOf[name] ?? 0) + 1
    text += rowXml(n + 2, values)
    if (text.length > 1_000_000) {
      sheet.push(text)
      text = ''
    }
  }
  sheet.push(`${text}</sheetData></worksheet>`, true)
  const texts = part('xl/sharedStrings.xml')
  texts.push(`<?xml version="1.0" encoding="UTF-8"?><sst xmlns="${MAIN}">`)
  const list = [...shared.keys()]
  for (let at = 0; at < list.length; at += 10_000)
    texts.push(
      list
        .slice(at, at + 10_000)
        .map((one) => `<si><t>${plain(one)}</t></si>`)
        .join(''),
    )
  texts.push('</sst>', true)
  // Excel looks for it first, a reader of parts does not.
  part('[Content_Types].xml').push(
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>`,
    true,
  )
  zip.end()
  closeSync(out)
  return {
    ...{ rows, columns: columns.map(({ heading, path }) => ({ heading, path })) },
    has: {
      ...{ weld: rows, line: seen.line.size, isometric: seen.isometric.size },
      ...{ spool: seen.spool.size, welder: seen.welder.size, company: Object.keys(weldsOf).length },
    },
    ...{ weldsOf, welderPlaces, filled, cells: cells - headingCells, bytes, inflated },
    digest: hash.digest('hex'),
  }
}

if (process.argv[1] !== undefined && join(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [file, rows = '3000', columns = '44', seed = '1'] = process.argv.slice(2)
  if (file === undefined) throw new Error('which file is written')
  const made = writeWeldFile(file, { rows: Number(rows), columns: Number(columns), seed: Number(seed) })
  const { columns: list, filled: _filled, ...told } = made
  console.log({ ...told, columns: list.length })
}
