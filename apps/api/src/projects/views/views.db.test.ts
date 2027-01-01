// The tables of an installed project on a real database (decision 0021 §4): the repository's own
// packages as they come back from the database, read with the page's own client. Which columns each of
// the eleven roles gets is written down in libs/engine/tests/ready-roles-columns.test.ts.
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { TableView } from '../../../../web/src/api/views-client.ts'
import { loadCatalog } from '../../packages/catalog.ts'
import { packagesDeps } from '../../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../../test-support/db-harness.ts'
import { call } from '../../test-support/fakes.ts'
import { failure, installed, ownedProject } from '../../test-support/installs.ts'
import {
  dataOf,
  memberIdOf,
  newMember,
  newParty,
  personOf,
  type Person,
  type Place,
} from '../../test-support/people-db.ts'
import { asOwner } from '../../test-support/projects.ts'
import { withoutColumn } from '../../test-support/table-projects.ts'

const TABLE = 'weld_log_grid'

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
let app: Hono
let place: Place

const tableOf = ({ page }: Pick<Person, 'page'>, view = TABLE, of = place): Promise<TableView> =>
  dataOf(page.view(of.projectId, view))
const ask = ({ user }: Person, view: string): Promise<Response> =>
  call(app, `/api/projects/${place.projectId}/views/${view}`, { cookie: user.cookie })

const placeWith = async (): Promise<Place> => {
  const own = await ownedProject(app)
  await installed(app, own, ['core', 'welding', 'piping'])
  return { ...own, page: personOf(app, own.user).page }
}

const PEOPLE = [
  ['qc_inspector', 'main_contractor'],
  ['subcon_quality', 'subcontractor'],
  ['ndt_contractor', 'third_party'],
  ['third_party', 'third_party'],
] as const

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: packagesDeps(loadCatalog()) }).app
  place = await placeWith()
})
afterAll(async () => {
  await h?.close()
})

describe('every table in the menu', () => {
  const gridsOf = async (person: Pick<Person, 'page'>): Promise<readonly string[]> => {
    const { menu } = await dataOf(person.page.project(place.projectId))
    const views = (menu?.modules ?? []).flatMap((module) => module.views)
    return views.filter(({ type }) => type === 'grid').map(({ id }) => id)
  }

  /** What the page asks for when it opens one: every column of it, in its own order. */
  const opens = async (person: Pick<Person, 'page'>, id: string): Promise<void> => {
    const { stamp, recordType, columns, sort } = await tableOf(person, id)
    const page = await person.page.records(place.projectId, recordType, {
      view: id,
      columns: columns.map(({ path }) => path),
      sort: sort.map(({ path, desc = false }) => ({ field: path, desc })),
    })
    const count = await person.page.recordCount(place.projectId, recordType, { view: id })
    expect([id, page]).toEqual([
      id,
      { ok: true, data: { rows: expect.any(Array) as unknown, hasMore: false, stamp } },
    ])
    expect([id, count]).toEqual([
      id,
      { ok: true, data: { count: expect.any(Number) as unknown, stamp } },
    ])
  }

  it('opens for the owner of the account, thirty of them', async () => {
    const grids = await gridsOf(place)
    expect(grids).toHaveLength(30)
    for (const id of grids) {
      const table = await tableOf(place, id)
      expect([id, table.id, table.columns.length > 1]).toEqual([id, id, true])
      await opens(place, id)
    }
  })

  it.each(PEOPLE)('opens for %s, and no other does', async (role, kind) => {
    const partyId = await newParty(place, kind)
    const person = await newMember(app, harness().db, place, { roleKeys: [role], partyId })
    const [own, all] = [await gridsOf(person), await gridsOf(place)]
    expect(own.length).toBeGreaterThan(3)
    for (const id of own) await opens(person, id)
    const none = await ask(person, 'no_such_table')
    expect([none.status, await none.json()]).toEqual([404, failure('not_found')])
    for (const id of all.filter((one) => !own.includes(one))) {
      const res = await ask(person, id)
      expect([id, res.status, await res.json()]).toEqual([id, 404, failure('not_found')])
    }
  })
})

