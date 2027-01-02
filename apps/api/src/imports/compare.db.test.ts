// POST /records/:type/import/compare over the real definition (decision 0034 §3): who may ask, and what is refused.
import { randomUUID } from 'node:crypto'
import type { JsonObject } from '@qualitek/definition'
import type { OpenedMarks } from '@qualitek/engine'
import type { Hono } from 'hono'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { readRealDefinition } from '../../../../libs/engine/tests/support.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import { exportMarks } from '../records/export-marks.ts'
import { call, captureLogger, TEST_SECRET } from '../test-support/fakes.ts'
import { installed, ownedProject } from '../test-support/installs.ts'
import {
  dataOf,
  newMember,
  newParty,
  personOf,
  type Person,
  type Place,
} from '../test-support/people-db.ts'
import { definitionPackages } from '../test-support/role-projects.ts'

const SHEET_LIST = {
  ...{ label: { tr: 'x', en: 'x' }, record_type: 'isometric', mode: 'upsert' },
  match: ['iso_no'],
}
/** The quality engineer of a subcontractor, who here also loads a list of welds. */
function withLoader(definition: JsonObject): JsonObject {
  const roles = definition['roles'] as Record<string, JsonObject>
  const quality = roles['subcon_quality'] as JsonObject
  const rights = ['read', 'create', 'update', 'import']
  const records = { ...(quality['records'] as JsonObject), weld: rights }
  const half = (...weld: string[]): JsonObject => ({
    ...{ ...quality, records: { ...(quality['records'] as JsonObject), weld } },
  })
  // half of an upload each
  const halves = {
    half_import: half('read', 'import'),
    half_write: half('read', 'create', 'update'),
  }
  // lists of another type too
  const sheets = { ...quality, records: { ...records, isometric: rights } }
  const imports = {
    ...(definition['imports'] as JsonObject),
    sheet_list: { ...SHEET_LIST, columns: [] },
  }
  const added = { loader: { ...quality, records }, sheet_loader: sheets, ...halves }
  return { ...definition, imports, roles: { ...roles, ...added } }
}

let h: DbHarness | undefined
let app: Hono
let place: Place
let loader: Person
let reader: Person
let second: Person
let halves: Person
let staff: Person
let quality: Person
let company: string
const [isometric, weld] = [randomUUID(), randomUUID()]
beforeAll(async () => {
  h = await createDbHarness()
  const packages = definitionPackages(withLoader(readRealDefinition()))
  app = h.app({ packages, logger: captureLogger().logger }).app
  const own = await ownedProject(app)
  await installed(app, own, ['base'])
  place = { ...own, page: personOf(app, own.user).page }
  const partyId = await newParty(place, 'subcontractor')
  company = partyId
  quality = await newMember(app, h.db, place, { roleKeys: ['subcon_quality'], partyId })
  loader = await newMember(app, h.db, place, { roleKeys: ['loader'], partyId })
  reader = await newMember(app, h.db, place, { roleKeys: ['read_only'], partyId })
  second = await newMember(app, h.db, place, { roleKeys: ['sheet_loader'], partyId })
  halves = await newMember(app, h.db, place, { roleKeys: ['half_import', 'half_write'], partyId })
  staff = await newMember(app, h.db, place, {
    ...{ roleKeys: ['project_manager'], partyId: await newParty(place, 'main_contractor') },
  })
  const by = (id: string): { requestId: string; person: string; id: string } => ({
    ...{ requestId: randomUUID(), person: staff.user.id, id },
  })
  await dataOf(
    staff.page.createRecord(place.projectId, 'isometric', {
      ...{
        ...by(isometric),
        values: { iso_no: 'ISO-90001', revision: '0', erection_company: partyId },
      },
    }),
  )
  const values = { company: partyId, iso: { id: isometric }, weld_no: 'W01', weld_type: 'bw' }
  await dataOf(staff.page.createRecord(place.projectId, 'weld', { ...by(weld), values }))
})
afterAll(async () => {
  await h?.close()
})

