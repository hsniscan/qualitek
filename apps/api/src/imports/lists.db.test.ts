// The lists of lines, isometrics, spools, PQRs, WPSs and welders over the repository's own packages (decision 0034 §1, §4;
// 8-7a, 8-7c, 8-7d): each is uploaded, uploaded again, changed by a third file and undone. What the file holds is made up.
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadCatalog } from '../packages/catalog.ts'
import { packagesDeps } from '../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import { call, captureLogger } from '../test-support/fakes.ts'
import { installed, ownedProject } from '../test-support/installs.ts'
import {
  newMember,
  newParty,
  personOf,
  query,
  type Person,
  type Place,
} from '../test-support/people-db.ts'

let h: DbHarness | undefined
let app: Hono
let place: Place
let manager: Person
let engineer: Person
let welding: Person
let reader: Person
let shop = ''
let field = ''

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: packagesDeps(loadCatalog()), logger: captureLogger().logger }).app
  const own = await ownedProject(app)
  await installed(app, own, ['core', 'welding', 'piping'])
  place = { ...own, page: personOf(app, own.user).page }
  shop = await newParty(place, 'subcontractor')
  field = await newParty(place, 'subcontractor')
  const partyId = await newParty(place, 'main_contractor')
  const member = (role: string): Promise<Person> =>
    newMember(app, (h as DbHarness).db, place, { roleKeys: [role], partyId })
  manager = await member('project_manager')
  engineer = await member('construction_engineer')
  welding = await member('welding_engineer')
  reader = await member('qc_engineer')
})
afterAll(async () => {
  await h?.close()
})

interface Answer {
  readonly row: number
  readonly is: string
  readonly id?: string
  readonly version?: number
  readonly code?: string
  readonly links: Readonly<Record<string, string | readonly string[]>>
  readonly texts: Readonly<Record<string, string>>
  readonly kept: readonly { readonly path: string; readonly text: string }[]
  readonly many: readonly { readonly path: string; readonly ids: readonly string[] }[]
  readonly cells?: readonly {
    readonly path: string
    readonly now: { readonly text?: string } | null
    readonly next: { readonly value?: unknown; readonly text?: string }
    readonly drops?: readonly string[]
  }[]
  readonly locked?: readonly string[]
}
type Cells = Readonly<Record<string, { readonly value: unknown } | { readonly ref: string }>>
interface Opened {
  readonly type: string
  readonly id: string
  readonly key: Readonly<Record<string, unknown>>
  /** As it is written. */
  readonly values: object
}
interface List {
  readonly type: string
  readonly importId: string
}
const LINES: List = { type: 'line', importId: 'line_import' }
const ISOMETRICS: List = { type: 'isometric', importId: 'isometric_import' }
const SPOOLS: List = { type: 'spool', importId: 'spool_import' }
const PQRS: List = { type: 'pqr', importId: 'pqr_import' }
const WPSS: List = { type: 'wps', importId: 'wps_import' }
const WELDERS: List = { type: 'welder', importId: 'welder_import' }
/** Links of which a record has any number. */
const LISTS_OF_LINKS = ['pqrs', 'qualified_wps']

async function ask<T>(who: Person, path: string, body: object, method = 'POST'): Promise<T> {
  const address = `/api/projects/${place.projectId}/${path}`
  const res = await call(app, address, { method, cookie: who.user.cookie, body })
  const answer = (await res.json()) as { data: T }
  expect(res.status, JSON.stringify(answer)).toBe(200)
  return answer.data
}
const value = (of: unknown): { value: unknown } => ({ value: of })
const ref = (of: string): { ref: string } => ({ ref: of })

async function compared(
  who: Person,
  { type, importId }: List,
  file: readonly Cells[],
  opens: readonly Opened[] = [],
): Promise<readonly Answer[]> {
  const { rows } = await ask<{ rows: readonly Answer[] }>(who, `records/${type}/import/compare`, {
    ...{ importId, runId: null, standIn: {} },
    opens: opens.map((one) => ({ type: one.type, id: one.id, key: one.key })),
    rows: file.map((cells, i) => ({ row: i + 2, as: null, cells })),
  })
  return rows
}

