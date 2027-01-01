// A person's own arrangement of a table through the HTTP API on a real database, saved and read with the
// page's own client (decision 0021 §2). What the two functions give is in db/tests/view-preference.test.ts.
import { randomUUID } from 'node:crypto'
import { withClient } from '@qualitek/db/testing'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { z } from 'zod'
import type { TableView } from '../../../../web/src/api/views-client.ts'
import {
  ownArrangement,
  type Arrangement,
  type OwnArrangement,
} from '../../../../web/src/grid/columns/arrangement.ts'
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
import {
  ask,
  dataIn,
  designer,
  documentsOf,
  forceDefinition,
  readyPlace,
  withoutColumn,
} from '../../test-support/table-projects.ts'
import { untilWaiting } from '../../test-support/waiting.ts'

const TABLE = 'weld_log_grid'
const NONE: Arrangement = { hidden: [], order: [], open: [], dense: false }
/** On a table nobody has arranged for everybody. */
const OWN: OwnArrangement = { ...NONE, layout: null, shown: [] }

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
    arrangement: { ...OWN, ...over },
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
    const own = await readyPlace(app)
    await withoutColumn(harness().db, own, { view: 'qualification_grid', path: 'expiry_date' })
    const partyId = await newParty(own, 'main_contractor')
    const roleKeys = ['welding_engineer']
    const person = await newMember(app, harness().db, own, { roleKeys, partyId })
    const kept = { hidden: ['expiry_date'], order: ['expiry_date'] }
    const table = (): Promise<TableView> =>
      dataOf(person.page.view(own.projectId, 'qualification_grid'))
    const saved = await person.page.saveArrangement(own.projectId, 'qualification_grid', {
      person: person.user.id,
      arrangement: { ...OWN, ...kept },
    })
    expect(saved).toEqual(SAVED)
    expect((await table()).arrangement).toEqual({ ...NONE, ...kept })
    await dataOf(
      own.page.updateMember(own.projectId, {
        ...{ memberId: await memberIdOf(own, person.user), roleKeys: ['qc_engineer'] },
        ...{ partyId, expectActive: true },
      }),
    )
    const { columns, arrangement } = await table()
    expect(columns.map(({ path }) => path)).not.toContain('expiry_date')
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
      arrangement: OWN,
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
  const asked = { person: own.user.id, arrangement: { ...OWN, dense: true } }
  expect(await page.saveArrangement(own.projectId, TABLE, asked)).toEqual(SAVED)
  expect((await dataOf(page.view(own.projectId, TABLE))).arrangement.dense).toBe(true)
})

