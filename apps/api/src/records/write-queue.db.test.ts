// The queue of the page (apps/web/src/grid/write) on the real server and a real database (decision 0024 §4, part
// 6-3b-2): what two people type into one weld at the same time is all there, though answers are lost on the way. What
// the queue does with each answer is tested in the page, on a server that is made up.
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { ApiResult } from '../../../web/src/api/contract.ts'
import type { ReadRecord, RecordsClient } from '../../../web/src/api/records-client.ts'
import { linksAt, type CellSpot } from '../../../web/src/grid/write/cell-spot.ts'
import { NOTHING_KEPT } from '../../../web/src/grid/write/keeper.ts'
import {
  changeText,
  linkedAt,
  partsAfter,
  type LinkChange,
} from '../../../web/src/grid/write/link-change.ts'
import type { Lookup } from '../../../web/src/grid/write/lookup.ts'
import { createWriteStore, type WriteStore } from '../../../web/src/grid/write/write-store.ts'
import { loadCatalog } from '../packages/catalog.ts'
import { packagesDeps } from '../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import { call } from '../test-support/fakes.ts'
import { installed, ownedProject } from '../test-support/installs.ts'
import {
  memberIdOf,
  newMember,
  newParty,
  personOf,
  query,
  type Person,
  type Place,
} from '../test-support/people-db.ts'
import { registerUser } from '../test-support/projects.ts'

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
let app: Hono
let place: Place
let [builder, engineer] = [undefined, undefined] as unknown as [Person, Person]
let us = ''

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: packagesDeps(loadCatalog()) }).app
  const own = await ownedProject(app)
  await installed(app, own, ['core', 'welding', 'piping'])
  place = { ...own, page: personOf(app, own.user).page }
  us = await newParty(place, 'subcontractor')
  const staff = await newParty(place, 'main_contractor')
  const member = (role: string): Promise<Person> =>
    newMember(app, harness().db, place, { roleKeys: [role], partyId: staff })
  builder = await member('project_manager')
  engineer = await member('construction_engineer')
})
afterAll(async () => {
  await h?.close()
})

const SPOTS = {
  no: { field: 'weld_no', key: true },
  iso: { field: 'iso', link: true, key: true },
  size: { field: 'size_inch' },
  date: { field: 'weld_date' },
  heat: { field: 'sides.heat_no', item: 'side_1' },
  type: { field: 'weld_type' },
  company: { field: 'company', shares: true },
} as const satisfies Record<string, CellSpot>
type SpotName = keyof typeof SPOTS
const VIEW = {
  ...{ id: 'log', type: 'weld', spots: Object.values(SPOTS) },
  columns: ['weld_no', 'iso', 'size_inch', 'weld_date', 'side_1.heat_no', 'weld_type', 'company'],
}

const dataOf = <T>(result: ApiResult<T>): T => {
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.data
}
const drawing = async (iso_no: string): Promise<string> => {
  const id = randomUUID()
  const values = { iso_no, revision: '0', fabrication_company: us }
  const frame = { requestId: randomUUID(), person: builder.user.id }
  dataOf(await builder.page.createRecord(place.projectId, 'isometric', { ...frame, id, values }))
  return id
}
const read = async (id: string): Promise<ReadRecord> =>
  dataOf(await builder.page.record(place.projectId, 'weld', id))

type Client = Pick<RecordsClient, 'createRecord' | 'updateRecord' | 'resolve' | 'options'>
/** Every so many-th answer does not come back; the server has done what it was asked. */
function losing(client: Client, every: number): Client {
  let count = 0
  const lose = async <T>(asked: Promise<ApiResult<T>>): Promise<ApiResult<T>> => {
    count += 1
    const isLost = count % every === 0
    const answer = await asked
    const lost = { code: 'network_error', fields: [], retryAfterSeconds: null } as const
    return isLost ? { ok: false, error: lost } : answer
  }
  return {
    createRecord: (...asked) => lose(client.createRecord(...asked)),
    updateRecord: (...asked) => lose(client.updateRecord(...asked)),
    resolve: (...asked) => lose(client.resolve(...asked)),
    options: (...asked) => lose(client.options(...asked)),
  }
}