describe('a table', () => {
  it('has its columns in the order of the view, whatever the database makes of the keys', async () => {
    const { columns, saved } = await tableOf(place)
    const paths = columns.map(({ path }) => path)
    expect(paths).toHaveLength(106)
    expect(paths.slice(0, 7)).toEqual([
      ...['company', 'area', 'line', 'iso', 'iso.revision', 'spool', 'weld_no'],
    ])
    expect(paths.filter((path) => path.startsWith('rt.'))).toEqual([
      ...['rt.group_rate', 'rt.result', 'rt.defect', 'rt.defect_length_mm', 'rt.defect_type'],
      ...['rt.film_no', 'rt.group_rule', 'rt.report', 'rt.report_date', 'rt.request'],
    ])
    // what a pasted row is found by, as the page reads it (decision 0027, section 11)
    expect(
      columns.flatMap(({ path, key, keyPlace, optional }) =>
        key === undefined ? [] : [[path, keyPlace, optional]],
      ),
    ).toEqual([
      ['iso', 0, undefined],
      ['spool', 1, true],
      ['weld_no', 2, undefined],
    ])
    // the id is made from what the filter says, and that is the same after the database
    expect(saved.map(({ id }) => id)).toEqual([
      ...['f_a255db2cf4f4', 'f_e4d63d75c578', 'f_2165ad0992fa'],
      // the two of what a file fills in
      ...['f_9f79e4ac7410', 'f_8ea53e575c9f'],
    ])
  })

  it('says what is typed into it and how a row is added, until the project is archived', async () => {
    const own = await placeWith()
    const [main, subcontractor] = [
      await newParty(own, 'main_contractor'),
      await newParty(own, 'subcontractor'),
    ]
    const member = (role: string, partyId: string): Promise<Person> =>
      newMember(app, harness().db, own, { roleKeys: [role], partyId })
    const inspector = await member('qc_inspector', main)
    const sub = await member('subcon_quality', subcontractor)
    const engineer = await member('qc_engineer', main)
    const table = await tableOf(inspector, TABLE, own)
    const write = (of: TableView, path: string): unknown =>
      of.columns.find((column) => column.path === path)?.write
    expect(write(table, 'spool')).toEqual({
      ...{ field: 'spool', required: false, link: true, key: true, within: ['iso'] },
    })
    expect(table.create).toEqual({
      label: { tr: 'Weld', en: 'Weld' },
      carry: [
        { path: 'company' },
        {
          path: 'iso',
          with: [
            ...['line', 'area', 'spool', 'piping_class', 'fluid_code', 'size_inch', 'thickness_mm'],
          ],
          gives: ['line', 'area'].map((name) => ({ path: name, from: name })),
        },
        ...[{ path: 'location' }, { path: 'weld_type' }],
      ],
      next: 'weld_no',
      preset: [
        { path: 'vt_rate', value: 100, locked: true },
        { path: 'rt_category', value: 'process', locked: true },
      ],
    })
    const theirs = await tableOf(sub, TABLE, own)
    expect(write(theirs, 'weld_date')).toEqual({
      ...{ field: 'weld_date', required: false, only: 'update', happened: true },
    })
    expect(write(theirs, 'company')).toBeUndefined()
    expect(theirs).not.toHaveProperty('create')
    // a file is uploaded with the first entry that fits: a subcontractor opens no weld (decision 0034 §1)
    expect(table.imports).toBeNull()
    expect(theirs.imports?.entries.map(({ id }) => id)).toEqual([
      ...['weld_log_import', 'subcon_weld_update'],
    ])
    expect(theirs.imports?.rights).toEqual({ canCreate: false, canUpdate: true })
    // what a file brings of the VT and the table does not show
    expect(theirs.imports?.others.map(({ path }) => path).sort()).toEqual(['vt_report_no'])
    expect((await tableOf(engineer, TABLE, own)).imports?.rights).toEqual({
      ...{ canCreate: true, canUpdate: true },
    })

    await asOwner(harness().db, [
      [`update project set status = 'archived' where id = $1`, [own.projectId]],
    ])
    const kept = await tableOf(inspector, TABLE, own)
    expect(kept.columns).toHaveLength(106)
    expect(kept.columns.filter((column) => column.write !== undefined)).toEqual([])
    expect(kept).not.toHaveProperty('create')
    expect((await tableOf(sub, TABLE, own)).imports).toBeNull()
  })

  it.each([
    ['project_manager', 'main_contractor'],
    ['qc_engineer', 'main_contractor'],
    ['ndt_contractor', 'third_party'],
  ] as const)(
    'offers no new row for what no row can say: the result of each weld of an NDT report, to %s',
    async (role, kind) => {
      const partyId = await newParty(place, kind)
      const person = await newMember(app, harness().db, place, { roleKeys: [role], partyId })
      const table = await tableOf(person, 'ndt_reports_grid')
      const welds = table.columns.find(({ path }) => path === 'welds')
      // the role opens reports, and types into those that are there
      expect(welds?.write).toMatchObject({ field: 'welds', required: true, through: true })
      expect(welds?.write?.only).toBeUndefined()
      expect(table).not.toHaveProperty('create')
    },
  )

  it('has what a certificate needs in a column of whoever opens one, and of nobody else', async () => {
    const own = await placeWith()
    await withoutColumn(harness().db, own, { view: 'qualification_grid', path: 'expiry_date' })
    const partyId = await newParty(own, 'main_contractor')
    const member = (role: string): Promise<Person> =>
      newMember(app, harness().db, own, { roleKeys: [role], partyId })
    const [engineer, reader] = [await member('welding_engineer'), await member('qc_engineer')]
    const pathsFor = async (person: Person): Promise<readonly string[]> =>
      (await tableOf(person, 'qualification_grid', own)).columns.map(({ path }) => path)
    const [opens, reads] = [await pathsFor(engineer), await pathsFor(reader)]
    // the date of the certificate itself is everybody's: it may be missing, and is filled in there (231)
    expect(reads.slice(0, 3)).toEqual(['cert_no', 'cert_date', 'welder'])
    expect(opens).toEqual(reads.toSpliced(1, 0, 'expiry_date'))
  })

  it('does not let a person outside the project know that there is one', async () => {
    const stranger = await placeWith()
    const res = await call(app, `/api/projects/${place.projectId}/views/${TABLE}`, {
      cookie: stranger.user.cookie,
    })
    expect([res.status, await res.json()]).toEqual([404, failure('not_found')])
    const nowhere = await call(app, `/api/projects/${randomUUID()}/views/${TABLE}`, {
      cookie: stranger.user.cookie,
    })
    expect(nowhere.status).toBe(404)
  })

  it('is asked for by an id: another word is refused before the project is opened', async () => {
    const res = await ask(personOf(app, place.user), 'Weld-Log')
    expect(res.status).toBe(400)
  })
})

