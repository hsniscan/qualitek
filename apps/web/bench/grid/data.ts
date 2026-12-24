import type {
  CellWrite,
  GridColumn,
  GridRow,
  GridView,
  Label,
  RowSource,
  RowWrites,
} from '../../src/grid/types.ts'

// The rows of the trial page (page.tsx). All of it is made up and worked out from the number of the
// row, so that every run sees the same: no name here belongs to a company, a person or a site.

const both = (tr: string, en = tr): Label => ({ tr, en })

type Rest = Partial<Omit<GridColumn, 'path' | 'label' | 'name' | 'type'>>

const flat = (path: string, label: string, type: string, rest: Rest = {}): GridColumn => ({
  path,
  label: both(label),
  name: both(label),
  type,
  ...rest,
})

/** A column under an upper heading. */
const under = (
  top: { readonly id: string; readonly label: string },
  path: string,
  label: string,
  type: string,
  rest: Rest = {},
): GridColumn => ({
  ...flat(path, label, type, rest),
  name: both(`${top.label}, ${label}`),
  top: { id: top.id, label: both(top.label) },
})

const SIDES = ['1', '2'].flatMap((n) =>
  [
    ['material_type', 'Malzeme tipi'],
    ['material_grade', 'Kalite'],
    ['item_code', 'Kalem kodu'],
    ['heat_no', 'Heat no'],
  ].map(([field = '', label = '']) =>
    under({ id: `sides.side_${n}`, label: `${n}. taraf` }, `side_${n}.${field}`, label, 'text'),
  ),
)
const WELDERS = [
  ['Kök', '1. kaynakçı'],
  ['Kök', '2. kaynakçı'],
  ['Kapak', '1. kaynakçı'],
  ['Kapak', '2. kaynakçı'],
].map(([top = '', label = ''], at) =>
  under({ id: `welders ${top}`, label: top }, `welders[${String(at)}]`, label, 'link'),
)
const VT = { id: 'vt', label: 'Gözle muayene (VT)' }
const METHODS = [
  ['rt', 'RT'],
  ['ut', 'UT'],
  ['paut', 'PAUT'],
  ['pt', 'PT'],
  ['mt', 'MT'],
  ['pmi', 'PMI'],
  ['ferrite', 'Ferrit'],
  ['pwht', 'Isıl işlem'],
  ['ht', 'Sertlik'],
] as const
const WITH_LENGTH: ReadonlySet<string> = new Set(['rt', 'ut', 'paut'])

/** `folded`: every method opens with two columns, as in the package of today. */
const methods = (folded: boolean, later: boolean): readonly GridColumn[] =>
  METHODS.flatMap(([id, label]) => {
    const top = { id: `ndt.${id}`, label }
    const rest = (summary: boolean): Rest => ({
      ...(folded ? { summary } : {}),
      ...(later ? { later: 'computed' as const } : {}),
    })
    const { summary } = rest(true)
    return [
      under(top, `${id}.percent`, 'NDT oranı', 'number', {
        unit: '%',
        ...(summary === undefined ? {} : { summary }),
      }),
      under(top, `${id}.request`, 'Talep no', 'text', rest(false)),
      under(top, `${id}.report`, 'Rapor no', 'text', rest(false)),
      under(top, `${id}.report_date`, 'Tarih', 'date', rest(false)),
      under(top, `${id}.result`, 'Sonuç', 'choice', { list: 'results', ...rest(true) }),
      ...(WITH_LENGTH.has(id)
        ? [under(top, `${id}.length`, 'Tamir boyu', 'number', { unit: 'mm', ...rest(false) })]
        : []),
    ]
  })

/** What somebody types into: the flat columns that are no numbers of other records, and those of the sides. */
const LOCKED: ReadonlySet<string> = new Set(['iso.revision', 'noi_no', 'test_package.test_date'])
function writeOf({ path, type, top }: GridColumn): CellWrite | undefined {
  if (LOCKED.has(path) || top?.id.startsWith('ndt.') === true) return undefined
  const slot = /^welders\[(\d)\]$/.exec(path)?.[1]
  if (slot !== undefined)
    return { field: 'welders', slot: Number(slot), link: true, required: false }
  if (type === 'party') return { field: path, required: false }
  if (type === 'link') return { field: path, link: true, required: false }
  const [item = '', field] = path.split('.')
  if (top?.id.startsWith('sides.') === true)
    return { field: `sides.${field ?? ''}`, item, required: false }
  const more = path === 'weld_no' ? { key: true as const, max: 40 } : {}
  return { field: path, required: path === 'weld_no', ...more, ...LIMITS[type] }
}
const LIMITS: Readonly<Partial<Record<string, Partial<CellWrite>>>> = {
  number: { decimals: 3, min: 0 },
}
const written = (column: GridColumn): GridColumn => {
  const write = writeOf(column)
  return write === undefined ? column : { ...column, write }
}
const everyField = (columns: readonly GridColumn[]): readonly string[] => [
  ...new Set(columns.flatMap(({ write }) => write?.field ?? [])),
]

