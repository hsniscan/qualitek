// One record over HTTP on a real database and the repository's own packages (decision 0019 §1, §7),
// read with the page's own client: short names, the places of a link, whose name is told to whom, and
// that nothing of what is closed is anywhere in the answer.
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import { createKysely, runInProjectScope } from '@qualitek/db/query'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type {
  MatchedRows,
  OptionsAsked,
  PageAsked,
  ReadRecord,
  RecordCell,
  RecordPage,
} from '../../../web/src/api/records-client.ts'
import { loadCatalog } from '../packages/catalog.ts'
import { packagesDeps } from '../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import { call, captureLogger } from '../test-support/fakes.ts'
import { failure, installed, ownedProject } from '../test-support/installs.ts'
import {
  dataOf,
  newMember,
  newParty,
  personOf,
  query,
  type Person,
  type Place,
} from '../test-support/people-db.ts'
import { asOwner } from '../test-support/projects.ts'
import { pausingPool } from '../test-support/waiting.ts'

const invalidPart = (field: string): readonly [number, unknown] => [
  400,
  failure('validation_failed', { fields: [{ field, rule: 'invalid' }] }),
]

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
let app: Hono
let place: Place
let sub: Person
let rival: Person
let inspector: Person
let parties: Readonly<Record<'us' | 'them' | 'main', string>>

interface Made {
  readonly type: string
  readonly key: string
  readonly party?: string
  readonly by?: Person
  readonly data?: object
}

/** As the owner of the tables: the functions that write records come with 5-4a. */
async function add({ type, key, party, by, data = {} }: Made): Promise<string> {
  const id = randomUUID()
  const user = (by ?? place).user.id
  const openedFor = by === undefined ? null : by === rival ? parties.them : parties.us
  await asOwner(harness().db, [
    [
      `insert into record (id, account_id, project_id, type, key, party_id, created_party_id, data,
                           definition_version_id, created_by, updated_by)
       select $1, p.account_id, p.id, $3, $4, $5, $6, $7, p.current_definition_id, $8, $8
         from project p where p.id = $2`,
      [id, place.projectId, type, key, party ?? null, openedFor, JSON.stringify(data), user],
    ],
  ])
  return id
}
const link = (from: string, field: string, to: string, position = 0): Promise<unknown> =>
  asOwner(harness().db, [
    [
      `insert into record_link (account_id, project_id, from_id, field, to_id, position, created_by)
       select account_id, project_id, id, $2, $3, $4, created_by from record where id = $1`,
      [from, field, to, position],
    ],
  ])
const one = (who: Pick<Person, 'page'>, type: string, id: string): Promise<ReadRecord> =>
  dataOf(who.page.record(place.projectId, type, id))
const ask = ({ user }: Pick<Person, 'user'>, path: string): Promise<Response> =>
  call(app, `/api/projects/${place.projectId}/records/${path}`, { cookie: user.cookie })
const cell = (r: ReadRecord, field: string): RecordCell => r.values[field] as RecordCell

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
  const member = (role: string, partyId: string): Promise<Person> =>
    newMember(app, harness().db, place, { roleKeys: [role], partyId })
  sub = await member('subcon_quality', parties.us)
  rival = await member('subcon_quality', parties.them)
  inspector = await member('qc_inspector', parties.main)
})
afterAll(async () => {
  await h?.close()
})

const nameOf = async ({ user }: Person): Promise<string> => {
  const [row] = await query<{ display_name: string }>(
    harness().db,
    'select display_name from app_user where id = $1',
    [user.id],
  )
  return row?.display_name ?? ''
}

describe('one weld', () => {
  /** A weld of ours with a welder of ours in the second place and one of the rival in the third. */
  const made = async (): Promise<Readonly<Record<'weld' | 'ours' | 'theirs', string>>> => {
    const tag = randomUUID().slice(0, 8)
    const [us, them] = [parties.us, parties.them]
    const iso = await add({ type: 'isometric', key: `ISO-${tag}`, party: us })
    const spool = await add({ type: 'spool', key: `ISO-${tag}|SP01`, party: us })
    const ours = await add({ type: 'welder', key: `K-${tag}`, party: us, data: { name: 'Ada' } })
    const theirs = await add({ type: 'welder', key: `RAKİP-${tag}`, party: them })
    const weld = await add({
      ...{ type: 'weld', key: `ISO-${tag}|SP01|W01`, party: us, by: rival },
      data: { weld_no: 'W01', size_inch: 6, company: us, sides: { side_1: { heat_no: 'H1' } } },
    })
    await link(weld, 'iso', iso)
    await link(weld, 'spool', spool)
    await link(spool, 'iso', iso)
    await link(weld, 'welders', ours, 1)
    await link(weld, 'welders', theirs, 2)
    return { weld, ours, theirs }
  }

  it('can be written in the cells the table says are typed into, and in no other', async () => {
    const { weld } = await made()
    for (const who of [sub, inspector, place]) {
      const { columns } = await dataOf(who.page.view(place.projectId, 'weld_log_grid'))
      const { can } = await one(who, 'weld', weld)
      const cells = columns.flatMap(({ write }) => write ?? [])
      const writable = new Set(can?.writable)
      expect(cells.length).toBeGreaterThan(30)
      expect(cells.filter(({ field }) => !writable.has(field))).toEqual([])
      // and what the row opens beside them is a column nobody types into, or none
      const fields = new Set(cells.map(({ field }) => field))
      const shut = columns.filter(({ path, write }) => write === undefined && writable.has(path))
      expect(shut.filter(({ path }) => !fields.has(path))).toEqual([])
    }
  })

  it('comes with its short names, its places and nobody of another company', async () => {
    const { weld, ours, theirs } = await made()
    const r = await one(sub, 'weld', weld)
    expect(r.key).toMatch(/^ISO-\w+ \/ SP01 \/ W01$/u)
    expect(r.previousKeys).toEqual([])
    expect(cell(r, 'spool').items).toMatchObject([{ label: 'SP01' }])
    expect(cell(r, 'iso').items[0]?.label).toMatch(/^ISO-/u)
    expect(cell(r, 'welders')).toMatchObject({
      ...{ items: [{ id: ours, slot: 1 }], hasHidden: true, hiddenSlots: [2] },
    })
    expect(r.values).toMatchObject({
      ...{ weld_no: 'W01', size_inch: 6, weld_date: null, inspection_state: null },
      ...{ company: { id: parties.us }, created_by: { other: true } },
      sides: { side_1: { heat_no: 'H1' }, side_2: { heat_no: null } },
    })
    const text = JSON.stringify(r)
    for (const word of [theirs, 'RAKİP-', rival.user.id, await nameOf(rival), '@'])
      expect(text).not.toContain(word)
    // whoever sees all of them is told of everybody
    const all = await one(inspector, 'weld', weld)
    expect(cell(all, 'welders')).toMatchObject({ hasHidden: false, hiddenSlots: [] })
    expect(all.values['created_by']).toEqual({ id: rival.user.id, name: await nameOf(rival) })
  })

  it('that is not seen, not there, of another type or of another project is the same answer', async () => {
    const { weld, theirs } = await made()
    const answer = async (who: Pick<Person, 'user'>, path: string): Promise<unknown> => {
      const res = await ask(who, path)
      return [res.status, await res.json()]
    }
    const none = [404, failure('not_found')]
    expect(await answer(rival, `weld/${weld}`)).toEqual(none)
    expect(await answer(sub, `welder/${theirs}`)).toEqual(none)
    expect(await answer(sub, `weld/${randomUUID()}`)).toEqual(none)
    expect(await answer(sub, `spool/${weld}`)).toEqual(none)
    expect(await answer(sub, `no_such_type/${weld}`)).toEqual(none)
    expect(await answer(sub, `constructor/${weld}`)).toEqual(none)
    const stranger = await ownedProject(app)
    expect(await answer(stranger, `weld/${weld}`)).toEqual(none)
    await asOwner(harness().db, [
      ['update record set deleted_at = now(), deleted_by = created_by where id = $1', [weld]],
    ])
    expect(await answer(sub, `weld/${weld}`)).toEqual(none)
  })
})

