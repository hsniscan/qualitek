// Undoing in the queue of the page (apps/web/src/grid/write) on the real server and a real database (decision 0029,
// part 6-4a-1): what two people do to one weld, answers that are lost, rights that change and a number that goes back.
// What the page does with each answer is tested there, on a server that is made up.
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import type { SkipCode, Undid } from '@qualitek/engine'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { ApiResult } from '../../../web/src/api/contract.ts'
import type { ReadRecord } from '../../../web/src/api/records-client.ts'
import { valueAt, type CellSpot } from '../../../web/src/grid/write/cell-spot.ts'
import { NOTHING_KEPT } from '../../../web/src/grid/write/keeper.ts'
import { UNDO_REFUSALS, UNDO_SKIPS, type UndoCode } from '../../../web/src/grid/write/undo-codes.ts'
import type { Notice } from '../../../web/src/grid/write/undo-notice.ts'
import {
  createWriteStore,
  type WriteClient,
  type WriteStore,
} from '../../../web/src/grid/write/write-store.ts'
import { loadCatalog } from '../packages/catalog.ts'
import { packagesDeps } from '../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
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

// Whatever the engine may say has a sentence on the page: a new code does not compile here.
type Refusal = Exclude<Undid['outcome'], 'reverted' | 'replayed' | 'person_changed'>
const SKIPS: Readonly<Record<SkipCode, UndoCode>> = UNDO_SKIPS
const REFUSALS: Readonly<Record<Exclude<Refusal, 'request_taken'>, UndoCode>> = UNDO_REFUSALS

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
let app: Hono
let place: Place
let [builder, engineer] = [undefined, undefined] as unknown as [Person, Person]
let [us, staff] = ['', '']

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: packagesDeps(loadCatalog()) }).app
  const own = await ownedProject(app)
  await installed(app, own, ['core', 'welding', 'piping'])
  place = { ...own, page: personOf(app, own.user).page }
  us = await newParty(place, 'subcontractor')
  staff = await newParty(place, 'main_contractor')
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
  size: { field: 'size_inch' },
  date: { field: 'weld_date' },
  heat: { field: 'sides.heat_no', item: 'side_1' },
  company: { field: 'company', shares: true },
  root: { field: 'welders', link: true, slot: 0 },
} as const satisfies Record<string, CellSpot>
type SpotName = keyof typeof SPOTS
const VIEW = {
  ...{ id: 'log', type: 'weld', spots: Object.values(SPOTS) },
  columns: ['weld_no', 'size_inch', 'weld_date', 'side_1.heat_no', 'company', 'welders[0]'],
}

const dataOf = <T>(result: ApiResult<T>): T => {
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.data
}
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
let count = 0
const weld = async (values: object = {}): Promise<ReadRecord> => {
  count += 1
  const drawing = { iso_no: `ISO-U${String(count)}`, revision: '0', fabrication_company: us }
  const iso = { id: await add('isometric', drawing) }
  const own = { company: us, iso, weld_no: 'W01', weld_type: 'bw', size_inch: 4, ...values }
  return read(await add('weld', own))
}
const read = async (id: string): Promise<ReadRecord> =>
  dataOf(await builder.page.record(place.projectId, 'weld', id))
const at = (row: ReadRecord, spot: SpotName): unknown => valueAt(row.values, SPOTS[spot])

const storeOf = ({ page, user }: Person, client: WriteClient = page): WriteStore =>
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
/** Every so many-th answer does not come back; the server has done what it was asked. */
function losing(client: WriteClient, every: number): WriteClient {
  let asks = 0
  const lose = async <T>(asked: Promise<ApiResult<T>>): Promise<ApiResult<T>> => {
    asks += 1
    const isLost = asks % every === 0
    const answer = await asked
    const lost = { code: 'network_error', fields: [], retryAfterSeconds: null } as const
    return isLost ? { ok: false, error: lost } : answer
  }
  return {
    createRecord: (...asked) => lose(client.createRecord(...asked)),
    updateRecord: (...asked) => lose(client.updateRecord(...asked)),
    revertOperation: (...asked) => lose(client.revertOperation(...asked)),
    resolve: (...asked) => client.resolve(...asked),
    options: (...asked) => client.options(...asked),
  }
}
/** Types into the weld as the table of the person has it. */
const typing =
  (store: WriteStore, row: ReadRecord) =>
  (spot: SpotName, value: string | number | null): void => {
    const seen = store.seen().rowOf(row, VIEW.id)
    store.write(
      { view: VIEW, record: row.id, spot: SPOTS[spot], row: seen },
      { text: String(value ?? ''), value },
    )
  }
