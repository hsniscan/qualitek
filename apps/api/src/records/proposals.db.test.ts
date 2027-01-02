// A subcontractor asks for values over HTTP, on a real database and the repository's own packages (decision 0034 §7):
// what stands is not written over, the page is told what waits, and whoever asked takes it back. Which values wait is
// tested in the engine (proposals-ask.db.test.ts, proposals-upload.db.test.ts).
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'
import { chunkSchema, undoCheckSchema, undoSchema } from '../../../web/src/api/imports-schema.ts'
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
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
let app: Hono
let place: Place
let staff: Person
let sub: Person
let other: Person
/** Says yes to the VT, and sees the report no of it in no column. */
let inspector: Person
let company = ''
let iso = ''
/** With a VT that was accepted; version 1. */
let weld = ''

interface Told {
  readonly status: number
  readonly data: Readonly<Record<string, unknown>>
  readonly error: { readonly code?: string } | undefined
}
async function ask({ user }: Person, path: string, body: object, method = 'POST'): Promise<Told> {
  const address = `/api/projects/${place.projectId}/${path}`
  const res = await call(app, address, { method, cookie: user.cookie, body })
  const { data = {}, error } = (await res.json()) as Partial<Told>
  return { status: res.status, data, error }
}
const framed = (who: Person, more: object): object => ({
  ...{ requestId: randomUUID(), person: who.user.id, ...more },
})
const open = async (type: string, values: object): Promise<string> => {
  const id = randomUUID()
  const made = await ask(staff, `records/${type}/create`, framed(staff, { id, values }))
  if (made.status !== 201) throw new Error(JSON.stringify(made))
  return id
}
const waiting = async (): Promise<readonly unknown[]> =>
  (
    await query(
      harness().db,
      `select path from value_proposal where project_id = $1 and status = 'open' and record_id = $2 order by path`,
      [place.projectId, weld],
    )
  ).map((one) => (one as { path: string }).path)

beforeAll(async () => {
  h = await createDbHarness()
  const packages = packagesDeps(loadCatalog())
  app = h.app({ packages, logger: captureLogger().logger }).app
  const own = await ownedProject(app)
  await installed(app, own, ['core', 'welding', 'piping'])
  place = { ...own, page: personOf(app, own.user).page }
  company = await newParty(place, 'subcontractor')
  const partyId = await newParty(place, 'main_contractor')
  staff = await newMember(app, h.db, place, { roleKeys: ['project_manager'], partyId })
  sub = await newMember(app, h.db, place, { roleKeys: ['subcon_quality'], partyId: company })
  inspector = await newMember(app, h.db, place, { roleKeys: ['qc_inspector'], partyId })
  other = await newMember(app, h.db, place, {
    ...{ roleKeys: ['subcon_quality'], partyId: await newParty(place, 'subcontractor') },
  })
  iso = await open('isometric', { iso_no: 'ISO-90001', revision: '0', erection_company: company })
})
afterAll(async () => {
  await h?.close()
})
let count = 0
beforeEach(async () => {
  count += 1
  weld = await open('weld', {
    ...{ company, iso: { id: iso }, weld_no: `W${String(count)}`, weld_type: 'bw' },
    ...{ vt_date: '2026-01-05', vt_result: 'acc' },
  })
})

it('the three of the VT wait together in the table, and a page that does not know of it is refused', async () => {
  const changes = { vt_result: 'rej', vt_report_no: 'VT-2' }
  const old = await ask(sub, `records/weld/${weld}/update`, framed(sub, { version: 1, changes }))
  expect(old).toMatchObject({ error: { code: 'field_read_only' } })
  const body = framed(sub, { version: 1, changes, proposes: true })
  const wrote = await ask(sub, `records/weld/${weld}/update`, body)
  expect(wrote).toMatchObject({
    status: 200,
    data: {
      ...{ operationId: null, record: { id: weld, version: 1 } },
      proposed: [{ recordId: weld, isNew: true }, { isNew: true }],
    },
  })
  expect(await waiting()).toEqual(['vt_report_no', 'vt_result'])
  const again = await ask(sub, `records/weld/${weld}/update`, body)
  expect(again.data).toMatchObject({ replayed: true, operationId: null })
  expect(await waiting()).toHaveLength(2)

  const ids = (wrote.data['proposed'] as readonly { readonly id: string }[]).map(({ id }) => id)
  const back = (who: Person, person = who.user.id): Promise<Told> =>
    ask(who, 'records/weld/proposals/withdraw', { person, ids })
  const none = ids.map((id) => ({ id, code: 'not_found' }))
  for (const who of [staff, other])
    expect((await back(who)).data).toEqual({ withdrawn: [], skipped: none })
  expect(await back(sub, staff.user.id)).toMatchObject({ error: { code: 'person_changed' } })
  expect((await back(sub)).data).toEqual({ withdrawn: ids, skipped: [] })
  expect(await waiting()).toEqual([])
})

