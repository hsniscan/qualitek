// The certificates of a list of welders on a real database (decision 0034 §6, 228, 231): what the page is told of the
// second import, and that the server takes it as the page will send it. All of it is made up.
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { TableView } from '../../../web/src/api/views-client.ts'
import { loadCatalog } from '../packages/catalog.ts'
import { packagesDeps } from '../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import { call, captureLogger } from '../test-support/fakes.ts'
import {
  dataOf,
  newMember,
  newParty,
  query,
  type Person,
  type Place,
} from '../test-support/people-db.ts'
import { readyPlace } from '../test-support/table-projects.ts'

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
let app: Hono
let place: Place
let engineer: Person
let shop = ''

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: packagesDeps(loadCatalog()), logger: captureLogger().logger }).app
  place = await readyPlace(app)
  shop = await newParty(place, 'subcontractor')
  const partyId = await newParty(place, 'main_contractor')
  engineer = await newMember(app, h.db, place, { roleKeys: ['welding_engineer'], partyId })
})
afterAll(async () => {
  await h?.close()
})

async function ask<T>(path: string, body: object, method = 'POST'): Promise<T> {
  const address = `/api/projects/${place.projectId}/${path}`
  const res = await call(app, address, { method, cookie: engineer.user.cookie, body })
  const answer = (await res.json()) as { data: T }
  expect(res.status, JSON.stringify(answer)).toBe(200)
  return answer.data
}
const tableOf = (view: string): Promise<TableView> =>
  dataOf(engineer.page.view(place.projectId, view))

interface Compared {
  readonly is: string
  readonly id?: string
  readonly links?: Readonly<Record<string, string>>
}
const value = (of: string): { value: string } => ({ value: of })
/** Of one certificate; `welder`: as the page has it, by the id the first import gave. */
const compared = async (cells: object, welder: string, number: string): Promise<Compared> => {
  const body = {
    ...{ importId: 'qualification_import', runId: null, standIn: {} },
    opens: [{ type: 'welder', id: welder, key: { welder_no: number } }],
    rows: [{ row: 2, as: null, cells: { ...cells, welder: value(welder) } }],
  }
  const { rows } = await ask<{ rows: readonly Compared[] }>(
    'records/qualification/import/compare',
    body,
  )
  return rows[0] ?? { is: 'none' }
}
async function sent(
  type: string,
  importId: string,
  id: string,
  values: object,
  texts: object = {},
): Promise<string> {
  const [run, person] = [randomUUID(), engineer.user.id]
  const file = { fileName: 'list.xlsx', fileHash: 'e'.repeat(64), fileRows: 1, mappingId: null }
  await ask(`imports/${run}`, { person, type, importId, ...file }, 'PUT')
  const rows = [{ op: 'create', type, id, row: 2, values, texts }]
  const part = { person, planned: 1, rows, last: true }
  expect(await ask(`imports/${run}/chunks/1`, part)).toMatchObject({ refused: [], kept: [] })
  return run
}
const undone = async (run: string): Promise<void> => {
  const body = { person: engineer.user.id, part: 1 }
  const answer = await ask(`imports/${run}/undo`, body)
  expect(answer).toMatchObject({ skipped: [], run: { status: 'undone' } })
}
const standing = (): Promise<readonly { readonly type: string }[]> =>
  query(
    harness().db,
    `select type from record
      where project_id = $1 and type in ('welder', 'qualification') and deleted_at is null
      order by type`,
    [place.projectId],
  )

describe('the certificates of a list of welders', () => {
  it('are told to the page with the table of the welders, not with their own', async () => {
    const { imports, lists } = await tableOf('welder_grid')
    const then = imports?.entries[0]?.then
    if (then === undefined || 'isClosed' in then) throw new Error('no second import')
    expect([then.type, then.entry.id, then.link.path]).toEqual([
      ...['qualification', 'qualification_import', 'welder'],
    ])
    expect(then.rights).toEqual({ canCreate: true, canUpdate: true })
    for (const { list } of then.columns) if (list !== undefined) expect(lists).toHaveProperty(list)
    expect((await tableOf('qualification_grid')).imports).toBeNull()
  })

  it('go in after their welder, without process and date, are listed as incomplete and come out', async () => {
    const [welder, certificate] = [randomUUID(), randomUUID()]
    const cells = { cert_no: value('CERT-801'), expiry_date: value('2029-05-01') }
    // nobody has written the welder yet: its id is the one the file will give it
    expect(await compared(cells, welder, 'K-801')).toMatchObject({ is: 'new', links: { welder } })
    const first = await sent('welder', 'welder_import', welder, {
      ...{ welder_no: 'K-801', company: shop },
    })
    const second = await sent('qualification', 'qualification_import', certificate, {
      ...{ cert_no: 'CERT-801', expiry_date: '2029-05-01', welder: { id: welder } },
    })
    expect(await compared(cells, welder, 'K-801')).toMatchObject({ is: 'same', id: certificate })

    const [missing] = (await tableOf('qualification_grid')).saved
    expect(missing?.label).toEqual({ tr: 'Eksik bilgi', en: 'Missing information' })
    const listed = await dataOf(
      engineer.page.records(place.projectId, 'qualification', {
        ...{ view: 'qualification_grid', saved: missing?.id ?? '', columns: ['cert_no'] },
      }),
    )
    expect(listed.rows.map(({ id }) => id)).toEqual([certificate])

    await undone(second)
    await undone(first)
    expect(await standing()).toEqual([])
  })

  it('keep a process that is no option as a text, which their own table lists', async () => {
    const view = await tableOf('qualification_grid')
    expect(view.texts).toBe(true)
    expect(view.columns.map(({ path }) => path)).toContain('processes')
    const [welder, certificate] = [randomUUID(), randomUUID()]
    const first = await sent('welder', 'welder_import', welder, {
      ...{ welder_no: 'K-802', company: shop },
    })
    const values = { cert_no: 'CERT-802', expiry_date: '2029-05-01', welder: { id: welder } }
    const second = await sent(
      ...(['qualification', 'qualification_import', certificate, values] as const),
      { processes: 'NO-SUCH' },
    )
    const path = `/api/projects/${place.projectId}/records/qualification/texts`
    const left = (await (await call(app, path, { cookie: engineer.user.cookie })).json()) as object
    expect(left).toMatchObject({
      data: { groups: [{ path: 'processes', text: 'NO-SUCH', count: 1 }], more: false },
    })
    const marked = await dataOf(
      engineer.page.records(place.projectId, 'qualification', {
        ...{ view: 'qualification_grid', filter: { has_text: true }, columns: ['cert_no'] },
      }),
    )
    expect(marked.rows.map(({ id }) => id)).toEqual([certificate])
    await undone(second)
    await undone(first)
  })
})
