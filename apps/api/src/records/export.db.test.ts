// A table taken out to Excel over HTTP, on a real database and the repository's own packages (decision
// 0035, E2, E3, E4, E7): who gets what, what a mark opens and to whom.
import { randomUUID } from 'node:crypto'
import type { ExportRow, ExportRows, OpenedMarks } from '@qualitek/engine'
import { withClient } from '@qualitek/db/testing'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadCatalog } from '../packages/catalog.ts'
import { packagesDeps } from '../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import { call, TEST_SECRET } from '../test-support/fakes.ts'
import { installed, ownedProject } from '../test-support/installs.ts'
import {
  newMember,
  newParty,
  personOf,
  type Person,
  type Place,
} from '../test-support/people-db.ts'
import { asOwner } from '../test-support/projects.ts'
import { whileWaiting } from '../test-support/waiting.ts'
import { exportMarks, fieldKey } from './export-marks.ts'

type Client = Parameters<Parameters<typeof withClient>[1]>[0]

let h: DbHarness
let app: Hono
let place: Place
let [sub, inspector, reader, both]: Person[] = []
let parties: Readonly<Record<'us' | 'them' | 'main', string>>
let [weld, rivals, wpsOurs, wpsTheirs] = ['', '', '', '']

const COLUMNS = ['weld_no', 'size_inch', 'wps', 'welders', 'created_by']

async function add(type: string, key: string, party: string, data: object = {}): Promise<string> {
  const id = randomUUID()
  await asOwner(h.db, [
    [
      `insert into record (id, account_id, project_id, type, key, party_id, data,
                           definition_version_id, created_by, updated_by)
       select $1, p.account_id, p.id, $3, $4, $5, $6, p.current_definition_id, $7, $7
         from project p where p.id = $2`,
      [id, place.projectId, type, key, party, JSON.stringify(data), place.user.id],
    ],
  ])
  return id
}
const link = (from: string, field: string, to: string): Promise<unknown> =>
  asOwner(h.db, [
    [
      `insert into record_link (account_id, project_id, from_id, field, to_id, position, created_by)
       select account_id, project_id, id, $2, $3, 0, created_by from record where id = $1`,
      [from, field, to],
    ],
  ])
const ask = (
  who: Pick<Person, 'user'> | undefined,
  path: string,
  body: object,
): Promise<Response> =>
  call(app, `/api/projects/${place.projectId}/records/${path}`, {
    body,
    cookie: who?.user.cookie ?? '',
  })
async function data<T>(answer: Promise<Response>): Promise<T> {
  const response = await answer
  expect(response.status).toBe(200)
  return ((await response.json()) as { data: T }).data
}
interface Ids {
  readonly ids: readonly string[]
  readonly fileMark: string
  readonly stamp: string
}
const idsFor = (who: Person | undefined, body: object = {}): Promise<Ids> =>
  data(ask(who, 'weld/export', { columns: COLUMNS, ...body }))
const rowsFor = async (
  who: Person | undefined,
  ids: readonly string[],
  columns = COLUMNS,
): Promise<readonly ExportRow[]> =>
  (await data<ExportRows>(ask(who, 'weld/export/rows', { ids, columns }))).rows
const open = (
  who: Person | undefined,
  fileMark: string,
  marks: readonly string[],
): Promise<OpenedMarks> => data(ask(who, 'weld/export/open', { fileMark, marks }))

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: packagesDeps(loadCatalog()) }).app
  const own = await ownedProject(app)
  await installed(app, own, ['core', 'welding', 'piping'])
  place = { ...own, page: personOf(app, own.user).page }
  parties = {
    us: await newParty(place, 'subcontractor'),
    them: await newParty(place, 'subcontractor'),
    main: await newParty(place, 'main_contractor'),
  }
  const member = (roleKeys: string[], partyId: string): Promise<Person> =>
    newMember(app, h.db, place, { roleKeys, partyId })
  sub = await member(['subcon_quality'], parties.us)
  inspector = await member(['qc_engineer'], parties.main)
  reader = await member(['read_only'], parties.main)
  both = await member(['subcon_quality', 'read_only'], parties.us)
  wpsOurs = await add('wps', `WPS-1|${parties.us}`, parties.us)
  wpsTheirs = await add('wps', `WPS-RAKİP|${parties.them}`, parties.them)
  const welder = await add('welder', 'K-RAKİP', parties.them)
  weld = await add('weld', 'ISO-1|SP01|W01', parties.us, {
    weld_no: 'W01',
    size_inch: 6,
    company: parties.us,
  })
  rivals = await add('weld', 'ISO-1|SP01|W02', parties.them, {
    weld_no: 'W02',
    company: parties.them,
  })
  await link(weld, 'wps', wpsOurs)
  await link(rivals, 'wps', wpsTheirs)
  await link(weld, 'welders', welder)
})
afterAll(async () => {
  await h.close()
})

