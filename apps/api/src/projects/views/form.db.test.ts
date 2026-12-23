// The form a record is added in, on a real database (decision 0023: N1, N2, N3, N5, N10): made-up
// packages as they come back from the database, asked for and written to with the page's own clients.
// What is in the form of whom is tested in the engine (form-definition.test.ts, form-hidden.test.ts).
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { WroteRecord } from '../../../../web/src/api/records-client.ts'
import type { TableView } from '../../../../web/src/api/views-client.ts'
import { createDbHarness, type DbHarness } from '../../test-support/db-harness.ts'
import { call } from '../../test-support/fakes.ts'
import { failure, installed, ownedProject } from '../../test-support/installs.ts'
import { madeUpPackages } from '../../test-support/made-up-packages.ts'
import {
  dataOf,
  newMember,
  personOf,
  query,
  type Person,
  type Place,
} from '../../test-support/people-db.ts'
import { asOwner } from '../../test-support/projects.ts'

const [TABLE, TARIFF] = ['tariff_grid', 'tariff']

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
let app: Hono

async function newPlace(): Promise<Place> {
  const own = await ownedProject(app)
  await installed(app, own, ['parcels'])
  return { ...own, page: personOf(app, own.user).page }
}
const member = (place: Place, role: string): Promise<Person> =>
  newMember(app, harness().db, place, { roleKeys: [role] })
const tableOf = ({ page }: Person, { projectId }: Place, view = TABLE): Promise<TableView> =>
  dataOf(page.view(projectId, view))

interface Sent {
  readonly id?: string
  readonly requestId?: string
}
/** As the page sends one. */
const add = (
  { page, user }: Person,
  { projectId }: Place,
  values: object,
  { id = randomUUID(), requestId = randomUUID() }: Sent = {},
): ReturnType<Person['page']['createRecord']> =>
  page.createRecord(projectId, TARIFF, {
    ...{ requestId, person: user.id, id, values },
    columns: ['shapes', 'width_min', 'width_max', 'zones'],
  })
const added = async (...asked: Parameters<typeof add>): Promise<WroteRecord> =>
  dataOf(add(...asked))
const rowsIn = async ({ page }: Person, { projectId }: Place): Promise<readonly object[]> => {
  const columns = ['tariff_no', 'shapes', 'road.percent', 'air.percent']
  const { rows } = await dataOf(page.records(projectId, TARIFF, { view: TABLE, columns }))
  return rows.map(({ key, values }) => ({ key, ...values }))
}

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: madeUpPackages() }).app
})
afterAll(async () => {
  await h?.close()
})

describe('the form of a table', () => {
  it('comes with the table to whoever adds to it, and as null to whoever only reads', async () => {
    const place = await newPlace()
    const [clerk, reader] = [
      await member(place, 'parcels_clerk'),
      await member(place, 'parcels_reader'),
    ]
    const { form } = await tableOf(clerk, place)
    expect(form).toMatchObject({
      ...{ recordType: TARIFF, label: { tr: 'Tarife ekle', en: 'Add tariff' } },
      ranges: [{ label: { en: 'Width' }, from: 'width_min', to: 'width_max' }],
      ...{ oneOf: ['rates.percent', 'extra_fee'], sentence: { languages: ['tr', 'en'] } },
    })
    // the order is that of the definition, whatever the database made of its keys
    expect(
      form?.sections.map(({ fields }) => fields.map(({ path, item }) => item ?? path)),
    ).toEqual([
      ['shapes', 'width_min', 'width_max', 'zones'],
      ['extra_fee', 'road', 'air', 'sea'],
      ['note'],
    ])
    expect((await tableOf(reader, place)).form).toBeNull()
    // a kind of record without one
    expect((await tableOf(clerk, place, 'parcel_grid')).form).toBeNull()
  })

  it('names a field that is closed to the person nowhere, in the whole answer', async () => {
    const place = await newPlace()
    const junior = await member(place, 'parcels_junior')
    const res = await call(app, `/api/projects/${place.projectId}/views/${TABLE}`, {
      cookie: junior.user.cookie,
    })
    const text = await res.text()
    expect(res.status).toBe(200)
    expect(text).toContain('width_min')
    expect(text).not.toMatch(/extra/i)
    const { form } = await tableOf(junior, place)
    expect(form).toMatchObject({ sentence: null, oneOf: ['rates.percent'] })
    // and writing there is answered as writing to what does not exist
    const refused = await add(junior, place, { extra_fee: 5 })
    const unknown = await add(junior, place, { no_such: 5 })
    const codes = [refused, unknown].map((one) => (one.ok ? null : one.error.recordRefusal?.fields))
    expect(codes).toEqual([
      [{ path: 'extra_fee', code: 'unknown_field' }],
      [{ path: 'no_such', code: 'unknown_field' }],
    ])
  })

  it('is not there for a table the definition only reads', async () => {
    const place = await newPlace()
    const clerk = await member(place, 'parcels_clerk')
    await asOwner(harness().db, [
      [
        `update definition_version
            set document = document #- '{views,tariff_grid,edit}' where project_id = $1`,
        [place.projectId],
      ],
    ])
    expect(await tableOf(clerk, place)).toMatchObject({ edit: 'none', form: null })
  })

  it('goes when the project is archived; the table stays', async () => {
    const place = await newPlace()
    const clerk = await member(place, 'parcels_clerk')
    await asOwner(harness().db, [
      [`update project set status = 'archived' where id = $1`, [place.projectId]],
    ])
    const { form, columns } = await tableOf(clerk, place)
    expect(form).toBeNull()
    expect(columns.length).toBeGreaterThan(5)
  })
})