const storeOf = ({ page, user }: Person, client: Client = page): WriteStore =>
  createWriteStore({
    ...{ person: user.id, project: place.projectId, newId: randomUUID },
    // What is undone has its own tests (undo-queue.db.test.ts).
    client: {
      ...client,
      revertOperation: (...asked) => page.revertOperation(...asked),
      judgeDoubt: (...asked) => page.judgeDoubt(...asked),
      proposals: page.proposals,
    },
    keeper: {
      open: () => Promise.resolve(NOTHING_KEPT),
      save: () => false,
      forget: () => undefined,
      close: () => undefined,
    },
    clock: {
      now: () => Date.now(),
      // The pauses are of the page's tests: here they are short. Not how long an answer is waited for (20 seconds): a
      // computer that is busy would have every one of them given up, and asked for once more without an end.
      after: (ms, run) => {
        const timer = setTimeout(run, ms < 20_000 ? ms / 100 : ms)
        return () => {
          clearTimeout(timer)
        }
      },
    },
  })
/** Types into the weld as the person sees it. */
const typing =
  (store: WriteStore, row: () => ReadRecord) =>
  (spot: SpotName, value: string | number): void => {
    const at = { view: VIEW, record: row().id, spot: SPOTS[spot], row: row() }
    store.write(at, { text: String(value), value })
  }
const isDone = (...stores: readonly WriteStore[]): Promise<void> =>
  vi.waitFor(
    () => {
      expect(stores.map((store) => store.seen().waiting)).toEqual(stores.map(() => 0))
    },
    { timeout: 20_000, interval: 5 },
  )
/** Values of a field in the history of the record, the oldest first. */
const written = async (id: string, field: string): Promise<readonly unknown[]> =>
  (
    await query<{ readonly new_value: unknown }>(
      harness().db,
      'select new_value from record_change where record_id = $1 and path = $2 order by seq',
      [id, field],
    )
  ).map(({ new_value }) => new_value)