const ASKED = {
  ...{ importId: 'weld_log_import', runId: null, opens: [], standIn: {} },
  rows: [{ row: 5, as: null, cells: { iso: { ref: 'ISO-1' }, weld_no: { value: 'W01' } } }],
}
async function send(who: Person, body: object, type = 'weld'): Promise<[number, unknown]> {
  const path = `/api/projects/${place.projectId}/records/${type}/import/compare`
  const res = await call(app, path, { cookie: who.user.cookie, body })
  return [res.status, await res.json()]
}

it('answers each row', async () => {
  const [status, body] = await send(loader, ASKED)
  expect(status).toBe(200)
  expect(body).toMatchObject({
    data: {
      rows: [
        {
          ...{ row: 5, links: {}, texts: {}, many: [], kept: [], doubts: [] },
          ...{ is: 'refused', code: 'key_text' },
          fields: [{ path: 'iso', code: 'link_not_found' }],
        },
      ],
    },
  })
})

it('is closed without the right to import, and to a type that is none', async () => {
  expect((await send(reader, ASKED))[0]).toBe(403)
  expect((await send(loader, ASKED, 'nothing'))[0]).toBe(404)
})

it.each([
  ['an entry that is none', { ...ASKED, importId: 'nothing' }, 400],
  ['a stand-in the definition does not have', { ...ASKED, standIn: { iso: 'wps' } }, 400],
  ['an upload that is none', { ...ASKED, runId: '00000000-0000-4000-8000-000000000000' }, 404],
  ['no rows', { ...ASKED, rows: [] }, 400],
  [
    'a cell of two kinds',
    { ...ASKED, rows: [{ row: 1, as: null, cells: { iso: { ref: 'a', text: 'b' } } }] },
    400,
  ],
  ['too many rows', { ...ASKED, rows: Array.from({ length: 401 }, () => ASKED.rows[0]) }, 400],
])('refuses %s', async (_name, body, status) => {
  expect((await send(loader, body))[0]).toBe(status)
})

const cellsOf = (weldNo: string, more: object = {}): object => ({
  ...{ iso: { ref: 'ISO-90001' }, weld_no: { value: weldNo }, ...more },
})
const asked = (runId: string | null, ...cells: object[]): object => ({
  ...{ ...ASKED, runId, rows: cells.map((one, n) => ({ row: n + 1, as: null, cells: one })) },
})
const rowsOf = ([status, body]: [number, unknown]): unknown => {
  expect(status).toBe(200)
  return (body as { data: { rows: unknown } }).data.rows
}

it('says that a row may be written only where one role has the whole of an upload', async () => {
  const file = asked(
    null,
    cellsOf('W01', { size_inch: { value: 4 } }),
    cellsOf('W50', { weld_type: { value: 'bw' } }),
  )
  expect(rowsOf(await send(loader, file))).toMatchObject([
    { is: 'differs', id: weld, party: company, cells: [{ path: 'size_inch' }] },
    { is: 'new' },
  ])
  expect(rowsOf(await send(halves, file))).toMatchObject([
    { is: 'refused', code: 'closed' },
    { is: 'refused', code: 'no_create' },
  ])
})

it('says whose the new record is to be where nobody told', async () => {
  const file = asked(null, cellsOf('W80', { weld_type: { value: 'bw' } }))
  // who sees every company has to say which; of a subcontractor it is known
  expect(rowsOf(await send(staff, file))).toMatchObject([
    { is: 'refused', code: 'required', fields: [{ path: 'company', code: 'required' }] },
  ])
  expect(rowsOf(await send(loader, file))).toMatchObject([{ is: 'new', party: company }])
})

it('says that a result somebody has written stays, unless the role may replace it', async () => {
  const values = { company, iso: { id: isometric }, weld_no: 'W70', weld_type: 'bw' }
  await dataOf(
    staff.page.createRecord(place.projectId, 'weld', {
      ...{ requestId: randomUUID(), person: staff.user.id, id: randomUUID() },
      values: { ...values, vt_report_no: 'VT-1' },
    }),
  )
  const file = asked(
    null,
    cellsOf('W70', { vt_report_no: { value: 'VT-2' }, vt_result: { value: 'acc' } }),
  )
  expect(rowsOf(await send(quality, file))).toMatchObject([
    { is: 'differs', cells: [{ path: 'vt_result', wasEmpty: true }], locked: ['vt_report_no'] },
  ])
  expect(rowsOf(await send(staff, file))).toMatchObject([
    { is: 'differs', cells: [{ path: 'vt_report_no' }, { path: 'vt_result' }], locked: [] },
  ])
})