interface Written {
  readonly run: string
  readonly refused: readonly { readonly row: number; readonly code: string }[]
  readonly kept: readonly object[]
}
async function sent(who: Person, { type, importId }: List, rows: object[]): Promise<Written> {
  const [run, person] = [randomUUID(), who.user.id]
  const file = { fileName: 'list.xlsx', fileHash: 'd'.repeat(64), fileRows: rows.length }
  await ask(who, `imports/${run}`, { person, type, importId, mappingId: null, ...file }, 'PUT')
  const part = { person, planned: rows.length, rows, last: true }
  // the answer tells of the upload under the same name
  return { ...(await ask<Omit<Written, 'run'>>(who, `imports/${run}/chunks/1`, part)), run }
}
const asIds = (all: unknown): readonly object[] => (all as string[]).map((id) => ({ id }))
/** What the page sends of a comparison: what is opened first, then the new rows and the cells that differ. */
function rowsOf(
  { type }: List,
  file: readonly Cells[],
  answers: readonly Answer[],
  opens: readonly Opened[] = [],
): object[] {
  const create = (of: string, id: string, row: number, values: object, texts = {}): object => ({
    ...{ op: 'create', type: of, id, row, values, texts },
  })
  return [
    ...opens.map((one) => create(one.type, one.id, 2, one.values)),
    ...answers.flatMap(({ row, is, id, version, links, texts, cells }, i) => {
      if (is === 'new') {
        const read = Object.entries(file[i] ?? {}).flatMap(([path, cell]) =>
          'value' in cell ? [[path, cell.value] as const] : [],
        )
        const found = Object.entries(links).flatMap(([path, to]) => {
          if (!('ref' in (file[i]?.[path] ?? {}))) return []
          return [[path, Array.isArray(to) ? { replace: asIds(to) } : { id: to }] as const]
        })
        const values = Object.fromEntries<unknown>([...read, ...found])
        return [create(type, randomUUID(), row, values, texts)]
      }
      if (is !== 'differs') return []
      const changes = Object.fromEntries(
        (cells ?? []).flatMap(({ path, now, next, drops }) => {
          if (!('value' in next)) return []
          if (!LISTS_OF_LINKS.includes(path)) return [[path, next.value] as const]
          const add = { add: asIds(next.value), remove: [], ...(drops && { drops: now?.text }) }
          return [[path, add] as const]
        }),
      )
      return [{ op: 'update', type, id, row, version, changes, texts }]
    }),
  ]
}
async function uploaded(
  who: Person,
  list: List,
  file: readonly Cells[],
  opens: readonly Opened[] = [],
): Promise<string> {
  const answers = await compared(who, list, file, opens)
  const done = await sent(who, list, rowsOf(list, file, answers, opens))
  expect(done).toMatchObject({ refused: [], kept: [] })
  return done.run
}
const undone = async (who: Person, run: string): Promise<void> => {
  const body = { person: who.user.id, part: 1 }
  const answer = await ask(who, `imports/${run}/undo`, body)
  expect(answer).toMatchObject({ skipped: [], run: { status: 'undone' } })
}

/** Every live record of the lists with what it holds and what it points to; no version, no time. */
interface Live {
  readonly id: string
  readonly data: object
  readonly links: readonly (readonly [field: string, to: string])[] | null
}
const standing = (): Promise<readonly Live[]> =>
  query<Live>(
    (h as DbHarness).db,
    `select r.type, r.id, r.data,
            (select jsonb_agg(jsonb_build_array(l.field, l.to_id) order by l.field, l.to_id)
               from record_link l where l.from_id = r.id and l.deleted_at is null) as links
       from record r
      where r.project_id = $1 and r.type in ('line', 'isometric', 'spool', 'pqr', 'wps', 'welder') and r.deleted_at is null
      order by r.id`,
    [place.projectId],
  )