it('many records: what waits is told beside what was written', async () => {
  const item = { op: 'update', id: weld, version: 1 }
  const changes = { vt_result: 'rej', size_inch: 8 }
  const items = [{ ...item, changes }]
  const answer = await ask(sub, 'records/weld/batch', framed(sub, { items, proposes: true }))
  expect(answer.data).toMatchObject({
    ...{ written: [{ id: weld, version: 2 }], skipped: [] },
    proposed: [{ recordId: weld, path: 'vt_result', isNew: true }],
  })
  const now = framed(sub, { items: [{ ...item, version: 2, changes: { size_inch: 9 } }] })
  expect((await ask(sub, 'records/weld/batch', now)).data).not.toHaveProperty('proposed')
})

it('an upload asks for the results of the NDT, and takes them back with itself', async () => {
  const run = randomUUID()
  const person = sub.user.id
  const file = {
    ...{ person, type: 'weld', importId: 'subcon_weld_update', mappingId: null },
    ...{ fileName: 'list.xlsx', fileHash: 'b'.repeat(64), fileRows: 1 },
  }
  expect((await ask(sub, `imports/${run}`, file, 'PUT')).status).toBe(200)
  const changes = { ndt: { rt: { result: 'acc' } } }
  const row = { op: 'update', id: weld, type: 'weld', row: 5, version: 1, changes }
  const part = { person, planned: 1, rows: [row], last: true, proposes: true }
  const sent = await ask(sub, `imports/${run}/chunks/1`, part)
  expect(chunkSchema.parse(sent.data)).toMatchObject({
    ...{ written: [], refused: [], proposed: 1, left: [] },
  })
  expect(await waiting()).toEqual(['rt.result'])
  const cells = {
    ...{ weld_no: { value: `W${String(count)}` }, iso: { ref: 'ISO-90001' } },
    ...{ 'rt.result': { value: 'acc' }, vt_result: { value: 'rej' } },
  }
  const compared = await ask(sub, 'records/weld/import/compare', {
    ...{ importId: 'subcon_weld_update', runId: null, opens: [], standIn: {}, proposes: true },
    rows: [{ row: 5, as: null, cells }],
  })
  expect(compared.data).toMatchObject({
    rows: [
      {
        ...{ is: 'differs', locked: [], stands: [], waits: ['rt.result'] },
        cells: [{ path: 'vt_result', approval: 'replace' }],
      },
    ],
  })
  // the value that stands there, sent with the next part of the file or typed in the table
  const wait = framed(sub, { version: 1, changes: { vt_result: 'rej' }, proposes: true })
  expect((await ask(sub, `records/weld/${weld}/update`, wait)).status).toBe(200)
  const back = framed(sub, { version: 1, changes: { vt_result: 'acc' }, proposes: true })
  const wrote = await ask(sub, `records/weld/${weld}/update`, back)
  expect(wrote.data).toMatchObject({
    ...{ operationId: null, proposed: [], withdrawn: [{ recordId: weld, path: 'vt_result' }] },
  })
  expect(await waiting()).toEqual(['rt.result'])
  const check = await ask(sub, `imports/${run}/undo/check`, { person, before: null })
  expect(undoCheckSchema.parse(check.data)).toMatchObject({ proposals: { open: 1, accepted: 0 } })
  const undone = await ask(sub, `imports/${run}/undo`, { person, part: 1 })
  expect(undoSchema.parse(undone.data)).toMatchObject({ accepted: 0, run: { status: 'undone' } })
  expect(await waiting()).toEqual([])
})