describe('a WPS whose owner was put right', () => {
  it('tells the subcontractor only that it was another company’s before', async () => {
    const [us, them] = await Promise.all(
      [parties.us, parties.them].map(async (id) => {
        const [row] = await query<{ key: string; name: string }>(
          harness().db,
          'select key, name from party where id = $1',
          [id],
        )
        return row ?? { key: '', name: '' }
      }),
    )
    const wps = await add({
      ...{ type: 'wps', key: `WPS-001|@${us?.key ?? ''}`, party: parties.us },
    })
    const operation = randomUUID()
    await asOwner(harness().db, [
      [
        `insert into operation (id, account_id, project_id, kind, actor_id, created_by, definition_version_id)
         select $1, account_id, project_id, 'edit', created_by, created_by, definition_version_id
           from record where id = $2`,
        [operation, wps],
      ],
      [
        `insert into record_key_history (account_id, project_id, record_id, old_key, operation_id, created_by)
         select account_id, project_id, id, $2, $3, created_by from record where id = $1`,
        [wps, `WPS-001|@${them?.key ?? ''}`, operation],
      ],
    ])
    const narrow = await one(sub, 'wps', wps)
    expect(narrow.key).toBe(`WPS-001 / ${us?.name ?? ''}`)
    expect(narrow.previousKeys).toEqual([['WPS-001', { other: true }]])
    expect(JSON.stringify(narrow)).not.toContain(them?.name)
    const wide = await one(inspector, 'wps', wps)
    expect(wide.previousKeys).toEqual([['WPS-001', them?.name]])
  })
})

