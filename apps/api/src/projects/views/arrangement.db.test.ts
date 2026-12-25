// A person's own arrangement of a table through the HTTP API on a real database, saved and read with the
// page's own client (decision 0021 §2). What the two functions give is in db/tests/view-preference.test.ts.
import { randomUUID } from 'node:crypto'
import { withClient } from '@qualitek/db/testing'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { TableView } from '../../../../web/src/api/views-client.ts'
import type { Arrangement } from '../../../../web/src/grid/columns/arrangement.ts'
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
  query,
  type Person,
  type Place,
} from '../../test-support/people-db.ts'
import { asOwner } from '../../test-support/projects.ts'
import { untilWaiting } from '../../test-support/waiting.ts'

const TABLE = 'weld_log_grid'
const NONE: Arrangement = { hidden: [], order: [], open: [], dense: false }

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
let app: Hono
let place: Place

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: packagesDeps(loadCatalog()) }).app
  const own = await ownedProject(app)
  await installed(app, own, ['core', 'welding', 'piping'])
  place = { ...own, page: personOf(app, own.user).page }
})
afterAll(async () => {
  await h?.close()
})

const inspector = async (): Promise<Person> =>
  newMember(app, harness().db, place, {
    roleKeys: ['qc_inspector'],
    partyId: await newParty(place, 'main_contractor'),
  })
/** Sees twelve of the 86 columns of the weld log. */
const tester = async (): Promise<Person> =>
  newMember(app, harness().db, place, {
    roleKeys: ['ndt_contractor'],
    partyId: await newParty(place, 'third_party'),
  })
const tableOf = ({ page }: Pick<Person, 'page'>, view = TABLE): Promise<TableView> =>
  dataOf(page.view(place.projectId, view))
const save = (
  { page, user }: Pick<Person, 'page' | 'user'>,
  over: Partial<Arrangement>,
  view = TABLE,
): Promise<unknown> =>
  page.saveArrangement(place.projectId, view, {
    person: user.id,
    arrangement: { ...NONE, ...over },
  })
const SAVED = { ok: true, data: {} }

describe('the arrangement of a table', () => {
  it('is on the next device of the person, and on nobody else’s screen', async () => {
    const [one, other] = [await inspector(), await inspector()]
    const before = await tableOf(one)
    const others = await tableOf(other)
    expect(before.arrangement).toEqual(NONE)
    const paths = before.columns.map(({ path }) => path)
    const own = {
      hidden: paths.slice(10, 12),
      order: paths.toReversed(),
      open: [before.columns.find(({ path }) => path === 'rt.report')?.top?.id ?? ''],
      dense: true,
    }
    expect(await save(one, own)).toEqual(SAVED)
    // only the arrangement is another: the definition, the rights and their stamp are as before
    expect(await tableOf(one)).toEqual({ ...before, arrangement: own })
    expect(await tableOf(other)).toEqual(others)
    expect((await tableOf(place)).arrangement).toEqual(NONE)
    expect((await tableOf(one, 'spool_grid')).arrangement).toEqual(NONE)

    expect(await save(one, {})).toEqual(SAVED)
    expect(await tableOf(one)).toEqual(before)
  })

  it('writes no version, no operation and no history', async () => {
    const counted = async (): Promise<unknown> =>
      query(
        harness().db,
        `select (select count(*) from definition_version) as versions,
                (select count(*) from operation) as operations,
                (select count(*) from record_change) as changes`,
      )
    const person = await inspector()
    const before = await counted()
    await save(person, { dense: true })
    expect(await counted()).toEqual(before)
  })

  it('takes a column that is closed to the person as one that never was, and tells of neither', async () => {
    const person = await tester()
    const all = (await tableOf(place)).columns.map(({ path }) => path)
    const own = (await tableOf(person)).columns.map(({ path }) => path)
    const closed = all.filter((path) => !own.includes(path))
    expect(closed.length).toBeGreaterThan(0)
    const [first = ''] = own
    const send = async (hidden: readonly string[]): Promise<unknown> => {
      const res = await call(app, `/api/projects/${place.projectId}/views/${TABLE}/arrangement`, {
        cookie: person.user.cookie,
        body: { person: person.user.id, arrangement: { ...NONE, hidden, order: hidden } },
      })
      return [res.status, await res.text()]
    }
    const unknown = await send(['no_such_column'])
    expect(unknown).toEqual([200, JSON.stringify({ success: true, data: {}, error: null })])
    expect((await tableOf(person)).arrangement).toEqual(NONE)
    expect(await send(closed)).toEqual(unknown)
    expect((await tableOf(person)).arrangement).toEqual(NONE)
    expect(await send([first, ...closed])).toEqual(unknown)
    const res = await call(app, `/api/projects/${place.projectId}/views/${TABLE}`, {
      cookie: person.user.cookie,
    })
    const text = await res.text()
    for (const path of closed) expect(text).not.toContain(JSON.stringify(path))
    expect((await tableOf(person)).arrangement).toEqual({
      ...NONE,
      hidden: [first],
      order: [first],
    })
  })

  it('loses what is closed to the person later, without a word', async () => {
    const person = await inspector()
    const wide = (await tableOf(person)).columns.map(({ path }) => path)
    await save(person, { hidden: wide.slice(1) })
    await dataOf(
      place.page.updateMember(place.projectId, {
        memberId: await memberIdOf(place, person.user),
        roleKeys: ['ndt_contractor'],
        partyId: await newParty(place, 'third_party'),
        expectActive: true,
      }),
    )
    const { columns, arrangement } = await tableOf(person)
    const seen = columns.map(({ path }) => path)
    expect(seen.length).toBeLessThan(wide.length)
    expect(arrangement.hidden).toEqual(wide.slice(1).filter((path) => seen.includes(path)))
  })

  it('keeps the column a new record needs, for as long as the person opens one', async () => {
    const partyId = await newParty(place, 'main_contractor')
    const roleKeys = ['welding_engineer']
    const person = await newMember(app, harness().db, place, { roleKeys, partyId })
    const [grid, own] = ['qualification_grid', { hidden: ['cert_date'], order: ['cert_date'] }]
    expect(await save(person, own, grid)).toEqual(SAVED)
    expect((await tableOf(person, grid)).arrangement).toEqual({ ...NONE, ...own })
    await dataOf(
      place.page.updateMember(place.projectId, {
        ...{ memberId: await memberIdOf(place, person.user), roleKeys: ['qc_engineer'] },
        ...{ partyId, expectActive: true },
      }),
    )
    const { columns, arrangement } = await tableOf(person, grid)
    expect(columns.map(({ path }) => path)).not.toContain('cert_date')
    expect(arrangement).toEqual(NONE)
  })
})