describe('on an arrangement for everybody', () => {
  const [FIRST, SECOND] = ['0123456789ab', '3f9a0c71be24']
  interface Shared {
    readonly id: string
    readonly hidden: readonly string[]
    readonly order?: readonly string[]
  }
  /** Puts one in force; null: as before anybody made one. */
  const arrangeAll = async (at: Place, shared: Shared | null): Promise<void> => {
    const document = structuredClone((await documentsOf(harness().db, at.projectId)).at(-1))
    const views = document?.['views'] as Record<string, Record<string, unknown>> | undefined
    const view = views?.[TABLE]
    if (document === undefined || view === undefined) throw new Error('no weld log')
    if (shared === null) delete view['layout']
    else view['layout'] = { order: [], ...shared }
    await forceDefinition(harness().db, at, document)
  }
  let shop: Place
  beforeAll(async () => {
    shop = await readyPlace(app)
  })
  const person = async (role: string, party: Parameters<typeof newParty>[1]): Promise<Person> =>
    newMember(app, harness().db, shop, { roleKeys: [role], partyId: await newParty(shop, party) })
  const inspects = (): Promise<Person> => person('qc_inspector', 'main_contractor')
  /** Sees few of the columns. */
  const tests = (): Promise<Person> => person('ndt_contractor', 'third_party')
  const read = ({ page }: Person): Promise<TableView> => dataOf(page.view(shop.projectId, TABLE))
  /** Of the answer as it is sent: the page passes over what it does not know yet. */
  const answerOf = async (who: Person): Promise<Readonly<Record<string, unknown>>> =>
    dataIn(await ask(app, who, shop.projectId, `/views/${TABLE}`))
  const send = async (who: Person, arrangement: object): Promise<unknown> =>
    ask(app, who, shop.projectId, `/views/${TABLE}/arrangement`, {
      person: who.user.id,
      arrangement,
    })
  /** What the page does when the person has made `next` of the table it was given. */
  const make = (who: Person, table: TableView, next: Partial<Arrangement>): Promise<unknown> =>
    send(who, ownArrangement(table, { ...table.arrangement, ...next }))
  const TAKEN = [200, { success: true, data: {}, error: null }]
  const moving = ({ columns }: TableView): readonly string[] =>
    columns.flatMap(({ path, frozen }) => (frozen === true ? [] : path))
  /** Those only `one` of the two sees. */
  const closedTo = async (other: Person, one: Person): Promise<readonly string[]> => {
    const theirs = moving(await read(other))
    return moving(await read(one)).filter((path) => !theirs.includes(path))
  }

  it('a person opens a hidden column for themselves alone, and all of them if they like', async () => {
    const [one, other] = [await inspects(), await inspects()]
    const [a = '', b = '', c = ''] = moving(await read(one)).slice(3)
    await arrangeAll(shop, { id: FIRST, hidden: [a, b] })
    const [table, others] = [await read(one), await answerOf(other)]
    expect(table.layout).toBe(FIRST)
    expect(table.arrangement).toEqual({ ...NONE, hidden: [a, b] })
    expect(await make(one, table, { hidden: [b, c] })).toEqual(TAKEN)
    expect((await read(one)).arrangement).toEqual({ ...NONE, hidden: [b, c] })
    expect(await make(one, await read(one), { hidden: [] })).toEqual(TAKEN)
    expect(await read(one)).toEqual({ ...table, arrangement: NONE })
    expect(await answerOf(other)).toEqual(others)
    // and back to what everybody has
    expect(await make(one, table, {})).toEqual(TAKEN)
    expect((await read(one)).arrangement).toEqual({ ...NONE, hidden: [a, b] })
  })

  it('one the person does not see starts hidden for them too once they do', async () => {
    const [narrow, wide] = [await tests(), await inspects()]
    const [seen = ''] = moving(await read(narrow))
    const [closed = ''] = await closedTo(narrow, wide)
    await arrangeAll(shop, { id: FIRST, hidden: [seen, closed] })
    const table = await read(narrow)
    expect(table.arrangement.hidden).toEqual([seen])
    expect(await make(narrow, table, { hidden: [] })).toEqual(TAKEN)
    expect((await answerOf(narrow))['arrangement']).toEqual(NONE)
    await dataOf(
      shop.page.updateMember(shop.projectId, {
        ...{ memberId: await memberIdOf(shop, narrow.user), roleKeys: ['qc_inspector'] },
        ...{ partyId: await newParty(shop, 'main_contractor'), expectActive: true },
      }),
    )
    expect((await answerOf(narrow))['arrangement']).toEqual({ ...NONE, hidden: [closed] })
  })

  it('so does one that was in the archive while they opened the others', async () => {
    const own = await readyPlace(app)
    const columns = designer(app, own, own)
    const { field } = await columns.add()
    const paths = moving(await dataOf(own.page.view(own.projectId, TABLE)))
    const other = paths.find((path) => path !== field) ?? ''
    await arrangeAll(own, { id: FIRST, hidden: [field, other] })
    await columns.archive(field)
    const table = await dataOf(own.page.view(own.projectId, TABLE))
    expect(table.arrangement.hidden).toEqual([other])
    const arrangement = ownArrangement(table, { ...table.arrangement, hidden: [] })
    const asked = { person: own.user.id, arrangement }
    expect(await own.page.saveArrangement(own.projectId, TABLE, asked)).toEqual(SAVED)
    await columns.restore(field)
    const after = await dataOf(own.page.view(own.projectId, TABLE))
    expect(after.columns.map(({ path }) => path)).toContain(field)
    expect(after.arrangement).toEqual({ ...NONE, hidden: [field] })
  })

  it('another one takes the place of what the person made, says so, and gives it back when it is undone', async () => {
    const [who, other] = [await inspects(), await inspects()]
    await arrangeAll(shop, null)
    const before = await read(who)
    const [a = '', b = '', c = ''] = moving(before).slice(3)
    const order = moving(before).toReversed()
    const group = before.columns.find(({ path }) => path === 'rt.report')?.top?.id ?? ''
    const [mine, kept] = [
      { hidden: [a], order },
      { open: [group], dense: true },
    ]
    // as a page of before 6b-6 saves it: neither which one it was made on, nor what is shown
    expect(await send(who, { ...mine, ...kept })).toEqual(TAKEN)
    expect((await answerOf(who))['arrangement']).toEqual({ ...mine, ...kept })

    await arrangeAll(shop, { id: FIRST, hidden: [b] })
    const reset = { ...NONE, ...kept, hidden: [b], wasReset: true }
    expect((await answerOf(who))['arrangement']).toEqual(reset)
    expect((await answerOf(other))['arrangement']).toEqual({ ...NONE, hidden: [b] })
    await arrangeAll(shop, null)
    expect((await answerOf(who))['arrangement']).toEqual({ ...mine, ...kept })

    // said until they arrange the table again, or say that they have read it; from then on it is theirs
    await arrangeAll(shop, { id: FIRST, hidden: [b] })
    expect(await make(who, await read(who), {})).toEqual(TAKEN)
    expect((await answerOf(who))['arrangement']).toEqual({ ...NONE, ...kept, hidden: [b] })
    await make(who, await read(who), { hidden: [b, c] })
    await arrangeAll(shop, { id: SECOND, hidden: [] })
    expect((await answerOf(who))['arrangement']).toEqual({ ...NONE, ...kept, wasReset: true })
    await arrangeAll(shop, { id: FIRST, hidden: [b] })
    expect((await answerOf(who))['arrangement']).toEqual({ ...NONE, ...kept, hidden: [b, c] })
  })

  it('what was under way when it came spoils neither it nor what was made on it', async () => {
    const who = await inspects()
    await arrangeAll(shop, { id: FIRST, hidden: [] })
    const old = await read(who)
    const [a = '', b = '', c = ''] = moving(old).slice(3)
    await arrangeAll(shop, { id: SECOND, hidden: [b] })
    // it is kept as what it is: made on the one before
    expect(await make(who, old, { hidden: [a] })).toEqual(TAKEN)
    expect((await answerOf(who))['arrangement']).toEqual({ ...NONE, hidden: [b], wasReset: true })
    await arrangeAll(shop, { id: FIRST, hidden: [] })
    expect((await answerOf(who))['arrangement']).toEqual({ ...NONE, hidden: [a] })

    await arrangeAll(shop, { id: SECOND, hidden: [b] })
    await make(who, await read(who), { hidden: [b, c] })
    const made = await answerOf(who)
    expect(made['arrangement']).toEqual({ ...NONE, hidden: [b, c] })
    expect(await make(who, old, { hidden: [a] })).toEqual(TAKEN)
    expect(await send(who, { ...NONE, hidden: [a] })).toEqual(TAKEN)
    expect(await answerOf(who)).toEqual(made)
    // nor what goes back to the arrangement of everybody, which is a wish like any other
    await make(who, await read(who), { hidden: [b] })
    expect(await make(who, old, { hidden: [a] })).toEqual(TAKEN)
    expect((await answerOf(who))['arrangement']).toEqual({ ...NONE, hidden: [b] })
  })

  it('names nothing the person does not see, neither when it is read nor when it is saved', async () => {
    const [narrow, wide] = [await tests(), await inspects()]
    const [seen = ''] = moving(await read(narrow))
    const closed = await closedTo(narrow, wide)
    expect(closed.length).toBeGreaterThan(0)
    await arrangeAll(shop, { id: FIRST, hidden: [seen] })
    const plain = await answerOf(narrow)
    await arrangeAll(shop, { id: FIRST, hidden: [seen, ...closed, 'no_such_column'] })
    // but for the stamp, which is that of another version
    expect(await answerOf(narrow)).toEqual({ ...plain, stamp: expect.any(String) as unknown })
    for (const shown of [closed, ['no_such_column']]) {
      expect(await send(narrow, { ...NONE, layout: FIRST, shown })).toEqual(TAKEN)
      expect((await answerOf(narrow))['arrangement']).toEqual({ ...NONE, hidden: [seen] })
      expect(await send(narrow, { ...NONE, layout: SECOND, shown })).toEqual(TAKEN)
      expect((await answerOf(narrow))['arrangement']).toEqual({ ...NONE, hidden: [seen] })
    }
    // made on one that is no more: that nothing seen has gone is said of a closed one as of none
    const late = await tests()
    for (const shown of [closed, ['no_such_column']]) {
      await send(late, { ...NONE, layout: SECOND, shown })
      expect((await answerOf(late))['arrangement']).toEqual({ ...NONE, hidden: [seen] })
    }
  })

  it('a tab from before it reads the table, and goes on saving', async () => {
    // what the page of before 6b-6 asks of the answer; what it does not know it passes over
    const [paths, column] = [z.array(z.string()), z.object({ path: z.string() })]
    const oldAnswer = z.object({
      columns: z.array(column),
      arrangement: z.object({ hidden: paths, order: paths, open: paths, dense: z.boolean() }),
    })
    const who = await inspects()
    await arrangeAll(shop, null)
    const [a = '', b = ''] = moving(await read(who)).slice(3)
    expect(await send(who, { ...NONE, hidden: [a] })).toEqual(TAKEN)
    expect(oldAnswer.parse(await answerOf(who)).arrangement).toEqual({ ...NONE, hidden: [a] })
    await arrangeAll(shop, { id: FIRST, hidden: [b] })
    expect(oldAnswer.parse(await answerOf(who)).arrangement).toEqual({ ...NONE, hidden: [b] })
    expect(await send(who, { ...NONE, hidden: [a, b], dense: true })).toEqual(TAKEN)
    expect((await answerOf(who))['arrangement']).toEqual({
      ...{ ...NONE, hidden: [b], dense: true, wasReset: true },
    })
  })
})
