// Linking a text on many welds over HTTP, on a real database and the repository's own packages (decision 0034 §4a): what
// the page sends and reads, who may ask, and that the text is in no log. What is linked is tested in the engine
// (records-bind.db.test.ts).
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { loadCatalog } from '../packages/catalog.ts'
import { packagesDeps } from '../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import { call, captureLogger } from '../test-support/fakes.ts'
import { failure, installed, ownedProject } from '../test-support/installs.ts'
import {
  newMember,
  newParty,
  personOf,
  query,
  type Person,
  type Place,
} from '../test-support/people-db.ts'
import { asOwner, registerUser } from '../test-support/projects.ts'

let h: DbHarness | undefined
const { logger, text: logged } = captureLogger()
let app: Hono
let place: Place
let [engineer, sub, reader] = [undefined, undefined, undefined] as unknown as [
  Person,
  Person,
  Person,
]
let [us, them, staff] = ['', '', '']
const TEXT = 'WPS-SECRET-09'
const WELDERS = { tr: 'Root, Welder 1', en: 'Root, Welder 1' }

const db = (): DbHarness['db'] => {
  if (h === undefined) throw new Error('harness not ready')
  return h.db
}
async function put(
  type: string,
  key: string,
  party: string | null,
  data: object,
): Promise<{ readonly id: string; readonly version: number }> {
  const id = randomUUID()
  await asOwner(db(), [
    [
      `insert into record (id, account_id, project_id, type, key, party_id, data,
                           definition_version_id, created_by, updated_by)
       select $1, account_id, id, $3, $4, $5, $6, current_definition_id, $7, $7
         from project where id = $2`,
      [id, place.projectId, type, key, party, JSON.stringify(data), place.user.id],
    ],
  ])
  return { id, version: 1 }
}
const weld = (no: string, party: string, texts: object): Promise<{ id: string; version: number }> =>
  put('weld', no, party, { weld_no: no, company: party, $text: texts })

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: packagesDeps(loadCatalog()), logger }).app
  const own = await ownedProject(app)
  await installed(app, own, ['core', 'welding', 'piping'])
  place = { ...own, page: personOf(app, own.user).page }
  us = await newParty(place, 'subcontractor')
  them = await newParty(place, 'subcontractor')
  staff = await newParty(place, 'main_contractor')
  const member = (role: string, partyId: string): Promise<Person> =>
    newMember(app, db(), place, { roleKeys: [role], partyId })
  engineer = await member('welding_engineer', staff)
  sub = await member('subcon_quality', us)
  reader = await member('read_only', staff)
})
afterAll(async () => {
  await h?.close()
})

const post = async (
  { user }: Pick<Person, 'user'>,
  body: object,
  { path = '/texts/bind', type = 'weld' } = {},
): Promise<[number, unknown]> => {
  const address = `/api/projects/${place.projectId}/records/${type}${path}`
  const res = await call(app, address, { cookie: user.cookie, body })
  return [res.status, await res.json()]
}
const CHECK = { path: '/texts/bind/check' }
const group = (text = TEXT): object => ({ path: 'wps', text, party: us })
const frame = ({ user }: Person): object => ({ requestId: randomUUID(), person: user.id })

it('asks, links part by part as one operation, and is undone (X46)', async () => {
  const wps = { wps_no: TEXT, owner: us, process: ['gtaw'], status: 'draft' }
  const made = await post(
    engineer,
    { ...frame(engineer), id: randomUUID(), values: wps },
    { path: '/create', type: 'wps' },
  )
  expect(made[0]).toBe(201)
  const welds = [await weld('B1', us, { wps: TEXT }), await weld('B2', us, { wps: TEXT })]
  await weld('B3', them, { wps: TEXT })
  const [status, answer] = await post(engineer, group(), CHECK)
  expect(status).toBe(200)
  const party = { id: us, name: expect.any(String) as string }
  const { data } = answer as {
    readonly data: { readonly candidates: { id: string }[]; readonly items: { id: string }[] }
  }
  expect(data).toMatchObject({
    candidates: [{ version: 1, label: expect.stringContaining(TEXT) as string, party }],
    ...{ more: false, seen: 2, total: 2, stamp: expect.any(String) as string },
  })
  expect(data.candidates).toMatchObject([{ otherParty: false }])
  // whoever opens no WPS is told of no way to open one, and nothing else is said for it
  expect(data).toMatchObject({ opens: { type: 'wps', number: { path: 'wps_no' }, owner: 'owner' } })
  const [, ofSub] = await post(sub, group(), CHECK)
  expect(ofSub).toMatchObject({ data: { seen: 2 } })
  expect((ofSub as { readonly data: object }).data).not.toHaveProperty('opens')
  expect(data.items.map(({ id }) => id).sort()).toEqual(welds.map(({ id }) => id).sort())
  const target = { id: data.candidates[0]?.id, version: 1 }
  const asked = { ...frame(engineer), ...group(), target }
  const first = await post(engineer, { ...asked, items: [welds[0]] })
  const second = await post(engineer, { ...asked, items: [welds[1]] })
  const again = await post(engineer, { ...asked, items: [welds[1]] })
  const operationId = (first[1] as { data: { operationId: string } }).data.operationId
  const success = (more: object): object => ({
    ...{ success: true, error: null },
    data: { operationId, written: 1, skipped: [], ...more },
  })
  expect(first).toEqual([200, success({})])
  expect(second).toEqual([200, success({})])
  expect(again).toEqual([200, success({ replayed: true })])
  const late = await post(engineer, { ...asked, requestId: randomUUID(), items: [welds[0]] })
  expect(late).toMatchObject([
    200,
    {
      data: { operationId: null, written: 0, skipped: [{ code: 'version_conflict', fields: [] }] },
    },
  ])
  const revert = `/api/projects/${place.projectId}/operations/${operationId}/revert`
  const undone = await call(app, revert, { cookie: engineer.user.cookie, body: frame(engineer) })
  expect(await undone.json()).toMatchObject({ data: { reverted: 2, skipped: [] } })
  const gone = await post(engineer, { ...asked, items: [welds[0]] })
  expect(gone).toEqual([409, failure('not_resumable')])
  expect(logged()).not.toContain(TEXT)
})

