// A drawing or a spool that no record is yet, opened from the rows its number was typed into, by the queue of the page
// (apps/web/src/grid/write) on the real server and a real database (decision 0024 §10.5, §10.6): two people at once, a
// row that somebody else moves meanwhile, an answer that is lost, and the way back. The window itself is tested in the
// page (open-record.test.tsx) and in a browser (e2e/tests/cell-opening.spec.ts).
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { ApiResult } from '../../../web/src/api/contract.ts'
import type { ReadRecord, WroteRecord } from '../../../web/src/api/records-client.ts'
import type { TableView } from '../../../web/src/api/views-client.ts'
import { spotOf } from '../../../web/src/grid/write/cell-writes.ts'
import type { CellSpot } from '../../../web/src/grid/write/cell-spot.ts'
import { NOTHING_KEPT } from '../../../web/src/grid/write/keeper.ts'
import { isSameText } from '../../../web/src/grid/write/openings.ts'
import type { Linking } from '../../../web/src/grid/write/sought.ts'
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
let [quality, other] = [undefined, undefined] as unknown as [Person, Person]
let us = ''
let view: TableView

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
  quality = await member('qc_engineer')
  other = await member('construction_engineer')
  view = dataOf(await quality.page.view(place.projectId, 'weld_log_grid'))
})
afterAll(async () => {
  await h?.close()
})

function dataOf<T>(result: ApiResult<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.data
}
const spot = (path: string): CellSpot => {
  const column = view.columns.find((one) => one.path === path)
  const found = column === undefined ? null : spotOf(column)
  if (found === null) throw new Error(`nobody writes ${path}`)
  return found
}
const VIEW = (): Parameters<WriteStore['begin']>[0]['view'] => ({
  ...{ id: view.id, type: view.recordType, columns: view.columns.map(({ path }) => path) },
  spots: view.columns.flatMap((column) => spotOf(column) ?? []),
})

const storeOf = ({ page, user }: Person): WriteStore =>
  createWriteStore({
    ...{ person: user.id, project: place.projectId, newId: randomUUID, client: page },
    keeper: {
      open: () => Promise.resolve(NOTHING_KEPT),
      save: () => false,
      forget: () => undefined,
      close: () => undefined,
    },
    clock: {
      now: () => Date.now(),
      after: (ms, run) => {
        const timer = setTimeout(run, ms < 20_000 ? ms / 100 : ms)
        return () => {
          clearTimeout(timer)
        }
      },
    },
  })
const eventually = (check: () => void): Promise<void> =>
  vi.waitFor(check, { timeout: 20_000, interval: 10 })

/** A row under the table that waits for this drawing; they have left it. */
function begin(store: WriteStore, iso: string, weld: string): string {
  const record = randomUUID()
  const at = (path: string): Parameters<WriteStore['write']>[0] => ({
    ...{ view: VIEW(), record, spot: spot(path) },
  })
  const needs = ['iso', 'weld_no', 'company', 'weld_type'].map(spot)
  store.begin(at('iso'), {
    cells: [],
    waits: [],
    info: { place: 1, needs, number: spot('weld_no') },
  })
  store.lookUp(at('iso'), { text: iso, look: { path: 'iso', of: 'link', parts: [{ text: iso }] } })
  store.write(at('weld_no'), { text: weld, value: weld })
  store.write(at('company'), { text: 'x', value: us })
  store.write(at('weld_type'), { text: 'BW', value: 'bw' })
  store.stand(null)
  return record
}
/** What the window asks for, as its button does. */
async function opened(
  { page, user }: Person,
  type: 'isometric' | 'spool',
  values: object,
  id: string = randomUUID(),
): Promise<ApiResult<WroteRecord>> {
  const asked = { requestId: randomUUID(), person: user.id, id, values, columns: [] }
  return page.createRecord(place.projectId, type, asked)
}
function seek(
  store: WriteStore,
  path: 'iso' | 'spool',
  number: string,
  beside: Readonly<Record<string, string>> = {},
  how: Linking['how'] = 'opened',
): void {
  store.seek(
    { type: 'weld', spot: spot(path), beside, isSame: (text) => isSameText(text, number) },
    { view: view.id, how, number, label: {}, unused: [] },
  )
}
const record = async (type: string, id: string): Promise<ReadRecord> =>
  dataOf(await other.page.record(place.projectId, type, id))