const changes = async (): Promise<number> => {
  const [all] = await query<{ n: number }>(
    (h as DbHarness).db,
    'select count(*)::int as n from record_change where project_id = $1',
    [place.projectId],
  )
  return all?.n ?? 0
}

const line = (no: string, area: string): Cells => ({
  ...{ line_no: value(no), area: value(area), description: value('Made-up line') },
})
const isometric = (no: string, revision: string, of = 'L-701'): Cells => ({
  ...{ iso_no: value(no), revision: value(revision), line: ref(of), area: value('area_01') },
  ...{ fabrication_company: value(shop), erection_company: value(field) },
  ...{ fluid_code: value('fc_01'), piping_class: value('pc_02'), size_inch: value(2.5) },
})
const spool = (of: string, no: string, company = shop): Cells => ({
  ...{ iso: ref(of), spool_no: value(no), company: value(company) },
})
const pqr = (no: string, owner = shop, tested = 12): Cells => ({
  ...{ pqr_no: value(no), owner: value(owner), process: value(['gtaw']) },
  ...{ material_group: value(['mg_01']), thickness_tested_mm: value(tested) },
  ...{ thickness_min_mm: value(3), thickness_max_mm: value(24), dia_tested_inch: value(6.625) },
})
const wps = (no: string, owner = shop, more: Cells = {}): Cells => ({
  ...{ wps_no: value(no), owner: value(owner), revision: value('0'), process: value(['gtaw']) },
  ...{ base_material: value('Made-up steel'), piping_classes: value(['pc_01', 'pc_02']) },
  ...{ filler: value('Made-up wire'), filler_type: value('solid_wire') },
  ...{ thickness_min_mm: value(3), dia_max_inch: value(24), pwht: value(false) },
  ...{ approval_date: value('2026-03-02'), status: value('approved') },
  ...more,
})
const welder = (no: string, more: Cells = {}): Cells => ({
  ...{ welder_no: value(no), company: value(shop), company_no: value(`F-${no}`) },
  ...{ name: value('Made-up Person'), status: value('active'), nationality: value('TR') },
  ...more,
})
const openedLine = (no: string): Opened => ({
  ...{ type: 'line', id: randomUUID(), key: { line_no: no }, values: { line_no: no } },
})
const openedIsometric = (no: string): Opened => ({
  ...{ type: 'isometric', id: randomUUID(), key: { iso_no: no } },
  values: { iso_no: no, revision: '0', fabrication_company: shop },
})

interface Case {
  readonly list: List
  readonly file: () => readonly Cells[]
  readonly opens: () => readonly Opened[]
  /** The file with one cell of its first row written anew. */
  readonly again: () => readonly Cells[]
  readonly path: string
  /** Who changes it, beside the manager. */
  readonly by?: () => Person
}
const CASES: readonly (readonly [string, Case])[] = [
  [
    'lines',
    {
      ...{ list: LINES, path: 'area', opens: () => [] },
      file: () => [line('L-701', 'area_01'), line('L-702', 'area_02')],
      again: () => [line('L-701', 'area_03'), line('L-702', 'area_02')],
    },
  ],
  [
    'isometrics, with the line they name',
    {
      ...{ list: ISOMETRICS, path: 'revision', opens: () => [openedLine('L-701')] },
      file: () => [isometric('ISO-701', '0'), isometric('ISO-702', '1')],
      again: () => [isometric('ISO-701', '1'), isometric('ISO-702', '1')],
    },
  ],
  [
    'spools, with the isometric they are of',
    {
      ...{ list: SPOOLS, path: 'company', opens: () => [openedIsometric('ISO-703')] },
      file: () => [spool('ISO-703', 'SP-01'), spool('ISO-703', 'SP-02')],
      again: () => [spool('ISO-703', 'SP-01', field), spool('ISO-703', 'SP-02')],
    },
  ],
  [
    'PQRs, two owners with one number',
    {
      ...{ list: PQRS, path: 'thickness_tested_mm', opens: () => [], by: () => welding },
      file: () => [pqr('PQR-701'), pqr('PQR-701', field)],
      again: () => [pqr('PQR-701', shop, 14), pqr('PQR-701', field)],
    },
  ],
  [
    'WPSs, two owners with one number',
    {
      ...{ list: WPSS, path: 'revision', opens: () => [], by: () => welding },
      file: () => [wps('WPS-701'), wps('WPS-701', field)],
      again: () => [wps('WPS-701', shop, { revision: value('1') }), wps('WPS-701', field)],
    },
  ],
  [
    'welders',
    {
      ...{ list: WELDERS, path: 'status', opens: () => [], by: () => welding },
      file: () => [welder('K-701'), welder('K-702')],
      again: () => [welder('K-701', { status: value('left') }), welder('K-702')],
    },
  ],
]