describe('the weld log', () => {
  const list = (who: Pick<Person, 'page'>, asked: PageAsked): Promise<RecordPage> =>
    dataOf(who.page.records(place.projectId, 'weld', asked))
  const count = async (who: Pick<Person, 'page'>, asked: PageAsked): Promise<number> =>
    (await dataOf(who.page.recordCount(place.projectId, 'weld', asked))).count
  const refusal = async (
    who: Pick<Person, 'user'>,
    path: string,
    body: object,
  ): Promise<unknown> => {
    const res = await call(app, `/api/projects/${place.projectId}/records/${path}`, {
      ...{ cookie: who.user.cookie, body },
    })
    return [res.status, await res.json()]
  }

  /** Two welds of ours and one of the rival on two isometrics; one more of ours in the bin. */
  const made = async (): Promise<{ readonly tag: string; readonly gone: string }> => {
    const tag = randomUUID().slice(0, 8).toUpperCase()
    const isos = await Promise.all(
      ['1', '2'].map((n) =>
        add({
          type: 'isometric',
          key: `ISO-${tag}-${n}`,
          party: parties.us,
          data: { revision: n },
        }),
      ),
    )
    const weld = async (no: string, iso: number, party: string, size: number): Promise<string> => {
      const id = await add({
        ...{ type: 'weld', key: `ISO-${tag}-${String(iso + 1)}||${no}`, party },
        by: party === parties.us ? sub : rival,
        data: { weld_no: no, size_inch: size, company: party, weld_date: '2026-12-23' },
      })
      await link(id, 'iso', isos[iso] ?? '')
      return id
    }
    await weld('W02', 0, parties.us, 6)
    await weld('W01', 1, parties.us, 10)
    await weld('W03', 0, parties.them, 8)
    const gone = await weld('W04', 0, parties.us, 2)
    await asOwner(harness().db, [
      [
        'update record_link set deleted_at = now(), deleted_by = created_by where from_id = $1',
        [gone],
      ],
      ['update record set deleted_at = now(), deleted_by = created_by where id = $1', [gone]],
    ])
    return { tag, gone }
  }

  it('comes in its own order, with the columns of its links and nothing of another company', async () => {
    const { tag } = await made()
    const asked = {
      columns: ['iso', 'iso.revision', 'weld_no', 'size_inch', 'company', 'created_by'],
      sort: [{ field: 'iso' }, { field: 'weld_no' }],
      search: tag,
    }
    const { rows, hasMore } = await list(sub, asked)
    expect(hasMore).toBe(false)
    expect(rows).toMatchObject([
      {
        key: `ISO-${tag}-1 / W02`,
        values: {
          iso: { items: [{ label: `ISO-${tag}-1`, values: { revision: '1' } }] },
          ...{ weld_no: 'W02', size_inch: 6, company: { id: parties.us } },
          created_by: { id: sub.user.id },
        },
      },
      { key: `ISO-${tag}-2 / W01` },
    ])
    expect(await count(sub, { search: tag })).toBe(2)
    const all = await list(inspector, asked)
    expect(all.rows.map(({ values }) => values['weld_no'])).toEqual(['W02', 'W03', 'W01'])
    // by number, not by letter
    const bySize = {
      search: tag,
      sort: [{ field: 'size_inch', desc: true }],
      columns: ['size_inch'],
    }
    const sizes = (await list(inspector, bySize)).rows.map(({ values }) => values['size_inch'])
    expect(sizes).toEqual([10, 8, 6])
  })

  it('is filtered by what the person sees alone', async () => {
    const { tag } = await made()
    const theirs = { field: 'company', is: parties.them }
    const byRival = { field: 'created_by', is: rival.user.id }
    for (const filter of [theirs, byRival]) {
      expect((await list(sub, { search: tag, filter })).rows).toEqual([])
      expect(await count(sub, { search: tag, filter })).toBe(0)
      expect(await count(inspector, { search: tag, filter })).toBe(1)
    }
    const text = JSON.stringify(
      await list(sub, { search: tag, columns: ['created_by', 'updated_by'] }),
    )
    for (const word of [rival.user.id, 'W03']) expect(text).not.toContain(word)
  })

  it('gives the bin to whoever may delete, and says no to the others', async () => {
    const { tag, gone } = await made()
    // the owner of the account does everything
    const bin = await list(place, { search: tag, deleted: true, columns: ['iso', 'weld_no'] })
    expect(bin.rows).toMatchObject([{ id: gone, values: { weld_no: 'W04', iso: { items: [] } } }])
    expect(await count(place, { search: tag, deleted: true })).toBe(1)
    expect(await count(place, { search: tag })).toBe(3)
    for (const path of ['weld/query', 'weld/count'])
      expect(await refusal(inspector, path, { deleted: true })).toEqual([403, failure('forbidden')])
  })

  it.each([
    ['the owner', () => place],
    ['a subcontractor', () => sub],
  ])(
    'takes whatever a table of the menu says it may show, sort or filter: %s',
    async (_, whose) => {
      const { page } = whose()
      const { menu } = await dataOf(page.project(place.projectId))
      const tables = (menu?.modules ?? []).flatMap(({ views }) =>
        views.filter(({ type }) => type === 'grid'),
      )
      let asked = 0
      for (const { id } of tables) {
        const { recordType, columns, others = [] } = await dataOf(page.view(place.projectId, id))
        const all = [...columns, ...others]
        const take = (n: number, may: 'sort' | 'filter'): readonly string[][] => {
          const paths = all.filter((column) => column[may] === true).map(({ path }) => path)
          return paths.flatMap((_path, i) => (i % n === 0 ? [paths.slice(i, i + n)] : []))
        }
        const requests: readonly PageAsked[] = [
          { columns: all.map(({ path }) => path) },
          ...take(3, 'sort').map((paths) => ({ sort: paths.map((field) => ({ field })) })),
          ...take(10, 'filter').map((paths) => ({
            filter: { any: paths.map((field) => ({ field, is: null })) },
          })),
        ]
        for (const request of requests) {
          const answer = await page.records(place.projectId, recordType, request)
          expect(answer, `${id}: ${JSON.stringify(request)}`).toMatchObject({ ok: true })
          asked += 1
        }
      }
      expect(asked).toBeGreaterThan(20)
    },
  )

  it('refuses a question with a code, and one about nothing the person knows without its name', async () => {
    const ask = (body: object): Promise<unknown> => refusal(sub, 'weld/query', body)
    expect(await ask({ filter: { field: 'no_such_field', is: 1 } })).toEqual([
      ...[400, failure('unknown_field')],
    ])
    expect(await ask({ columns: ['no_such_field'] })).toEqual([400, failure('unknown_field')])
    expect(await ask({ sort: [{ field: 'created_by' }] })).toEqual([
      ...[400, failure('not_sortable', { path: 'created_by' })],
    ])
    expect(await ask({ filter: { field: 'updated_by', is: null } })).toEqual([
      ...[400, failure('not_filterable', { path: 'updated_by' })],
    ])
    expect(await ask({ filter: { field: 'size_inch', is: 'altı' } })).toEqual([
      ...[400, failure('invalid_filter', { path: 'size_inch' })],
    ])
    // the welds of a report are not numbered: a place would tell of those of the others before ours
    for (const field of ['welds[5]', 'welds[5].weld_no', 'welds[5].repair_of.weld_no'])
      for (const [rest, body] of [
        ...[['query', { filter: { field, is_not: null } }] as const],
        ...[['count', { filter: { field, is_not: null } }] as const],
        ...[['query', { sort: [{ field }] }] as const, ['query', { columns: [field] }] as const],
      ])
        expect(await refusal(sub, `ndt_report/${rest}`, body), field).toEqual([
          ...[400, failure('unknown_field')],
        ])
    const none = [404, failure('not_found')]
    expect(await refusal(sub, 'no_such_type/query', {})).toEqual(none)
    expect(await refusal(await ownedProject(app), 'weld/query', {})).toEqual(none)
  })

  it('refuses a text the database cannot hold, before it is asked', async () => {
    const invalid = failure('validation_failed', { fields: [{ field: 'search', rule: 'invalid' }] })
    for (const rest of ['weld/query', 'weld/count']) {
      const filter = { field: 'weld_no', is: 'a\u0000' }
      expect(await refusal(sub, rest, { filter })).toEqual([
        ...[400, failure('invalid_filter', { path: 'weld_no' })],
      ])
      expect(await refusal(sub, rest, { search: '\u0000' })).toEqual([400, invalid])
    }
    const path = 'a\u0000'
    for (const body of [{ columns: [path] }, { sort: [{ field: path }] }])
      expect(await refusal(sub, 'weld/query', body)).toEqual([400, failure('unknown_field')])
  })

  it('has the filter of its table, which nobody can leave out', async () => {
    const { tag } = await made()
    await add({
      ...{ type: 'weld', key: `ISO-${tag}-1||W09`, party: parties.us, by: sub },
      data: { weld_no: 'W09', company: parties.us, rt_category: 'penalty' },
    })
    const noes = async (view: string, more: object = {}): Promise<readonly unknown[]> => {
      const asked = { view, search: tag, columns: ['weld_no'], ...more }
      const { rows } = await list(sub, asked)
      expect(await count(sub, { view, search: tag, ...more })).toBe(rows.length)
      return rows.map(({ values }) => values['weld_no'])
    }
    expect((await noes('weld_log_grid')).toSorted()).toEqual(['W01', 'W02', 'W09'])
    expect(await noes('penalty_welds_grid')).toEqual(['W09'])
    const others = { filter: { field: 'weld_no', is: 'W01' } }
    expect(await noes('penalty_welds_grid', others)).toEqual([])
    // the steps do not run yet: no weld is at one, so the list of those not sent has them all
    expect((await noes('fitup_submit_grid')).toSorted()).toEqual(['W01', 'W02', 'W09'])
    expect(await noes('weld_submit_grid')).toEqual([])
  })

  it('has the ready filter that is asked for by its id, and one answer for all that are not there', async () => {
    const { tag } = await made()
    const view = 'weld_log_grid'
    const { saved } = await dataOf(sub.page.view(place.projectId, view))
    const [welded] = saved
    if (welded === undefined) throw new Error('the weld log has no ready filter')
    expect(saved.map(({ label }) => label['en'])).toEqual(['Welded', 'Welds without a rule'])
    await add({
      ...{ type: 'weld', key: `ISO-${tag}-1||W09`, party: parties.us, by: sub },
      data: { weld_no: 'W09', company: parties.us },
    })
    expect(await count(sub, { view, search: tag })).toBe(3)
    expect(await count(sub, { view, search: tag, saved: welded.id })).toBe(2)
    const { rows } = await list(sub, { view, search: tag, saved: welded.id, columns: ['weld_no'] })
    expect(rows.map(({ values }) => values['weld_no']).toSorted()).toEqual(['W01', 'W02'])
    // the third one of the definition waits for the results of tests, which nobody works out yet
    for (const path of ['weld/query', 'weld/count'])
      for (const body of [
        ...[{ view, saved: 'no_such_filter' }, { view, saved: '1' }, { saved: welded.id }],
        { view: 'penalty_welds_grid', saved: welded.id },
      ])
        expect(await refusal(sub, path, body)).toEqual([400, failure('unknown_filter')])
  })

  it('has no rows for a table of other records, of steps or of nobody', async () => {
    for (const view of ['spool_grid', 'rejected_inspections_grid', 'first_rt_grid_', 'toString'])
      for (const path of ['weld/query', 'weld/count'])
        expect([view, await refusal(inspector, path, { view })]).toEqual([
          ...[view, [404, failure('not_found')]],
        ])
  })

  it('comes compressed to whoever takes it so, and the number does not', async () => {
    const { tag } = await made()
    const send = (path: string, headers: Record<string, string>): Promise<Response> =>
      call(app, `/api/projects/${place.projectId}/records/weld/${path}`, {
        ...{ cookie: inspector.user.cookie, headers },
        body: { search: tag },
      })
    const gzip = { 'accept-encoding': 'gzip, deflate, br' }
    const packed = await send('query', gzip)
    expect(packed.headers.get('content-encoding')).toBe('gzip')
    expect(packed.headers.get('cache-control')).toBe('no-store')
    const body = packed.body?.pipeThrough(new DecompressionStream('gzip'))
    const plain = await send('query', {})
    expect(plain.headers.get('content-encoding')).toBeNull()
    expect(await new Response(body).json()).toEqual(await plain.json())
    expect((await send('count', gzip)).headers.get('content-encoding')).toBeNull()
  })

  it('says that a day cannot be told in a zone nobody knows', async () => {
    const zone = (name: string): Promise<unknown> =>
      asOwner(harness().db, [
        ['update project set timezone = $2 where id = $1', [place.projectId, name]],
      ])
    const filter = { field: 'created_at', gte: '2026-12-23' }
    expect(await count(inspector, { filter })).toBeGreaterThan(0)
    await zone('Nowhere/Town')
    try {
      expect(await refusal(sub, 'weld/count', { filter })).toEqual([
        409,
        failure('time_zone_unknown'),
      ])
      expect((await list(sub, {})).rows.length).toBeGreaterThan(0)
    } finally {
      await zone('Europe/Istanbul')
    }
  })
})