describe('what is added', () => {
  it('begins with an empty table, and is numbered by the server', async () => {
    const place = await newPlace()
    const clerk = await member(place, 'parcels_clerk')
    expect(await rowsIn(clerk, place)).toEqual([])
    const values = { shapes: ['box'], rates: { road: { percent: 10 } } }
    const { record } = await added(clerk, place, values)
    // what the page compares the next one by
    expect(record).toMatchObject({ key: 'T-001', values: { shapes: ['box'] }, closed: [] })
    await added(clerk, place, { rates: { air: { percent: 0 } } })
    expect(await rowsIn(clerk, place)).toMatchObject([
      { key: 'T-001', shapes: ['box'], rates: { road: { percent: 10 } } },
      { key: 'T-002', rates: { air: { percent: 0 } } },
    ])
  })

  it('at the same time gets numbers of its own; sent twice it is there once', async () => {
    const place = await newPlace()
    const [one, other] = [
      await member(place, 'parcels_clerk'),
      await member(place, 'parcels_clerk'),
    ]
    const all = await Promise.all(
      [one, other, one, other].map((who, n) => added(who, place, { extra_fee: n })),
    )
    const keys = all.map(({ record }) => record?.key)
    expect(keys.toSorted()).toEqual(['T-001', 'T-002', 'T-003', 'T-004'])
    const same = { id: randomUUID(), requestId: randomUUID() }
    const twice = await Promise.all([
      added(one, place, { extra_fee: 9 }, same),
      added(one, place, { extra_fee: 9 }, same),
    ])
    expect(twice.map(({ record }) => record?.id)).toEqual([same.id, same.id])
    expect(await rowsIn(one, place)).toHaveLength(5)
  })

  it('is refused to whoever only reads, though the page offers no button', async () => {
    const place = await newPlace()
    const reader = await member(place, 'parcels_reader')
    const res = await call(app, `/api/projects/${place.projectId}/records/${TARIFF}/create`, {
      cookie: reader.user.cookie,
      body: {
        ...{ requestId: randomUUID(), person: reader.user.id, id: randomUUID() },
        values: { extra_fee: 5 },
      },
    })
    expect([res.status, await res.json()]).toEqual([403, failure('forbidden')])
    const kept = await query(harness().db, 'select id from record where project_id = $1', [
      place.projectId,
    ])
    expect(kept).toEqual([])
  })

  it('says which value is wrong, in the words the window marks its boxes by', async () => {
    const place = await newPlace()
    const clerk = await member(place, 'parcels_clerk')
    const refused = await add(clerk, place, { rates: { sea: { percent: 101 } } })
    expect(refused.ok ? null : refused.error).toMatchObject({
      code: 'validation_failed',
      recordRefusal: { fields: [{ path: 'rates.percent', item: 'sea', code: 'too_large' }] },
    })
  })
})