const linkIn = (one: ReadRecord, field: string): string | undefined =>
  (one.values[field] as { readonly items: readonly { readonly id: string }[] } | undefined)
    ?.items[0]?.id
const isAsked = (store: WriteStore, count: number): Promise<void> =>
  eventually(() => {
    const found = store.seen().problems.flatMap(({ cells }) => cells)
    expect(found.filter(({ notFound }) => notFound?.isStill === true)).toHaveLength(count)
  })

describe('two people who type the same drawing that is not there', () => {
  it('open one: both have their rows on it, and the second is told who has it', async () => {
    const [mine, theirs] = [storeOf(quality), storeOf(other)]
    const [first, second] = [begin(mine, 'ISO-07001', 'W01'), begin(theirs, 'iso-07001', 'W02')]
    await isAsked(mine, 1)
    await isAsked(theirs, 1)
    const answers = await Promise.all([
      opened(quality, 'isometric', { iso_no: 'ISO-07001', revision: '1' }),
      opened(other, 'isometric', { iso_no: 'iso-07001', revision: '2' }),
    ])
    expect(answers.filter(({ ok }) => ok)).toHaveLength(1)
    const [won] = answers.flatMap((one) => (one.ok ? [one.data.record] : []))
    const [lost] = answers.flatMap((one) => (one.ok ? [] : [one.error]))
    expect(lost).toMatchObject({ code: 'key_taken', recordRefusal: { holder: { id: won?.id } } })
    for (const store of [mine, theirs]) seek(store, 'iso', 'ISO-07001')
    await eventually(() => {
      for (const store of [mine, theirs])
        expect(store.seen()).toMatchObject({ unsaved: 0, linking: { linked: 1, left: 0 } })
    })
    for (const id of [first, second]) expect(linkIn(await record('weld', id), 'iso')).toBe(won?.id)
    const [{ count } = { count: '' }] = await query<{ readonly count: string }>(
      harness().db,
      "select count(*)::text from record where project_id = $1 and data ->> 'iso_no' ilike 'iso-07001'",
      [place.projectId],
    )
    expect(count).toBe('1')
  })
})