describe.each(CASES)('a list of %s', (_name, { list, file, opens, again, path, by }) => {
  it('is uploaded, changes nothing the second time, and goes as a whole', async () => {
    const before = await standing()
    const opened = opens()
    expect((await compared(manager, list, file(), opened)).map(({ is }) => is)).toEqual([
      ...['new', 'new'],
    ])
    const first = await uploaded(manager, list, file(), opened)
    const full = await standing()
    expect(full).toHaveLength(before.length + 2 + opened.length)

    const written = await changes()
    expect((await compared(manager, list, file())).map(({ is }) => is)).toEqual(['same', 'same'])
    await uploaded(manager, list, file())
    expect(await changes()).toBe(written)

    // one cell of one record, by somebody else who may change them
    const other = by?.() ?? engineer
    const answers = await compared(other, list, again())
    expect(answers.map(({ is }) => is)).toEqual(['differs', 'same'])
    expect(answers[0]?.cells?.map((cell) => cell.path)).toEqual([path])
    const second = await uploaded(other, list, again())
    expect(await standing()).not.toEqual(full)
    await undone(other, second)
    expect(await standing()).toEqual(full)
    await undone(manager, first)
    expect(await standing()).toEqual(before)
  })
})

it('a spool number that two isometrics have is of the one the row names', async () => {
  const before = await standing()
  const opens = [openedIsometric('ISO-731'), openedIsometric('ISO-732')]
  const run = await uploaded(
    manager,
    SPOOLS,
    [spool('ISO-731', 'SP-01'), spool('ISO-732', 'SP-01')],
    opens,
  )
  const ids = (await compared(manager, SPOOLS, [spool('ISO-732', 'SP-01')])).map(({ id }) => id)
  const old = await standing()
  const second = await uploaded(manager, SPOOLS, [spool('ISO-732', 'SP-01', field)])
  const now = await standing()
  const changed = now.filter((one, i) => JSON.stringify(one) !== JSON.stringify(old[i]))
  expect(changed.map((one) => (one as { id: string }).id)).toEqual(ids)
  await undone(manager, second)
  await undone(manager, run)
  expect(await standing()).toEqual(before)
})

describe('what the file names and nobody opens', () => {
  it('a line stays in its cell as a text, and the isometric is written', async () => {
    const before = await standing()
    const file = [isometric('ISO-710', '0', 'L-799')]
    const answers = await compared(manager, ISOMETRICS, file)
    expect(answers).toMatchObject([{ is: 'new', texts: { line: 'L-799' } }])
    const run = await uploaded(manager, ISOMETRICS, file)
    const row = (await standing()).find((one) => JSON.stringify(one).includes('ISO-710'))
    expect(row).toMatchObject({ data: { $text: { line: 'L-799' } } })
    await undone(manager, run)
    expect(await standing()).toEqual(before)
  })

  it('an isometric is a part of the number of its spool: the row is not written', async () => {
    expect(await compared(manager, SPOOLS, [spool('ISO-799', 'SP-01')])).toMatchObject([
      { is: 'refused', code: 'key_text' },
    ])
  })
})

