// GET /records/:type/texts over HTTP on a real database and the repository's own packages (decision 0034, contract §6):
// who may ask, and that `texts` is not taken for the id of a record. What is counted: records-text-groups.db.test.ts.
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { loadCatalog } from '../packages/catalog.ts'
import { packagesDeps } from '../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import { call } from '../test-support/fakes.ts'
import { failure, installed, ownedProject } from '../test-support/installs.ts'
import {
  newMember,
  newParty,
  personOf,
  type Person,
  type Place,
} from '../test-support/people-db.ts'
import { asOwner } from '../test-support/projects.ts'

let h: DbHarness | undefined
let app: Hono
let place: Place
let sub: Person
let us: string

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: packagesDeps(loadCatalog()) }).app
  const own = await ownedProject(app)
  await installed(app, own, ['core', 'welding', 'piping'])
  place = { ...own, page: personOf(app, own.user).page }
  us = await newParty(place, 'subcontractor')
  const them = await newParty(place, 'subcontractor')
  sub = await newMember(app, h.db, place, { roleKeys: ['subcon_quality'], partyId: us })
  for (const [n, party] of [us, us, them].entries())
    await asOwner(h.db, [
      [
        `insert into record (id, account_id, project_id, type, key, party_id, data,
                             definition_version_id, created_by, updated_by)
         select $1, account_id, id, 'weld', $3, $4, $5, current_definition_id, $6, $6
           from project where id = $2`,
        [
          ...[randomUUID(), place.projectId, `W${String(n)}`, party],
          ...[JSON.stringify({ $text: { wps: 'WPS-09' } }), place.user.id],
        ],
      ],
    ])
})
afterAll(async () => {
  await h?.close()
})

const ask = async ({ user }: Pick<Person, 'user'>, type: string): Promise<[number, unknown]> => {
  const path = `/api/projects/${place.projectId}/records/${type}/texts`
  const res = await call(app, path, { cookie: user.cookie })
  return [res.status, await res.json()]
}

it('gives a company the groups of its own records', async () => {
  const [status, body] = await ask(sub, 'weld')
  expect(status).toBe(200)
  const party = { id: us, name: expect.any(String) as string }
  expect((body as { data: unknown }).data).toEqual({
    groups: [{ path: 'wps', kind: 'undefined', text: 'WPS-09', party, count: 2 }],
    more: false,
    stamp: expect.any(String) as string,
  })
})

it('has no answer for a type nobody knows', async () => {
  expect(await ask(sub, 'gone')).toEqual([404, failure('not_found')])
  expect((await ask(sub, 'Weld!'))[0]).toBe(400)
})