describe('two people in one weld', () => {
  it('both have all they typed, each value once, though answers are lost', async () => {
    const iso = await drawing('ISO-1')
    const id = randomUUID()
    const [one, two] = [
      storeOf(builder, losing(builder.page, 4)),
      storeOf(engineer, losing(engineer.page, 3)),
    ]
    const values = { company: us, iso, no: 'W01', type: 'bw', size: 1 } as const
    const cells = Object.entries(values).map(([name, value]) => ({
      ...{ spot: SPOTS[name as SpotName], text: String(value), value },
    }))
    one.create({ view: VIEW, record: id }, cells)
    await isDone(one)
    expect(one.seen().problems).toEqual([])
    // Both have the weld as it was then: nobody reads the list again.
    const then = await read(id)
    const [mine, theirs] = [typing(one, () => then), typing(two, () => then)]
    const ROUNDS = 8
    // Twice in a row overtaken: asked, and they say that theirs goes
    const bothSaved = (): Promise<void> =>
      vi.waitFor(
        () => {
          for (const store of [one, two]) for (const p of store.seen().problems) store.insist(p.id)
          expect([one.seen().unsaved, two.seen().unsaved]).toEqual([0, 0])
        },
        { timeout: 20_000, interval: 10 },
      )
    for (let i = 1; i <= ROUNDS; i += 1) {
      mine('size', i + 1)
      theirs('date', `2026-12-0${String(i)}`)
      await new Promise((next) => setTimeout(next, i % 3 === 0 ? 40 : 5))
      // While an answer is awaited the last value alone waits: halfway everything has arrived once.
      if (i === ROUNDS / 2) await bothSaved()
    }
    await bothSaved()
    expect((await read(id)).values).toMatchObject({
      ...{ size_inch: ROUNDS + 1, weld_date: `2026-12-0${String(ROUNDS)}` },
    })
    for (const field of ['size_inch', 'weld_date']) {
      const all = await written(id, field)
      expect(all.length).toBeGreaterThan(1)
      expect(new Set(all).size, field).toBe(all.length)
      expect(all, field).toEqual([...all].sort())
    }
    // each saw what the other did
    expect([one, two].some((store) => store.seen().meanwhile.has(id))).toBe(true)
  })

  it('in the same cell the second is asked, sees what the first wrote, and nothing is written over unasked', async () => {
    const iso = await drawing('ISO-2')
    const id = randomUUID()
    const frame = { requestId: randomUUID(), person: builder.user.id }
    const values = { company: us, iso: { id: iso }, weld_no: 'W01', weld_type: 'bw' }
    dataOf(await builder.page.createRecord(place.projectId, 'weld', { ...frame, id, values }))
    const then = await read(id)
    const [one, two] = [storeOf(builder), storeOf(engineer)]
    typing(one, () => then)('heat', 'H-1')
    await isDone(one)
    typing(two, () => then)('heat', 'H-2')
    await isDone(two)
    const [problem] = two.seen().problems
    expect(problem).toMatchObject({
      record: id,
      trouble: { asks: 'cell' },
      cells: [{ text: 'H-2' }],
    })
    expect(two.seen().rowOf(then, VIEW.id)).toMatchObject({
      ...{ version: 2, values: { sides: { side_1: { heat_no: 'H-1' } } } },
    })
    expect(await written(id, 'sides.heat_no')).toEqual(['H-1'])
    two.insist(problem?.id ?? '')
    await isDone(two)
    expect(await written(id, 'sides.heat_no')).toEqual(['H-1', 'H-2'])
    expect(two.seen().problems).toEqual([])
  })

  it('the definition changes while a write is on its way: only what somebody else has done is asked about', async () => {
    const iso = await drawing('ISO-OWN-1')
    const next = await drawing('ISO-OWN-2')
    for (const [spot, value, isTheirs] of [
      ['no', 'W02', false],
      ['date', '2026-12-01', false],
      // The number hangs on the drawing, and a list of before does not have what they have linked it to.
      ['iso', next, false],
      ['date', '2026-12-01', true],
    ] as const) {
      const id = randomUUID()
      const frame = { requestId: randomUUID(), person: builder.user.id }
      const weld_no = `W-${id.slice(0, 8)}`
      const values = { company: us, iso: { id: iso }, weld_no, weld_type: 'bw' }
      dataOf(await builder.page.createRecord(place.projectId, 'weld', { ...frame, id, values }))
      const then = await read(id)
      const store = storeOf(builder)
      await vi.waitFor(() => {
        expect(store.isRead()).toBe(true)
      })
      typing(store, () => then)(spot, spot === 'no' ? `${weld_no}-A` : value)
      // It has gone already.
      store.forgetRead()
      const turn = store.turn()
      await isDone(store)
      if (isTheirs) {
        const [other, now] = [storeOf(engineer), await read(id)]
        typing(other, () => now)('heat', 'H-9')
        await isDone(other)
      }
      // The list was read before the first of them was written.
      store.saw(VIEW, [then], turn)
      typing(store, () => store.seen().rowOf<ReadRecord>(then, VIEW.id))('no', `${weld_no}-B`)
      await isDone(store)
      const name = `${spot} ${String(isTheirs)}`
      expect(
        store.seen().problems.map(({ trouble }) => trouble?.asks),
        name,
      ).toEqual(isTheirs ? ['beside'] : [])
      expect((await read(id)).values['weld_no'], name).toBe(isTheirs ? weld_no : `${weld_no}-B`)
    }
  })

  it('a link, and a number that is taken: listed with the record that has it', async () => {
    const [iso, other] = [await drawing('ISO-3'), await drawing('ISO-4')]
    const open = async (weld_no: string): Promise<ReadRecord> => {
      const id = randomUUID()
      const frame = { requestId: randomUUID(), person: builder.user.id }
      const values = { company: us, iso: { id: iso }, weld_no, weld_type: 'bw' }
      dataOf(await builder.page.createRecord(place.projectId, 'weld', { ...frame, id, values }))
      return read(id)
    }
    const [first, second] = [await open('W01'), await open('W02')]
    const store = storeOf(builder)
    const type = typing(store, () => second)
    type('no', 'W01')
    await isDone(store)
    expect(store.seen().problems).toMatchObject([
      { trouble: { code: 'key_taken', holder: { id: first.id } }, cells: [{ text: 'W01' }] },
    ])
    type('no', 'W03')
    type('iso', other)
    // the drawing it has now is no change
    await isDone(store)
    type('iso', other)
    await isDone(store)
    expect(store.seen().problems).toEqual([])
    expect(await read(second.id)).toMatchObject({ key: 'ISO-4 / W03', version: 3 })
  })
})