describe('what a filter can be set to', () => {
  const ask = async (
    { page }: Pick<Person, 'page'>,
    asked: OptionsAsked,
  ): Promise<readonly string[]> => {
    const { options } = await dataOf(page.options(place.projectId, 'weld', asked))
    return options.map(({ id }) => id)
  }

  it('are the records, the companies and the people the person sees', async () => {
    const tag = randomUUID().slice(0, 8).toUpperCase()
    const ours = await add({ type: 'isometric', key: `ISO-${tag}-1`, party: parties.us })
    const theirs = await add({ type: 'isometric', key: `ISO-${tag}-2`, party: parties.them })
    const mine = await add({ type: 'welder', key: `K-${tag}`, party: parties.us })
    const other = await add({ type: 'welder', key: `K-${tag}X`, party: parties.them })
    expect(await ask(inspector, { field: 'iso', search: tag })).toEqual([ours, theirs])
    expect(await ask(sub, { field: 'iso', search: tag })).toEqual([ours])
    expect(await ask(sub, { field: 'iso', ids: [ours, theirs, randomUUID()] })).toEqual([ours])
    expect(await ask(sub, { field: 'welders', ids: [mine, other] })).toEqual([mine])

    const companies = await ask(inspector, { field: 'company', search: '' })
    expect(companies.toSorted()).toEqual(Object.values(parties).toSorted())
    expect(await ask(sub, { field: 'company', search: '' })).toEqual([parties.us])
    expect(await ask(sub, { field: 'created_by', search: '' })).toEqual([sub.user.id])
    const people = await ask(inspector, { field: 'created_by', search: '' })
    expect(people).toEqual(expect.arrayContaining([sub.user.id, rival.user.id, inspector.user.id]))
  })

  it('for a cell are the spools of its isometric, to whoever writes welds', async () => {
    const tag = randomUUID().slice(0, 8).toUpperCase()
    const iso = await add({ type: 'isometric', key: `ISO-${tag}-1`, party: parties.us })
    const other = await add({ type: 'isometric', key: `ISO-${tag}-2`, party: parties.us })
    const [mine, theirs] = await Promise.all(
      [iso, other].map(async (to, i) => {
        const key = `ISO-${tag}-${String(i + 1)}|SP01`
        const id = await add({ type: 'spool', key, party: parties.us })
        await link(id, 'iso', to)
        return id
      }),
    )
    const asked = { field: 'spool', for: 'write', search: tag } as const
    expect(await ask(inspector, asked)).toEqual([mine, theirs])
    expect(await ask(inspector, { ...asked, with: { iso } })).toEqual([mine])
    expect(await ask(sub, { ...asked, with: { iso: other } })).toEqual([theirs])
  })

  it('for a cell say nothing of what stands on a drawing the person does not see', async () => {
    const tag = randomUUID().slice(0, 8).toUpperCase()
    const iso = await add({ type: 'isometric', key: `ISO-${tag}`, party: parties.them })
    const spool = await add({ type: 'spool', key: `ISO-${tag}|SP01`, party: parties.us })
    await link(spool, 'iso', iso)
    const asked = { field: 'spool', for: 'write', search: tag } as const
    // the spool is theirs to see, its drawing is not
    expect(await ask(sub, asked)).toEqual([spool])
    expect(await ask(sub, { field: 'iso', search: tag })).toEqual([])
    expect(await ask(sub, { ...asked, with: { iso } })).toEqual([])
    // the answer is the one for a drawing that is not there
    expect(await ask(sub, { ...asked, with: { iso: randomUUID() } })).toEqual([])
    expect(await ask(inspector, { ...asked, with: { iso } })).toEqual([spool])
  })

  it('for a cell are the welders with their name, company and state', async () => {
    const tag = randomUUID().slice(0, 8).toUpperCase()
    const data = { name: 'Ada Uydurma', company: parties.us, status: 'active' }
    const id = await add({ type: 'welder', key: `K-${tag}`, party: parties.us, data })
    const asked = { field: 'welders[0]', search: tag } as const
    const found = await dataOf(
      sub.page.options(place.projectId, 'weld', { ...asked, for: 'write' }),
    )
    expect(found.describe?.columns.map(({ path }) => path)).toEqual(['name', 'company', 'status'])
    const list = found.describe?.columns.find(({ path }) => path === 'status')?.list ?? ''
    expect(found.describe?.lists[list]?.map((one) => one.id)).toContain('active')
    expect(found.options).toEqual([
      {
        ...{ id, label: `K-${tag}` },
        values: {
          ...{ name: 'Ada Uydurma', status: 'active' },
          company: { id: parties.us, name: expect.any(String) as string },
        },
      },
    ])
    // a filter asks for the number alone
    const filter = await dataOf(sub.page.options(place.projectId, 'weld', asked))
    expect(filter).not.toHaveProperty('describe')
    expect(filter.options).toEqual([{ id, label: `K-${tag}` }])
  })

  it('for a cell are asked with twenty other links of the row, and no more', async () => {
    const rowOf = (n: number): Record<string, string> =>
      Object.fromEntries(Array.from({ length: n }, (_, i) => [`link_${String(i)}`, randomUUID()]))
    const asked = { field: 'spool', for: 'write', ids: [randomUUID()] } as const
    expect(await ask(inspector, { ...asked, with: rowOf(20) })).toEqual([])
    const res = await call(app, `/api/projects/${place.projectId}/records/weld/options`, {
      ...{ cookie: inspector.user.cookie, body: { ...asked, with: rowOf(21) } },
    })
    expect([res.status, await res.json()]).toEqual(invalidPart('with'))
  })

  it('come with the stamp of the rights they were asked with, and say nothing of the rest', async () => {
    const { stamp } = await dataOf(sub.page.view(place.projectId, 'weld_log_grid'))
    const found = await dataOf(
      sub.page.options(place.projectId, 'weld', { field: 'company', ids: [parties.them] }),
    )
    expect(found).toEqual({ options: [], hasMore: false, stamp })
  })

  it.each<[string, object, readonly [number, unknown]]>([
    ['a field nobody has', { field: 'nowhere' }, [400, failure('unknown_field')]],
    [
      'a choice: the definition of the table has its options',
      ...([{ field: 'area' }, [400, failure('not_filterable', { path: 'area' })]] as const),
    ],
    ['neither a filter nor a cell', { field: 'iso', for: 'reading' }, invalidPart('for')],
    ['a filter by the rest of a row', { field: 'iso', with: {} }, invalidPart('with')],
    [
      'a row that points to no record',
      { field: 'spool', for: 'write', with: { iso: 'ISO-1' } },
      invalidPart('with'),
    ],
    [
      'a cell the person does not write',
      ...([
        { field: 'company', for: 'write' },
        [403, failure('field_read_only', { path: 'company' })],
      ] as const),
    ],
    ['more than a page', { field: 'iso', limit: 51 }, invalidPart('limit')],
    ['an id that is none', { field: 'iso', ids: ['1'] }, invalidPart('ids')],
    ['nobody', { field: 'iso', ids: [] }, invalidPart('ids')],
    ['a name and ids', { field: 'iso', search: '1', ids: [randomUUID()] }, invalidPart('ids')],
  ])('refuses %s', async (_what, body, answer) => {
    const res = await call(app, `/api/projects/${place.projectId}/records/weld/options`, {
      ...{ cookie: sub.user.cookie, body: { for: 'filter', ...body } },
    })
    expect([res.status, await res.json()]).toEqual(answer)
  })
})