/** `isWritten`: with what this person may type into. */
export function viewOf(folded: boolean, later: boolean, isWritten = false): GridView {
  const view = trialView(folded, later)
  return isWritten ? { ...view, columns: view.columns.map(written) } : view
}

const trialView = (folded: boolean, later: boolean): GridView => ({
  id: 'trial',
  label: both('Weld log'),
  lists: {
    results: [
      { id: 'acc', label: both('Kabul', 'Accepted'), color: 'green' },
      { id: 'rej', label: both('Ret', 'Rejected'), color: 'red' },
    ],
    types: [
      { id: 'bw', label: both('BW') },
      { id: 'fw', label: both('FW') },
    ],
  },
  columns: [
    flat('iso', 'İzometri', 'link', { frozen: true }),
    flat('spool', 'Spool', 'link', { frozen: true }),
    flat('weld_no', 'Kaynak no', 'text', { frozen: true }),
    flat('company', 'Firma', 'party'),
    flat('area', 'Alan', 'text'),
    flat('line', 'Hat', 'link'),
    flat('iso.revision', 'Revizyon', 'text'),
    flat('weld_type', 'Kaynak tipi', 'choice', { list: 'types' }),
    flat('location', 'Atölye / saha', 'text'),
    flat('size', 'Çap', 'number', { unit: 'in' }),
    flat('thickness', 'Et kalınlığı', 'number', { unit: 'mm' }),
    flat('piping_class', 'Boru sınıfı', 'text'),
    flat('fluid', 'Akışkan', 'text'),
    ...SIDES,
    flat('fitup_date', 'Fit-up tarihi', 'date'),
    flat('weld_date', 'Kaynak tarihi', 'date'),
    flat('wps', 'WPS', 'link'),
    ...WELDERS,
    under(VT, 'vt_date', 'Tarih', 'date'),
    under(VT, 'vt_report', 'Rapor no', 'text'),
    under(VT, 'vt_result', 'Sonuç', 'choice', { list: 'results' }),
    ...methods(folded, later),
    flat('test_package', 'Test paketi', 'link'),
    flat('test_package.test_date', 'Test tarihi', 'date'),
    flat('noi_no', 'NOI no', 'text'),
    flat('noi_date', 'NOI tarihi', 'date'),
    flat('noi_result', 'NOI sonucu', 'choice', { list: 'results' }),
    flat('cancel_reason', 'İptal nedeni', 'long_text'),
    ...Array.from({ length: 8 }, (_, i) =>
      flat(`extra_${String(i + 1)}`, `Ek alan ${String(i + 1)}`, 'text'),
    ),
  ],
})

const two = (n: number): string => String(n).padStart(2, '0')
const four = (n: number): string => String(n).padStart(4, '0')
const day = (n: number): string => `2026-12-${two(1 + (n % 28))}`
const pick = <T>(list: readonly T[], at: number): T => list[at % list.length] as T
/** An id that says which row it is, in the shape of the real ones. */
const idOf = (kind: number, n: number): string =>
  `00000000-0000-4000-8${two(kind).slice(-2)}0-${String(n).padStart(12, '0')}`
const linked = (kind: number, n: number, label: string, values = {}): unknown => ({
  items: [{ link: idOf(kind + 1, n), id: idOf(kind, n), key: label, label, values }],
  hasHidden: false,
})

const WELDS_IN_ISO = 12