it('says what of the text would be gone, and links it once that is agreed to', async () => {
  const text = 'PQR 71 Rev 2'
  const made = await post(
    engineer,
    {
      ...{ ...frame(engineer), id: randomUUID() },
      values: { pqr_no: 'PQR-71', owner: us, process: ['gtaw'] },
    },
    { path: '/create', type: 'pqr' },
  )
  expect(made[0]).toBe(201)
  const target = (made[1] as { data: { record: { id: string; version: number } } }).data.record
  const wps = { wps_no: 'WPS-71', owner: us, process: ['gtaw'], status: 'draft' }
  const one = await put('wps', 'WPS-71', us, { ...wps, $text: { pqrs: text } })
  const asked = { path: 'pqrs', text, party: us }
  const [, answer] = await post(
    engineer,
    { ...asked, target: target.id },
    { ...CHECK, type: 'wps' },
  )
  expect(answer).toMatchObject({ data: { total: 1, candidates: [{ leaves: [text] }] } })
  const { id, version } = target
  const body = { ...frame(engineer), ...asked, target: { id, version }, items: [one] }
  const fields = [{ path: 'pqrs', code: 'text_left', left: [text] }]
  expect(await post(engineer, body, { type: 'wps' })).toMatchObject([
    200,
    { data: { written: 0, skipped: [{ id: one.id, fields }] } },
  ])
  const agreed = { ...body, ...frame(engineer), drops: text }
  expect(await post(engineer, agreed, { type: 'wps' })).toMatchObject([
    200,
    { data: { written: 1, skipped: [] } },
  ])
  expect(logged()).not.toContain(text)
})

it('says to whoever may not why, and nothing of what is closed', async () => {
  const target = { id: randomUUID(), version: 1 }
  const items = [{ id: randomUUID(), version: 1 }]
  const bind = (who: Person): object => ({ ...frame(who), ...group(), target, items })
  expect(await post(reader, group(), CHECK)).toMatchObject([
    ...[403, { error: { code: 'field_read_only', details: { path: 'wps' } } }],
  ])
  expect(await post(reader, bind(reader))).toEqual([403, failure('forbidden')])
  expect(await post(engineer, group(), { ...CHECK, type: 'gone' })).toEqual([
    ...[404, failure('not_found')],
  ])
  expect(await post(engineer, { ...bind(engineer), person: sub.user.id })).toEqual([
    ...[409, failure('person_changed')],
  ])
  expect(await post(engineer, bind(engineer))).toEqual([409, failure('target_changed')])
  for (const path of ['no_such', 'weld_no'])
    expect(await post(engineer, { ...bind(engineer), path })).toEqual([
      ...[400, failure('unknown_field')],
    ])
  const stranger = await registerUser(app)
  expect((await post({ user: stranger }, group(), CHECK))[0]).toBe(404)
  const address = `/api/projects/${place.projectId}/records/weld/texts/bind`
  expect((await call(app, address, { body: bind(engineer) })).status).toBe(401)
})

it('takes the right form alone', async () => {
  const items = [{ id: randomUUID(), version: 1 }]
  const right = { ...frame(engineer), ...group('X'), target: items[0], items }
  const wrong: readonly (readonly [string, object])[] = [
    ['path', { path: '' }],
    ['text', { text: 'x'.repeat(201) }],
    ['text', { text: 'a\0b' }],
    ['party', { party: undefined }],
    ['party', { party: 'us' }],
    ['target', { target: { id: items[0]?.id } }],
    ['items', { items: [] }],
    ['items', { items: [...items, ...items] }],
    ['items', { items: Array.from({ length: 1001 }, () => ({ id: randomUUID(), version: 1 })) }],
    ['name', { name: WELDERS }],
    // another name would be another place
    ['name', { path: 'welders[0]' }],
    ['drops', { drops: true }],
    ['drops', { drops: '' }],
    ['?', { more: 1 }],
  ]
  for (const [field, more] of wrong) {
    const [status, answer] = await post(engineer, { ...right, ...more })
    expect([field, status, answer]).toMatchObject([
      ...[field, 400, { error: { details: { fields: [{ field }] } } }],
    ])
  }
  expect((await post(engineer, { ...group('X'), target: 'x' }, CHECK))[0]).toBe(400)
  const named = { ...right, path: 'welders[0]', name: WELDERS }
  expect(await post(engineer, named)).toEqual([409, failure('target_changed')])
})

it('writes nothing in an archived project', async () => {
  const become = (status: string): Promise<unknown> =>
    query(db(), 'update project set status = $2 where id = $1', [place.projectId, status])
  await become('archived')
  const items = [{ id: randomUUID(), version: 1 }]
  const body = { ...frame(engineer), ...group(), target: items[0], items }
  expect(await post(engineer, body)).toEqual([409, failure('project_archived')])
  await become('active')
})