describe('who exports', () => {
  it('reading is not enough: 403, and the table offers no file', async () => {
    expect((await ask(reader, 'weld/export', {})).status).toBe(403)
    expect((await ask(reader, 'weld/export/rows', { ids: [weld], columns: [] })).status).toBe(403)
    const offered = async (who: Person | undefined): Promise<unknown> => {
      const answer = await call(app, `/api/projects/${place.projectId}/views/weld_log_grid`, {
        cookie: who?.user.cookie ?? '',
      })
      return ((await answer.json()) as { data: { exports: unknown } }).data.exports
    }
    expect(await offered(reader)).toBeNull()
    expect(await offered(sub)).toMatchObject({
      columns: expect.arrayContaining(['weld_no']) as unknown,
    })
  })

  it('what one role reads and another exports are not put together', async () => {
    const read = await data<{ rows: readonly unknown[] }>(ask(both, 'weld/query', { columns: [] }))
    expect(read.rows).toHaveLength(2)
    expect((await idsFor(both)).ids).toEqual([weld])
    const [row, ...rest] = await rowsFor(both, [rivals, weld])
    expect(rest).toEqual([])
    const [own] = await rowsFor(sub, [weld])
    // a linked record the other role reads is named, and nothing more is said of it (decision 0014 §9)
    const plain = ({ id, key, values, closed }: Partial<ExportRow> = {}): object => ({
      ...{ id, key, closed },
      values: { ...values, welders: null },
    })
    expect(plain(row)).toEqual(plain(own))
    const named = { id: expect.any(String) as unknown, key: 'K-RAKİP', label: 'K-RAKİP' }
    expect(row?.values['welders']).toMatchObject({ items: [named] })
  })

  it('a field that is not exported is an unknown one, as a column, a filter and an order', async () => {
    const no = { field: 'made_up_field' }
    for (const body of [
      { columns: ['made_up_field'] },
      { filter: { ...no, is: 1 } },
      { sort: [no] },
    ])
      expect((await ask(sub, 'weld/export', body)).status).toBe(400)
  })
})

