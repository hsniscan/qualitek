// The sample weld log (scripts/demo-records.ts) on a real database and the repository's packages: every
// record of it is written by the server's own writer, and it is written into an empty project only.
import { withClient } from '@qualitek/db/testing'
import type { Hono } from 'hono'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { DemoRefused, fillWithDemo, type Filled } from '../../../../scripts/demo/fill.ts'
import { loadCatalog } from '../packages/catalog.ts'
import { packagesDeps } from '../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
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

const fill = (code: string): Promise<Filled> =>
  withClient(harness().db.owner, (owner) =>
    fillWithDemo(owner, harness().kysely, code, new Date('2026-12-23T09:00:00Z')),
  )

it('three subcontractors, forty drawings and three thousand welds, all through the writer', async () => {
  const { written } = await fill(own.projectId)
  expect(written).toEqual({
    ...{ wps: 3, welder: 36, line: 12, isometric: 40, spool: 120, weld: 3000 },
  })
  const asked = <T extends object>(text: string): Promise<readonly T[]> =>
    query<T>(harness().db, text, [own.projectId])
  const [weld] = await asked<{ id: string }>(
    `select id from record where project_id = $1 and type = 'weld' and data ? 'weld_date'
        and data ->> 'location' = 'shop' order by key limit 1`,
  )
  const { page } = personOf(app, own.user)
  const read = await page.record(own.projectId, 'weld', weld?.id ?? '')
  if (!read.ok) throw new Error(read.error.code)
  expect(read.data.key).toMatch(/^PG-10\d\d-\d\d \/ SP0\d \/ W\d\d$/u)
  expect(read.data.values).toMatchObject({ welders: { hasHidden: false }, wps: { items: [{}] } })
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