describe('the numbers of a cell that holds several links', () => {
  const both: readonly (readonly [string, List, string, (no: string, more: Cells) => Cells])[] = [
    ['the PQRs of a WPS', WPSS, 'pqrs', (no, more) => wps(`WPS-${no}`, shop, more)],
    ['the WPSs of a welder', WELDERS, 'qualified_wps', (no, more) => welder(`K-${no}`, more)],
  ]
  it.each(both)('%s: one is linked, and the same the second time', async (_of, list, path, row) => {
    const before = await standing()
    const [other, of] = list === WPSS ? [PQRS, pqr] : [WPSS, wps]
    const first = await uploaded(manager, other, [of('NO-730')])
    const file = [row('730', { [path]: ref('NO-730') }), row('731', {})]
    const run = await uploaded(manager, list, file)
    const linked = async (): Promise<number> =>
      (await standing()).filter(({ links }) => links?.some(([field]) => field === path)).length
    expect(await linked()).toBe(1)
    expect((await compared(manager, list, file)).map(({ is }) => is)).toEqual(['same', 'same'])

    // a file adds to what stands there
    const added = await uploaded(manager, list, [row('731', { [path]: ref('NO-730') })])
    expect(await linked()).toBe(2)
    for (const one of [added, run, first]) await undone(manager, one)
    expect(await standing()).toEqual(before)
  })

  it.each(both)(
    '%s: several are linked, and with one nobody knows the cell stays red as a whole',
    async (_of, list, path, row) => {
      const before = await standing()
      const [other, of] = list === WPSS ? [PQRS, pqr] : [WPSS, wps]
      const first = await uploaded(manager, other, [of('NO-740'), of('NO-741')])
      const [both, unknown] = ['NO-740 / NO-741', 'NO-740, NO-799']
      const file = [both, unknown].map((text, i) => row(`74${String(i)}`, { [path]: ref(text) }))
      const answers = await compared(manager, list, file)
      expect(answers).toMatchObject([
        { is: 'new', texts: {}, kept: [] },
        { is: 'new', links: {}, texts: { [path]: unknown }, kept: [] },
      ])
      expect(answers[0]?.links[path]).toHaveLength(2)
      const run = await uploaded(manager, list, file)
      const full = await standing()
      const counts = full.map(({ links }) => links?.filter(([name]) => name === path).length ?? 0)
      expect(counts.filter((n) => n > 0)).toEqual([2])
      expect(full.filter((one) => JSON.stringify(one).includes('NO-799'))).toMatchObject([
        { data: { $text: { [path]: unknown } } },
      ])
      // nothing is written the second time
      const written = await changes()
      expect((await compared(manager, list, file)).map(({ is }) => is)).toEqual(['same', 'same'])
      await uploaded(manager, list, file)
      expect(await changes()).toBe(written)

      // the number is made, and the file once more puts the links in the place of the text
      const late = await uploaded(manager, other, [of('NO-799')])
      const again = await uploaded(manager, list, file)
      expect(JSON.stringify(await standing())).not.toContain('$text')
      await undone(manager, again)
      await undone(manager, late)
      expect(await standing()).toEqual(full)
      for (const one of [run, first]) await undone(manager, one)
      expect(await standing()).toEqual(before)
    },
  )

  it('a file that names less than the red text says so, and writes it with a yes alone', async () => {
    const before = await standing()
    const first = await uploaded(manager, PQRS, [pqr('NO-745')])
    const text = 'NO-745, NO-798'
    const run = await uploaded(manager, WPSS, [wps('WPS-745', shop, { pqrs: ref(text) })])
    const full = await standing()
    const file = [wps('WPS-745', shop, { pqrs: ref('NO-745') })]
    const answers = await compared(manager, WPSS, file)
    expect(answers[0]?.cells).toMatchObject([{ path: 'pqrs', now: { text }, drops: ['NO-798'] }])
    const silent = answers.map((one) => ({
      ...one,
      cells: one.cells?.map((cell) => ({ path: cell.path, now: cell.now, next: cell.next })),
    })) as readonly Answer[]
    const refused = await sent(manager, WPSS, rowsOf(WPSS, file, silent))
    expect(refused.refused).toEqual([
      expect.objectContaining({
        ...{ code: 'validation_failed', fields: [{ path: 'pqrs', code: 'text_left' }] },
      }),
    ])
    expect(await standing()).toEqual(full)
    const agreed = await uploaded(manager, WPSS, file)
    expect(JSON.stringify(await standing())).not.toContain('NO-798')
    await undone(manager, agreed)
    expect(await standing()).toEqual(full)
    for (const one of [run, first]) await undone(manager, one)
    expect(await standing()).toEqual(before)
  })

  it('a number two owners have is asked', async () => {
    const run = await uploaded(manager, PQRS, [pqr('NO-750'), pqr('NO-750', field)])
    const [answer] = await compared(manager, WPSS, [wps('WPS-750', shop, { pqrs: ref('NO-750') })])
    expect(answer).toMatchObject({ is: 'new', links: {}, many: [{ path: 'pqrs' }] })
    expect(answer?.many[0]?.ids).toHaveLength(2)
    await undone(manager, run)
  })
})