describe('what is taken out', () => {
  it('has neither version nor rights, and the last change of the moment the values are from', async () => {
    const [row] = await rowsFor(inspector, [weld])
    expect(Object.keys(row ?? {}).toSorted()).toEqual([
      'cellKey',
      'closed',
      'id',
      'key',
      'mark',
      'values',
    ])
    const opened = exportMarks(TEST_SECRET).open(
      { projectId: place.projectId, type: 'weld' },
      row?.mark ?? '',
    )
    expect(opened).toEqual({ id: weld, seq: 0n, cellKey: row?.cellKey })
  })

  it('the change somebody makes between the values and its number is not in the mark', async () => {
    const id = await add('weld', 'ISO-3|SP01|W01', parties.us, { size_inch: 1 })
    const at = { projectId: place.projectId, type: 'weld' }
    const change = async (client: Client, size: number): Promise<bigint> => {
      await client.query(
        `update record set data = data || jsonb_build_object('size_inch', $2::int) where id = $1`,
        [id, size],
      )
      const { rows } = await client.query<{ seq: string }>(
        `with o as (
           insert into operation (id, account_id, project_id, kind, actor_id, created_by,
                                  definition_version_id)
           select $2, account_id, project_id, 'edit', created_by, created_by, definition_version_id
             from record where id = $1 returning *)
         insert into record_change (account_id, project_id, created_by, operation_id, record_id,
                                    record_type, path, new_value)
         select account_id, project_id, created_by, id, $1, 'weld', 'size_inch', to_jsonb($3::int)
           from o returning seq::text`,
        [id, randomUUID(), size],
      )
      return BigInt(rows[0]?.seq ?? -1)
    }
    const said = (row: ExportRow | undefined): unknown => [
      row?.values['size_inch'],
      exportMarks(TEST_SECRET).open(at, row?.mark ?? '')?.seq,
    ]
    const first = await withClient(h.db.owner, (client) => change(client, 2))
    let second = -1n
    // the file has read the record and waits for the changes; then the record is changed once more
    const [meanwhile] = await whileWaiting(
      h.db,
      place.projectId,
      () => [rowsFor(inspector, [id], ['size_inch'])],
      async (client) => {
        second = await change(client, 3)
      },
      (client) => client.query('lock table record_change in access exclusive mode'),
    )
    expect(said(meanwhile?.[0])).toEqual([2, first])
    const [after] = await rowsFor(inspector, [id], ['size_inch'])
    expect(said(after)).toEqual([3, second])
    // the tests after this one count the records
    await asOwner(h.db, [
      ['update record set deleted_at = now(), deleted_by = created_by where id = $1', [id]],
    ])
  })

  it('no row comes twice or is missed when records are opened and deleted meanwhile', async () => {
    const made = [
      await add('weld', 'ISO-2|SP01|W01', parties.us),
      await add('weld', 'ISO-2|SP01|W03', parties.us),
    ]
    const { ids } = await idsFor(inspector)
    expect(ids).toEqual([weld, rivals, ...made])
    await add('weld', 'ISO-0|SP01|W01', parties.us)
    await asOwner(h.db, [
      ['update record set deleted_at = now(), deleted_by = created_by where id = $1', [made[0]]],
    ])
    const rows = await rowsFor(inspector, ids)
    expect(rows.map(({ id }) => id)).toEqual([weld, rivals, made[1]])
  })

  it('two files have other marks and other keys', async () => {
    const [[a], [b]] = [await rowsFor(sub, [weld]), await rowsFor(sub, [weld])]
    expect(a?.mark).not.toBe(b?.mark)
    expect(a?.cellKey).not.toBe(b?.cellKey)
  })
})

describe('a file that comes back', () => {
  it('opens to a subcontractor what they see of a file of the main contractor, and no more', async () => {
    const { fileMark } = await idsFor(inspector)
    const [row] = await rowsFor(inspector, [weld])
    const mine = (path: string): string => fieldKey(row?.cellKey ?? '', path)
    const { paths, rows } = await open(sub, fileMark, [row?.mark ?? ''])
    expect(paths).toEqual(COLUMNS)
    // the welder is of another company, and who opened the record is too: neither can be tried out
    expect(rows).toEqual([[mine('weld_no'), mine('size_inch'), mine('wps'), null, null]])
    const all = await open(inspector, fileMark, [row?.mark ?? ''])
    expect(all.rows).toEqual([COLUMNS.map(mine)])
  })

  it('answers alike for a record not seen, deleted or never there, another type and a broken mark', async () => {
    const { fileMark } = await idsFor(inspector)
    const gone = await add('weld', 'ISO-9|SP01|W01', parties.us)
    const [theirs, deleted] = await rowsFor(inspector, [rivals, gone])
    await asOwner(h.db, [
      ['update record set deleted_at = now(), deleted_by = created_by where id = $1', [gone]],
    ])
    const marks = exportMarks(TEST_SECRET)
    const at = { projectId: place.projectId, type: 'weld' }
    const unknown = [
      theirs?.mark ?? '',
      deleted?.mark ?? '',
      marks.seal(at, { id: randomUUID(), seq: 1n }).mark,
      marks.seal({ ...at, type: 'wps' }, { id: weld, seq: 1n }).mark,
      marks.seal({ ...at, projectId: randomUUID() }, { id: weld, seq: 1n }).mark,
      'x',
    ]
    const said: string[] = []
    // one after the other: a person has three reads at once
    for (const mark of unknown)
      said.push(await (await ask(sub, 'weld/export/open', { fileMark, marks: [mark] })).text())
    expect(new Set(said).size).toBe(1)
    expect(said[0]).toContain('"rows":[null]')
  })

  it('is opened by nobody who may not upload', async () => {
    expect((await ask(reader, 'weld/export/open', { fileMark: '', marks: [''] })).status).toBe(403)
  })
})