it('a result of the NDT is not written for a subcontractor, though their entry names it', async () => {
  const values = { company, iso: { id: isometric }, weld_no: 'W71', weld_type: 'bw' }
  await dataOf(
    staff.page.createRecord(place.projectId, 'weld', {
      ...{ requestId: randomUUID(), person: staff.user.id, id: randomUUID(), values },
    }),
  )
  const cells = { 'rt.result': { value: 'acc' }, vt_result: { value: 'acc' } }
  const file = { ...asked(null, cellsOf('W71', cells)), importId: 'subcon_weld_update' }
  expect(rowsOf(await send(quality, file))).toMatchObject([
    { is: 'differs', cells: [{ path: 'vt_result', wasEmpty: true }], locked: ['rt.result'] },
  ])
  expect(rowsOf(await send(staff, file))).toMatchObject([
    { is: 'differs', cells: [{ path: 'rt.result' }, { path: 'vt_result' }], locked: [] },
  ])
})

it('goes on with an upload of the person only, and says what was changed since', async () => {
  const run = randomUUID()
  const upload = async (path: string, body: object, method = 'POST'): Promise<void> => {
    const address = `/api/projects/${place.projectId}/imports/${path}`
    const res = await call(app, address, { method, cookie: loader.user.cookie, body })
    expect(res.status).toBe(200)
  }
  const person = loader.user.id
  await upload(
    run,
    {
      ...{ person, type: 'weld', importId: 'weld_log_import', mappingId: null },
      ...{ fileName: 'list.xlsx', fileHash: 'b'.repeat(64), fileRows: 1 },
    },
    'PUT',
  )
  const file = asked(run, cellsOf('W01', { size_inch: { value: 6 }, thickness_mm: { value: 9 } }))
  // no part is written yet
  const cells = (size: boolean): object => [
    {
      is: 'differs',
      cells: [
        { path: 'size_inch', changedSince: size },
        { path: 'thickness_mm', changedSince: false },
      ],
    },
  ]
  expect(rowsOf(await send(loader, file))).toMatchObject(cells(false))
  const row = { op: 'update', id: weld, type: 'weld', row: 1, version: 1 }
  await upload(`${run}/chunks/1`, {
    ...{ person, planned: 1, last: false, rows: [{ ...row, changes: { size_inch: 6 } }] },
  })
  await dataOf(
    second.page.updateRecord(place.projectId, 'weld', weld, {
      ...{ requestId: randomUUID(), person: second.user.id, version: 2 },
      changes: { size_inch: 8 },
    }),
  )
  expect(rowsOf(await send(loader, file))).toMatchObject(cells(true))
  // of somebody else, or of another type, it is none
  expect((await send(second, file))[0]).toBe(404)
  const type = 'isometric'
  const own = randomUUID()
  const address = `/api/projects/${place.projectId}/imports/${own}`
  const opened = await call(app, address, {
    ...{ method: 'PUT', cookie: second.user.cookie },
    body: {
      ...{ person: second.user.id, type: 'weld', importId: 'weld_log_import', mappingId: null },
      ...{ fileName: 'list.xlsx', fileHash: 'c'.repeat(64), fileRows: 1 },
    },
  })
  expect(opened.status).toBe(200)
  const sheets = {
    ...{ ...ASKED, importId: 'sheet_list' },
    rows: [{ row: 1, as: null, cells: { iso_no: { value: 'ISO-90001' } } }],
  }
  expect((await send(second, sheets, type))[0]).toBe(200)
  expect((await send(second, { ...sheets, runId: own }, type))[0]).toBe(404)
  expect((await send(second, { ...asked(own, cellsOf('W01')) }))[0]).toBe(200)
})