it('the main company lists what waits, says yes and no, and the subcontractor is told', async () => {
  const changes = { vt_result: 'rej', vt_report_no: 'VT-2' }
  const sent = framed(sub, { version: 1, changes, proposes: true })
  expect((await ask(sub, `records/weld/${weld}/update`, sent)).status).toBe(200)
  const at = 'records/weld/proposals'
  const listed = async (who: Person, body: object): Promise<readonly Record<string, unknown>[]> =>
    (await ask(who, `${at}/list`, body)).data['proposals'] as readonly Record<string, unknown>[]
  const mine = { recordIds: [weld], status: 'open' }
  const waits = await listed(staff, { side: 'decide', ...mine })
  expect(waits).toMatchObject([
    { path: 'vt_report_no', before: null, value: 'VT-2', canDecide: true, isOvertaken: false },
    { path: 'vt_result', before: 'acc', value: 'rej', now: 'acc', party: { id: company } },
  ])
  const get = async (who: Person, path: string): Promise<Told['data']> => {
    const address = `/api/projects/${place.projectId}/${at}/${path}`
    const res = await call(app, address, { cookie: who.user.cookie })
    return ((await res.json()) as Told).data
  }
  // what the places are called comes with them, for the tables that have no column for them
  const both = (data: Told['data']): object => ({ fields: data['fields'], lists: data['lists'] })
  const named = {
    fields: {
      vt_report_no: { name: { en: 'VT report no' }, type: 'text' },
      vt_result: { name: { en: 'VT result' }, type: 'choice' },
    },
  }
  for (const who of [staff, inspector, sub]) {
    const page = both((await ask(who, `${at}/list`, mine)).data)
    expect(page).toMatchObject(named)
    expect(JSON.stringify(page)).toContain('"en":"Rejected"')
  }
  expect(both((await ask(other, `${at}/list`, mine)).data)).toEqual({ fields: {}, lists: {} })
  expect(both(await get(inspector, 'groups'))).toMatchObject(named)
  expect(both(await get(sub, 'groups'))).toEqual({ fields: {}, lists: {} })
  const { toDecide } = (await get(staff, 'count')) as { toDecide: { values: number } }
  expect(toDecide.values).toBeGreaterThanOrEqual(2)
  expect(await get(other, 'count')).toMatchObject({ toDecide: { values: 0 }, own: { open: 0 } })
  const { groups } = (await get(staff, 'groups')) as { groups: readonly { like: string }[] }
  const like = groups.at(-1)?.like ?? ''
  expect(await listed(staff, { side: 'decide', like, ...mine })).toHaveLength(2)

  // one that is not there and one they are not told of: the same bytes
  const bytes = async (body: object): Promise<string> => {
    const res = await call(app, `/api/projects/${place.projectId}/${at}/list`, {
      ...{ method: 'POST', cookie: other.user.cookie, body },
    })
    return `${String(res.status)} ${await res.text()}`
  }
  const [no = '', yes = ''] = waits.map(({ id }) => String(id))
  for (const name of ['after', 'like']) {
    const unseen = await bytes({ [name]: yes })
    expect(unseen).toBe(await bytes({ [name]: randomUUID() }))
    expect(unseen).toMatch(/^404 /)
  }
  const accepting = framed(staff, { ids: [yes] })
  for (const who of [sub, other])
    expect((await ask(who, `${at}/accept`, framed(who, { ids: [yes] }))).data).toMatchObject({
      ...{ operationId: null, written: [] },
      skipped: [{ id: yes, code: who === sub ? 'forbidden' : 'not_found' }],
    })
  const accepted = await ask(staff, `${at}/accept`, accepting)
  expect(accepted).toMatchObject({ status: 200, data: { written: [yes], skipped: [] } })
  expect((await ask(staff, `${at}/accept`, accepting)).data).toEqual(accepted.data)
  const rejecting = { person: staff.user.id, ids: [no], note: ' no such report ' }
  expect((await ask(staff, `${at}/reject`, rejecting)).data).toEqual({
    rejected: [no],
    skipped: [],
  })
  expect(await listed(sub, { side: 'own', recordIds: [weld] })).toMatchObject([
    { path: 'vt_report_no', status: 'rejected', note: 'no such report' },
    { path: 'vt_result', status: 'accepted', now: 'rej', isUndone: false },
  ])
  const history = await call(app, `/api/projects/${place.projectId}/records/weld/${weld}/history`, {
    cookie: staff.user.cookie,
  })
  const { data } = (await history.json()) as { data: { operations: readonly unknown[] } }
  expect(data.operations[0]).toMatchObject({
    changes: [{ path: 'vt_result', new: 'rej', askedBy: { id: sub.user.id } }],
  })
})
