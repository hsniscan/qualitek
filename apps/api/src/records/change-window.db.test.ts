// A record that is changed in its window (decision 0023, NK-3 §4), on the real server and a real database, with what the
// page itself reads and sends (apps/web/src/form): all of it is there, only what is another value goes, one undoing
// brings it back, and of two people the second is shown what the first has made of it. When what is asked, and what the
// window draws of the answers, is tested there (change-run.test.ts, table-changing.test.tsx).
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import type { ApiResult } from '../../../web/src/api/contract.ts'
import type { ReadRecord, WroteRecord } from '../../../web/src/api/records-client.ts'
import { readDraft } from '../../../web/src/form/draft.ts'
import { columnsOver, formOver, hasMore, standsIn } from '../../../web/src/form/over-record.ts'
import type { Draft, FormDefinition } from '../../../web/src/form/types.ts'
import { changesOf, plainOf, valueAt } from '../../../web/src/grid/write/cell-spot.ts'
import { NOTHING_KEPT } from '../../../web/src/grid/write/keeper.ts'
import { createWriteStore, type WriteStore } from '../../../web/src/grid/write/write-store.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import { installed, ownedProject } from '../test-support/installs.ts'
import { madeUpPackages } from '../test-support/made-up-packages.ts'
import { dataOf, newMember, personOf, type Person, type Place } from '../test-support/people-db.ts'
import { asOwner } from '../test-support/projects.ts'

const [TABLE, TARIFF] = ['tariff_grid', 'tariff']
const VALUES = {
  ...{ shapes: ['box', 'tube'], width_min: 6, note: 'as it was' },
  rates: { road: { percent: 20 }, air: { percent: 7 } },
}

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
let app: Hono
let place: Place
let [one, other] = [undefined, undefined] as unknown as [Person, Person]

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: madeUpPackages() }).app
  const own = await ownedProject(app)
  await installed(app, own, ['parcels'])
  place = { ...own, page: personOf(app, own.user).page }
  // As after some years of a project: "tube" and the way by air are out of use, and records still have them.
  const outOfUse = (list: string, at: number): readonly [string, readonly unknown[]] => [
    `update definition_version
        set document = jsonb_set(document, $2::text[], 'false') where project_id = $1`,
    [place.projectId, ['option_lists', list, 'items', String(at), 'active']],
  ]
  // And what stands in one field only another role replaces (decision 0034 §7).
  const replaced: readonly [string, readonly unknown[]] = [
    `update definition_version
        set document = jsonb_set(document, '{record_types,tariff,fields,extra_fee,replace_by}', '["project_manager"]')
      where project_id = $1`,
    [place.projectId],
  ]
  await asOwner(harness().db, [outOfUse('parcel_shapes', 1), outOfUse('parcel_ways', 1), replaced])
  one = await newMember(app, harness().db, place, { roleKeys: ['parcels_admin'] })
  other = await newMember(app, harness().db, place, { roleKeys: ['parcels_admin'] })
})
afterAll(async () => {
  await h?.close()
})

const formOf = async ({ page }: Person): Promise<FormDefinition> => {
  const { form } = await dataOf(page.view(place.projectId, TABLE))
  if (form === null) throw new Error('no window')
  return form
}
const read = (id: string, { page }: Person = one): Promise<ReadRecord> =>
  dataOf(page.record(place.projectId, TARIFF, id))
async function tariff(): Promise<string> {
  const id = randomUUID()
  const { page, user } = one
  const values = { width_min: 1, rates: { road: { percent: 1 } } }
  const asked = { requestId: randomUUID(), person: user.id, id, values }
  await dataOf(page.createRecord(place.projectId, TARIFF, asked))
  await asOwner(harness().db, [
    ['update record set data = data || $2::jsonb where id = $1', [id, JSON.stringify(VALUES)]],
  ])
  return id
}