describe('what somebody types', () => {
  /** An isometric with a spool of ours, one with the same spool of the rival, and a WPS number both have. */
  const made = async (): Promise<Readonly<Record<string, string>>> => {
    const tag = randomUUID().slice(0, 8).toUpperCase()
    const [us, them] = [parties.us, parties.them]
    const [ours, theirs] = [`ISO-${tag}-1`, `ISO-${tag}-2`]
    const iso = await add({ type: 'isometric', key: ours, party: us })
    const otherIso = await add({ type: 'isometric', key: theirs, party: them })
    const spool = await add({ type: 'spool', key: `${ours}|SP01`, party: us })
    const otherSpool = await add({ type: 'spool', key: `${theirs}|SP01`, party: them })
    await link(spool, 'iso', iso)
    await link(otherSpool, 'iso', otherIso)
    const [usKey, themKey] = await Promise.all(
      [us, them].map(async (id) => {
        const [row] = await query<{ key: string }>(
          harness().db,
          'select key from party where id = $1',
          [id],
        )
        return row?.key ?? ''
      }),
    )
    const wps = await add({ type: 'wps', key: `WPS-${tag}|@${usKey ?? ''}`, party: us })
    await add({ type: 'wps', key: `WPS-${tag}|@${themKey ?? ''}`, party: them })
    return { tag, iso, otherIso, spool, otherSpool, wps }
  }

  it('into a cell is the record of that number, of those the person sees', async () => {
    const { tag = '', iso = '', otherIso = '', spool, otherSpool, wps } = await made()
    const ask = async (who: Person, field: string, texts: readonly object[]): Promise<unknown> => {
      const asked = { field, resolve: texts as readonly { text: string }[] }
      return (await dataOf(who.page.resolve(place.projectId, 'weld', asked))).resolved
    }
    const spools = [
      { text: 'sp01', with: { iso } },
      { text: 'SP01', with: { iso: otherIso } },
      { text: `iso-${tag}-2 / sp01` },
      { text: 'SP0', with: { iso } },
      { text: 'SP01' },
      { text: `ISO-${tag}-1/SP01`, with: { iso } },
      { text: `ISO-${tag}-1/SP01`, with: { iso: otherIso } },
    ]
    const missing = { missing: true }
    const [isOurs, isTheirs] = [
      { id: spool, label: `ISO-${tag}-1 / SP01` },
      { id: otherSpool, label: `ISO-${tag}-2 / SP01` },
    ]
    expect(await ask(sub, 'spool', spools)).toEqual([
      ...[isOurs, missing, missing, missing, missing, isOurs, missing],
    ])
    expect(await ask(inspector, 'spool', spools)).toEqual([
      ...[isOurs, isTheirs, isTheirs, missing, missing],
      ...[isOurs, { elsewhere: true }],
    ])
    const number = [{ text: `WPS-${tag}` }]
    expect(await ask(sub, 'wps', number)).toEqual([
      { id: wps, label: expect.stringContaining(`WPS-${tag} / `) as string },
    ])
    expect(await ask(inspector, 'wps', number)).toEqual([{ many: true }])
  })

  it('a thousand of them come in one request, with the stamp of the rights', async () => {
    const { tag = '', iso = '', spool } = await made()
    const { stamp } = await dataOf(sub.page.view(place.projectId, 'weld_log_grid'))
    const resolve = Array.from({ length: 1000 }, () => ({ text: 'SP01', with: { iso } }))
    const found = await dataOf(
      sub.page.resolve(place.projectId, 'weld', { field: 'spool', resolve }),
    )
    const label = `ISO-${tag}-1 / SP01`
    expect(found).toEqual({ resolved: resolve.map(() => ({ id: spool, label })), stamp })
  })

  it('into the search is found in the numbers of every type the person reads', async () => {
    const { tag = '', iso, spool, wps } = await made()
    const { rows, hasMore, stamp } = await dataOf(
      sub.page.searchNumbers(place.projectId, { text: tag }),
    )
    expect(rows.map(({ type, id }) => [type, id])).toEqual([
      ...[
        ['isometric', iso],
        ['spool', spool],
        ['wps', wps],
      ],
    ])
    expect(rows[1]?.key).toBe(`ISO-${tag}-1 / SP01`)
    expect(hasMore).toBe(false)
    expect(stamp).toBe((await dataOf(sub.page.view(place.projectId, 'weld_log_grid'))).stamp)
    const wide = await dataOf(
      inspector.page.searchNumbers(place.projectId, { text: tag, limit: 5 }),
    )
    expect([wide.rows.length, wide.hasMore]).toEqual([5, true])
  })

  const TOO_MANY = Array.from({ length: 1001 }, () => ({ text: '1' }))
  it.each<[string, string, object, readonly [number, unknown]]>([
    ['no text', 'options', { field: 'iso', for: 'write', resolve: [] }, invalidPart('resolve')],
    ['1001', 'options', { field: 'iso', for: 'write', resolve: TOO_MANY }, invalidPart('resolve')],
    [
      'a filter',
      ...(['options', { field: 'iso', for: 'filter', resolve: [{ text: '1' }] }] as const),
      invalidPart('for'),
    ],
    [
      'a list beside it',
      ...(['options', { field: 'iso', for: 'write', resolve: [{ text: '1' }], limit: 5 }] as const),
      invalidPart('body'),
    ],
    [
      'a text the database cannot hold',
      ...(['options', { field: 'iso', for: 'write', resolve: [{ text: '\0' }] }] as const),
      invalidPart('resolve'),
    ],
    [
      'a cell the person does not write',
      ...(['options', { field: 'company', for: 'write', resolve: [{ text: '1' }] }] as const),
      [403, failure('field_read_only', { path: 'company' })],
    ],
    [
      'a field nobody has',
      ...(['options', { field: 'nowhere', for: 'write', resolve: [{ text: '1' }] }] as const),
      [400, failure('unknown_field')],
    ],
    ['a search of nothing', 'search', {}, invalidPart('text')],
    ['a search of what is no text', 'search', { text: '\0' }, invalidPart('text')],
    ['too long a page', 'search', { text: '1', limit: 51 }, invalidPart('limit')],
    ['a name nobody knows', 'search', { text: '1', type: 'weld' }, invalidPart('body')],
  ])('is refused: %s', async (_what, route, body, answer) => {
    const rest = route === 'search' ? 'record-search' : 'records/weld/options'
    const res = await call(app, `/api/projects/${place.projectId}/${rest}`, {
      ...{ cookie: sub.user.cookie, body },
    })
    expect([res.status, await res.json()]).toEqual(answer)
  })
})

