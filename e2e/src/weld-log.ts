import { randomUUID } from 'node:crypto'
import type { MadeLink, MadeRecord, MadeRecords } from './records.ts'

// A made-up weld log: drawings of ten welds each, one drawing to a company in turn. Every value is worked
// out from the number of the weld, so that a test knows what it will read. All names are made up (rule 9).

const WELDS_ON_DRAWING = 10

export interface Company {
  readonly id: string
  /** The number of its welder: "K-014". */
  readonly welder: string
}

export interface WeldLogOptions {
  readonly projectId: string
  readonly companies: readonly Company[]
  readonly welds: number
  /** Those that are only fitted up yet have no weld date; without it none is. */
  readonly isWelded?: (n: number) => boolean
}

const record = (type: string, key: string, partyId: string | null, data: object): MadeRecord => ({
  ...{ id: randomUUID(), type, key, partyId, data },
})
const link = (from: MadeRecord, field: string, to: MadeRecord, place = 0): MadeLink => ({
  ...{ from: from.id, field, to: to.id, place },
})
const padded = (n: number, digits: number): string => String(n).padStart(digits, '0')

/** Of the weld at a place of the list, from 0: the drawing, the spool and the number. */
export const numbersOf = (n: number): readonly [string, string, string] => {
  const on = n % WELDS_ON_DRAWING
  return [
    `ISO-${padded(1001 + Math.floor(n / WELDS_ON_DRAWING), 5)}`,
    `SP-0${String(1 + Math.floor((on * 2) / WELDS_ON_DRAWING))}`,
    `W${padded(on + 1, 2)}`,
  ]
}

export function weldLog(options: WeldLogOptions): MadeRecords {
  const { projectId, companies, welds, isWelded = () => true } = options
  const line = record('line', 'L-100', null, { line_no: 'L-100', area: 'area_01' })
  const welders = companies.map(({ id, welder }) =>
    record('welder', welder, id, { welder_no: welder, company: id, name: 'Deneme Kaynakçı' }),
  )
  const records: MadeRecord[] = [line, ...welders]
  const links: MadeLink[] = []
  for (let first = 0; first < welds; first += WELDS_ON_DRAWING) {
    const drawing = first / WELDS_ON_DRAWING
    const at = drawing % companies.length
    const [company, welder] = [companies[at]?.id ?? null, welders[at]]
    const [isoNo] = numbersOf(first)
    const iso = record('isometric', isoNo, company, {
      ...{ iso_no: isoNo, revision: String(drawing % 3), erection_company: company },
      ...{ fabrication_company: company, area: drawing % 2 === 0 ? 'area_01' : 'area_02' },
    })
    const spools = ['SP-01', 'SP-02'].map((spoolNo) =>
      record('spool', `${isoNo}|${spoolNo}`, company, { spool_no: spoolNo, company }),
    )
    records.push(iso, ...spools)
    links.push(link(iso, 'line', line), ...spools.map((spool) => link(spool, 'iso', iso)))
    for (let n = first; n < Math.min(first + WELDS_ON_DRAWING, welds); n += 1) {
      const [, spoolNo, weldNo] = numbersOf(n)
      const weld = record('weld', `${isoNo}|${spoolNo}|${weldNo}`, company, {
        ...{ weld_no: weldNo, company, area: 'area_01', weld_type: 'bw', location: 'shop' },
        ...{
          size_inch: 2 + (n % 5) * 2,
          thickness_mm: 7.1,
          piping_class: 'pc_01',
          fluid_code: 'fc_01',
        },
        fitup_date: '2026-12-01',
        ...(isWelded(n) ? { weld_date: `2026-12-${padded(2 + (n % 20), 2)}` } : {}),
        vt_result: n % 7 === 6 ? 'rej' : 'acc',
        sides: { side_1: { heat_no: `H-${padded(n, 4)}` }, side_2: { heat_no: 'H-9000' } },
        ndt: { rt: { group_rate: 10 }, mt_pt: { group_rate: 100 } },
      })
      const spool = spools.find(({ key }) => key.endsWith(spoolNo))
      records.push(weld)
      links.push(link(weld, 'iso', iso), link(weld, 'line', line))
      if (spool !== undefined) links.push(link(weld, 'spool', spool))
      if (welder !== undefined) links.push(link(weld, 'welders', welder))
    }
  }
  return { projectId, records, links }
}