describe('the stamp', () => {
  it('is that of the person: the same for each table and each time, another for another person', async () => {
    const party = await newParty(place, 'subcontractor')
    const roles = { roleKeys: ['subcon_quality'], partyId: party }
    const one = await newMember(app, harness().db, place, roles)
    const other = await newMember(app, harness().db, place, roles)
    const { stamp } = await tableOf(one)
    expect((await tableOf(one)).stamp).toBe(stamp)
    // the page compares it with the name it shows: another tab may have signed in as somebody else
    expect((await tableOf(one)).person).toBe(one.user.id)
    expect((await tableOf(one, 'spool_grid')).stamp).toBe(stamp)
    expect((await tableOf(other)).stamp).not.toBe(stamp)
  })

  it('changes with the kind of the party and with the roles', async () => {
    const own = await placeWith()
    const party = await newParty(own, 'subcontractor')
    const person = await newMember(app, harness().db, own, {
      roleKeys: ['qc_inspector'],
      partyId: party,
    })
    const stampNow = async (): Promise<string> => (await tableOf(person, TABLE, own)).stamp
    const seen = [await stampNow()]
    await asOwner(harness().db, [[`update party set kind = 'client' where id = $1`, [party]]])
    seen.push(await stampNow())
    await dataOf(
      own.page.updateMember(own.projectId, {
        memberId: await memberIdOf(own, person.user),
        roleKeys: ['read_only'],
        partyId: party,
        expectActive: true,
      }),
    )
    seen.push(await stampNow())
    expect(new Set(seen).size).toBe(3)
    // the answers of the two projects are not mixed up
    expect(seen).not.toContain((await tableOf(place)).stamp)
  })
})