describe('the rows of a sheet', () => {
  const FIELDS = ['iso', 'spool', 'weld_no']
  const path = (type = 'weld'): string => `/api/projects/${place.projectId}/records/${type}/match`
  /** Two welds of ours on one isometric, one of them on a spool, and one of the rival. */
  const made = async (): Promise<Readonly<Record<'no' | 'on' | 'bare' | 'theirs', string>>> => {
    const no = `ISO-${randomUUID().slice(0, 8).toUpperCase()}`
    const [us, them] = [parties.us, parties.them]
    const iso = await add({ type: 'isometric', key: no, party: us })
    const spool = await add({ type: 'spool', key: `${no}|SP01`, party: us })
    await link(spool, 'iso', iso)
    const weld = async (sp: string, weldNo: string, party: string): Promise<string> => {
      const data = { weld_no: weldNo }
      const id = await add({ type: 'weld', key: `${no}|${sp}|${weldNo}`, party, data })
      await link(id, 'iso', iso)
      if (sp !== '') await link(id, 'spool', spool)
      return id
    }
    return {
      ...{ no, on: await weld('SP01', 'W01', us), bare: await weld('', 'W02', us) },
      theirs: await weld('SP01', 'W03', them),
    }
  }
  const ask = async (
    { page, user }: Person,
    rows: readonly (readonly string[])[],
    columns: readonly string[] = [],
  ): Promise<MatchedRows> =>
    dataOf(page.match(place.projectId, 'weld', { person: user.id, fields: FIELDS, rows, columns }))

  it('are the records of their numbers, of those the person sees, as a list gives them', async () => {
    const { no, on, bare, theirs } = await made()
    const rows = [
      [no.toLowerCase(), 'sp01', 'w01'],
      [no, '', 'W2'],
      [no, 'SP01', 'W03'],
      [no, 'SP01', 'W01'],
    ]
    const found = await ask(sub, rows, ['weld_no', 'iso'])
    const links = {
      iso: { id: expect.any(String) as string, label: no },
      spool: { id: expect.any(String) as string, label: `${no} / SP01` },
    }
    expect(found.matches).toEqual([
      { id: on, near: [] },
      {
        ...{ missing: true, links: { iso: links.iso } },
        near: [{ id: bare, key: `${no} / W02`, why: 'spelling' }],
      },
      { missing: true, links, near: [] },
      { id: on, near: [] },
    ])
    const { rows: listed } = await dataOf(
      sub.page.records(place.projectId, 'weld', { search: no, columns: ['weld_no', 'iso'] }),
    )
    const byId = (a: { readonly id: string }, b: { readonly id: string }): number =>
      a.id < b.id ? -1 : 1
    expect(listed.map(({ id }) => id).toSorted()).toEqual([on, bare].toSorted())
    expect(found.rows.toSorted(byId)).toEqual(listed.toSorted(byId))
    expect(found.stamp).toBe((await dataOf(sub.page.view(place.projectId, 'weld_log_grid'))).stamp)
    expect((await ask(inspector, rows)).matches[2]).toEqual({ id: theirs, near: [] })
  })

  it('come a thousand at a time', async () => {
    const { no, on } = await made()
    const rows = Array.from({ length: 1000 }, (_v, n) => [no, 'SP01', n % 2 === 0 ? 'W01' : 'X'])
    const { matches, rows: found } = await ask(sub, rows)
    expect(matches.filter((one) => 'id' in one && one.id === on)).toHaveLength(500)
    expect(found).toHaveLength(1)
  })

  const ONE = [['ISO-1', '', 'W01']]
  it.each<[string, object, readonly [number, unknown]]>([
    ['nobody who asks', { person: undefined }, invalidPart('person')],
    ['somebody else', { person: randomUUID() }, [409, failure('person_changed')]],
    ['no rows', { rows: [] }, invalidPart('rows')],
    ['1001 rows', { rows: Array.from({ length: 1001 }, () => ONE[0]) }, invalidPart('rows')],
    ['a row that is a cell short', { rows: [...ONE, ['ISO-1', 'W01']] }, invalidPart('rows')],
    ['a row that is a cell longer', { rows: [['ISO-1', '', 'W01', '']] }, invalidPart('rows')],
    ['a text the database cannot hold', { rows: [['\0', '', '']] }, invalidPart('rows')],
    ['a cell that is no text', { rows: [['ISO-1', '', 1]] }, invalidPart('rows')],
    ['no fields', { fields: [], rows: [[]] }, invalidPart('fields')],
    ['a field twice', { fields: ['iso', 'iso', 'weld_no'] }, invalidPart('fields')],
    ['a name nobody knows', { view: 'weld_log_grid' }, invalidPart('body')],
    [
      'a field that is no part of the number',
      { fields: ['iso', 'spool', 'company'] },
      [400, failure('unknown_field')],
    ],
    [
      'a field nobody has',
      { fields: ['iso', 'spool', 'nowhere'] },
      [400, failure('unknown_field')],
    ],
    ['a column nobody has', { columns: ['nowhere'] }, [400, failure('unknown_field')]],
  ])('is refused: %s', async (_what, wrong, answer) => {
    const body = { person: sub.user.id, fields: FIELDS, rows: ONE, ...wrong }
    const res = await call(app, path(), { cookie: sub.user.cookie, body })
    expect([res.status, await res.json()]).toEqual(answer)
  })

  it('of a type the person does not read is not there', async () => {
    const body = { person: sub.user.id, fields: ['x'], rows: [['1']] }
    const [closed, unknown] = [path('no_such_type'), path('no_such_type_either')]
    for (const at of [closed, unknown]) {
      const res = await call(app, at, { cookie: sub.user.cookie, body })
      expect([res.status, await res.json()]).toEqual([404, failure('not_found')])
    }
  })
})