/** One weld: what is entered first is there for all, what comes later for fewer. */
export function rowOf(n: number): GridRow {
  const iso = Math.floor(n / WELDS_IN_ISO)
  const at = n % WELDS_IN_ISO
  const isWelded = iso % 10 < 7 || at < 5
  const isShot = isWelded && (n * 7) % 10 === 0
  const welder = iso % 2 === 0 ? 'K-014' : 'K-017'
  const weldDay = iso + (at % 3)
  const places = [welder, at % 4 === 3 ? 'K-021' : null, at % 3 === 2 ? 'K-021' : welder, null]
  const rejected = (n * 7) % 90 === 0
  return {
    id: idOf(10, n),
    version: 1,
    key: `ISO-${String(1001 + iso)} / SP-0${String(at < 6 ? 1 : 2)} / W${two(at + 1)}`,
    closed: n % 97 === 5 ? ['noi_no'] : [],
    values: {
      iso: linked(20, iso, `ISO-${String(1001 + iso)}`, { revision: String(iso % 3) }),
      spool: linked(30, iso * 2 + (at < 6 ? 0 : 1), `SP-0${String(at < 6 ? 1 : 2)}`),
      weld_no: `W${two(at + 1)}`,
      company: { id: idOf(40, iso % 2), name: iso % 2 === 0 ? 'Taşeron A' : 'Taşeron B' },
      area: pick(['Alan 1', 'Alan 2', 'Alan 3'], iso),
      line: linked(50, iso % 40, `HAT-${two(1 + (iso % 40))}`),
      weld_type: at % 5 === 2 ? 'fw' : 'bw',
      location: at < 8 ? 'Atölye' : 'Saha',
      size: pick([6, 8, 4, 10, 2], iso),
      thickness: pick([7.11, 8.18, 6.02, 9.27, 3.91], iso),
      piping_class: pick(['A1', 'B2', 'C1'], iso),
      fluid: pick(['Su', 'Buhar'], iso),
      sides: {
        side_1: {
          material_type: 'Boru',
          material_grade: 'Kalite 1',
          item_code: `PB-${two(at + 20)}`,
          heat_no: `H-${four(4100 + iso)}`,
        },
        side_2: {
          material_type: pick(['Dirsek', 'Flanş', 'Boru'], at),
          material_grade: 'Kalite 1',
          item_code: `PF-${two(at + 40)}`,
          heat_no: `H-${four(5200 + iso)}`,
        },
      },
      fitup_date: isWelded ? day(weldDay) : null,
      weld_date: isWelded ? day(weldDay + 1) : null,
      wps: isWelded ? linked(60, at % 3, `WPS-0${String(1 + (at % 3))}`) : null,
      welders: {
        items: isWelded
          ? places.flatMap((no, slot) =>
              no === null
                ? []
                : [
                    {
                      slot,
                      link: idOf(71, n * 4 + slot),
                      id: no,
                      key: no,
                      label: no,
                      values: { no },
                    },
                  ],
            )
          : [],
        hasHidden: false,
        hiddenSlots: [],
      },
      vt_date: isWelded ? day(weldDay + 2) : null,
      vt_report: isWelded ? `VT-${four(12 + iso)}` : null,
      vt_result: isWelded ? 'acc' : null,
      ndt: {
        rt: {
          percent: 10,
          request: isShot ? `NDT-${String(21 + iso).padStart(5, '0')}` : null,
          report: isShot ? `RT-${four(105 + iso)}` : null,
          report_date: isShot ? day(weldDay + 4) : null,
          result: isShot ? (rejected ? 'rej' : 'acc') : null,
          length: rejected && isShot ? 12 + (n % 30) : null,
        },
        pt: { percent: 5 },
        mt: { percent: 5 },
        ut: { percent: iso % 5 === 0 ? 100 : null },
      },
      test_package: linked(80, Math.floor(iso / 8), `TP-${two(1 + Math.floor(iso / 8))}`),
    },
  }
}

export interface Answers {
  readonly total: number
  /** How long the made-up server takes. */
  readonly delay: number
  /** Whoever writes in the rows. */
  readonly writes?: RowWrites
}

/** What was written, by record: the made-up server keeps it until the page is loaded again. */
const kept = new Map<string, Pick<GridRow, 'version' | 'values'>>()
export const keep = (id: string, next: Pick<GridRow, 'version' | 'values'>): void => {
  kept.set(id, next)
}
const CAN = {
  ...{ delete: true, assign: true },
  writable: everyField(trialView(false, false).columns.map(written)),
}
export const now = (row: GridRow): GridRow => ({ ...row, can: CAN, ...kept.get(row.id) })
/** The row a made-up id says. */
export const rowNamed = (id: string): GridRow => now(rowOf(Number(id.slice(-12))))

/** What was asked, for the measurements. */
export const asked: { offset: number; at: number }[] = []
/** How many made-up rows came in at the top since the page was opened. */
const added = { rows: 0 }
export const addRow = (): void => {
  added.rows += 1
}

export function sourceOf({ total, delay, writes }: Answers): RowSource {
  const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))
  const at = (row: number): GridRow => now(rowOf(row < added.rows ? total + row : row - added.rows))
  return {
    ...(writes === undefined ? {} : { writes }),
    rows: async ({ offset, limit }) => {
      asked.push({ offset, at: performance.now() })
      await wait(delay)
      const all = total + added.rows
      const length = Math.max(0, Math.min(limit, all - offset))
      return {
        rows: Array.from({ length }, (_, i) => at(offset + i)),
        hasMore: offset + length < all,
      }
    },
    count: async () => {
      await wait(delay / 2)
      return total + added.rows
    },
  }
}
