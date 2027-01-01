// The lists of lines, isometrics and spools over the repository's own packages (decision 0034 §1, §4; 8-7a): each is
// uploaded, uploaded again, changed by a third file and undone. What the file holds is made up.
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
  readonly links: Readonly<Record<string, string>>
  readonly texts: Readonly<Record<string, string>>
  readonly cells?: readonly { readonly path: string; readonly next: { readonly value?: unknown } }[]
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
        const found = Object.entries(links).flatMap(([path, to]) =>
          'ref' in (file[i]?.[path] ?? {}) ? [[path, { id: to }] as const] : [],
        )
        const values = Object.fromEntries<unknown>([...read, ...found])
        return [create(type, randomUUID(), row, values, texts)]
      }
      if (is !== 'differs') return []
      const changes = Object.fromEntries((cells ?? []).map(({ path, next }) => [path, next.value]))
      return [{ op: 'update', type, id, row, version, changes }]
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

/** Every live record of the three lists with what it holds and what it points to; no version, no time. */
const standing = (): Promise<readonly object[]> =>
  query(
    (h as DbHarness).db,
    `select r.type, r.id, r.data,
            (select jsonb_agg(jsonb_build_array(l.field, l.to_id) order by l.field, l.to_id)
               from record_link l where l.from_id = r.id and l.deleted_at is null) as links
       from record r
      where r.project_id = $1 and r.type in ('line', 'isometric', 'spool') and r.deleted_at is null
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
]

describe.each(CASES)('a list of %s', (_name, { list, file, opens, again, path }) => {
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
    const answers = await compared(engineer, list, again())
    expect(answers.map(({ is }) => is)).toEqual(['differs', 'same'])
    expect(answers[0]?.cells?.map((cell) => cell.path)).toEqual([path])
    const second = await uploaded(engineer, list, again())
    expect(await standing()).not.toEqual(full)
    await undone(engineer, second)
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
  for (const { type, importId } of [LINES, ISOMETRICS, SPOOLS]) {
    const res = await call(app, `/api/projects/${place.projectId}/records/${type}/import/compare`, {
      cookie: reader.user.cookie,
      body: {
        ...{ importId, runId: null, opens: [], standIn: {} },
        rows: [{ row: 2, as: null, cells: {} }],
      },
    })
    expect(res.status, type).toBe(403)
  }
})