it('one person finds the rows of one sheet at a time, beside their reads; another person has their own', async () => {
  let [inside, letGo] = [0, (): void => undefined]
  const held = new Promise<void>((resolve) => {
    letGo = resolve
  })
  const kysely = createKysely(harness().pool)
  const { app: slow } = harness().app({
    packages: packagesDeps(loadCatalog()),
    projects: {
      runScope: async (request, fn) => {
        inside += 1
        await held
        return runInProjectScope(kysely, request, fn)
      },
    },
  })
  const send = ({ user }: Person): Promise<Response> =>
    call(slow, `/api/projects/${place.projectId}/records/weld/match`, {
      ...{ cookie: user.cookie },
      body: { person: user.id, fields: ['iso', 'weld_no'], rows: [['ISO-1', 'W01']] },
    })
  const first = send(sub)
  try {
    await vi.waitFor(() => {
      expect(inside).toBe(1)
    })
    const second = await send(sub)
    expect([second.status, await second.json()]).toEqual([503, failure('service_busy')])
    const others = [
      send(inspector),
      call(slow, `/api/projects/${place.projectId}/records/weld/count`, {
        ...{ cookie: sub.user.cookie, body: {} },
      }),
    ]
    await vi.waitFor(() => {
      expect(inside).toBe(3)
    })
    letGo()
    for (const res of await Promise.all([first, ...others])) expect(res.status).toBe(200)
    expect((await send(sub)).status).toBe(200)
  } finally {
    letGo()
  }
}, 15_000)

