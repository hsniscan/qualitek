// POST /records/:type/import/compare over the real definition (decision 0034 §3): who may ask, and what is refused.
import type { JsonObject } from '@qualitek/definition'
import type { Hono } from 'hono'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { readRealDefinition } from '../../../../libs/engine/tests/support.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import { call, captureLogger } from '../test-support/fakes.ts'
import { installed, ownedProject } from '../test-support/installs.ts'
import {
  newMember,
  newParty,
  personOf,
  type Person,
  type Place,
} from '../test-support/people-db.ts'
import { definitionPackages } from '../test-support/role-projects.ts'

/** The quality engineer of a subcontractor, who here also loads a list of welds. */
function withLoader(definition: JsonObject): JsonObject {
  const roles = definition['roles'] as Record<string, JsonObject>
  const quality = roles['subcon_quality'] as JsonObject
  const rights = ['read', 'create', 'update', 'import']
  const records = { ...(quality['records'] as JsonObject), weld: rights }
  return { ...definition, roles: { ...roles, loader: { ...quality, records } } }
}

let h: DbHarness | undefined
let app: Hono
let place: Place
let loader: Person
let reader: Person
beforeAll(async () => {
  h = await createDbHarness()
  const packages = definitionPackages(withLoader(readRealDefinition()))
  app = h.app({ packages, logger: captureLogger().logger }).app
  const own = await ownedProject(app)
  await installed(app, own, ['base'])
  place = { ...own, page: personOf(app, own.user).page }
  const partyId = await newParty(place, 'subcontractor')
  loader = await newMember(app, h.db, place, { roleKeys: ['loader'], partyId })
  reader = await newMember(app, h.db, place, { roleKeys: ['read_only'], partyId })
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