it('opens the mark of a file itself, and tells nobody why it is not known', async () => {
  const rowsPath = `/api/projects/${place.projectId}/records/weld/export/rows`
  const columns = ['iso', 'weld_no', 'size_inch']
  const taken = await call(app, rowsPath, {
    ...{ cookie: staff.user.cookie, body: { ids: [weld], columns } },
  })
  const { rows } = ((await taken.json()) as { data: { rows: readonly { mark: string }[] } }).data
  const mark = rows[0]?.mark ?? ''
  const marks = exportMarks(TEST_SECRET)
  const sealed = (projectId: string, type: string, id: string): string =>
    marks.seal({ projectId, type }, { id, seq: 1n }).mark
  const renamed = { person: staff.user.id, requestId: randomUUID() }
  await dataOf(
    staff.page.updateRecord(place.projectId, 'isometric', isometric, {
      ...{ ...renamed, version: 1, changes: { iso_no: 'ISO-90002' } },
    }),
  )
  const cells = {
    ...{ iso: { ref: 'ISO-90001' }, weld_no: { value: 'W01' }, size_inch: { value: 6 } },
  }
  const ask = (own: object): Promise<[number, unknown]> =>
    send(loader, { ...ASKED, rows: [{ row: 5, as: null, cells, own }] })
  const touched = ['size_inch']
  expect(await ask({ mark, touched })).toMatchObject([
    200,
    {
      data: {
        rows: [{ is: 'differs', id: weld, cells: [{ path: 'size_inch', changedSince: false }] }],
      },
    },
  ])
  const unknown = [
    sealed(randomUUID(), 'weld', weld),
    sealed(place.projectId, 'isometric', weld),
    sealed(place.projectId, 'weld', randomUUID()),
    `${mark.slice(0, -2)}AA`,
    'x'.repeat(5000),
    '',
  ]
  const answers = await unknown.reduce<Promise<string[]>>(async (before, one) => {
    const all = await before
    return [...all, JSON.stringify(await ask({ mark: one, touched }))]
  }, Promise.resolve([]))
  expect(new Set(answers).size).toBe(1)
  expect(answers[0]).toContain('"lost":true')
  // what the person may say is closed: nothing else is read past
  for (const wrong of [{ do: 'other' }, { do: 'undo' }, 'new'])
    expect((await ask({ mark, touched, answer: wrong }))[0]).toBe(400)
  expect((await ask({ mark, touched, seq: 1 }))[0]).toBe(400)
})