describe('names that are typed', () => {
  const NAMED = {
    iso: SPOTS.iso,
    spool: { field: 'spool', link: true, key: true, within: ['iso'] },
    root: { field: 'welders', link: true, slot: 0 },
    cap: { field: 'welders', link: true, slot: 2 },
  } as const satisfies Record<string, CellSpot>
  const PATHS = { iso: 'iso', spool: 'spool', root: 'welders[0]', cap: 'welders[2]' } as const
  const TABLE = {
    ...{ id: 'names', type: 'weld', spots: Object.values(NAMED) },
    columns: Object.values(PATHS),
  }
  const add = async (type: string, values: object): Promise<string> => {
    const id = randomUUID()
    const frame = { requestId: randomUUID(), person: builder.user.id }
    dataOf(await builder.page.createRecord(place.projectId, type, { ...frame, id, values }))
    return id
  }
  /** Types a number into the weld as the table shows it now. */
  const naming =
    (store: WriteStore, row: ReadRecord) =>
    (spot: keyof typeof NAMED, text: string): void => {
      const look = { path: PATHS[spot], of: 'link', parts: [{ text }] } as const
      const at = { view: TABLE, record: row.id, spot: NAMED[spot] }
      store.lookUp({ ...at, row: store.seen().rowOf(row, TABLE.id) }, { text, look })
    }
  const isLookedUp = (store: WriteStore): Promise<void> => isDone(store)

  it('a drawing, a spool of that drawing and two welders, though answers are lost', async () => {
    const [iso, next] = [await drawing('ISO-11'), await drawing('ISO-12')]
    const spool = await add('spool', { iso: { id: iso }, spool_no: 'SP-01', company: us })
    const other = await add('spool', { iso: { id: next }, spool_no: 'SP-01', company: us })
    const welders = await Promise.all(
      ['K-101', 'K-102'].map((welder_no) => add('welder', { welder_no, name: 'Ad', company: us })),
    )
    const values = { company: us, iso: { id: iso }, weld_no: 'W01', weld_type: 'bw' }
    const id = await add('weld', { ...values, spool: { id: spool } })
    const store = storeOf(builder, losing(builder.page, 3))
    const type = naming(store, await read(id))
    type('iso', 'iso-12')
    type('spool', 'SP-01')
    type('root', 'K-101')
    type('cap', 'k-102')
    type('root', 'K-10')
    await isLookedUp(store)
    // The spool of the row is of the first drawing: the person is asked, and the new one waits.
    const byCode = (code: string): string =>
      store.seen().problems.find(({ trouble }) => trouble?.code === code)?.id ?? 'no such problem'
    expect(
      store
        .seen()
        .problems.map(({ trouble }) => trouble?.code)
        .toSorted(),
    ).toEqual([...['link_mismatch', 'link_not_found']])
    expect(store.seen().heldUp).toBe(1)
    store.emptyBeside(byCode('link_mismatch'), [NAMED.spool])
    await isLookedUp(store)
    store.drop(byCode('link_not_found'))
    expect(store.seen().unsaved).toBe(0)
    const { values: now } = await read(id)
    expect(now).toMatchObject({
      iso: { items: [{ id: next }] },
      spool: { items: [{ id: other }] },
      welders: { items: [{ slot: 2, id: welders[1] }] },
    })
    // As it was opened, emptied with the drawing, and the one that was typed.
    expect((await written(id, 'spool')).map((value) => value === null)).toEqual([
      ...[false, true, false],
    ])
  })

  it('nothing is looked up for somebody who is not signed in here any more', async () => {
    const iso = await drawing('ISO-13')
    const id = await add('weld', { company: us, iso: { id: iso }, weld_no: 'W01', weld_type: 'bw' })
    const store = storeOf({ ...builder, page: engineer.page })
    naming(store, await read(id))('root', 'K-101')
    await vi.waitFor(() => {
      expect(store.seen().halted).toBe('person_changed')
    })
    expect(store.seen().unsaved).toBe(1)
  })

  it('nor when that is nobody of the project: the numbers wait, and go when the first is back', async () => {
    const outsider = personOf(app, await registerUser(app))
    const iso = await drawing('ISO-14')
    await add('welder', { welder_no: 'K-141', name: 'Ad', company: us })
    const id = await add('weld', { company: us, iso: { id: iso }, weld_no: 'W01', weld_type: 'bw' })
    let { page } = outsider
    const client: Client = {
      createRecord: (...asked) => page.createRecord(...asked),
      updateRecord: (...asked) => page.updateRecord(...asked),
      resolve: (...asked) => page.resolve(...asked),
      options: (...asked) => page.options(...asked),
    }
    const store = storeOf(builder, client)
    const type = naming(store, await read(id))
    type('root', 'K-141')
    type('cap', 'K-141')
    await vi.waitFor(() => {
      expect(store.seen().halted).toBe('person_changed')
    })
    expect(store.seen()).toMatchObject({ unsaved: 2, problems: [] })
    ;({ page } = builder)
    store.resume()
    await isLookedUp(store)
    expect(store.seen()).toMatchObject({ unsaved: 0, problems: [] })
    expect(await linksOf(id)).toHaveLength(2)
  })
})