const isDone = (...stores: readonly WriteStore[]): Promise<void> =>
  vi.waitFor(
    () => {
      expect(stores.map((store) => store.seen().unsaved)).toEqual(stores.map(() => 0))
    },
    { timeout: 20_000, interval: 5 },
  )
const noticeOf = (store: WriteStore): Notice | null => store.seen().undoIn(VIEW.id).notice
/** Values of a field in the history of the record, the oldest first. */
const written = async (id: string, path: string): Promise<readonly unknown[]> =>
  (
    await query<{ readonly new_value: unknown }>(
      harness().db,
      'select new_value from record_change where record_id = $1 and path = $2 order by seq',
      [id, path],
    )
  ).map(({ new_value }) => new_value)

describe('one person', () => {
  it('undoes and does again what was typed, though answers are lost, and each once', async () => {
    const row = await weld()
    const store = storeOf(builder, losing(builder.page, 2))
    const type = typing(store, row)
    type('size', 6)
    type('heat', 'H-1')
    type('size', 8)
    await isDone(store)
    for (const way of ['undo', 'undo', 'undo', 'redo', 'redo', 'redo', 'undo'] as const)
      store[way](VIEW)
    await isDone(store)
    const now = await read(row.id)
    expect([at(now, 'size'), at(now, 'heat')]).toEqual([4, 'H-1'])
    // typed over before it was sent, 6 and 8 are one step: two of the presses find nothing
    const sizes = await written(row.id, 'size_inch')
    expect(new Set(sizes)).toEqual(new Set([4, 8]))
    expect(noticeOf(store)).toMatchObject({ way: 'undo', stayed: null })
    const kinds = await query<{ readonly kind: string }>(
      harness().db,
      `select o.kind from operation o where exists (
         select 1 from record_change c where c.operation_id = o.id and c.record_id = $1)
       order by o.created_at`,
      [row.id],
    )
    expect(kinds.filter(({ kind }) => kind === 'revert')).toHaveLength(5)
  })

  it('a number goes back, and a cell beside it that was typed meanwhile is written without a question', async () => {
    const row = await weld()
    const store = storeOf(builder)
    const type = typing(store, row)
    type('no', 'W77')
    await isDone(store)
    store.undo(VIEW)
    type('no', 'W78')
    type('size', 10)
    await isDone(store)
    expect(store.seen().problems).toEqual([])
    const now = await read(row.id)
    expect([now.key?.endsWith('W78'), at(now, 'size')]).toEqual([true, 10])
    // the size, the second number and its undoing: all the way back
    for (let i = 0; i < 2; i += 1) store.undo(VIEW)
    await isDone(store)
    expect((await read(row.id)).key).toBe(row.key)
  })

  it('the old number is of another weld by now: it stays, and that is said', async () => {
    const row = await weld()
    const store = storeOf(builder)
    typing(store, row)('no', 'W02')
    await isDone(store)
    const { iso } = row.values as { iso: { items: readonly { id: string }[] } }
    const values = { company: us, iso: { id: iso.items[0]?.id }, weld_no: 'W01', weld_type: 'bw' }
    await add('weld', values)
    store.undo(VIEW)
    await isDone(store)
    expect(noticeOf(store)?.stayed?.code).toBe('key_taken')
    expect((await read(row.id)).key).toMatch(/W02$/u)
  })

  it('a company and a welder go back with their names', async () => {
    const row = await weld()
    const [other, welder] = [
      await newParty(place, 'subcontractor'),
      await add('welder', { welder_no: 'K-701', name: 'Ad', company: us }),
    ]
    const store = storeOf(builder)
    const type = typing(store, row)
    type('company', other)
    type('root', welder)
    await isDone(store)
    expect(await written(row.id, 'company')).toHaveLength(2)
    store.undo(VIEW)
    await isDone(store)
    expect(noticeOf(store)?.done).toMatchObject([
      { from: { value: { items: [{ id: welder, key: 'K-701' }] } }, to: { value: { items: [] } } },
    ])
    store.undo(VIEW)
    await isDone(store)
    expect(at(await read(row.id), 'company')).toMatchObject({ id: us })
  })
})