interface Sent {
  readonly requestId: string
  readonly changes: object
  readonly answer: ApiResult<WroteRecord>
}
interface Window {
  readonly store: WriteStore
  readonly form: FormDefinition
  /** The boxes as the person sees them. */
  readonly draft: (record: ReadRecord, typed?: Draft) => Draft
  /** What was typed, over the record as the window has it. */
  readonly save: (record: ReadRecord, typed: Draft, requestId?: string) => Promise<Sent>
}
async function open(who = one): Promise<Window> {
  const { page, user } = who
  const form = await formOf(who)
  const columns = columnsOver(form, ['tariff_no'])
  const view = { id: TABLE, type: TARIFF, columns, spots: [] }
  const store = createWriteStore({
    ...{ client: page, person: user.id, project: place.projectId, newId: randomUUID },
    keeper: {
      open: () => Promise.resolve(NOTHING_KEPT),
      save: () => false,
      forget: () => undefined,
      close: () => undefined,
    },
    clock: { now: Date.now, after: () => () => undefined },
  })
  const draft = (record: ReadRecord, typed: Draft = {}): Draft => ({
    ...standsIn(form, record, 'tr').entries,
    ...typed,
  })
  return {
    ...{ store, form, draft },
    save: async (record, typed, requestId = randomUUID()) => {
      const stands = standsIn(form, record, 'tr')
      const own = formOver(form, record, new Set(Object.keys(typed)), 'tr')
      const cells = readDraft(own, draft(record, typed), 'tr', stands).changes
      const { id, version: over } = record
      const [asked, changes] = [store.turn(), changesOf(cells)]
      const answer = await page.updateRecord(place.projectId, TARIFF, id, {
        ...{ requestId, person: user.id, columns, version: over, changes, proposes: true },
      })
      if (answer.ok) {
        const { operationId: operation, record: row, warnings } = answer.data
        const { proposed = [], withdrawn = [] } = answer.data
        const steps = cells.map(({ spot, value }) => ({
          ...{ spot, value: plainOf(value), bases: [plainOf(valueAt(record.values, spot))] },
        }))
        const isAsked = proposed.length + withdrawn.length > 0
        const written = {
          ...({ is: 'written', operation, row, over, warnings, cells: steps } as const),
          ...(isAsked ? { asked: { proposed, withdrawn, changes: cells } } : {}),
        }
        store.changed({ view, record: id, request: requestId, became: written }, asked)
      }
      return { requestId, changes, answer }
    },
  }
}
const undo = async ({ store }: Window): Promise<void> => {
  store.undo({ id: TABLE, type: TARIFF, columns: ['tariff_no', 'width_min'], spots: [] })
  await vi.waitFor(() => {
    expect(store.seen().undoIn(TABLE).now).toBeNull()
  })
}
const valuesOf = async (id: string): Promise<object> => (await read(id)).values

const refusalOf = ({ answer }: Sent): { readonly code?: string; readonly now?: ReadRecord } =>
  answer.ok ? {} : { code: answer.error.code, ...answer.error.recordRefusal }

it('opens with all of it, says that there is more, and leaves alone what it does not show (K11)', async () => {
  const before = await read(await tariff())
  const window = await open()
  expect(window.draft(before)).toEqual({
    ...{ shapes: ['box', 'tube'], width_min: '6', note: 'as it was' },
    'rates.percent[road]': '20',
  })
  expect(window.form.elsewhere).toEqual([{ path: 'rates.percent', item: 'air' }])
  expect(hasMore(window.form, before)).toBe(true)
  // an option that is out of use stays beside a new one
  const typed = { shapes: ['box', 'tube', 'bag'], width_min: '', note: 'new' }
  const { answer, changes } = await window.save(before, typed)
  expect(answer.ok).toBe(true)
  expect(changes).toEqual({ shapes: ['box', 'tube', 'bag'], width_min: null, note: 'new' })
  expect(await valuesOf(before.id)).toMatchObject({
    ...{ shapes: ['box', 'tube', 'bag'], width_min: null, note: 'new', rates: VALUES.rates },
  })
})

