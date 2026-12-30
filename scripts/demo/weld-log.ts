/**
 * Makes packages/_samples/weld_log.json (decision 0026 §5): a made-up weld log for a project somebody wants to try the
 * program with: three subcontractors, forty drawings, three thousand welds at every stage. Nobody and nothing in it is
 * real (rule 9). Always the same, so that two people who look at it talk about the same weld. What changes in it raises
 * VERSION; `node scripts/demo-sample.ts` writes the file.
 */
import type { Sample, SampleParty, SampleRecord } from '../../apps/api/src/demo/sample.ts'

const VERSION = 1
type Values = SampleRecord['values']
/** The file: the sample without its mark, which follows from the name of the file and the version. */
export type SampleFile = Omit<Sample, 'mark'> & { readonly version: number }

/** The names say that they are samples: no company is called like this. */
const MAIN = 'Örnek Ana Yüklenici'
const SUBCONTRACTORS = ['Örnek Kuzey Montaj', 'Örnek Delta Mekanik', 'Örnek Güney Boru'] as const
const PARTIES: readonly SampleParty[] = [
  { name: MAIN, kind: 'main_contractor' },
  ...SUBCONTRACTORS.map((name) => ({ name, kind: 'subcontractor' }) as const),
]

const DRAWINGS = 40
const WELDS = 3000
const LINES = 12
const WELDERS_EACH = 12

type Random = () => number
/** The same numbers every time (mulberry32). */
function numbers(seed: number): Random {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296
  }
}

const pad = (n: number, digits: number): string => String(n).padStart(digits, '0')
/** Days before the project was opened are below zero. */
const day = (days: number): object => ({ $day: days })
const party = (name: string): object => ({ $party: name })
const idOf = (name: string): object => ({ $record: name })
const link = (name: string): object => ({ id: idOf(name) })

const FIRST_NAMES = [
  ...['Ali', 'Ayhan', 'Bora', 'Cem', 'Deniz', 'Emre', 'Ferit', 'Hakan', 'Kaan', 'Kemal'],
  ...['Levent', 'Murat'],
]
/** Size in inches, wall in millimetres. */
const PIPES = [
  [2, 3.91],
  [3, 5.49],
  [4, 6.02],
  [6, 7.11],
  [8, 8.18],
  [10, 9.27],
] as const
const MATERIALS = [
  { grade: 'A106 Gr.B', type: 'CS', wps: 0, class: 'pc_01' },
  { grade: 'A312 TP316L', type: 'SS', wps: 1, class: 'pc_02' },
] as const
const WPS = [
  { wps_no: 'WPS-001', process: ['gtaw', 'smaw'], base_material: 'P1', filler: 'ER70S-6 / E7018' },
  { wps_no: 'WPS-002', process: ['gtaw'], base_material: 'P8', filler: 'ER316L' },
  { wps_no: 'WPS-003', process: ['smaw'], base_material: 'P1', filler: 'E7018' },
] as const