describe('is refused', () => {
  const rows = async (): Promise<unknown> =>
    query(harness().db, 'select count(*)::int as n from view_preference')

  it('for a table that is not offered as for one that does not exist, and leaves no row', async () => {
    const person = await tester()
    const { menu } = await dataOf(place.page.project(place.projectId))
    const all = (menu?.modules ?? []).flatMap(({ views }) => views.map(({ id }) => id))
    const theirs = (await dataOf(person.page.project(place.projectId))).menu?.modules ?? []
    const own = theirs.flatMap(({ views }) => views.map(({ id }) => id))
    const closed = all.find((id) => !own.includes(id))
    if (closed === undefined) throw new Error('everything is offered')
    const before = await rows()
    const none = await save(person, { dense: true }, 'no_such_table')
    expect(none).toMatchObject({ ok: false, error: { code: 'not_found' } })
    expect(await save(person, { dense: true }, closed)).toEqual(none)
    expect(await rows()).toEqual(before)
  })

  it('from somebody outside the project, and from one whose membership has ended', async () => {
    const stranger = personOf(app, (await ownedProject(app)).user)
    const former = await inspector()
    await save(former, { dense: true })
    await asOwner(harness().db, [
      [
        'update project_member set active = false where project_id = $1 and user_id = $2',
        [place.projectId, former.user.id],
      ],
    ])
    const before = await rows()
    for (const person of [stranger, former]) {
      expect(await save(person, { dense: false })).toMatchObject({
        ok: false,
        error: { code: 'not_found' },
      })
    }
    expect(await rows()).toEqual(before)
  })

  it('from a person who has as many on the way as are saved at once, without waiting', async () => {
    const [busy, other] = [await inspector(), await inspector()]
    const send = async ({ user }: Person): Promise<number> => {
      const res = await call(app, `/api/projects/${place.projectId}/views/${TABLE}/arrangement`, {
        cookie: user.cookie,
        body: { person: user.id, arrangement: NONE },
      })
      return res.status
    }
    await withClient(harness().db.owner, async (client) => {
      await client.query('begin')
      await client.query('lock table view_preference in exclusive mode')
      const held = [send(busy), send(busy), send(busy)]
      await untilWaiting(harness().db, 3)
      // one more would wait for the table too, and be answered only once it is let go
      const waited = new Promise<string>((resolve) => setTimeout(resolve, 3_000, 'waits'))
      const more = send(busy)
      const answer = await Promise.race([more, waited])
      const another = send(other)
      await client.query('commit')
      expect(answer).toBe(503)
      expect(await Promise.all([...held, another])).toEqual([200, 200, 200, 200])
    })
  })

  it('when another tab has signed in: it is not written over the one of whoever that is', async () => {
    const [here, there] = [await inspector(), await inspector()]
    await save(there, { dense: true })
    const answer = await there.page.saveArrangement(place.projectId, TABLE, {
      person: here.user.id,
      arrangement: NONE,
    })
    expect(answer).toMatchObject({ ok: false, error: { code: 'person_changed' } })
    expect((await tableOf(there)).arrangement).toEqual({ ...NONE, dense: true })
  })

  it('in another form, before the project is opened', async () => {
    const res = await call(app, `/api/projects/${randomUUID()}/views/${TABLE}/arrangement`, {
      cookie: place.user.cookie,
      body: { person: place.user.id, arrangement: { ...NONE, widths: {} } },
    })
    expect([res.status, await res.json()]).toEqual([
      400,
      failure('validation_failed', { fields: [{ field: 'arrangement', rule: 'invalid' }] }),
    ])
  })
})

it('is kept in an archived project too: nothing of the project is written', async () => {
  const own = await ownedProject(app)
  await installed(app, own, ['core', 'welding', 'piping'])
  await asOwner(harness().db, [
    [`update project set status = 'archived' where id = $1`, [own.projectId]],
  ])
  const { page } = personOf(app, own.user)
  const asked = { person: own.user.id, arrangement: { ...NONE, dense: true } }
  expect(await page.saveArrangement(own.projectId, TABLE, asked)).toEqual(SAVED)
  expect((await dataOf(page.view(own.projectId, TABLE))).arrangement.dense).toBe(true)
})