it('three values are one operation, and one "Undo" brings them back (K13)', async () => {
  const before = await read(await tariff())
  const window = await open()
  await window.save(before, { width_min: '8', note: 'new', 'rates.percent[road]': '30' })
  const { operations } = await dataOf(one.page.recordHistory(place.projectId, TARIFF, before.id))
  expect(operations[0]?.changes.map(({ path }) => path).toSorted()).toEqual([
    ...['note', 'rates.percent', 'width_min'],
  ])
  await undo(window)
  expect(await valuesOf(before.id)).toMatchObject(VALUES)
  const { notice } = window.store.seen().undoIn(TABLE)
  expect(notice).toMatchObject({ way: 'undo', stayed: null })
  expect(notice?.done).toHaveLength(3)
})

it('of two people the second writes nothing before they have seen what the first has made of it (K12)', async () => {
  const before = await read(await tariff())
  const [mine, theirs] = [await open(), await open(other)]
  await theirs.save(before, { width_min: '4', 'rates.percent[road]': '50' })
  const typed = { 'rates.percent[road]': '30' }
  const { code, now } = refusalOf(await mine.save(before, typed))
  expect(code).toBe('version_conflict')
  expect(await valuesOf(before.id)).toMatchObject({
    width_min: 4,
    rates: { road: { percent: 50 } },
  })
  // the refusal has the whole window in it, also what no table shows
  if (now === undefined) throw new Error('nothing to be seen')
  expect(now.values).toMatchObject({ width_min: 4, note: 'as it was' })
  expect(mine.draft(now, typed)).toMatchObject({ width_min: '4', 'rates.percent[road]': '30' })
  expect([hasMore(mine.form, now), now.can?.writable.includes('width_min')]).toEqual([true, true])
  expect((await mine.save(now, typed)).answer.ok).toBe(true)
  expect(await valuesOf(before.id)).toMatchObject({
    width_min: 4,
    rates: { road: { percent: 30 } },
  })
})

it('the same request once more says that it was done, and what stands there by now (K14)', async () => {
  const before = await read(await tariff())
  const window = await open()
  const { requestId, answer: first } = await window.save(before, { width_min: '8' })
  await (await open(other)).save(await read(before.id), { note: 'theirs' })
  const { answer } = await window.save(before, { width_min: '8' }, requestId)
  expect(answer.ok ? answer.data : null).toMatchObject({
    ...{ operationId: first.ok && first.data.operationId, replayed: true },
    record: { version: before.version + 2, values: { width_min: 8, note: 'theirs' } },
  })
})

it('deleted by somebody else nothing is written, and that is said', async () => {
  const before = await read(await tariff())
  const window = await open()
  const { page, user } = other
  const asked = { requestId: randomUUID(), person: user.id, version: before.version }
  await dataOf(page.deleteRecord(place.projectId, TARIFF, before.id, asked))
  const { code } = refusalOf(await window.save(before, { width_min: '8' }))
  expect(code).toBe('record_deleted')
})

it('what only another role may replace waits, the rest is written, and "Undo" takes both back (decision 242)', async () => {
  const id = await tariff()
  await asOwner(harness().db, [
    [`update record set data = data || '{"extra_fee": 5}'::jsonb where id = $1`, [id]],
  ])
  const { page } = one
  const window = await open()
  const typed = { extra_fee: '9', width_min: '8' }
  const { answer, changes } = await window.save(await read(id), typed)
  expect(changes).toEqual({ extra_fee: 9, width_min: 8 })
  expect(answer.ok && answer.data.proposed).toMatchObject([{ path: 'extra_fee', isNew: true }])
  const waiting = async (): Promise<readonly unknown[]> => {
    const asked = { status: 'open', recordIds: [id] } as const
    const { proposals } = await dataOf(page.proposals.list(place.projectId, TARIFF, asked))
    return proposals.map(({ path, value, before }) => [path, value, before])
  }
  expect(await waiting()).toEqual([['extra_fee', 9, 5]])
  expect(await valuesOf(id)).toMatchObject({ extra_fee: 5, width_min: 8 })
  // what is not changed in the window is not sent, or this would take it back
  const { changes: others } = await window.save(await read(id), { note: 'new' })
  expect(others).toEqual({ note: 'new' })
  expect(await waiting()).toHaveLength(1)
  await undo(window)
  await undo(window)
  expect(await waiting()).toEqual([])
  expect(await valuesOf(id)).toMatchObject({ extra_fee: 5, width_min: 6, note: 'as it was' })
})