/** What stands in the places of the welders. */
const linksOf = async (id: string): Promise<readonly { readonly id: string }[]> => {
  const { welders } = (await read(id)).values
  return (welders as { readonly items: readonly { readonly id: string }[] }).items
}

describe('a field with more links than a box takes (decision 0032, Y11)', () => {
  const SPOT = { field: 'qualified_wps', link: true, many: true } as const satisfies CellSpot
  const CARD = { id: 'log|card|welder', type: 'welder', spots: [SPOT], columns: ['qualified_wps'] }
  const adding = async (type: string, values: object): Promise<string> => {
    const [id, requestId] = [randomUUID(), randomUUID()]
    const frame = { requestId, person: builder.user.id, id, values }
    dataOf(await builder.page.createRecord(place.projectId, type, frame))
    return id
  }
  const readWelder = async (id: string): Promise<ReadRecord> =>
    dataOf(await builder.page.record(place.projectId, 'welder', id))
  /** Each link by its own id: one that is taken out and put in again is another one. */
  const linksIn = ({ values }: ReadRecord): readonly string[] =>
    linksAt(values, SPOT)
      .map(({ link, id }) => `${link} ${id}`)
      .toSorted()

  it('only what was added and taken out goes to the server, and what another person did since stays', async () => {
    const wps: string[] = []
    // One after another: of one person the server takes only a few at a time.
    for (let n = 0; n < 28; n += 1)
      wps.push(
        await adding('wps', {
          ...{ wps_no: `WPS-${String(n)}`, owner: us, process: ['gtaw'], status: 'draft' },
        }),
      )
    const [mine = '', theirs = '', typed = '', ...linked] = wps
    const id = await adding('welder', {
      ...{ welder_no: 'K-25', name: 'Ad', company: us },
      qualified_wps: { add: linked.map((to) => ({ id: to })) },
    })
    const then = await readWelder(id)
    expect(linksIn(then)).toHaveLength(25)
    const sent: unknown[] = []
    const store = storeOf(builder, {
      createRecord: (...asked) => builder.page.createRecord(...asked),
      updateRecord: (...asked) => {
        sent.push(asked[3].changes)
        return builder.page.updateRecord(...asked)
      },
      resolve: (...asked) => builder.page.resolve(...asked),
      options: (...asked) => builder.page.options(...asked),
    })
    const [out, theirsOut] = linkedAt(then.values, SPOT)
    if (out === undefined || theirsOut === undefined) throw new Error('nothing is linked')

    // Somebody else puts one in and takes one out while the list is open.
    const linkOf = (to: string): string =>
      linksAt(then.values, SPOT).find((one) => one.id === to)?.link ?? ''
    dataOf(
      await builder.page.updateRecord(place.projectId, 'welder', id, {
        ...{ requestId: randomUUID(), person: builder.user.id, version: then.version },
        changes: { qualified_wps: { add: [{ id: theirs }], remove: [linkOf(theirsOut.id)] } },
      }),
    )

    // As its number is shown: whoever types it in full means that one.
    const chosen = dataOf(
      await builder.page.options(place.projectId, 'welder', {
        ...{ field: 'qualified_wps', for: 'write', ids: [typed] },
      }),
    )
    const change: LinkChange = {
      added: [{ id: mine, name: 'WPS-0' }],
      removed: [{ id: out.id, name: out.name ?? '' }],
      typed: chosen.options[0]?.label ?? '',
    }
    const parts = partsAfter(change, linkedAt(then.values, SPOT)) ?? []
    store.lookUp(
      { view: CARD, record: id, spot: SPOT, row: then },
      {
        text: changeText(change),
        look: { path: 'qualified_wps', of: 'link', parts },
        ...{ isChange: true, links: linksAt(then.values, SPOT) },
      },
    )
    await isDone(store)
    const [asked] = store.seen().problems
    expect(asked?.trouble).toMatchObject({ code: 'version_conflict', asks: 'cell' })
    store.insist(asked?.id ?? '')
    await isDone(store)
    expect(store.seen().problems).toEqual([])
    for (const changes of sent) {
      expect(changes).toMatchObject({ qualified_wps: { remove: [linkOf(out.id)] } })
      expect(JSON.stringify(changes)).not.toContain('replace')
    }

    const now = await readWelder(id)
    const gone = new Set([out.id, theirsOut.id].map((to) => `${linkOf(to)} ${to}`))
    const stayed = linksIn(then).filter((one) => !gone.has(one))
    expect(linksIn(now)).toEqual(expect.arrayContaining([...stayed]))
    expect(new Set(linkedAt(now.values, SPOT).map((one) => one.id))).toEqual(
      new Set([
        ...linked.filter((to) => to !== out.id && to !== theirsOut.id),
        ...[mine, theirs, typed],
      ]),
    )
  })
})

