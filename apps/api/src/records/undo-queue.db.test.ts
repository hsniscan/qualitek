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
let [builder, engineer, quality] = [undefined, undefined, undefined] as unknown as [
  Person,
  Person,
  Person,
]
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
  quality = await member('qc_engineer')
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
  rt: { field: 'ndt.group_rate', item: 'rt' },
  rtRule: { field: 'ndt.group_rule', item: 'rt' },
  vt: { field: 'vt_rate' },
} as const satisfies Record<string, CellSpot>
type SpotName = keyof typeof SPOTS
const VIEW = {
  ...{ id: 'log', type: 'weld', spots: Object.values(SPOTS) },
  columns: [
    ...['weld_no', 'size_inch', 'weld_date', 'side_1.heat_no', 'company', 'welders[0]'],
    ...['rt.group_rate', 'rt.group_rule', 'vt_rate'],
  ],
}

const dataOf = <T>(result: ApiResult<T>): T => {
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.data
}
const frameOf = ({ user }: Person): { readonly requestId: string; readonly person: string } => ({
  ...{ requestId: randomUUID(), person: user.id },
})
const add = async (type: string, values: object, by = builder): Promise<string> => {
  const id = randomUUID()
  dataOf(await by.page.createRecord(place.projectId, type, { ...frameOf(by), id, values }))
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
    judgeDoubt: (...asked) => lose(client.judgeDoubt(...asked)),
    resolve: (...asked) => client.resolve(...asked),
    options: (...asked) => client.options(...asked),
    proposals: {
      withdraw: (...asked) => lose(client.proposals.withdraw(...asked)),
      list: (...asked) => client.proposals.list(...asked),
    },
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
    expect([at(now, 'size'), at(now, 'heat')]).toEqual([6, 'H-1'])
    // the heat was typed between 6 and 8: each is a step of its own, and every press finds one (decision 0029)
    const sizes = await written(row.id, 'size_inch')
    expect(new Set(sizes)).toEqual(new Set([4, 6, 8]))
    expect(noticeOf(store)).toMatchObject({ way: 'undo', stayed: null })
    const kinds = await query<{ readonly kind: string }>(
      harness().db,
      `select o.kind from operation o where exists (
         select 1 from record_change c where c.operation_id = o.id and c.record_id = $1)
       order by o.created_at`,
      [row.id],
    )
    expect(kinds.filter(({ kind }) => kind === 'revert')).toHaveLength(7)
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
    await vi.waitFor(
      () => {
        expect(one.seen().problems.map(({ trouble }) => trouble?.asks)).toEqual(['cell'])
      },
      { timeout: 20_000, interval: 5 },
    )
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

// Decision 0030, sections 6 and 8: the diameter says what the rates are, by a rule of the project.
describe('a rate that a rule has written', () => {
  beforeAll(async () => {
    const rule = { weld_types: ['bw'], size_min: 2, vt_rate: 50, rates: { rt: { percent: 10 } } }
    await add('ndt_rule', rule, quality)
  })
  /** The diameter, RT and the number of its rule, VT: as they are stored. */
  const stands = async (id: string): Promise<readonly unknown[]> => {
    const now = dataOf(await quality.page.record(place.projectId, 'weld', id))
    return (['size', 'rt', 'rtRule', 'vt'] as const).map((spot) => at(now, spot) ?? null)
  }
  const drawn = (store: WriteStore, row: ReadRecord): readonly unknown[] => {
    const { values } = store.seen().rowOf(row, VIEW.id)
    return (['size', 'rt', 'rtRule', 'vt'] as const).map(
      (spot) => valueAt(values, SPOTS[spot]) ?? null,
    )
  }
  const [thin, thick] = [
    [1, null, null, 100],
    [4, 10, 'NDT-001', 50],
  ] as const

  it('goes back with the diameter in one step and comes again with it, though answers are lost', async () => {
    const row = await weld({ size_inch: 1 })
    expect(await stands(row.id)).toEqual(thin)
    const store = storeOf(quality, losing(quality.page, 2))
    typing(store, row)('size', 4)
    await isDone(store)
    expect(await stands(row.id)).toEqual(thick)
    for (const [way, values] of [
      ['undo', thin],
      ['redo', thick],
      ['undo', thin],
    ] as const) {
      store[way](VIEW)
      await isDone(store)
      expect([await stands(row.id), drawn(store, row)]).toEqual([values, values])
      const { stayed, done } = noticeOf(store) ?? {}
      expect([stayed, done?.map(({ spot }) => spot)]).toEqual([null, [SPOTS.size]])
      expect([store.seen().problems, store.seen().meanwhile]).toEqual([[], new Map()])
    }
    expect(store.seen().undoIn(VIEW.id).canUndo).toBe(false)
  })

  it.each([
    ['something else', 70],
    ['what is still shown there', 10],
  ])(
    '%s is typed there while the undoing waits: it is theirs, and nobody is asked',
    async (_, rate) => {
      const row = await weld({ size_inch: 1 })
      const store = storeOf(quality)
      typing(store, row)('size', 4)
      await isDone(store)
      store.undo(VIEW)
      typing(store, row)('rt', rate)
      await isDone(store)
      expect(await stands(row.id)).toEqual([1, rate, null, 100])
      expect(drawn(store, row)).toEqual([1, rate, null, 100])
      store.undo(VIEW)
      await isDone(store)
      expect(await stands(row.id)).toEqual(thin)
    },
  )

  it('typed over: two steps, back and again', async () => {
    const row = await weld({ size_inch: 1 })
    const store = storeOf(quality)
    typing(store, row)('size', 4)
    typing(store, row)('rt', 70)
    await isDone(store)
    const seen: unknown[] = []
    for (const way of ['undo', 'undo', 'redo', 'redo'] as const) {
      store[way](VIEW)
      await isDone(store)
      seen.push(await stands(row.id))
    }
    expect(seen).toEqual([thick, thin, thick, [4, 70, null, 50]])
    expect(noticeOf(store)?.stayed).toBeNull()
  })

  it('somebody else has written the diameter: it stays with its rates, and that is said', async () => {
    const row = await weld({ size_inch: 1 })
    const [one, two] = [storeOf(quality), storeOf(engineer)]
    typing(one, row)('size', 4)
    await isDone(one)
    typing(two, await read(row.id))('size', 6)
    await isDone(two)
    one.undo(VIEW)
    await isDone(one)
    expect(await stands(row.id)).toEqual([6, 10, 'NDT-001', 50])
    expect(noticeOf(one)).toMatchObject({
      ...{ done: [], stayed: { code: 'changed', cells: [{ spot: SPOTS.size, to: { value: 6 } }] } },
    })
  })

  // Not what stood there before: that was the rate of another diameter.
  it.each([
    ['there is no rule for it', 4, 1, thin, false],
    ['a rule gives another rate', 1, 4, thick, false],
    ['a rule gives another rate, and the answer is lost', 1, 4, thick, true],
  ] as const)(
    'a rate is undone after somebody else has written the diameter: %s',
    async (_name, before, after, now, isLosing) => {
      const row = await weld({ size_inch: before })
      // the first is the answer to what is typed, the second that to the undoing
      const client = isLosing ? losing(quality.page, 2) : quality.page
      const [one, two] = [storeOf(quality, client), storeOf(engineer)]
      typing(one, row)('rt', 70)
      await isDone(one)
      typing(two, await read(row.id))('size', after)
      await isDone(two)
      const typed = [after, 70, null, now[3]]
      expect(await stands(row.id)).toEqual(typed)
      one.undo(VIEW)
      await isDone(one)
      expect([await stands(row.id), drawn(one, row)]).toEqual([now, now])
      expect(noticeOf(one)).toMatchObject({
        ...{ stayed: null, done: [{ spot: SPOTS.rt, to: { value: now[1] } }] },
        instead: { wasEmptied: false, isKnown: !isLosing },
      })
      // the step is still there: again, and back once more
      for (const [way, values] of [
        ['redo', typed],
        ['undo', now],
      ] as const) {
        one[way](VIEW)
        await isDone(one)
        expect([await stands(row.id), drawn(one, row)]).toEqual([values, values])
        expect(noticeOf(one)?.stayed).toBeNull()
      }
      expect(one.seen().problems).toEqual([])
    },
  )

  it('typed, the diameter, and emptied, all before anything is sent: it is empty in the end', async () => {
    const row = await weld({ size_inch: 1 })
    // the day is on its way: what is typed after it waits
    const store = storeOf(quality)
    const type = typing(store, row)
    type('date', '2026-05-12')
    type('rt', 70)
    type('size', 4)
    type('rt', null)
    await isDone(store)
    const empty = [4, null, null, 50]
    expect([await stands(row.id), drawn(store, row)]).toEqual([empty, empty])
    expect(store.seen().problems).toEqual([])
  })
})

// Decision 0029, section 3: undone, the opening of a record deletes it; not before the person has said so.
describe('a record that was opened', () => {
  let inspector: Person
  beforeAll(async () => {
    inspector = await newMember(app, harness().db, place, {
      ...{ roleKeys: ['qc_inspector'], partyId: staff },
    })
  })
  const NEW_VIEW = {
    ...VIEW,
    columns: [...VIEW.columns, 'iso', 'weld_type'],
  }
  const LINK = { field: 'iso', link: true, key: true } as const
  const drawing = async (): Promise<string> => {
    count += 1
    const values = { iso_no: `ISO-U${String(count)}`, revision: '0', fabrication_company: us }
    return add('isometric', values)
  }
  /** Typed into a row under the table, and saved. */
  const opened = async (store: WriteStore, size = 4): Promise<string> => {
    const record = randomUUID()
    const typed = (spot: CellSpot, value: string | number): object => ({
      ...{ spot, value, text: String(value) },
    })
    store.create({ view: NEW_VIEW, record }, [
      typed(LINK, await drawing()),
      typed(SPOTS.no, 'W22'),
      typed(SPOTS.company, us),
      typed({ field: 'weld_type' }, 'bw'),
      typed(SPOTS.size, size),
    ] as Parameters<WriteStore['create']>[1])
    await isDone(store)
    expect(store.seen().problems).toEqual([])
    return record
  }
  const asked = (store: WriteStore): NonNullable<ReturnType<typeof question>> => {
    store.undo(VIEW)
    const found = question(store)
    if (found === null) throw new Error('nobody was asked')
    return found
  }
  const question = (
    store: WriteStore,
  ): { readonly id: string; readonly record: string; readonly canDelete?: boolean } | null =>
    store.seen().undoIn(VIEW.id).question
  const deletes = async (store: WriteStore): Promise<void> => {
    store.answer(asked(store).id, true)
    await isDone(store)
  }
  /** What the database has of it, whoever may see it. */
  const stands = async (id: string): Promise<{ data: object; isDeleted: boolean }> => {
    const [row] = await query<{ data: object; deleted_at: unknown }>(
      harness().db,
      'select data, deleted_at from record where id = $1',
      [id],
    )
    if (row === undefined) throw new Error('no record')
    return { data: row.data, isDeleted: row.deleted_at !== null }
  }

  it('is deleted with what a rule has written, and comes back with it; though answers are lost, each once', async () => {
    const store = storeOf(quality, losing(quality.page, 2))
    const id = await opened(store)
    typing(store, await read(id))('heat', 'H-22')
    await isDone(store)
    const before = await stands(id)
    expect(before.data).toMatchObject({ size_inch: 4, vt_rate: 50 })
    store.undo(VIEW)
    await isDone(store)
    // asked, and not answered: nothing happens
    const { canDelete, record } = asked(store)
    expect([canDelete, record, (await stands(id)).isDeleted]).toEqual([true, id, false])
    store.answer(question(store)?.id ?? '', false)
    expect((await stands(id)).isDeleted).toBe(false)

    await deletes(store)
    expect(noticeOf(store)).toMatchObject({ stayed: null, opening: { isDone: true } })
    const gone = await stands(id)
    expect(gone.isDeleted).toBe(true)
    expect(store.seen().deleted.has(id)).toBe(true)
    // the rule says something else by now: what comes back is what was deleted (decision 0030, section 6)
    const [rule] = await query<{ id: string }>(
      harness().db,
      "select id from record where project_id = $1 and type = 'ndt_rule' and deleted_at is null",
      [place.projectId],
    )
    const ruleId = rule?.id ?? ''
    const changes = async (vt_rate: number): Promise<void> => {
      const { version } = dataOf(await quality.page.record(place.projectId, 'ndt_rule', ruleId))
      const change = { ...frameOf(quality), version, changes: { vt_rate } }
      dataOf(await quality.page.updateRecord(place.projectId, 'ndt_rule', ruleId, change))
    }
    await changes(20)
    store.redo(VIEW)
    await isDone(store)
    expect(await stands(id)).toEqual({ data: gone.data, isDeleted: false })
    expect(gone.data).toMatchObject({ size_inch: 4, vt_rate: 50 })
    expect(store.seen().meanwhile).toEqual(new Map())
    await changes(50)

    // it can be typed into again, its number too, and nobody is asked
    store.redo(VIEW)
    await isDone(store)
    typing(store, await read(id))('no', 'W23')
    typing(store, await read(id))('size', 6)
    await isDone(store)
    expect(store.seen().problems).toEqual([])
    const back = await read(id)
    expect([back.key?.endsWith('W23'), at(back, 'size'), at(back, 'heat')]).toEqual([
      ...[true, 6, 'H-22'],
    ])
    const moves = await written(id, '@deleted')
    expect(moves).toHaveLength(2)
  })

  it('somebody else has written into it: it stays, with what they wrote', async () => {
    const store = storeOf(builder)
    const id = await opened(store)
    const other = storeOf(engineer)
    typing(other, await read(id))('heat', 'H-THEIRS')
    await isDone(other)
    await deletes(store)
    expect(noticeOf(store)).toMatchObject({
      opening: { isDone: false },
      stayed: { code: 'changed' },
    })
    expect(at(await read(id), 'heat')).toBe('H-THEIRS')
  })

  it('another record is linked to it: it stays; opened in a window as well', async () => {
    const store = storeOf(builder)
    const frame = frameOf(builder)
    count += 1
    const values = { iso_no: `ISO-U${String(count)}`, revision: '0', fabrication_company: us }
    const id = randomUUID()
    const made = dataOf(
      await builder.page.createRecord(place.projectId, 'isometric', { ...frame, id, values }),
    )
    const isos = { ...VIEW, id: 'isos', type: 'isometric', columns: ['iso_no'], spots: [] }
    const canDelete = made.record?.can?.delete
    store.added({ view: isos.id, record: id, operation: made.operationId, canDelete })
    await add('weld', { company: us, iso: { id }, weld_no: 'W01', weld_type: 'bw' })
    store.undo(isos)
    const found = store.seen().undoIn(isos.id).question
    expect(found).toMatchObject({ record: id, canDelete: true })
    store.answer(found?.id ?? '', true)
    await isDone(store)
    expect(store.seen().undoIn(isos.id).notice?.stayed?.code).toBe('linked')
    expect((await stands(id)).isDeleted).toBe(false)
  })

  it('an inspector, who may not delete, takes back their own and does not bring it again', async () => {
    const store = storeOf(inspector)
    const id = await opened(store)
    typing(store, await read(id))('heat', 'H-1')
    await isDone(store)
    store.undo(VIEW)
    await isDone(store)
    expect(asked(store).canDelete).toBe(false)
    store.answer(question(store)?.id ?? '', true)
    await isDone(store)
    expect((await stands(id)).isDeleted).toBe(true)
    expect(store.seen().undoIn(VIEW.id)).toMatchObject({ canRedo: false, notice: { stayed: null } })
    store.redo(VIEW)
    await isDone(store)
    expect((await stands(id)).isDeleted).toBe(true)
  })

  it('and not once somebody else has written into it', async () => {
    const store = storeOf(inspector)
    const id = await opened(store)
    const other = storeOf(builder)
    typing(other, await read(id))('heat', 'H-THEIRS')
    await isDone(other)
    await deletes(store)
    expect(noticeOf(store)).toMatchObject({ stayed: { code: 'forbidden' } })
    expect((await stands(id)).isDeleted).toBe(false)
  })
})

// Decision 0023, NK-3: the window asks the server itself, and says to the queue what came of it.
describe('a record that a window deletes, or brings back', () => {
  const erase = async (who: Person, store: WriteStore, row: ReadRecord): Promise<void> => {
    expect(store.seen().heldFrom(row.id)).toBeNull()
    const asked = store.turn()
    const { version } = store.seen().rowOf(row, VIEW.id)
    const wanted = { ...frameOf(who), columns: VIEW.columns, version }
    const { page } = who
    const { operationId } = dataOf(await page.deleteRecord(place.projectId, 'weld', row.id, wanted))
    store.removed({ view: VIEW, record: row.id, operation: operationId }, asked)
  }
  const bringBack = async (who: Person, store: WriteStore, id: string): Promise<void> => {
    const asked = store.turn()
    const wanted = { ...frameOf(who), columns: VIEW.columns }
    const { operationId: operation, record: row } = dataOf(
      await who.page.restoreRecord(place.projectId, 'weld', id, wanted),
    )
    store.restored({ view: VIEW, record: id, operation, row }, asked)
  }
  /** One press; "yes" to whoever is asked. Whether they were. */
  const goes = async (store: WriteStore, way: 'undo' | 'redo'): Promise<boolean> => {
    store[way](VIEW)
    const { question } = store.seen().undoIn(VIEW.id)
    if (question !== null) store.answer(question.id, true)
    await isDone(store)
    return question !== null
  }
  const isThere = async (id: string): Promise<boolean> =>
    (await builder.page.record(place.projectId, 'weld', id)).ok
  const isDrawnGone = (store: WriteStore, id: string): boolean => store.seen().deleted.has(id)

  it('goes and comes, with what was typed into it before, though answers are lost; asked each time it is deleted', async () => {
    const store = storeOf(quality, losing(quality.page, 2))
    const row = await weld()
    typing(store, row)('heat', 'H-9')
    await isDone(store)
    await erase(quality, store, row)
    expect([await isThere(row.id), isDrawnGone(store, row.id)]).toEqual([false, true])
    for (let round = 0; round < 2; round += 1) {
      expect(await goes(store, 'undo')).toBe(false)
      expect([at(await read(row.id), 'heat'), isDrawnGone(store, row.id)]).toEqual(['H-9', false])
      expect(await goes(store, 'undo')).toBe(false)
      expect(at(await read(row.id), 'heat')).toBeNull()
      expect(await goes(store, 'redo')).toBe(false)
      expect(at(await read(row.id), 'heat')).toBe('H-9')
      expect(await goes(store, 'redo')).toBe(true)
      expect([await isThere(row.id), noticeOf(store)?.stayed]).toEqual([false, null])
    }
    // once from the window, and then once each way in each round
    expect(await written(row.id, '@deleted')).toHaveLength(5)
  })

  it('one that somebody else has deleted: undoing its return deletes it, after a question, and redo has it back', async () => {
    const store = storeOf(quality)
    const row = await weld()
    const wanted = { ...frameOf(builder), columns: [], version: row.version }
    dataOf(await builder.page.deleteRecord(place.projectId, 'weld', row.id, wanted))
    await bringBack(quality, store, row.id)
    expect(await isThere(row.id)).toBe(true)
    // deleted by them as well, and all of it taken back one by one
    await erase(quality, store, await read(row.id))
    const seen: (readonly boolean[])[] = []
    for (const way of ['undo', 'undo', 'redo', 'redo', 'undo', 'undo'] as const)
      seen.push([await goes(store, way), await isThere(row.id)])
    expect(noticeOf(store)?.stayed).toBeNull()
    expect(seen).toEqual([
      ...[
        [false, true],
        [true, false],
        [false, true],
      ],
      ...[
        [true, false],
        [false, true],
        [true, false],
      ],
    ])
  })

  it('somebody else has written into it since it came back: it is not deleted again', async () => {
    const [store, other] = [storeOf(quality), storeOf(engineer)]
    const row = await weld()
    await erase(quality, store, row)
    await goes(store, 'undo')
    typing(other, await read(row.id))('heat', 'H-THEIRS')
    await isDone(other)
    expect(await goes(store, 'redo')).toBe(true)
    expect(noticeOf(store)?.stayed?.code).toBe('changed')
    expect(at(await read(row.id), 'heat')).toBe('H-THEIRS')
  })

  it('somebody else has brought it back: undo says so, and it is drawn as what it is', async () => {
    const store = storeOf(quality)
    const row = await weld()
    await erase(quality, store, row)
    const wanted = { ...frameOf(builder), columns: [] }
    dataOf(await builder.page.restoreRecord(place.projectId, 'weld', row.id, wanted))
    await goes(store, 'undo')
    expect([noticeOf(store)?.stayed?.code, isDrawnGone(store, row.id)]).toEqual(['changed', false])
  })

  it('and it is deleted once more: the older deletion is not undone by deleting it, and nobody is asked', async () => {
    const store = storeOf(quality)
    const row = await weld()
    await erase(quality, store, row)
    const wanted = { ...frameOf(builder), columns: [] }
    dataOf(await builder.page.restoreRecord(place.projectId, 'weld', row.id, wanted))
    store.saw(VIEW, [await read(row.id)], store.turn())
    await erase(quality, store, await read(row.id))
    expect([await goes(store, 'undo'), await isThere(row.id)]).toEqual([false, true])
    expect([await goes(store, 'undo'), await isThere(row.id)]).toEqual([false, true])
    expect([noticeOf(store)?.stayed?.code, isDrawnGone(store, row.id)]).toEqual(['changed', false])
  })

  it('it was brought back twice, and somebody else deleted it between: whoever says yes does not bring it back', async () => {
    const store = storeOf(quality)
    const row = await weld()
    for (let i = 0; i < 2; i += 1) {
      const { version } = await read(row.id)
      const wanted = { ...frameOf(builder), columns: [], version }
      dataOf(await builder.page.deleteRecord(place.projectId, 'weld', row.id, wanted))
      store.foundDeleted(row.id)
      await bringBack(quality, store, row.id)
    }
    expect([await goes(store, 'undo'), await isThere(row.id)]).toEqual([true, false])
    expect([await goes(store, 'undo'), await isThere(row.id)]).toEqual([true, false])
    expect([noticeOf(store)?.stayed?.code, isDrawnGone(store, row.id)]).toEqual([
      ...['record_deleted', true],
    ])
  })

  it('what somebody else types into it then is refused, and stays in their list', async () => {
    const [store, other] = [storeOf(quality), storeOf(engineer)]
    const row = await weld()
    await erase(quality, store, row)
    typing(other, row)('heat', 'H-LATE')
    await vi.waitFor(() => {
      expect(other.seen().problems).toHaveLength(1)
    })
    const [problem] = other.seen().problems
    expect([problem?.trouble?.code, problem?.cells[0]?.text]).toEqual(['record_gone', 'H-LATE'])
    await goes(store, 'undo')
    other.retry(problem?.id ?? '')
    await isDone(other)
    expect(at(await read(row.id), 'heat')).toBe('H-LATE')
  })
})

it('every code of the engine is known to the page', () => {
  expect(Object.values(SKIPS)).not.toContain('program_error')
  expect(Object.values(REFUSALS)).not.toContain('program_error')
})