export function weldLogSample(): SampleFile {
  const next = numbers(20_261_223)
  const pick = <T>(all: readonly T[]): T => all[Math.floor(next() * all.length)] as T
  const record =
    (type: string) =>
    (name: string, values: Values): SampleRecord => ({ type, name, values })

  const wps = WPS.map(({ wps_no, ...values }) =>
    record('wps')(wps_no, {
      wps_no,
      owner: party(MAIN),
      ...values,
      status: 'approved',
      approval_date: day(-200),
    }),
  )
  const welders = SUBCONTRACTORS.flatMap((company, s) =>
    Array.from({ length: WELDERS_EACH }, (_v, i) => {
      const n = s * WELDERS_EACH + i + 1
      const name = `${FIRST_NAMES[i] ?? 'Ali'} ${'KTY'[s] ?? 'K'}.`
      return record('welder')(`K-${pad(n, 3)}`, {
        ...{ welder_no: `K-${pad(n, 3)}`, name, company: party(company), status: 'active' },
        company_no: pad(i + 1, 3),
      })
    }),
  )
  const lines = Array.from({ length: LINES }, (_v, i) => {
    const line_no = `PG-${String(1001 + i)}`
    return record('line')(line_no, { line_no, area: `area_0${String(1 + (i % 3))}` })
  })

  const isometrics: SampleRecord[] = []
  const spools: SampleRecord[] = []
  const welds: SampleRecord[] = []
  for (let d = 0; d < DRAWINGS; d += 1) {
    const line_no = `PG-${String(1001 + (d % LINES))}`
    const iso_no = `${line_no}-${pad(1 + Math.floor(d / LINES), 2)}`
    const area = `area_0${String(1 + ((d % LINES) % 3))}`
    const shop = d % 3
    // on every fifth drawing another company does the work on site
    const site = d % 5 === 4 ? (shop + 1) % 3 : shop
    const [size, wall] = pick(PIPES)
    const material = d % 4 === 3 ? MATERIALS[1] : MATERIALS[0]
    const company = (s: number): object => party(SUBCONTRACTORS[s] ?? SUBCONTRACTORS[0])
    const common = { area, line: link(line_no), piping_class: material.class }
    isometrics.push(
      record('isometric')(iso_no, {
        ...{ iso_no, revision: pick(['0', '0', '1', '2']), ...common, size_inch: size },
        ...{ fabrication_company: company(shop), erection_company: company(site) },
      }),
    )
    const spoolNames = [1, 2, 3].map((n) => `SP${pad(n, 2)}`)
    for (const spool_no of spoolNames)
      spools.push(
        record('spool')(`${iso_no} ${spool_no}`, {
          iso: link(iso_no),
          spool_no,
          company: company(shop),
        }),
      )
    // drawings are begun one after the other, and the last ones are not finished
    const begun = -170 + d * 4.6
    for (let w = 1; w <= WELDS / DRAWINGS; w += 1) {
      const isSite = w % 6 === 0
      const by = isSite ? site : shop
      const weld_no = `${isSite ? 'FW' : 'W'}${pad(w, 2)}`
      const type = pick(['bw', 'bw', 'bw', 'bw', 'fw', 'sw'])
      const branch = type === 'bw' ? size : Math.min(size, 2)
      const at = Math.round(begun + w / 2 + next() * 5 + (isSite ? 20 : 0))
      const isFitted = at <= 0
      const isWelded = at + 1 <= 0
      const isChecked = at + 3 <= 0
      const crew = welders.slice(by * WELDERS_EACH, (by + 1) * WELDERS_EACH)
      const [root, cap] = [pick(crew), pick(crew)]
      const heat = (): string => `H${String(100_000 + Math.floor(next() * 900_000))}`
      const side = { material_type: material.type, material_grade: material.grade }
      welds.push(
        record('weld')(`${iso_no} ${weld_no}`, {
          ...{ iso: link(iso_no), weld_no, company: company(by), weld_type: type, ...common },
          ...(isSite ? {} : { spool: link(`${iso_no} ${pick(spoolNames)}`) }),
          ...{ location: isSite ? 'field' : 'shop', size_inch: branch, thickness_mm: wall },
          process: type === 'bw' ? ['gtaw', 'smaw'] : ['smaw'],
          wps: link(WPS[type === 'bw' ? material.wps : 2].wps_no),
          sides: { side_1: { ...side, heat_no: heat() }, side_2: { ...side, heat_no: heat() } },
          ...(isFitted ? { fitup_date: day(at) } : {}),
          ...(isWelded
            ? {
                weld_date: day(at + 1),
                welders: { set: [root, cap].map(({ name }, slot) => ({ slot, id: idOf(name) })) },
              }
            : {}),
          ...(isChecked ? { vt_date: day(at + 3), vt_result: next() < 0.96 ? 'acc' : 'rej' } : {}),
        }),
      )
    }
  }
  return {
    version: VERSION,
    name: { tr: 'Deneme projesi', en: 'Trial project' },
    packages: ['core', 'welding', 'piping'],
    parties: PARTIES,
    records: [...wps, ...welders, ...lines, ...isometrics, ...spools, ...welds],
  }
}

/** The text of the file: a line for every party and record, so that a change of one shows as one. */
export function sampleText({ parties, records, ...head }: SampleFile): string {
  const lines = (all: readonly object[]): string =>
    `[\n${all.map((one) => `    ${JSON.stringify(one)}`).join(',\n')}\n  ]`
  const parts = [
    ...Object.entries(head).map(([name, value]) => [name, JSON.stringify(value)] as const),
    ['parties', lines(parties)] as const,
    ['records', lines(records)] as const,
  ]
  return `{\n${parts.map(([name, text]) => `  "${name}": ${text}`).join(',\n')}\n}\n`
}