describe('a list of documents', () => {
  it('writes nothing of a row that does not say whose it is', async () => {
    const nobody = wps('WPS-760', '')
    const [answer] = await compared(manager, WPSS, [nobody])
    expect(answer).toMatchObject({ is: 'refused', code: 'required' })
  })

  it('a WPS without its state is a draft', async () => {
    const before = await standing()
    const row = Object.fromEntries(
      Object.entries(wps('WPS-761')).filter(([path]) => path !== 'status'),
    )
    const run = await uploaded(welding, WPSS, [row])
    const made = (await standing()).find((one) => JSON.stringify(one).includes('WPS-761'))
    expect(made).toMatchObject({ data: { status: 'draft' } })
    await undone(welding, run)
    expect(await standing()).toEqual(before)
  })

  it('a welder needs a number and a company alone', async () => {
    const run = await uploaded(welding, WELDERS, [
      { welder_no: value('K-770'), company: value(shop) },
    ])
    await undone(welding, run)
  })
})

it('the welding engineer adds to a list and changes nothing that is there', async () => {
  const run = await uploaded(manager, LINES, [line('L-720', 'area_01')])
  const file = [line('L-720', 'area_02'), line('L-721', 'area_02')]
  const answers = await compared(welding, LINES, file)
  expect(answers.map(({ is, code }) => [is, code])).toEqual([
    ['refused', 'closed'],
    ['new', undefined],
  ])
  const own = await uploaded(welding, LINES, file)
  // and not by sending it past the page either
  const [there] = await compared(manager, LINES, [line('L-720', 'area_02')])
  const update = { op: 'update', type: 'line', id: there?.id, row: 2, version: there?.version }
  const before = await standing()
  const forced = await sent(welding, LINES, [{ ...update, changes: { area: 'area_02' } }])
  expect(forced.refused).toHaveLength(1)
  expect(await standing()).toEqual(before)
  await undone(manager, own)
  await undone(manager, run)
})

it('is closed to who only reads the list', async () => {
  const asked: readonly (readonly [Person, List])[] = [
    ...[LINES, ISOMETRICS, SPOOLS].map((list) => [reader, list] as const),
    ...[PQRS, WPSS, WELDERS].flatMap((list) => [
      ...([reader, engineer] as const).map((who) => [who, list] as const),
    ]),
  ]
  for (const [who, { type, importId }] of asked) {
    const res = await call(app, `/api/projects/${place.projectId}/records/${type}/import/compare`, {
      cookie: who.user.cookie,
      body: {
        ...{ importId, runId: null, opens: [], standIn: {} },
        rows: [{ row: 2, as: null, cells: {} }],
      },
    })
    expect(res.status, type).toBe(403)
  }
})