describe('the quality engineer, who opens drawings and spools and changes none', () => {
  it('opens a spool while somebody else moves one of the rows: that row is left alone (E1)', async () => {
    const plans = await Promise.all(
      ['ISO-07010', 'ISO-07011'].map(async (iso_no) =>
        dataOf(await opened(other, 'isometric', { iso_no, revision: '0' })),
      ),
    )
    const [one = '', two = ''] = plans.map((plan) => plan.record?.id)
    const weld = async (weld_no: string): Promise<ReadRecord> => {
      const values = { company: us, iso: { id: one }, weld_no, weld_type: 'bw' }
      const asked = { requestId: randomUUID(), person: other.user.id, id: randomUUID(), values }
      const { record: made } = dataOf(await other.page.createRecord(place.projectId, 'weld', asked))
      if (made === null) throw new Error('not seen')
      return made
    }
    const [stays, moves] = [await weld('W01'), await weld('W02')]
    // the drawing it is moved to has a spool of that number itself
    dataOf(await opened(other, 'spool', { iso: { id: two }, spool_no: 'SP-03' }))
    const store = storeOf(quality)
    for (const row of [stays, moves])
      store.lookUp(
        { view: VIEW(), record: row.id, spot: spot('spool'), row },
        { text: 'SP-03', look: { path: 'spool', of: 'link', parts: [{ text: 'SP-03' }] } },
      )
    await isAsked(store, 2)
    dataOf(
      await other.page.updateRecord(place.projectId, 'weld', moves.id, {
        ...{ requestId: randomUUID(), person: other.user.id, version: moves.version },
        changes: { iso: { id: two } },
      }),
    )
    const spool = dataOf(await opened(quality, 'spool', { iso: { id: one }, spool_no: 'SP-03' }))
    seek(store, 'spool', 'SP-03', { iso: one })
    await eventually(() => {
      expect(store.seen().linking).toMatchObject({ linked: 1, left: 1, isOpen: false })
      expect(store.seen().waiting).toBe(0)
    })
    expect(linkIn(await record('weld', stays.id), 'spool')).toBe(spool.record?.id)
    expect(linkIn(await record('weld', moves.id), 'spool')).toBeUndefined()
    expect(store.seen().problems).toMatchObject([
      { record: moves.id, trouble: { code: 'version_conflict', asks: 'beside' } },
    ])
  })

  it('takes the drawing back after its rows, and not while others are linked to it', async () => {
    const store = storeOf(quality)
    const row = begin(store, 'ISO-07020', 'W01')
    await isAsked(store, 1)
    const made = dataOf(await opened(quality, 'isometric', { iso_no: 'ISO-07020', revision: '0' }))
    const { id = '', can } = made.record ?? {}
    // whoever may not delete takes back what they have opened themselves
    expect(can?.delete).toBe(false)
    store.added({
      ...{ record: id, operation: made.operationId, name: 'ISO-07020', view: view.id },
      ...{ canDelete: can?.delete, of: { type: 'isometric', label: {} } },
    })
    seek(store, 'iso', 'ISO-07020')
    await eventually(() => {
      expect(store.seen().unsaved).toBe(0)
    })
    expect(store.seen().linking).toMatchObject({ linked: 1, isOpen: false })
    const back = async (asked: string): Promise<void> => {
      store.undo(VIEW())
      const { question } = store.seen().undoIn(view.id)
      expect(question?.record).toBe(asked)
      store.answer(question?.id ?? '', true)
      await eventually(() => {
        expect(store.seen().undoIn(view.id).now).toBeNull()
      })
    }
    await back(row)
    // "was opened, 1 row was linked to it" is no longer so
    expect(store.seen().linking).toBeNull()
    // meanwhile somebody else has put a weld on the drawing
    const values = { company: us, iso: { id }, weld_no: 'W09', weld_type: 'bw' }
    const asked = { requestId: randomUUID(), person: other.user.id, id: randomUUID(), values }
    const linked = dataOf(await other.page.createRecord(place.projectId, 'weld', asked))
    await back(id)
    // whoever may not delete is told why as well: they see the weld (10.10)
    expect(store.seen().undoIn(view.id).notice?.stayed?.code).toBe('linked')
    expect((await record('isometric', id)).key).toBe('ISO-07020')
    expect(linked.record).not.toBeNull()
  })

  it('a drawing nobody has used goes, and the table says nothing of a row', async () => {
    const store = storeOf(quality)
    const made = dataOf(await opened(quality, 'isometric', { iso_no: 'ISO-07030', revision: '0' }))
    const id = made.record?.id ?? ''
    store.added({
      ...{ record: id, operation: made.operationId, name: 'ISO-07030', view: view.id },
      of: { type: 'isometric', label: {} },
    })
    store.saw(VIEW(), [], store.turn())
    store.undo(VIEW())
    store.answer(store.seen().undoIn(view.id).question?.id ?? '', true)
    await eventually(() => {
      expect(store.seen().undoIn(view.id).notice).toMatchObject({ opening: { isDone: true } })
    })
    expect(await other.page.record(place.projectId, 'isometric', id)).toMatchObject({ ok: false })
    expect(store.seen().newRows).toEqual([])
  })

  it('is told of the same number in another writing, and an answer that was lost opens no second', async () => {
    const near = dataOf(
      await quality.page.near(place.projectId, 'weld', {
        ...{ field: 'iso', person: quality.user.id, near: { text: 'ISO-7030', with: {} } },
      }),
    )
    // it was taken back above
    expect(near).toMatchObject({ same: [], meant: [] })
    const id = randomUUID()
    const values = { iso_no: 'ISO-07040', revision: '3' }
    const asked = { requestId: randomUUID(), person: quality.user.id, id, values, columns: [] }
    const send = (): Promise<ApiResult<WroteRecord>> =>
      quality.page.createRecord(place.projectId, 'isometric', asked)
    const [first, again] = [dataOf(await send()), dataOf(await send())]
    expect(again).toMatchObject({ replayed: true, operationId: first.operationId })
    // changed after an answer that was lost, it is the first that stands
    const other_ = { ...asked, requestId: randomUUID(), values: { ...values, revision: '4' } }
    const late = await quality.page.createRecord(place.projectId, 'isometric', other_)
    expect(late).toMatchObject({ ok: false, error: { code: 'id_taken' } })
    const found = dataOf(
      await quality.page.near(place.projectId, 'weld', {
        ...{ field: 'iso', person: quality.user.id, near: { text: 'ISO-7040', with: {} } },
      }),
    )
    expect(found).toMatchObject({ same: [{ id, label: 'ISO-07040', values: { revision: '3' } }] })
    expect((await record('isometric', id)).values['revision']).toBe('3')
  })
})
