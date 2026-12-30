// The sample weld log (scripts/demo-records.ts) on a real database and the repository's packages: every
// record of it is written by the server's own writer, and it is written into an empty project only.
import { randomUUID } from 'node:crypto'
import { withClient } from '@qualitek/db/testing'
import type { Hono } from 'hono'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { fillWithDemo, opened, type Filled } from '../../../../scripts/demo/fill.ts'
import { DemoRefused } from '../../../../scripts/demo/options.ts'
import { readSample, sampleRecords } from '../demo/sample.ts'
import { loadCatalog } from '../packages/catalog.ts'
import { packagesDeps } from '../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import { call } from '../test-support/fakes.ts'
import { installed, ownedProject, type OwnedProject } from '../test-support/installs.ts'
import { personOf, query } from '../test-support/people-db.ts'

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
let app: Hono
let own: OwnedProject
beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: packagesDeps(loadCatalog()) }).app
  own = await ownedProject(app)
  await installed(app, own, ['core', 'welding', 'piping'])
})
afterAll(async () => {
  await h?.close()
})

const sample = readSample(loadCatalog())
if (sample === null) throw new Error('no sample')
/** What the reader gives for the project as it is there, with these parties. */
async function readFor(
  projectId: string,
  parties: ReadonlyMap<string, string>,
): Promise<ReturnType<typeof sampleRecords>> {
  const [opened] = await query<{ at: Date; zone: string }>(
    harness().db,
    'select created_at as at, timezone as zone from project where id = $1',
    [projectId],
  )
  if (opened === undefined || sample === null) throw new Error('no project')
  const project = { id: projectId, openedAt: opened.at, timeZone: opened.zone, parties }
  return sampleRecords(sample, project)
}
const fill = (code: string, confirmed = true): Promise<Filled> =>
  withClient(harness().db.owner, (owner) =>
    fillWithDemo(owner, harness().kysely, { code, confirmed }, sample),
  )
const recordsOf = (projectId: string): Promise<readonly object[]> =>
  query(harness().db, 'select id from record where project_id = $1', [projectId])

it('without a yes it says which project of which company account that is, and writes nothing', async () => {
  const [names] = await query<{ project: string; account: string }>(
    harness().db,
    'select p.name as project, a.name as account from project p join account a on a.id = p.account_id where p.id = $1',
    [own.projectId],
  )
  // the script writes companies and a session of the person before the first record
  const rows = (): Promise<readonly object[]> =>
    query(
      harness().db,
      `select (select count(*) from party where project_id = $1)::int as parties,
              (select count(*) from app_session)::int as sessions,
              (select count(*) from operation where project_id = $1)::int as operations`,
      [own.projectId],
    )
  const untouched = await rows()
  const told = await fill(own.projectId, false).catch((error: unknown) => error)
  expect(told).toBeInstanceOf(DemoRefused)
  for (const word of [names?.project, names?.account, '--yes'])
    expect(String(told)).toContain(word ?? 'no such project')
  expect(await recordsOf(own.projectId)).toEqual([])
  expect(await rows()).toEqual(untouched)
})

it('only an id that is taken is told as a run that was cut off; any other failure stays itself', async () => {
  const other = new Error('something else')
  await expect(opened(Promise.reject(other))).rejects.toBe(other)
})

it('where a run was cut off the next one says so, and that the project cannot be filled', async () => {
  const half = await ownedProject(app)
  await installed(app, half, ['core', 'welding', 'piping'])
  const parties = new Map(sample.parties.map(({ name }) => [name, randomUUID()]))
  const [first] = await readFor(half.projectId, parties)
  const body = {
    ...{ requestId: randomUUID(), person: half.user.id, id: first?.id },
    values: { line_no: 'L-1' },
  }
  const path = `/api/projects/${half.projectId}/records/line/create`
  expect((await call(app, path, { body, cookie: half.user.cookie })).status).toBe(201)
  await expect(fill(half.projectId)).rejects.toThrow(/yarıda kalmış.*yeni bir proje/u)
  expect(await recordsOf(half.projectId)).toHaveLength(1)
})

it('three subcontractors, forty drawings and three thousand welds, all through the writer', async () => {
  const { written } = await fill(own.projectId)
  expect(written).toEqual({
    ...{ wps: 3, welder: 36, line: 12, isometric: 40, spool: 120, weld: 3000 },
  })
  const asked = <T extends object>(text: string): Promise<readonly T[]> =>
    query<T>(harness().db, text, [own.projectId])
  // the records are those the server's reader gives, their days counted from when the project was opened
  const parties = await asked<{ id: string; name: string }>(
    'select id, name from party where project_id = $1',
  )
  const read = await readFor(own.projectId, new Map(parties.map(({ id, name }) => [name, id])))
  const stored = await asked<{ id: string; day: string | null }>(
    `select id, data ->> 'weld_date' as day from record where project_id = $1`,
  )
  expect(new Map(stored.map(({ id, day }) => [id, day]))).toEqual(
    new Map(read.map(({ id, values }) => [id, values['weld_date'] ?? null])),
  )
  const [weld] = await asked<{ id: string }>(
    `select id from record where project_id = $1 and type = 'weld' and data ? 'weld_date'
        and data ->> 'location' = 'shop' order by key limit 1`,
  )
  const { page } = personOf(app, own.user)
  const shown = await page.record(own.projectId, 'weld', weld?.id ?? '')
  if (!shown.ok) throw new Error(shown.error.code)
  expect(shown.data.key).toMatch(/^PG-10\d\d-\d\d \/ SP0\d \/ W\d\d$/u)
  expect(shown.data.values).toMatchObject({ welders: { hasHidden: false }, wps: { items: [{}] } })
  // at every stage: some are not welded, a few were refused
  const stages = await asked(
    `select count(*) filter (where data ? 'weld_date')::int > 2000 as many_welded,
            count(*) filter (where not data ? 'weld_date')::int > 200 as some_open,
            count(*) filter (where data ->> 'vt_result' = 'rej')::int between 20 and 300 as few_rejected,
            count(distinct party_id)::int as companies
       from record where project_id = $1 and type = 'weld'`,
  )
  expect(stages).toEqual([{ many_welded: true, some_open: true, few_rejected: true, companies: 3 }])
  // nobody is left with the session of the person
  const open = await asked<{ n: number }>(
    `select count(*)::int as n from app_session s join project_member m on m.user_id = s.user_id
      where m.project_id = $1 and s.revoked_at is null`,
  )
  expect(open).toEqual([{ n: 1 }])
  await expect(fill(own.projectId)).rejects.toBeInstanceOf(DemoRefused)
})

it('no such project is told, and nothing happens', async () => {
  await expect(fill('YOK-1')).rejects.toThrow('YOK-1')
})
