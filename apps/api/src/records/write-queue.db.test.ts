// The queue of the page (apps/web/src/grid/write) on the real server and a real database (decision 0024 §4, part
// 6-3b-2): what two people type into one weld at the same time is all there, though answers are lost on the way. What
// the queue does with each answer is tested in the page, on a server that is made up.
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { ApiResult } from '../../../web/src/api/contract.ts'
import type { ReadRecord, RecordsClient } from '../../../web/src/api/records-client.ts'
import type { CellSpot } from '../../../web/src/grid/write/cell-spot.ts'
import { NOTHING_KEPT } from '../../../web/src/grid/write/keeper.ts'
import { createWriteStore, type WriteStore } from '../../../web/src/grid/write/write-store.ts'
import { loadCatalog } from '../packages/catalog.ts'
import { packagesDeps } from '../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import { installed, ownedProject } from '../test-support/installs.ts'
import {
  newMember,
  newParty,
  personOf,
  query,
  type Person,
  type Place,
} from '../test-support/people-db.ts'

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

type Client = Pick<RecordsClient, 'createRecord' | 'updateRecord'>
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
  }
}

const storeOf = ({ page, user }: Person, client: Client = page): WriteStore =>
  createWriteStore({
    ...{ client, person: user.id, project: place.projectId, newId: randomUUID },
    keeper: {
      open: () => Promise.resolve(NOTHING_KEPT),
      save: () => false,
      forget: () => undefined,
      close: () => undefined,
    },
    clock: {
      now: () => Date.now(),
      // the pauses are of the page's tests: here they are short
      after: (ms, run) => {
        const timer = setTimeout(run, ms / 100)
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