it('knows what an earlier upload of the same file has changed, and tells it to who sees it alone', async () => {
  const columns = ['iso', 'weld_no', 'size_inch']
  const read = async <T>(who: typeof loader, path: string, body: object): Promise<T> => {
    const address = `/api/projects/${place.projectId}/records/weld/${path}`
    const answer = await call(app, address, { cookie: who.user.cookie, body })
    expect(answer.status).toBe(200)
    return ((await answer.json()) as { data: T }).data
  }
  const { fileMark } = await read<{ fileMark: string }>(staff, 'export', { columns })
  const { rows } = await read<{ rows: readonly { mark: string }[] }>(staff, 'export/rows', {
    ...{ ids: [weld], columns },
  })
  const mark = rows[0]?.mark ?? ''
  const open = (who: typeof loader, of = fileMark): Promise<OpenedMarks> =>
    read(who, 'export/open', { fileMark: of, marks: [mark] })
  const first = await open(loader)
  expect(first.source).toMatch(/^[\w-]{22}$/)
  // before it was ever uploaded nothing more is said
  expect(first).not.toHaveProperty('again')
  const { source } = first

  const run = randomUUID()
  const put = (path: string, body: object, method = 'PUT'): Promise<Response> =>
    call(app, `/api/projects/${place.projectId}/imports/${path}`, {
      ...{ method, cookie: loader.user.cookie, body },
    })
  const opening = {
    ...{ person: loader.user.id, type: 'weld', importId: 'weld_log_import', mappingId: null },
    ...{ fileName: 'list.xlsx', fileHash: 'd'.repeat(64), fileRows: 1 },
  }
  for (const wrong of ['', 'x', null, `${source ?? ''}x`])
    expect((await put(run, { ...opening, fileSource: wrong })).status).toBe(400)
  expect((await put(run, { ...opening, fileSource: source })).status).toBe(200)
  expect((await put(run, opening)).status).toBe(409)
  const cells = { weld_no: { value: 'W01' }, size_inch: { value: 6 } }
  const ask = (own: object, more: object): Promise<[number, unknown]> =>
    send(loader, { ...ASKED, ...more, rows: [{ row: 4, as: null, cells, own }] })
  const touched = ['size_inch']
  const [, before] = await ask({ mark, touched }, {})
  const [now] = (before as { data: { rows: readonly { version: number }[] } }).data.rows
  const wrote = await put(
    `${run}/chunks/1`,
    {
      ...{ person: loader.user.id, planned: 1, last: true },
      rows: [
        {
          ...{ op: 'update', id: weld, type: 'weld', row: 4, version: now?.version },
          changes: { size_inch: 11 },
        },
      ],
    },
    'POST',
  )
  expect(wrote.status).toBe(200)
  const then = await open(loader)
  expect(then.again).toEqual([[columns.indexOf('size_inch')]])
  // another file of the same table is another one
  const other = await read<{ fileMark: string }>(staff, 'export', { columns })
  expect(await open(loader, other.fileMark)).not.toHaveProperty('again')

  const said = (cell: object): object => [200, { data: { rows: [{ id: weld, cells: [cell] }] } }]
  expect(await ask({ mark, touched }, { fileSource: source })).toMatchObject(
    said({ path: 'size_inch', changedSince: false }),
  )
  expect(await ask({ mark, touched, again: touched }, { fileSource: source })).toMatchObject(
    said({ path: 'size_inch', changedSince: true, isAgain: true }),
  )
  expect(await ask({ mark, touched }, {})).toMatchObject(
    said({ path: 'size_inch', changedSince: true }),
  )
  expect((await ask({ mark, touched }, { fileSource: 'x' }))[0]).toBe(400)

  // a deleted value is named, and nothing else says it (§6)
  const deleted = (more: object): Promise<[number, unknown]> =>
    send(loader, {
      ...{ ...ASKED, fileSource: source },
      rows: [{ row: 4, as: null, cells: { weld_no: { value: 'W01' } }, own: { mark, ...more } }],
    })
  expect(await deleted({ touched, clears: touched })).toMatchObject([
    200,
    { data: { rows: [{ is: 'differs', clears: [{ path: 'size_inch', now: { value: 11 } }] }] } },
  ])
  for (const wrong of [
    { touched: [], clears: touched },
    { touched, clears: ['size_inch', 'weld_no'] },
    { touched: ['weld_no'], clears: ['weld_no'] },
    { touched, clears: 'size_inch' },
    { touched, clears: [1] },
  ])
    expect((await deleted(wrong))[0]).toBe(400)
  const emptying = async (row: object, by: object): Promise<Response> => {
    const id = randomUUID()
    expect((await put(id, { ...opening, fileHash: 'e'.repeat(64), ...by })).status).toBe(200)
    const rows = [{ op: 'update', id: weld, type: 'weld', row: 4, changes: {}, ...row }]
    const body = { person: loader.user.id, planned: 1, last: true, rows }
    return put(`${id}/chunks/1`, body, 'POST')
  }
  const { version } = await dataOf(staff.page.record(place.projectId, 'weld', weld))
  for (const clears of ['size_inch', [1], [''], ['size_inch', 'size_inch'], null])
    expect((await emptying({ version, clears }, { fileSource: source })).status).toBe(400)
  // a file like any other empties nothing
  const plain = await emptying({ version, clears: touched }, {})
  expect(await plain.json()).toMatchObject({
    data: { written: [], refused: [{ id: weld, code: 'validation_failed' }] },
  })
  const gone = await emptying({ version, clears: touched }, { fileSource: source })
  expect(await gone.json()).toMatchObject({ data: { written: [{ id: weld }], refused: [] } })
  const left = await dataOf(staff.page.record(place.projectId, 'weld', weld))
  expect(JSON.stringify(left)).not.toContain('"size_inch":11')
})

