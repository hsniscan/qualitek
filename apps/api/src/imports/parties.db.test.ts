// A company an upload opens, over HTTP (decision 0034 §4, "Firma"; X26): who may, for which upload, what the page of the
// companies shows of it, and that undoing the upload closes it. Which place keeps one open is tested in
// db/tests/party-close.test.ts, the undoing itself and the races in the engine (import-parties.db.test.ts).
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { undoSchema } from '../../../web/src/api/imports-schema.ts'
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
  type Person,
  type Place,
} from '../test-support/people-db.ts'

let h: DbHarness | undefined
let app: Hono
let place: Place
/** May import and manage companies. */
let manager: Person
/** May import, and nothing with companies. */
let quality: Person
const log = captureLogger()

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: packagesDeps(loadCatalog()), logger: log.logger }).app
  const own = await ownedProject(app)
  await installed(app, own, ['core', 'welding', 'piping'])
  place = { ...own, page: personOf(app, own.user).page }
  const staff = await newParty(place, 'main_contractor')
  const member = (roleKeys: readonly string[]): Promise<Person> =>
    newMember(app, (h as DbHarness).db, place, { roleKeys, partyId: staff })
  manager = await member(['project_manager'])
  quality = await member(['qc_engineer'])
})
afterAll(async () => {
  await h?.close()
})

interface Told {
  readonly status: number
  readonly data: unknown
  readonly error: unknown
}
async function ask({ user }: Person, path: string, body: object, method = 'POST'): Promise<Told> {
  const res = await call(app, `/api/projects/${place.projectId}/imports/${path}`, {
    ...{ method, cookie: user.cookie, body },
  })
  const answer = (await res.json()) as { data?: unknown; error?: unknown }
  return { status: res.status, data: answer.data, error: answer.error }
}
async function upload(person: Person): Promise<string> {
  const id = randomUUID()
  const opened = await ask(
    person,
    id,
    {
      ...{ person: person.user.id, type: 'weld', importId: 'weld_log_import', mappingId: null },
      ...{ fileName: 'list.xlsx', fileHash: 'b'.repeat(64), fileRows: 1 },
    },
    'PUT',
  )
  expect(opened.status).toBe(200)
  return id
}
const company = (
  person: Person,
  name: string,
  over: object = {},
): { person: string; id: string; name: string; kind: string } => ({
  ...{ person: person.user.id, id: randomUUID(), name, kind: 'subcontractor' },
  ...over,
})
const listed = async (): Promise<readonly { id: string; name: string }[]> =>
  (await dataOf(place.page.projectPeople(place.projectId))).parties

it('opens it for the upload, closes it with the undoing and opens the same one again', async () => {
  const run = await upload(manager)
  const asked = company(manager, 'Örnek Firma')
  const { id } = asked
  expect(await ask(manager, `${run}/parties`, asked)).toMatchObject({ status: 201, data: { id } })
  expect(await ask(manager, `${run}/parties`, asked)).toMatchObject({ status: 200, data: { id } })
  expect(await listed()).toContainEqual({ id, name: 'Örnek Firma', kind: 'subcontractor' })
  // no name is written to the log
  expect(log.text()).toContain(id)
  expect(log.text()).not.toContain('Örnek Firma')

  const undo = { person: manager.user.id, part: 0 }
  const undone = undoSchema.parse((await ask(manager, `${run}/undo`, undo)).data)
  expect(undone).toMatchObject({ partiesLeft: 0, run: { status: 'undone' } })
  expect((await listed()).map((party) => party.id)).not.toContain(id)
  expect(await ask(manager, `${run}/parties`, asked)).toMatchObject({
    ...{ status: 409, error: { code: 'not_resumable' } },
  })

  // by the page of the companies: its own answer names the one that was closed
  const again = await place.page.addParty(place.projectId, {
    ...{ id: randomUUID(), name: 'Örnek Firma', kind: 'client' },
  })
  expect(again).toEqual({ ok: true, data: { id, name: 'Örnek Firma', kind: 'client' } })
})

it('opens a closed one again for the next upload, under its own id', async () => {
  const first = await upload(manager)
  const asked = company(manager, 'Yeniden')
  await ask(manager, `${first}/parties`, asked)
  await ask(manager, `${first}/undo`, { person: manager.user.id, part: 0 })
  const second = await upload(manager)
  expect(await ask(manager, `${second}/parties`, company(manager, 'Yeniden'))).toEqual({
    ...{ status: 200, data: { id: asked.id }, error: null },
  })
})

it('is refused without the right to manage companies, and for the upload of somebody else', async () => {
  const [theirs, own] = [await upload(quality), await upload(manager)]
  const before = await listed()
  for (const [person, run, status, code] of [
    [quality, theirs, 403, 'forbidden'],
    [manager, theirs, 404, 'not_found'],
    [manager, randomUUID(), 404, 'not_found'],
  ] as const)
    expect(await ask(person, `${run}/parties`, company(person, 'Reddedilen'))).toMatchObject({
      ...{ status, error: { code } },
    })
  const other = company(manager, 'Reddedilen', { person: quality.user.id })
  expect(await ask(manager, `${own}/parties`, other)).toMatchObject({
    ...{ status: 409, error: { code: 'person_changed' } },
  })
  for (const over of [{ kind: 'nobody' }, { name: '' }, { id: 'x' }, { person: 1 }])
    expect(
      await ask(manager, `${own}/parties`, company(manager, 'Reddedilen', over)),
    ).toMatchObject({ status: 400, error: { code: 'validation_failed' } })
  const taken = company(manager, before[0]?.name ?? '')
  expect(await ask(manager, `${own}/parties`, taken)).toMatchObject({
    ...{ status: 409, error: { code: 'party_name_taken' } },
  })
  expect(await listed()).toEqual(before)
})

it('stays open and is counted when who undoes the upload may not manage companies', async () => {
  const run = await upload(manager)
  const asked = company(manager, 'Açık kalan')
  await ask(manager, `${run}/parties`, asked)
  const iso = randomUUID()
  await dataOf(
    manager.page.createRecord(place.projectId, 'isometric', {
      ...{ requestId: randomUUID(), person: manager.user.id, id: iso },
      values: { iso_no: 'ISO-90001', revision: '0' },
    }),
  )
  const values = { company: asked.id, iso: { id: iso }, weld_no: 'W1', weld_type: 'bw' }
  const rows = [{ op: 'create', id: randomUUID(), type: 'weld', row: 1, values }]
  const part = { person: manager.user.id, planned: 1, rows, last: true }
  expect(await ask(manager, `${run}/chunks/1`, part)).toMatchObject({ data: { refused: [] } })
  const sent = await ask(quality, `${run}/undo`, { person: quality.user.id, part: 1 })
  expect(sent).toMatchObject({ status: 200, data: { reverted: 1, partiesLeft: 1 } })
  expect((await listed()).map(({ id }) => id)).toContain(asked.id)
})
