// An upload over HTTP, on a real database and the repository's own packages (decision 0034 §2): the answers the page
// reads, a part known again by its bytes, and what becomes of it when who uploads is taken out. What is written and
// undone is tested in the engine (import-write.db.test.ts, import-undo.db.test.ts).
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import { afterAll, beforeAll, expect, it } from 'vitest'
import {
  chunkSchema,
  importRunSchema,
  undoCheckSchema,
  undoSchema,
} from '../../../web/src/api/imports-schema.ts'
import { loadCatalog } from '../packages/catalog.ts'
import { packagesDeps } from '../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import { call, captureLogger } from '../test-support/fakes.ts'
import { installed, ownedProject } from '../test-support/installs.ts'
import {
  dataOf,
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
let builder: Person
let second: Person
let sub: Person
let isometric = ''
let company = ''
let elsewhere = ''
const { logger } = captureLogger()

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: packagesDeps(loadCatalog()), logger }).app
  const own = await ownedProject(app)
  await installed(app, own, ['core', 'welding', 'piping'])
  place = { ...own, page: personOf(app, own.user).page }
  company = await newParty(place, 'subcontractor')
  elsewhere = await newParty(place, 'subcontractor')
  const staff = await newParty(place, 'main_contractor')
  const member = (): Promise<Person> =>
    newMember(app, (h as DbHarness).db, place, { roleKeys: ['project_manager'], partyId: staff })
  builder = await member()
  second = await member()
  sub = await newMember(app, h.db, place, { roleKeys: ['subcon_quality'], partyId: company })
  isometric = randomUUID()
  const made = await builder.page.createRecord(place.projectId, 'isometric', {
    ...{ requestId: randomUUID(), person: builder.user.id, id: isometric },
    values: { iso_no: 'ISO-90001', revision: '0' },
  })
  if (!made.ok) throw new Error(JSON.stringify(made.error))
})
afterAll(async () => {
  await h?.close()
})

interface Told {
  readonly status: number
  readonly data: unknown
  readonly code: string | undefined
}
async function ask(
  { user }: Person,
  path: string,
  body?: object | string,
  method = body === undefined ? 'GET' : 'POST',
): Promise<Told> {
  const address = `/api/projects/${place.projectId}/imports/${path}`
  const res = await call(app, address, {
    ...{ method, cookie: user.cookie },
    ...(body === undefined ? {} : { body }),
  })
  const answer = (await res.json()) as { data?: unknown; error?: { code?: string } }
  return { status: res.status, data: answer.data, code: answer.error?.code }
}
const file = (person: Person): object => ({
  ...{ person: person.user.id, type: 'weld', importId: 'weld_log_import', mappingId: null },
  ...{ fileName: 'list.xlsx', fileHash: 'b'.repeat(64), fileRows: 3 },
})
const weld = (row: number, of = company, id: string = randomUUID()): object => ({
  ...{ op: 'create', id, type: 'weld', row },
  values: { company: of, iso: { id: isometric }, weld_no: `W${String(row)}`, weld_type: 'bw' },
})
const chunk = (person: Person, rows: readonly object[], last = false): object => ({
  ...{ person: person.user.id, planned: 3, rows, last },
})

