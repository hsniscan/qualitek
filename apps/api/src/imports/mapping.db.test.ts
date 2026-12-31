// The kept mappings over HTTP, on a real database and the repository's own packages (decision 0034 §6): the gate, the
// form of the body and the codes. What of a mapping a person is told is tested in the engine
// (import-mapping.db.test.ts).
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { loadCatalog } from '../packages/catalog.ts'
import { packagesDeps } from '../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import { call } from '../test-support/fakes.ts'
import { installed, ownedProject } from '../test-support/installs.ts'
import {
  newMember,
  newParty,
  personOf,
  type Person,
  type Place,
} from '../test-support/people-db.ts'

let h: DbHarness | undefined
let app: Hono
let place: Place
let builder: Person
let sub: Person
let rival: Person
let reader: Person

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: packagesDeps(loadCatalog()) }).app
  const own = await ownedProject(app)
  await installed(app, own, ['core', 'welding', 'piping'])
  place = { ...own, page: personOf(app, own.user).page }
  const { db } = h
  const member = async (
    role: string,
    kind: 'subcontractor' | 'main_contractor' | 'client',
  ): Promise<Person> =>
    newMember(app, db, place, { roleKeys: [role], partyId: await newParty(place, kind) })
  builder = await member('project_manager', 'main_contractor')
  sub = await member('subcon_quality', 'subcontractor')
  rival = await member('subcon_quality', 'subcontractor')
  reader = await member('client_qc', 'client')
})
afterAll(async () => {
  await h?.close()
})

interface Told {
  readonly status: number
  readonly data: unknown
  readonly code: string | undefined
}
async function ask({ user }: Person, path = '', body?: object, type = 'weld'): Promise<Told> {
  const address = `/api/projects/${place.projectId}/records/${type}/import/mappings${path}`
  const res = await call(app, address, {
    ...{ method: body === undefined ? 'GET' : 'PUT', cookie: user.cookie },
    ...(body === undefined ? {} : { body }),
  })
  const answer = (await res.json()) as { data?: unknown; error?: { code?: string } }
  return { status: res.status, data: answer.data, code: answer.error?.code }
}
const column = {
  ...{ group: '', name: 'Weld No', nth: 1, left: null, left_gap: null },
  ...{ right: null, right_gap: null, path: 'weld_no', place: null, origin: 'person' },
}
const document = {
  ...{ form: 1, header_rows: 2, columns: [column], answers: [], fixes: [] },
  values: [{ path: 'weld_type', text: 'BW', to: 'bw', origin: 'name' }],
}
const asked = ({ user }: Person, more: object = {}): object => ({
  ...{ person: user.id, name: 'list.xlsx', sheetName: null, headerHash: 'c'.repeat(64) },
  ...{ version: null, document, ...more },
})

it('is kept, listed and changed by its side alone', async () => {
  const id = randomUUID()
  const first = await ask(sub, `/${id}`, asked(sub))
  expect(first).toMatchObject({
    status: 200,
    data: { id, name: 'list.xlsx', sheetName: null, version: 1, document },
  })
  expect(await ask(sub, `/${id}`, asked(sub))).toEqual(first)
  expect((await ask(sub)).data).toEqual({ mappings: [first.data] })
  for (const other of [rival, builder]) {
    expect((await ask(other)).data).toEqual({ mappings: [] })
    expect(await ask(other, `/${id}`, asked(other, { version: 1 }))).toMatchObject({
      ...{ status: 404, code: 'not_found' },
    })
  }
  const renamed = { version: 1, name: 'other.xlsx' }
  expect(await ask(sub, `/${id}`, asked(sub, renamed))).toMatchObject({ data: { version: 2 } })
  expect(await ask(sub, `/${id}`, asked(sub, { version: 1 }))).toMatchObject({
    ...{ status: 409, code: 'version_conflict' },
  })
  expect(await ask(sub, `/${id}`, asked(rival))).toMatchObject({
    ...{ status: 409, code: 'person_changed' },
  })
})

it('is for who may import the type', async () => {
  const id = randomUUID()
  expect(await ask(reader)).toMatchObject({ status: 403, code: 'forbidden' })
  expect(await ask(reader, `/${id}`, asked(reader))).toMatchObject({ status: 403 })
  expect(await ask(builder, '', undefined, 'no_such')).toMatchObject({ status: 404 })
  expect(await ask(builder, `/${id}`, asked(builder), 'no_such')).toMatchObject({ status: 404 })
})

it('is refused in any other form', async () => {
  const wrong: readonly object[] = [
    { document: { ...document, form: 2 } },
    { document: { ...document, more: 1 } },
    { document: { ...document, columns: [column, column] } },
    { document: { ...document, columns: [{ ...column, left: 'A' }] } },
    { document: { ...document, columns: [{ ...column, origin: 'machine' }] } },
    { document: { ...document, columns: [{ ...column, name: 'a\u0000' }] } },
    { document: { ...document, values: [{ ...document.values[0], to: { a: 1 } }] } },
    // one text that means two things
    { document: { ...document, values: [...document.values, { ...document.values[0], to: 'x' }] } },
    { headerHash: 'short' },
    { name: '' },
    { version: 0 },
    { more: 1 },
  ]
  for (const one of wrong)
    expect(await ask(builder, `/${randomUUID()}`, asked(builder, one))).toMatchObject({
      ...{ status: 400, code: 'validation_failed' },
    })
  expect(await ask(builder, '/no-id', asked(builder))).toMatchObject({ status: 400 })
})

it('is refused when it is too long, by the document and by the body', async () => {
  for (const length of [257 * 1024, 301 * 1024]) {
    const values = [{ ...document.values[0], text: 'x'.repeat(length) }]
    const long = asked(builder, { document: { ...document, values } })
    expect(await ask(builder, `/${randomUUID()}`, long)).toMatchObject({
      ...{ status: 413, code: 'payload_too_large' },
    })
  }
})