describe('a number that waits while the welder it means is changed', () => {
  const ROOT = { field: 'welders', link: true, slot: 0 } as const satisfies CellSpot
  const TABLE = { id: 'welders', type: 'weld', spots: [ROOT], columns: ['welders[0]'] }
  const frameOf = ({ user }: Person): { readonly requestId: string; readonly person: string } => ({
    ...{ requestId: randomUUID(), person: user.id },
  })
  const add = async (type: string, values: object): Promise<string> => {
    const id = randomUUID()
    dataOf(
      await builder.page.createRecord(place.projectId, type, { ...frameOf(builder), id, values }),
    )
    return id
  }
  const welder = (welder_no: string): Promise<string> =>
    add('welder', { welder_no, name: 'Ad', company: us })
  const weld = async (iso_no: string): Promise<ReadRecord> => {
    const iso = { id: await drawing(iso_no) }
    return read(await add('weld', { company: us, iso, weld_no: 'W01', weld_type: 'bw' }))
  }
  const renumber = async (id: string, welder_no: string): Promise<void> => {
    const at = [place.projectId, 'welder', id] as const
    const { version } = dataOf(await builder.page.record(...at))
    const changes = { welder_no }
    dataOf(await builder.page.updateRecord(...at, { ...frameOf(builder), version, changes }))
  }
  const remove = async (id: string): Promise<void> => {
    const at = [place.projectId, 'welder', id] as const
    dataOf(await builder.page.deleteRecord(...at, { ...frameOf(builder), version: 1 }))
  }
  /** Something is done after the number is looked up and before it is written; `before`: before it is looked up. */
  const between = (
    { page }: Person,
    work: () => Promise<void>,
    before: 'updateRecord' | 'resolve' = 'updateRecord',
  ): Client => {
    let isDone_ = false
    const once = async (): Promise<void> => {
      if (isDone_) return
      isDone_ = true
      await work()
    }
    return {
      createRecord: (...asked) => page.createRecord(...asked),
      options: (...asked) => page.options(...asked),
      resolve: async (...asked) => {
        if (before === 'resolve') await once()
        return page.resolve(...asked)
      },
      updateRecord: async (...asked) => {
        if (before === 'updateRecord') await once()
        return page.updateRecord(...asked)
      },
    }
  }
  const type = (store: WriteStore, row: ReadRecord, text: string, chosen?: string): void => {
    const part = chosen === undefined ? { text } : { text, id: chosen }
    const look: Lookup = {
      ...({ path: 'welders[0]', of: 'link' } as const),
      parts: [part],
      ...(chosen === undefined ? {} : { isChosen: true }),
    }
    store.lookUp({ view: TABLE, record: row.id, spot: ROOT, row }, { text, look })
  }
  const problemsOf = (store: WriteStore): readonly unknown[] =>
    store.seen().problems.map(({ trouble, cells }) => [trouble?.code, cells[0]?.text])

  it.each(['updateRecord', 'resolve'] as const)(
    'it is deleted before %s: nothing is linked, and that is said of the cell and not of the weld',
    async (before) => {
      const no = before === 'resolve' ? 'K-301' : 'K-302'
      const [row, id] = [await weld(`ISO-${no}`), await welder(no)]
      const store = storeOf(
        builder,
        between(builder, () => remove(id), before),
      )
      type(store, row, no)
      await isDone(store)
      expect(problemsOf(store)).toEqual([['link_not_found', no]])
      expect(await linksOf(row.id)).toEqual([])
      // The same number once more, by now of another one: that one is meant.
      const next = await welder(no)
      type(store, row, no)
      await isDone(store)
      expect(problemsOf(store)).toEqual([])
      expect(await linksOf(row.id)).toMatchObject([{ id: next }])
    },
  )

  it('it has another number by the time it is written, or looked up: it is still the one that was meant', async () => {
    for (const before of ['updateRecord', 'resolve'] as const) {
      const no = before === 'resolve' ? 'K-311' : 'K-312'
      const [row, id] = [await weld(`ISO-${no}`), await welder(no)]
      const store = storeOf(
        builder,
        between(builder, () => renumber(id, `${no}9`), before),
      )
      type(store, row, no)
      await isDone(store)
      expect(problemsOf(store)).toEqual([])
      expect(await linksOf(row.id)).toMatchObject([{ id, key: `${no}9` }])
    }
  })

  it('its number is of somebody else by now: a typed one means who has it, a chosen one who was chosen', async () => {
    const [first, second] = [await weld('ISO-K-321'), await weld('ISO-K-322')]
    const chosen = await welder('K-321')
    let next = ''
    const store = storeOf(
      builder,
      between(
        builder,
        async () => {
          await renumber(chosen, 'K-3219')
          next = await welder('K-321')
        },
        'resolve',
      ),
    )
    type(store, first, 'K-321')
    await isDone(store)
    type(store, second, 'K-32', chosen)
    await isDone(store)
    expect(problemsOf(store)).toEqual([])
    expect(await linksOf(first.id)).toMatchObject([{ id: next, key: 'K-321' }])
    expect(await linksOf(second.id)).toMatchObject([{ id: chosen, key: 'K-3219' }])
  })

  /** Somebody who may write welds until their role is changed. */
  const helper = async (): Promise<{
    readonly who: Person
    readonly become: (roleKeys: readonly string[], isMember?: boolean) => Promise<void>
    readonly leave: () => Promise<void>
  }> => {
    const partyId = await newParty(place, 'main_contractor')
    const who = await newMember(app, harness().db, place, {
      ...{ roleKeys: ['construction_engineer'], partyId },
    })
    const memberId = await memberIdOf(place, who.user)
    return {
      who,
      become: async (roleKeys, isMember = true) => {
        const change = { memberId, expectActive: isMember, roleKeys, partyId }
        dataOf(await place.page.updateMember(place.projectId, change))
      },
      leave: async () => {
        dataOf(await place.page.deactivateMember(place.projectId, memberId))
      },
    }
  }

  it.each(['resolve', 'updateRecord'] as const)(
    'the person may only read by the time of %s: nothing is written, the text stays with why',
    async (before) => {
      const no = before === 'resolve' ? 'K-331' : 'K-332'
      const [row, { who, become }] = [await weld(`ISO-${no}`), await helper()]
      await welder(no)
      const store = storeOf(
        who,
        between(who, () => become(['read_only']), before),
      )
      type(store, row, no)
      await isDone(store)
      const why = before === 'resolve' ? 'field_read_only' : 'forbidden'
      expect(problemsOf(store)).toEqual([[why, no]])
      expect(await linksOf(row.id)).toEqual([])
      expect(store.seen().halted).toBeNull()
    },
  )

  it('the person is not in the project any more: it is not said that the weld is gone, and back again it goes', async () => {
    const [row, { who, leave, become }] = [await weld('ISO-K-341'), await helper()]
    const id = await welder('K-341')
    const store = storeOf(who, between(who, leave, 'resolve'))
    type(store, row, 'K-341')
    await isDone(store)
    expect(problemsOf(store)).toEqual([['lookup_closed', 'K-341']])
    await become(['construction_engineer'], false)
    store.retry(store.seen().problems[0]?.id ?? '')
    await isDone(store)
    expect(problemsOf(store)).toEqual([])
    expect(await linksOf(row.id)).toMatchObject([{ id }])
  })
})