it('one person has three reads at a time, whatever they read; one more is refused at once', async () => {
  let [inside, letGo] = [0, (): void => undefined]
  const held = new Promise<void>((resolve) => {
    letGo = resolve
  })
  const kysely = createKysely(harness().pool)
  const { app: slow } = harness().app({
    packages: packagesDeps(loadCatalog()),
    projects: {
      runScope: async (request, fn) => {
        inside += 1
        await held
        return runInProjectScope(kysely, request, fn)
      },
    },
  })
  const reads = {
    [`weld/${randomUUID()}`]: undefined,
    'weld/query': {},
    'weld/count': {},
    'weld/options': { field: 'iso', for: 'filter' },
    '../record-search': { text: 'ISO' },
  }
  const send = ({ user }: Person, path: string, body?: object): Promise<Response> =>
    call(slow, `/api/projects/${place.projectId}/records/${path}`.replace('records/../', ''), {
      ...{ cookie: user.cookie, ...(body === undefined ? {} : { body }) },
    })
  const first = [0, 1, 2].map(() => send(sub, 'weld/options', reads['weld/options']))
  try {
    await vi.waitFor(() => {
      expect(inside).toBe(3)
    })
    for (const [path, body] of Object.entries(reads)) {
      const res = await send(sub, path, body)
      expect([path, res.status, await res.json()]).toEqual([path, 503, failure('service_busy')])
    }
    expect(inside).toBe(3)
  } finally {
    letGo()
  }
  for (const res of await Promise.all(first)) expect(res.status).toBe(200)
  // the places are given back
  expect((await send(sub, 'weld/options', reads['weld/options'])).status).toBe(200)
}, 15_000)

it('what is looked for stands in no line of the log', async () => {
  const log = captureLogger()
  const { app: logged } = harness().app({
    packages: packagesDeps(loadCatalog()),
    logger: log.logger,
  })
  const words = [`ARANAN-${randomUUID()}`, parties.them, 'yazılan metin']
  const [search = '', company = '', text = ''] = words
  const filter = {
    all: [
      { field: 'company', in: [company] },
      { field: 'weld_no', contains: text },
    ],
  }
  for (const [rest, body, status] of [
    ['query', { search, filter }, 200],
    ['count', { search, filter }, 200],
    ['options', { field: 'iso', for: 'filter', search }, 200],
    ['options', { field: 'iso', for: 'write', resolve: [{ text: search }, { text }] }, 200],
    ['options', { field: 'area', for: 'write', resolve: [{ text }] }, 400],
    ['../record-search', { text: search }, 200],
    ['match', { person: sub.user.id, fields: ['iso', 'weld_no'], rows: [[search, text]] }, 200],
    ['match', { person: sub.user.id, fields: [text], rows: [[search]] }, 400],
    ['query', { search, filter: { field: text, is: company } }, 400],
    ['count', { search, filter, saved: 'no_such_filter' }, 400],
  ] as const) {
    const at = `/api/projects/${place.projectId}/records/weld/${rest}`.replace(
      'records/weld/../',
      '',
    )
    expect((await call(logged, at, { cookie: sub.user.cookie, body })).status).toBe(status)
  }
  for (const word of words) expect(log.text()).not.toContain(word)
})

describe('a record that goes to another company while it is read', () => {
  /** Reads over a pool that lets the change in after the first statement that finds the record. */
  async function whileRead(
    path: string,
    body: object | undefined,
    change: () => Promise<unknown>,
  ): Promise<unknown> {
    let isChanged = false
    const pool = pausingPool(harness().pool, async (text) => {
      if (isChanged || !text.includes('from record r')) return
      isChanged = true
      await change()
    })
    const kysely = createKysely(pool)
    const { app: slow } = harness().app({
      packages: packagesDeps(loadCatalog()),
      projects: { runScope: (request, fn) => runInProjectScope(kysely, request, fn) },
    })
    const res = await call(slow, `/api/projects/${place.projectId}/records/${path}`, {
      cookie: sub.user.cookie,
      ...(body === undefined ? {} : { body }),
    })
    expect(isChanged).toBe(true)
    expect(res.status).toBe(200)
    return ((await res.json()) as { data: unknown }).data
  }

  it('is given as it was before, whole: nothing that came with the change is in the answer', async () => {
    const tag = randomUUID().slice(0, 8)
    const before = await add({ type: 'isometric', key: `ÖNCE-${tag}`, party: parties.us })
    const later = await add({ type: 'isometric', key: `SONRA-${tag}`, party: parties.us })
    const weld = await add({
      ...{ type: 'weld', key: `ÖNCE-${tag}||W01`, party: parties.us, data: { weld_no: 'W01' } },
    })
    await link(weld, 'iso', before)
    const taken = async (): Promise<void> => {
      await asOwner(harness().db, [
        [
          'update record_link set deleted_at = now(), deleted_by = created_by where from_id = $1',
          [weld],
        ],
        ['update record set party_id = $2 where id = $1', [weld, parties.them]],
      ])
      await link(weld, 'iso', later)
    }
    const iso = (given: unknown): readonly string[] =>
      cell(given as ReadRecord, 'iso').items.map(({ id }) => id)
    const single = await whileRead(`weld/${weld}`, undefined, taken)
    expect(iso(single)).toEqual([before])
    // the next question is about the record as it is now
    expect((await ask(sub, `weld/${weld}`)).status).toBe(404)

    await asOwner(harness().db, [
      [
        'update record_link set deleted_at = now(), deleted_by = created_by where to_id = $1',
        [later],
      ],
      ['update record set party_id = $2 where id = $1', [weld, parties.us]],
    ])
    await link(weld, 'iso', before)
    const body = { search: tag, columns: ['iso', 'weld_no'] }
    const { rows } = (await whileRead('weld/query', body, taken)) as RecordPage
    expect(rows.map((row) => iso(row))).toEqual([[before]])
    expect((await dataOf(sub.page.records(place.projectId, 'weld', body))).rows).toEqual([])
  })
})
