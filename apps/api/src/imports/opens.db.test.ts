// What a list of welds names and is not there, over the real definition (decision 0034 §4; X25): asked, opened, undone.
import { randomUUID } from 'node:crypto'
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

let h: DbHarness | undefined
let app: Hono
let place: Place
let staff: Person
let reader: Person
let company: string
beforeAll(async () => {
  h = await createDbHarness()
  const packages = definitionPackages(readRealDefinition())
  app = h.app({ packages, logger: captureLogger().logger }).app
  const own = await ownedProject(app)
  await installed(app, own, ['base'])
  place = { ...own, page: personOf(app, own.user).page }
  company = await newParty(place, 'subcontractor')
  staff = await newMember(app, h.db, place, {
    ...{ roleKeys: ['project_manager'], partyId: await newParty(place, 'main_contractor') },
  })
  reader = await newMember(app, h.db, place, { roleKeys: ['read_only'], partyId: company })
})
afterAll(async () => {
  await h?.close()
})

const ask = async (
  who: Person,
  path: string,
  body: object,
  method = 'POST',
): Promise<[number, Record<string, unknown>]> => {
  const address = `/api/projects/${place.projectId}${path}`
  const res = await call(app, address, { method, cookie: who.user.cookie, body })
  const answer = (await res.json()) as { data?: Record<string, unknown> }
  return [res.status, answer.data ?? {}]
}
const OPENS = '/records/weld/import/opens'
const ASKED = { importId: 'weld_log_import', opens: [] as object[] }
const [line, iso, spool, welder, weld] = Array.from({ length: 5 }, () => randomUUID())

it('opens the line, the isometric, the spool and the welder with the weld, and takes all back', async () => {
  const [welderNo, own] = [{ welder_no: 'K-014' }, { company }]
  const keys = [
    { type: 'line', id: line, key: { line_no: 'L-90001' }, values: {} },
    { type: 'isometric', id: iso, key: { iso_no: 'ISO-90001' }, values: { line } },
    { type: 'spool', id: spool, key: { iso, spool_no: 'SP-01' }, values: {} },
    { type: 'welder', id: welder, key: welderNo, values: own },
  ]
  const [status, said] = await ask(staff, OPENS, { ...ASKED, opens: keys })
  expect(status).toBe(200)
  expect(said).toMatchObject({
    types: ['line', 'isometric', 'spool', 'welder'].map((type) => ({ type, canOpen: true })),
  })
  // the file does not say the revision, and the person is asked for it
  const opens = said['opens'] as { required: string[]; code: unknown }[]
  expect(opens[1]?.required).toContain('revision')
  expect(opens.map(({ code }) => code)).toEqual([null, null, null, null])

  const run = randomUUID()
  const person = staff.user.id
  const open = {
    ...{ person, type: 'weld', importId: 'weld_log_import', mappingId: null },
    ...{ fileName: 'list.xlsx', fileHash: 'a'.repeat(64), fileRows: 1 },
  }
  expect((await ask(staff, `/imports/${run}`, open, 'PUT'))[0]).toBe(200)
  const row = (type: string, id: string | undefined, values: object, n: number): object => ({
    ...{ op: 'create', type, id, row: n, values },
  })
  const missing = Object.fromEntries((opens[1]?.required ?? []).map((path) => [path, '0']))
  const first = [
    row('line', line, { line_no: 'L-90001' }, 1),
    row('isometric', iso, { iso_no: 'ISO-90001', line: { id: line }, ...missing }, 1),
    row('spool', spool, { iso: { id: iso }, spool_no: 'SP-01' }, 1),
    row('welder', welder, { ...welderNo, ...own }, 1),
  ]
  const values = {
    ...{ company, weld_no: 'W01', weld_type: 'bw', line: { id: line }, iso: { id: iso } },
    ...{ spool: { id: spool }, welders: { set: [{ slot: 0, id: welder }] } },
  }
  const part = (rows: object[], last: boolean): object => ({ person, planned: 5, rows, last })
  const chunks = `/imports/${run}/chunks`
  expect((await ask(staff, `${chunks}/1`, part(first, false)))[1]).toMatchObject({ refused: [] })
  expect(
    (await ask(staff, `${chunks}/2`, part([row('weld', weld, values, 1)], true)))[1],
  ).toMatchObject({ refused: [], run: { status: 'done', opened: 5, planned: 5 } })
  for (const n of [2, 1])
    expect((await ask(staff, `/imports/${run}/undo`, { person, part: n }))[1]).toMatchObject({
      skipped: [],
    })
  const [, now] = await ask(staff, `/records/isometric/query`, {})
  expect(now['rows']).toEqual([])
})

it('is refused as a comparison is', async () => {
  expect((await ask(reader, OPENS, ASKED))[0]).toBe(403)
  expect((await ask(staff, OPENS.replace('weld', 'nothing'), ASKED))[0]).toBe(404)
  const wps = { type: 'wps', id: randomUUID(), key: {}, values: {} }
  for (const body of [
    { ...ASKED, opens: [wps] },
    { ...ASKED, opens: [{ ...wps, type: 'nothing' }] },
    { ...ASKED, opens: [{ ...wps, id: 'x' }] },
    { ...ASKED, importId: 'nothing' },
    { importId: 'weld_log_import' },
  ])
    expect((await ask(staff, OPENS, body))[0]).toBe(400)
})