describe('two people in one weld', () => {
  it('what the other one has written there stays; what they wrote beside it does not matter', async () => {
    const row = await weld()
    const [one, two] = [storeOf(builder), storeOf(engineer)]
    const [mine, theirs] = [typing(one, row), typing(two, row)]
    mine('size', 6)
    await isDone(one)
    theirs('heat', 'H-9')
    await isDone(two)
    one.undo(VIEW)
    await isDone(one)
    const back = await read(row.id)
    expect([at(back, 'size'), at(back, 'heat')]).toEqual([4, 'H-9'])
    expect(one.seen().rowOf(row, VIEW.id).version).toBe(back.version)

    one.redo(VIEW)
    await isDone(one)
    typing(two, await read(row.id))('size', 12)
    await isDone(two)
    one.undo(VIEW)
    await isDone(one)
    expect(noticeOf(one)).toMatchObject({
      stayed: { code: 'changed', cells: [{ spot: { field: 'size_inch' }, to: { value: 12 } }] },
    })
    expect(at(await read(row.id), 'size')).toBe(12)
  })

  it('typed while the undoing was on its way, and the other one was faster: it is asked', async () => {
    const row = await weld()
    const [one, two] = [storeOf(builder), storeOf(engineer)]
    typing(one, row)('size', 6)
    await isDone(one)
    typing(two, await read(row.id))('size', 12)
    await isDone(two)
    one.undo(VIEW)
    typing(one, row)('size', 14)
    await vi.waitFor(() => {
      expect(one.seen().problems.map(({ trouble }) => trouble?.asks)).toEqual(['cell'])
    })
    expect(at(await read(row.id), 'size')).toBe(12)
  })

  it('the record is deleted: that is said, and nothing else happens', async () => {
    const row = await weld()
    const store = storeOf(builder)
    typing(store, row)('size', 6)
    await isDone(store)
    const asked = { ...frameOf(engineer), version: 2 }
    const engineers = await builder.page.deleteRecord(place.projectId, 'weld', row.id, {
      ...asked,
      person: builder.user.id,
    })
    dataOf(engineers)
    store.undo(VIEW)
    await isDone(store)
    // of a write into this record alone nothing is told any more
    expect(noticeOf(store)).toMatchObject({ done: [], stayed: { code: 'not_found' } })
    expect(store.seen().problems).toEqual([])
  })

  it('the rights are gone by then: not undone, and what else was typed has its own answer', async () => {
    const row = await weld()
    const who = await newMember(app, harness().db, place, {
      ...{ roleKeys: ['construction_engineer'], partyId: staff },
    })
    const store = storeOf(who)
    typing(store, row)('size', 6)
    await isDone(store)
    const memberId = await memberIdOf(place, who.user)
    const change = { memberId, expectActive: true, roleKeys: ['read_only'], partyId: staff }
    dataOf(await place.page.updateMember(place.projectId, change))
    store.undo(VIEW)
    await isDone(store)
    expect(noticeOf(store)?.stayed?.code).toBe('forbidden')
    expect(store.seen()).toMatchObject({ problems: [], halted: null })
    expect(at(await read(row.id), 'size')).toBe(6)
  })
})

it('every code of the engine is known to the page', () => {
  expect(Object.values(SKIPS)).not.toContain('program_error')
  expect(Object.values(REFUSALS)).not.toContain('program_error')
})
