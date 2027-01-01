// The list of NDT rules over the repository's own packages (decision 0034 §3, 230; 8-7e): its numbers come from the file
// although the program gives them, and the program goes on behind them. What the file holds is made up.
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import { afterAll, beforeAll, expect, it } from 'vitest'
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
import { writer } from '../test-support/table-projects.ts'

let h: DbHarness | undefined
let app: Hono
let place: Place
let quality: Person

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: packagesDeps(loadCatalog()), logger: captureLogger().logger }).app
  const own = await ownedProject(app)
  await installed(app, own, ['core', 'welding', 'piping'])
  place = { ...own, page: personOf(app, own.user).page }
  const partyId = await newParty(place, 'main_contractor')
  quality = await newMember(app, h.db, place, { roleKeys: ['qc_engineer'], partyId })
})
afterAll(async () => {
  await h?.close()
})

async function ask<T>(path: string, body: object, method = 'POST'): Promise<T> {
  const address = `/api/projects/${place.projectId}/${path}`
  const res = await call(app, address, { method, cookie: quality.user.cookie, body })
  const answer = (await res.json()) as { data: T }
  expect(res.status, JSON.stringify(answer)).toBe(200)
  return answer.data
}
type Rule = Readonly<Record<string, string | number>>
interface Answer {
  readonly is: string
  readonly code?: string
  readonly cells?: readonly { readonly path: string }[]
}
const compared = async (file: readonly Rule[]): Promise<readonly Answer[]> => {
  const { rows } = await ask<{ rows: readonly Answer[] }>('records/ndt_rule/import/compare', {
    ...{ importId: 'ndt_rule_import', runId: null, standIn: {}, opens: [] },
    rows: file.map((cells, i) => ({
      ...{ row: i + 2, as: null },
      cells: Object.fromEntries(Object.entries(cells).map(([path, value]) => [path, { value }])),
    })),
  })
  return rows
}
async function uploaded(file: readonly Rule[]): Promise<{ run: string; refused: object[] }> {
  const [run, person] = [randomUUID(), quality.user.id]
  const rows = file.map((values, i) => ({
    ...{ op: 'create', type: 'ndt_rule', id: randomUUID(), row: i + 2, values },
  }))
  await ask(
    `imports/${run}`,
    {
      ...{ person, type: 'ndt_rule', importId: 'ndt_rule_import', mappingId: null },
      ...{ fileName: 'rules.xlsx', fileHash: 'e'.repeat(64), fileRows: rows.length },
    },
    'PUT',
  )
  const part = { person, planned: rows.length, rows, last: true }
  const { refused } = await ask<{ refused: object[] }>(`imports/${run}/chunks/1`, part)
  return { run, refused }
}
const numbers = async (): Promise<readonly string[]> =>
  (
    await query<{ key: string }>(
      (h as DbHarness).db,
      `select key from record where project_id = $1 and type = 'ndt_rule' and deleted_at is null
        order by key_match`,
      [place.projectId],
    )
  ).map(({ key }) => key)
const byHand = (): Promise<unknown> =>
  writer(app, place, quality).create('ndt_rule', { vt_rate: 100 })

it('is uploaded with its numbers, is the same a second time, and locks no rule out', async () => {
  const file = [
    { rule_no: 'NDT-007', vt_rate: 100 },
    { rule_no: 'ndt\u2011009', vt_rate: 50 },
    { rule_no: 'P-12', vt_rate: 20 },
  ]
  expect((await compared(file)).map(({ is }) => is)).toEqual(['new', 'new', 'new'])
  const { run, refused } = await uploaded(file)
  expect(refused).toEqual([])
  expect((await compared(file)).map(({ is }) => is)).toEqual(['same', 'same', 'same'])
  await byHand()
  await byHand()
  expect(await numbers()).toEqual(['NDT-007', 'ndt\u2011009', 'NDT-010', 'NDT-011', 'P-12'])

  // another rule under a number the program has given, and a row without any
  const other = [{ rule_no: 'NDT-010', vt_rate: 5 }, { vt_rate: 1 }]
  expect(await compared(other)).toMatchObject([
    { is: 'differs', cells: [{ path: 'vt_rate' }] },
    { is: 'refused', code: 'required' },
  ])
  expect((await uploaded(other)).refused).toMatchObject([
    { row: 2, code: 'key_taken' },
    { row: 3, fields: [{ path: 'rule_no', code: 'required' }] },
  ])

  const undone = await ask(`imports/${run}/undo`, { person: quality.user.id, part: 1 })
  expect(undone).toMatchObject({ skipped: [], run: { status: 'undone' } })
  await byHand()
  expect(await numbers()).toEqual(['NDT-010', 'NDT-011', 'NDT-012'])
})