it('puts a weld on another isometric with the spool of that name there, and the writer takes it', async () => {
  const [from, onto, far] = [randomUUID(), randomUUID(), randomUUID()]
  const [spool, other, moving] = [randomUUID(), randomUUID(), randomUUID()]
  const made = (type: string, id: string, values: object): Promise<unknown> =>
    dataOf(
      staff.page.createRecord(place.projectId, type, {
        ...{ requestId: randomUUID(), person: staff.user.id, id, values },
      }),
    )
  for (const [id, no] of [
    [from, 'ISO-91001'],
    [onto, 'ISO-91002'],
    [far, 'ISO-91003'],
  ] as const)
    await made('isometric', id, { iso_no: no, revision: '0', erection_company: company })
  await made('spool', spool, { company, iso: { id: from }, spool_no: 'SP-01' })
  await made('spool', other, { company, iso: { id: onto }, spool_no: 'SP-01' })
  const on = { iso: { id: from }, spool: { id: spool } }
  await made('weld', moving, { company, ...on, weld_no: 'W01', weld_type: 'bw' })

  const taken = await call(app, `/api/projects/${place.projectId}/records/weld/export/rows`, {
    ...{ cookie: staff.user.cookie },
    body: { ids: [moving], columns: ['iso', 'spool', 'weld_no', 'size_inch'] },
  })
  const { rows } = ((await taken.json()) as { data: { rows: readonly { mark: string }[] } }).data
  interface Said {
    readonly is: string
    readonly version: number
    readonly cells: readonly { readonly path: string; readonly next: { readonly value: unknown } }[]
  }
  const ask = async (iso: string, touched: readonly string[], answer?: object): Promise<Said> => {
    const cells = {
      ...{ iso: { ref: iso }, spool: { ref: 'SP-01' }, weld_no: { value: 'W01' } },
      size_inch: { value: 6 },
    }
    const own = { mark: rows[0]?.mark, touched, ...(answer && { answer }) }
    const file = { ...ASKED, rows: [{ row: 5, as: null, cells, own }] }
    const [said] = rowsOf(await send(staff, file)) as readonly Said[]
    if (said === undefined) throw new Error('no answer')
    return said
  }
  // there is no such spool there
  expect(await ask('ISO-91003', ['iso', 'size_inch'])).toMatchObject({
    ...{ is: 'refused', code: 'key_text', fields: [{ path: 'spool', code: 'link_not_found' }] },
  })
  for (const touched of [
    ['iso', 'size_inch'],
    ['iso', 'spool', 'size_inch'],
  ])
    expect(await ask('ISO-91002', touched)).toMatchObject({ is: 'moved', canRenumber: true })

  const said = await ask('ISO-91002', ['iso', 'size_inch'], { do: 'renumber' })
  const changes = Object.fromEntries(said.cells.map(({ path, next }) => [path, next.value]))
  expect(changes).toEqual({ iso: onto, spool: other, size_inch: 6 })
  const [run, person] = [randomUUID(), staff.user.id]
  const upload = async (path: string, body: object, method = 'POST'): Promise<unknown> => {
    const address = `/api/projects/${place.projectId}/imports/${path}`
    const res = await call(app, address, { method, cookie: staff.user.cookie, body })
    const answer = (await res.json()) as { data: unknown }
    expect(res.status, JSON.stringify(answer)).toBe(200)
    return answer.data
  }
  const file = { fileName: 'list.xlsx', fileHash: 'e'.repeat(64), fileRows: 1, mappingId: null }
  await upload(run, { person, type: 'weld', importId: 'weld_log_import', ...file }, 'PUT')
  const row = { op: 'update', id: moving, type: 'weld', row: 5, version: said.version }
  const links = { iso: { id: onto }, spool: { id: other } }
  const part = {
    person,
    planned: 1,
    last: true,
    rows: [{ ...row, changes: { ...changes, ...links } }],
  }
  expect(await upload(`${run}/chunks/1`, part)).toMatchObject({ refused: [], kept: [] })
  const again = await ask('ISO-91002', ['iso', 'size_inch'])
  expect(again).toMatchObject({ is: 'same', id: moving, key: 'ISO-91002|SP-01|W01' })
})