it('whoever has signed in instead is told so by every route that is asked for somebody, member or not', async () => {
  const outsider = personOf(app, await registerUser(app))
  const [id, requestId] = [randomUUID(), randomUUID()]
  const frame = { requestId, person: builder.user.id }
  const { projectId } = place
  const answers = [
    outsider.page.createRecord(projectId, 'weld', { ...frame, id, values: {} }),
    outsider.page.updateRecord(projectId, 'weld', id, { ...frame, version: 1, changes: {} }),
    outsider.page.deleteRecord(projectId, 'weld', id, { ...frame, version: 1 }),
    outsider.page.restoreRecord(projectId, 'weld', id, frame),
    outsider.page.resolve(projectId, 'weld', {
      ...{ field: 'spool', person: builder.user.id, resolve: [{ text: 'SP-01' }] },
    }),
  ]
  const url = `/api/projects/${projectId}`
  const { cookie } = outsider.user
  const items = [{ op: 'update', id, version: 1, changes: { weld_no: 'W01' } }]
  const raw = await Promise.all([
    call(app, `${url}/records/weld/batch`, { cookie, body: { ...frame, items } }),
    call(app, `${url}/operations/${id}/revert`, { cookie, body: frame }),
  ])
  const codes = (await Promise.all(answers)).map((one) => (one.ok ? 'done' : one.error.code))
  for (const res of raw) codes.push(((await res.json()) as { error: { code: never } }).error.code)
  expect(codes).toEqual(codes.map(() => 'person_changed'))
  // For themselves it is still not there.
  const own = { requestId, person: outsider.user.id, id, values: {} }
  expect(await outsider.page.createRecord(projectId, 'weld', own)).toMatchObject({
    error: { code: 'not_found' },
  })
})