it('is opened, written, given again and undone in the words of the page', async () => {
  const run = randomUUID()
  const opened = await ask(builder, run, file(builder), 'PUT')
  expect(opened.status).toBe(200)
  expect(importRunSchema.parse(opened.data)).toMatchObject({ status: 'writing', planned: 0 })
  expect(await ask(builder, run, file(builder), 'PUT')).toEqual(opened)
  const another = { ...file(builder), fileName: 'other.xlsx' }
  expect(await ask(builder, run, another, 'PUT')).toMatchObject({ status: 409, code: 'run_taken' })
  expect(await ask(second, run, file(second), 'PUT')).toMatchObject({ status: 404 })
  const wrong = { ...file(builder), importId: 'no_such_entry' }
  expect(await ask(builder, randomUUID(), wrong, 'PUT')).toMatchObject({
    ...{ status: 400, code: 'validation_failed' },
  })

  const unfit = { ...weld(2), texts: { wps: 'WPS-09' } }
  const bytes = JSON.stringify(chunk(builder, [weld(1), unfit]))
  const first = chunkSchema.parse((await ask(builder, `${run}/chunks/1`, bytes)).data)
  expect(first).toMatchObject({
    ...{ part: 1, replayed: false, refused: [], kept: [], run: { opened: 2, texts: 1 } },
  })
  const again = chunkSchema.parse((await ask(builder, `${run}/chunks/1`, bytes)).data)
  expect(again).toEqual({ ...first, replayed: true })
  // the same rows in other bytes are another body
  expect(await ask(builder, `${run}/chunks/1`, `${bytes} `)).toMatchObject({
    ...{ status: 409, code: 'chunk_taken' },
  })
  expect(await ask(builder, `${run}/chunks/2`, chunk(builder, []))).toMatchObject({ status: 400 })
  expect(await ask(builder, `${run}/chunks/2`, chunk(second, [], true))).toMatchObject({
    ...{ status: 409, code: 'person_changed' },
  })
  await ask(builder, `${run}/chunks/2`, chunk(builder, [], true))
  const listed = await dataOf(second.page.recentOperations(place.projectId))
  expect(listed.operations.find((one) => one.import?.id === run)).toMatchObject({
    ...{ kind: 'import', state: 'not_revertible', canRevert: false, records: 2 },
    import: { status: 'done', canResume: false, canUndo: true, counts: { opened: 2, refused: 0 } },
  })
  expect(importRunSchema.parse((await ask(second, run)).data)).toMatchObject({
    ...{ status: 'done', lastPart: 2, fileHash: null, canResume: false },
  })

  const person = second.user.id
  const checked = await ask(second, `${run}/undo/check`, { person, before: null })
  expect(undoCheckSchema.parse(checked.data)).toEqual({ ok: true, next: null, changedSince: 0 })
  for (const part of [2, 1]) {
    const undone = undoSchema.parse((await ask(second, `${run}/undo`, { person, part })).data)
    expect(undone).toMatchObject({ part, replayed: false, reverted: part === 1 ? 2 : 0 })
  }
  expect(await ask(second, run)).toMatchObject({ data: { status: 'undone', canUndo: false } })
  expect(await ask(second, `${run}/undo`, { person, part: 3 })).toMatchObject({
    ...{ status: 409, code: 'already_undone' },
  })
})

it('is not ended by a subcontractor who sees a part of it, and tells them no number', async () => {
  const before = randomUUID()
  await ask(builder, before, file(builder), 'PUT')
  const [ours, theirs] = [randomUUID(), randomUUID()]
  const rows = [weld(21, company, ours), weld(22, elsewhere, theirs)]
  await ask(builder, `${before}/chunks/1`, chunk(builder, rows, true))
  const run = randomUUID()
  await ask(builder, run, file(builder), 'PUT')
  for (const [i, id] of [theirs, ours].entries()) {
    const row = { op: 'update', id, type: 'weld', row: i + 1, version: 1 }
    const changes = { weld_type: 'sw' }
    const sent = await ask(builder, `${run}/chunks/${String(i + 1)}`, {
      ...chunk(builder, [{ ...row, changes }]),
    })
    expect(sent).toMatchObject({ data: { run: { changed: i + 1 } } })
  }
  expect(importRunSchema.parse((await ask(sub, run)).data)).toMatchObject({
    ...{ status: 'writing', canUndo: false, fileName: null, planned: null, changed: null },
    ...{ lastPart: null, nextUndo: null },
  })
  const listed = await dataOf(sub.page.recentOperations(place.projectId))
  expect(listed.operations.find((one) => one.import?.id === run)).toMatchObject({
    records: 1,
    import: { status: 'writing', canResume: false, canUndo: false, fileName: null, counts: null },
  })
  const person = sub.user.id
  const no = { status: 403, code: 'forbidden' }
  expect(await ask(sub, `${run}/undo/check`, { person, before: null })).toMatchObject(no)
  expect(await ask(sub, `${run}/undo`, { person, part: 2 })).toMatchObject(no)
  // an id that is there already: nothing of the part is written, and its number is free
  expect(
    await ask(builder, `${run}/chunks/3`, chunk(builder, [weld(23, company, ours), weld(24)])),
  ).toMatchObject({ status: 409, code: 'id_taken' })
  expect(await ask(builder, `${run}/chunks/3`, chunk(builder, [weld(23)], true))).toMatchObject({
    data: { replayed: false, run: { status: 'done', opened: 1, changed: 2 } },
  })
})

it('writes nothing more when who uploads was taken out, and somebody else undoes what there is', async () => {
  const run = randomUUID()
  await ask(builder, run, file(builder), 'PUT')
  await ask(builder, `${run}/chunks/1`, chunk(builder, [weld(11)]))
  await query(
    (h as DbHarness).db,
    `update project_member set active = false where user_id = $1 and project_id = $2`,
    [builder.user.id, place.projectId],
  )
  expect(await ask(builder, `${run}/chunks/2`, chunk(builder, [weld(12)]))).toMatchObject({
    status: 404,
  })
  const undone = await ask(second, `${run}/undo`, { person: second.user.id, part: 1 })
  expect(undone).toMatchObject({ status: 200, data: { reverted: 1, run: { status: 'undone' } } })
})
