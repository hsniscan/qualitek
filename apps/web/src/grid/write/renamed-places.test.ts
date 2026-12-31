import { describe, expect, it } from 'vitest'
import type { ApiResult } from '../../api/contract.ts'
import type { RevertedOperation, WroteRecord } from '../../api/records-client.ts'
import type { Label } from '../types.ts'
import { spotKey, type CellSpot } from './cell-spot.ts'
import { fresh, type Pending, type PendingCell } from './pending.ts'
import { agreedToPlaces } from './renamed-places.ts'
import { failure, rig, settled, storeOn, type Rig } from './test-writes.ts'
import { cardViewId } from './view-id.ts'
import type { WriteView } from './write-state.ts'
import type { Problem } from './writes-seen.ts'
import type { WriteStore } from './write-store.ts'

// Decision 0031, K87: no value is saved under a name of its place that it was not typed under, unless the person says so.

const PLACES = {
  first: { field: 'makers', link: true, slot: 0 },
  second: { field: 'makers', link: true, slot: 1 },
  third: { field: 'makers', link: true, slot: 2 },
} as const satisfies Record<string, CellSpot>
type Place = keyof typeof PLACES
const NO: CellSpot = { field: 'no', key: true }
const DAY: CellSpot = { field: 'day' }
const ROOT = { tr: 'Kök, Kaynakçı 1', en: 'Root, Welder 1' }
const CAP = { tr: 'Kapak, Kaynakçı 1', en: 'Cap, Welder 1' }
const LAST = { tr: 'Son, Kaynakçı 1', en: 'Last, Welder 1' }
const FILL = { tr: 'Dolgu, Kaynakçı 1', en: 'Fill, Welder 1' }

const viewOf = (first: Label, second: Label, id = 'log', third: Label = LAST): WriteView => ({
  ...{ id, type: 'thing', columns: ['no', 'day', 'makers[0]', 'makers[1]', 'makers[2]'] },
  spots: [NO, DAY, ...Object.values(PLACES)],
  names: {
    ...{ [spotKey(PLACES.first)]: first, [spotKey(PLACES.second)]: second },
    [spotKey(PLACES.third)]: third,
  },
})

type Changes = Readonly<Record<string, unknown>>
interface Sent {
  readonly requestId: string
  readonly record: string
  readonly values: Changes
  readonly answer: (result?: ApiResult<never>) => Promise<void>
}
interface Bench {
  readonly store: WriteStore
  readonly sent: readonly Sent[]
  readonly undone: readonly string[]
  readonly parts: Rig
  /** The table is read again, and its places are called so. */
  readonly named: (first: Label, second: Label, id?: string, third?: Label) => void
  readonly write: (place: Place, id: string | null, record?: string) => void
}
async function bench(before?: Rig, names: readonly [Label, Label] = [ROOT, CAP]): Promise<Bench> {
  const [sent, undone]: [Sent[], string[]] = [[], []]
  let version = 1
  const held = (requestId: string, record: string, values: object): Promise<never> =>
    new Promise((resolve) => {
      const wrote = (): ApiResult<WroteRecord> => {
        version += 1
        const row = { id: record, version, key: 'N', closed: [], values: {} }
        return { ok: true, data: { operationId: requestId, record: row, warnings: [] } }
      }
      const answer = async (result?: ApiResult<never>): Promise<void> => {
        resolve((result ?? wrote()) as never)
        await settled()
      }
      sent.push({ requestId, record, values: values as Changes, answer })
    })
  const parts = rig({
    ...before,
    client: {
      updateRecord: (_p, _t, id, asked) => held(asked.requestId, id, asked.changes),
      createRecord: (_p, _t, asked) => held(asked.requestId, asked.id, asked.values),
      revertOperation: (_p, operation) => {
        undone.push(operation)
        const data: RevertedOperation = { operationId: 'u', reverted: 1, skipped: [] }
        return Promise.resolve({ ok: true, data })
      },
    },
  })
  const store = storeOn(parts)
  let now = viewOf(...names)
  store.saw(now, [], store.turn())
  await settled()
  return {
    ...{ store, sent, undone, parts },
    named: (first, second, id, third) => {
      now = viewOf(first, second, id, third)
      store.saw(now, [], store.turn())
    },
    write: (place, id, record = 'r1') => {
      const spot = PLACES[place]
      const heading = now.names?.[spotKey(spot)] ?? {}
      store.write({ view: now, record, spot, heading }, { text: id ?? '', value: id })
    },
  }
}
interface SentPlace {
  readonly slot: number
  readonly id: string | null
  readonly name?: Label
}
const placesOf = ({ values }: Sent): readonly SentPlace[] =>
  (values['makers'] as { set?: readonly SentPlace[] } | undefined)?.set ?? []
const setOf = (sent: Sent): unknown => placesOf(sent).map(({ slot, id }) => ({ slot, id }))
/** The server knows another name of these places of the request. */
const renamedAt = (...at: readonly number[]): ApiResult<never> => {
  const fields = at.map((index) => ({ path: 'makers', index, code: 'place_renamed' }))
  return failure('validation_failed', { recordRefusal: { fields } })
}
const asked = ({ store }: Bench): readonly unknown[] =>
  store
    .seen()
    .problems.flatMap(({ trouble, cells }) =>
      cells.map((cell) => [trouble?.code, cell.spot.slot, cell.text, cell.renamedTo]),
    )
const idOf = ({ store }: Bench, at = 0): string => store.seen().problems[at]?.id ?? ''
/** The way is busy with another cell of the record, and this one waits behind it. */
async function waiting(): Promise<Bench> {
  const all = await bench()
  const day = { view: viewOf(ROOT, CAP), record: 'r1', spot: DAY }
  all.store.write(day, { text: 'd', value: 'd' })
  all.write('first', 'k3')
  expect(all.sent).toHaveLength(1)
  return all
}

describe('a value that waits while its place is given another name', () => {
  it('is not saved by itself: the person is asked, also when two places change their names', async () => {
    const all = await waiting()
    all.named(CAP, ROOT)
    await all.sent[0]?.answer()
    expect(all.sent).toHaveLength(1)
    expect(asked(all)).toEqual([['place_renamed', 0, 'k3', CAP]])
    expect(all.store.seen().unsaved).toBe(1)
  })

  it('goes to its place once they say so, and is asked again when it has a third name by then', async () => {
    const all = await waiting()
    all.named(CAP, ROOT)
    all.store.insist(idOf(all))
    all.named(FILL, ROOT)
    await all.sent[0]?.answer()
    expect(all.sent).toHaveLength(1)
    expect(asked(all)).toEqual([['place_renamed', 0, 'k3', FILL]])
    all.store.insist(idOf(all))
    expect(all.sent.slice(1).map(setOf)).toEqual([[{ slot: 0, id: 'k3' }]])
    await all.sent[1]?.answer()
    expect(all.store.seen()).toMatchObject({ unsaved: 0, problems: [] })
  })

  it('is gone once they delete it', async () => {
    const all = await waiting()
    all.named(CAP, ROOT)
    all.store.drop(idOf(all))
    await all.sent[0]?.answer()
    expect(all.sent).toHaveLength(1)
    expect(all.store.seen().unsaved).toBe(0)
  })

  it('goes by itself when the place has its name back', async () => {
    const all = await waiting()
    all.named(CAP, ROOT)
    all.named(ROOT, CAP)
    await all.sent[0]?.answer()
    expect(all.sent.slice(1).map(setOf)).toEqual([[{ slot: 0, id: 'k3' }]])
  })

  it('is asked also when it only empties the place', async () => {
    const all = await bench()
    all.write('first', 'k3')
    all.write('first', null)
    all.named(CAP, ROOT)
    await all.sent[0]?.answer()
    expect(all.sent).toHaveLength(1)
    expect(asked(all)).toEqual([['place_renamed', 0, '', CAP]])
  })

  it('goes as ever where another place, or only the language that is shown, is another one', async () => {
    const all = await waiting()
    all.named(ROOT, FILL)
    all.named({ en: ROOT.en }, FILL)
    await all.sent[0]?.answer()
    expect(all.sent.slice(1).map(setOf)).toEqual([[{ slot: 0, id: 'k3' }]])
  })

  it('of another column goes as ever, whatever that is called now', async () => {
    const all = await waiting()
    const day = { view: viewOf(ROOT, CAP), record: 'r2', spot: DAY, heading: { tr: 'Gün' } }
    all.store.write(day, { text: 'e', value: 'e' })
    all.named(ROOT, CAP, 'other')
    expect(all.sent.map(({ record }) => record)).toEqual(['r1', 'r2'])
  })

  it('was typed on a card, and the table is what says the new name', async () => {
    const all = await waiting()
    const card = viewOf(ROOT, CAP, cardViewId('log', 'thing'))
    const at = { view: card, record: 'r2', spot: PLACES.second, heading: CAP }
    all.store.write({ ...at, record: 'r1' }, { text: 'k5', value: 'k5' })
    all.named(ROOT, FILL)
    await all.sent[0]?.answer()
    await all.sent[1]?.answer()
    expect(all.sent.slice(1).map(setOf)).toEqual([[{ slot: 0, id: 'k3' }]])
    expect(asked(all)).toEqual([['place_renamed', 1, 'k5', FILL]])
  })

  it('that was in a box is listed with the question', async () => {
    const all = await bench()
    const at = { view: viewOf(ROOT, CAP), record: 'r1', spot: PLACES.first, heading: ROOT }
    all.store.open(at)
    all.store.type('K-0')
    all.store.leave('log')
    all.named(CAP, ROOT)
    expect(asked(all)).toEqual([['place_renamed', 0, 'K-0', CAP]])
  })
})

describe('a request that is on its way when the place is given another name', () => {
  it('is what it was when it is answered', async () => {
    const all = await bench()
    all.write('first', 'k3')
    all.named(CAP, ROOT)
    expect(asked(all)).toEqual([])
    await all.sent[0]?.answer()
    expect(all.store.seen()).toMatchObject({ problems: [], unsaved: 0 })
  })

  it('is not sent once more without a word when its answer is lost; then it is the same request', async () => {
    const all = await bench()
    all.write('first', 'k3')
    all.named(CAP, ROOT)
    await all.sent[0]?.answer(failure('network_error'))
    await all.parts.clock.pass(60_000)
    expect(all.sent).toHaveLength(1)
    expect(all.store.seen().problems[0]?.cells[0]).toMatchObject({ isUnsure: true })
    all.store.insist(idOf(all))
    await all.parts.clock.pass(20_000)
    expect(new Set(all.sent.map(({ requestId }) => requestId)).size).toBe(1)
    expect(all.sent).toHaveLength(2)
  })
})

describe('after the page is loaded again', () => {
  const again = async (
    all: Bench,
    change: (text: string) => string = (text) => text,
  ): Promise<Bench> => {
    all.store.flush()
    all.parts.locks.releaseAll()
    const { storage } = all.parts
    const name = storage.key(0) ?? ''
    storage.setItem(name, change(storage.getItem(name) ?? ''))
    return bench(all.parts, [CAP, ROOT])
  }
  it('what is kept is compared with what the table says then, before anything goes', async () => {
    const next = await again(await waiting())
    expect(next.sent.map(setOf)).not.toContainEqual([{ slot: 0, id: 'k3' }])
    expect(asked(next)).toEqual([['place_renamed', 0, 'k3', CAP]])
  })

  it('what an earlier version has kept without a name is asked about as well', async () => {
    const without = (text: string): string => text.replaceAll(/"heading":\{[^}]*\},?/gu, '')
    const next = await again(await waiting(), without)
    expect(asked(next)).toEqual([['place_renamed', 0, 'k3', CAP]])
  })
})

describe('undone and done again', () => {
  it('what was not saved yet comes back with the name it was typed under, and is asked about', async () => {
    const all = await waiting()
    all.store.undo(viewOf(ROOT, CAP))
    expect(all.store.seen().cellAt('r1', PLACES.first)).toBeUndefined()
    all.named(CAP, ROOT)
    all.store.redo(viewOf(CAP, ROOT))
    await all.sent[0]?.answer()
    expect(all.sent).toHaveLength(1)
    expect(asked(all)).toEqual([['place_renamed', 0, 'k3', CAP]])
  })

  it('another cell of the record: that is told, though the place is asked about at the same time', async () => {
    const all = await waiting()
    const day = { view: viewOf(ROOT, CAP), record: 'r1', spot: DAY }
    all.store.write(day, { text: 'e', value: 'e' })
    all.store.undo(viewOf(CAP, ROOT))
    expect(asked(all)).toEqual([['place_renamed', 0, 'k3', CAP]])
    expect(
      all.store
        .seen()
        .undoIn('log')
        .notice?.done.map(({ spot }) => spot),
    ).toEqual([DAY])
  })

  it('what was saved is left as it is, and that is said', async () => {
    const all = await bench()
    all.write('first', 'k3')
    await all.sent[0]?.answer()
    all.named(CAP, ROOT)
    all.store.undo(viewOf(CAP, ROOT))
    await settled()
    expect(all.undone).toEqual([])
    expect(all.store.seen().undoIn('log').notice?.stayed?.code).toBe('place_renamed')
  })
})

describe('a new row with a place that is given another name', () => {
  async function row(): Promise<Bench> {
    const all = await bench()
    const view = viewOf(ROOT, CAP)
    all.store.begin(
      { view, record: 'new' },
      { cells: [], waits: [], info: { place: 1, needs: [NO], number: NO } },
    )
    all.store.write({ view, record: 'new', spot: NO }, { text: 'W1', value: 'W1' })
    all.write('first', 'k3', 'new')
    all.write('second', 'k4', 'new')
    return all
  }
  it('is saved with it when they agree before they leave the row', async () => {
    const all = await row()
    all.named(FILL, CAP)
    expect(asked(all)).toEqual([['place_renamed', 0, 'k3', FILL]])
    all.store.insist(idOf(all))
    all.store.stand(null)
    expect(all.sent).toHaveLength(1)
    expect(all.sent.flatMap(setOf)).toEqual(expect.arrayContaining([{ slot: 0, id: 'k3' }]))
  })

  it('is saved without it when they leave the row, and it is still asked about', async () => {
    const all = await row()
    all.named(FILL, CAP)
    all.store.stand(null)
    expect(all.sent.map(setOf)).toEqual([[{ slot: 1, id: 'k4' }]])
    await all.sent[0]?.answer()
    expect(asked(all)).toEqual([['place_renamed', 0, 'k3', FILL]])
    all.store.insist(idOf(all))
    expect(all.sent.slice(1).map(setOf)).toEqual([[{ slot: 0, id: 'k3' }]])
  })

  it('is saved without it once they delete it', async () => {
    const all = await row()
    all.named(FILL, CAP)
    all.store.stand(null)
    all.store.drop(idOf(all))
    expect(all.sent.map(({ values }) => values)).toEqual([
      { no: 'W1', makers: { set: [{ slot: 1, id: 'k4', name: CAP }] } },
    ])
  })

  it('that may be there already is sent once more only when they say so', async () => {
    const all = await row()
    all.store.stand(null)
    all.named(FILL, CAP)
    await all.sent[0]?.answer(failure('network_error'))
    await all.parts.clock.pass(60_000)
    expect(all.sent).toHaveLength(1)
    all.store.retry(idOf(all))
    await all.parts.clock.pass(20_000)
    expect(all.sent).toHaveLength(2)
    expect(all.sent[1]?.requestId).toBe(all.sent[0]?.requestId)
  })

  it('whose last place was taken away is saved with all the rest; the answer counts in the request', async () => {
    const all = await row()
    all.write('first', null, 'new')
    all.store.stand(null)
    const fields = [{ path: 'makers', index: 0, code: 'slot_out_of_range' }]
    await all.sent[0]?.answer(failure('validation_failed', { recordRefusal: { fields } }))
    expect(all.sent[1]?.values).toEqual({ no: 'W1' })
    expect(all.store.seen().problems).toMatchObject([
      { trouble: { code: 'slot_out_of_range' }, cells: [{ text: 'k4', isApart: true }] },
    ])
  })
})

describe('a new row whose answer was lost, and whose places are given other names', () => {
  /** It was on its way with these, in the order in which they were typed. */
  async function lost(...typed: readonly Place[]): Promise<Bench> {
    const all = await bench()
    const view = viewOf(ROOT, CAP)
    const info = { place: 1, needs: [NO], number: NO }
    all.store.begin({ view, record: 'new' }, { cells: [], waits: [], info })
    all.store.write({ view, record: 'new', spot: NO }, { text: 'W1', value: 'W1' })
    for (const place of typed) all.write(place, `k ${place}`, 'new')
    all.store.stand(null)
    await all.sent[0]?.answer(failure('network_error'))
    return all
  }
  /** Where they are asked, and both names they read there. */
  const told = ({ store }: Bench): readonly unknown[] =>
    [NO, ...Object.values(PLACES)].flatMap((spot) => {
      const cell = store.seen().cellAt('new', spot)
      return cell?.trouble?.code === 'place_renamed'
        ? [[spot.field, spot.slot, cell.heading?.en, cell.renamedTo?.en]]
        : []
    })
  const answered = async (all: Bench): Promise<readonly SentPlace[]> => {
    expect(all.sent).toHaveLength(1)
    all.store.retry(idOf(all))
    await all.parts.clock.pass(20_000)
    expect(all.sent).toHaveLength(2)
    expect(all.sent[1]?.requestId).toBe(all.sent[0]?.requestId)
    return all.sent.slice(1).flatMap(placesOf)
  }

  it('is asked at the third place, which alone was typed', async () => {
    const all = await lost('third')
    all.named(ROOT, CAP, 'log', FILL)
    expect(told(all)).toEqual([['makers', 2, LAST.en, FILL.en]])
    expect(await answered(all)).toEqual([{ slot: 2, id: 'k third', name: FILL }])
  })

  it('is asked at both, where the first and the third have changed theirs', async () => {
    const all = await lost('first', 'third')
    all.named(LAST, CAP, 'log', ROOT)
    expect(told(all)).toEqual([
      ['makers', 0, ROOT.en, LAST.en],
      ['makers', 2, LAST.en, ROOT.en],
    ])
    expect((await answered(all)).map(({ name }) => name)).toEqual([LAST, ROOT])
  })

  it('is asked at the first as well, which has another name only after the question', async () => {
    const all = await lost('first', 'second')
    all.named(ROOT, FILL)
    expect(told(all)).toEqual([['makers', 1, CAP.en, FILL.en]])
    all.named(CAP, FILL)
    expect(told(all)).toEqual([
      ['makers', 0, ROOT.en, CAP.en],
      ['makers', 1, CAP.en, FILL.en],
    ])
    // and no more at the one that has its name back
    all.named(CAP, CAP)
    expect(told(all)).toEqual([['makers', 0, ROOT.en, CAP.en]])
    expect((await answered(all)).map(({ name }) => name)).toEqual([CAP, CAP])
  })

  it('is asked at the place that has another name, in whichever order they were typed', async () => {
    const all = await lost('second', 'first')
    all.named(FILL, CAP)
    expect(told(all)).toEqual([['makers', 0, ROOT.en, FILL.en]])
    await answered(all)
  })

  it('is asked once more for a name that is given after they agreed', async () => {
    const all = await lost('first', 'second')
    all.named(FILL, CAP)
    all.store.retry(idOf(all))
    all.named(FILL, ROOT)
    await all.parts.clock.pass(60_000)
    expect(all.sent).toHaveLength(1)
    expect(told(all)).toEqual([['makers', 1, CAP.en, ROOT.en]])
  })

  it('is asked at both also while everything waits for them, and nothing goes that was not asked', async () => {
    const all = await lost('first', 'second')
    all.named(ROOT, FILL)
    const day = { view: viewOf(ROOT, FILL), record: 'r1', spot: DAY }
    all.store.write(day, { text: 'd', value: 'd' })
    await all.sent[1]?.answer(failure('service_busy', { retryAfterSeconds: 13 * 3600 }))
    await all.parts.clock.pass(13 * 3_600_000)
    expect(all.store.seen().halted).toBe('left_over')
    all.named(CAP, FILL)
    expect(told(all)).toEqual([
      ['makers', 0, ROOT.en, CAP.en],
      ['makers', 1, CAP.en, FILL.en],
    ])
  })

  it('is not asked for a place that they left empty', async () => {
    const all = await bench()
    const view = viewOf(ROOT, CAP)
    const info = { place: 1, needs: [NO], number: NO }
    all.store.begin({ view, record: 'new' }, { cells: [], waits: [], info })
    all.store.write({ view, record: 'new', spot: NO }, { text: 'W1', value: 'W1' })
    all.write('first', 'k1', 'new')
    all.write('first', null, 'new')
    all.store.stand(null)
    await all.sent[0]?.answer(failure('network_error'))
    all.named(FILL, CAP)
    expect(asked(all)).toEqual([])
    await all.parts.clock.pass(60_000)
    expect(all.sent.length).toBeGreaterThan(1)
  })
})

describe('"Save it all the same" of a row that may be there already', () => {
  it('is said of the places in the question alone: the other one is still to be asked', () => {
    const cellAt = (place: Place, heading: Label): PendingCell => ({
      ...{ spot: PLACES[place], text: place, value: place, bases: [''], heading },
    })
    const row: Pending = {
      ...{ ...fresh, id: 'w1', kind: 'create', phase: 'listed', record: 'new', view: 'log', at: 1 },
      ...{ version: null, near: [], cells: [cellAt('first', ROOT), cellAt('second', CAP)] },
      trouble: {
        code: 'place_renamed',
        fields: [{ path: 'makers', code: 'place_renamed', index: 1 }],
      },
      draft: { place: 1, needs: [NO], number: NO },
    }
    const key = (place: Place): string => `thing ${spotKey(PLACES[place])}`
    const names = new Map([
      [key('first'), CAP],
      [key('second'), FILL],
    ])
    const [agreed] = agreedToPlaces([row], 'w1', { names, typeOf: () => 'thing' }, 2)
    expect(agreed?.cells.map(({ heading }) => heading)).toEqual([ROOT, FILL])
  })
})

describe('a name that only the server knows by then', () => {
  it('is asked about once the table has been read again, and goes as another request', async () => {
    const all = await bench()
    for (const id of ['k3', null]) {
      const [before, { outdated }] = [all.sent.length, all.store.seen()]
      const at = { view: viewOf(ROOT, CAP), record: 'r1', spot: PLACES.first, heading: ROOT }
      all.store.write({ ...at, stood: '"k9"' }, { text: id ?? '', value: id })
      const first = all.sent[before]
      expect(first && placesOf(first)).toEqual([{ slot: 0, id, name: ROOT }])
      await first?.answer(renamedAt(0))
      expect(asked(all)).toEqual([['place_renamed', 0, id ?? '', undefined]])
      expect(all.store.seen().problems[0]?.cells[0]?.isUnread).toBe(true)
      expect(all.store.seen().outdated).toBe(outdated + 1)
      // nobody has said what it is called: there is nothing to agree to
      all.store.insist(idOf(all))
      await all.parts.clock.pass(60_000)
      expect(all.sent).toHaveLength(before + 1)

      all.named(CAP, ROOT)
      expect(asked(all)).toEqual([['place_renamed', 0, id ?? '', CAP]])
      expect(all.store.seen().problems[0]?.cells[0]?.isUnread).toBeUndefined()
      expect(all.sent).toHaveLength(before + 1)
      all.store.insist(idOf(all))
      const then = all.sent[before + 1]
      expect(then && placesOf(then)).toEqual([{ slot: 0, id, name: CAP }])
      expect(then?.requestId).not.toBe(first?.requestId)
      await then?.answer()
      expect(all.store.seen()).toMatchObject({ unsaved: 0, problems: [] })
      all.named(ROOT, CAP)
    }
  })

  it('is no question any more when the place has its name back; and is gone once they delete it', async () => {
    const all = await bench()
    all.write('first', 'k3')
    await all.sent[0]?.answer(renamedAt(0))
    all.named(ROOT, CAP)
    expect(all.sent.map(setOf)).toEqual([[{ slot: 0, id: 'k3' }], [{ slot: 0, id: 'k3' }]])
    await all.sent[1]?.answer(renamedAt(0))
    all.store.drop(idOf(all))
    all.named(CAP, ROOT)
    expect(all.store.seen()).toMatchObject({ unsaved: 0, problems: [] })
    expect(all.sent).toHaveLength(2)
  })

  it('of a place that is not there any more is found out from the server, and not waited for', async () => {
    const all = await bench()
    all.write('second', 'k3')
    await all.sent[0]?.answer(renamedAt(0))
    const without = { ...viewOf(ROOT, CAP), names: { [spotKey(PLACES.first)]: ROOT } }
    all.store.saw(without, [], all.store.turn())
    expect(all.sent).toHaveLength(2)
  })

  it('was read while the answer was on its way', async () => {
    const all = await bench()
    all.write('first', 'k3')
    all.named(CAP, ROOT)
    await all.sent[0]?.answer(renamedAt(0))
    expect(asked(all)).toEqual([['place_renamed', 0, 'k3', CAP]])
  })

  it('takes only its own cell out of a new row; the answer counts in the request', async () => {
    const all = await bench()
    const view = viewOf(ROOT, CAP)
    const info = { place: 1, needs: [NO], number: NO }
    all.store.begin({ view, record: 'new' }, { cells: [], waits: [], info })
    all.store.write({ view, record: 'new', spot: NO }, { text: 'W1', value: 'W1' })
    all.write('first', 'k3', 'new')
    all.write('second', 'k4', 'new')
    all.store.stand(null)
    const first = { slot: 0, id: 'k3', name: ROOT }
    expect(all.sent.map(placesOf)).toEqual([[first, { slot: 1, id: 'k4', name: CAP }]])
    await all.sent[0]?.answer(renamedAt(1))
    expect(all.sent[1]?.values).toEqual({ no: 'W1', makers: { set: [first] } })
    expect(all.sent[1]?.requestId).not.toBe(all.sent[0]?.requestId)
    expect(asked(all)).toEqual([['place_renamed', 1, 'k4', undefined]])
    await all.sent[1]?.answer()
    all.named(ROOT, FILL)
    all.store.insist(idOf(all))
    expect(all.sent.slice(2).map(placesOf)).toEqual([[{ slot: 1, id: 'k4', name: FILL }]])
  })
})

describe('a new row that is refused for one of its places', () => {
  it.each([
    ['the second alone', ['second'], 0, 1],
    ['the second, beside the first', ['first', 'second'], 1, 1],
    ['the first, beside the second', ['first', 'second'], 0, 0],
  ] as const)('is told at that one: %s', async (_name, written, index, slot) => {
    const all = await bench()
    const view = viewOf(ROOT, CAP)
    const info = { place: 1, needs: [NO], number: NO }
    all.store.begin({ view, record: 'new' }, { cells: [], waits: [], info })
    all.store.write({ view, record: 'new', spot: NO }, { text: 'W1', value: 'W1' })
    for (const place of written) all.write(place, `k ${place}`, 'new')
    all.store.stand(null)
    const fields = [{ path: 'makers', index, code: 'link_not_found' }]
    await all.sent[0]?.answer(failure('validation_failed', { recordRefusal: { fields } }))
    const told = [PLACES.first, PLACES.second].map(
      (spot) => all.store.seen().cellAt('new', spot)?.trouble?.code,
    )
    expect(told).toEqual([0, 1].map((one) => (one === slot ? 'link_not_found' : undefined)))
  })
})

const RUNS = Number(process.env['PLACE_RUNS'] ?? 150)
const randomOf = (seed: number): (() => number) => {
  let state = seed
  return () => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) & 0x7fffffff
    return state / 0x80000000
  }
}

describe('whatever happens on the way', () => {
  /** `real` is what the server knows, `told` what the table has read last. */
  it('no value is saved under a name that it was not typed under, or agreed to', async () => {
    const counts = { saved: 0, asked: 0, again: 0, refused: 0, rows: 0, rowsAsked: 0 }
    for (let seed = 1; seed <= RUNS; seed += 1) {
      const [random, all] = [randomOf(seed), await bench()]
      const oneOf = <T>(some: readonly T[]): T => some[Math.floor(random() * some.length)] as T
      const NAMES = [ROOT, CAP, FILL, LAST]
      const shuffled = <T>(some: readonly T[]): readonly T[] =>
        some
          .map((one) => ({ one, at: random() }))
          .toSorted((a, b) => a.at - b.at)
          .map(({ one }) => one)
      const at = `seed ${String(seed)}`
      type Names = readonly [Label, Label, Label]
      let real: Names = [ROOT, CAP, LAST]
      let told = real
      /** By value: under which name it may go. */
      const meant = new Map<string, Label>()
      /** And under which it might have gone before: a request that was given up may come to the server late. */
      const allowed = new Set<string>()
      const mean = (id: string, name: Label): void => {
        meant.set(id, name)
        allowed.add(`${id} ${name.en ?? ''}`)
      }
      const nameIn = (names: Names, slot = 0): Label | undefined => names[slot]
      const [done, answered] = [new Set<string>(), new Set<Sent>()]
      let [seen, serial] = [0, 0]
      const readAgain = (): void => {
        told = real
        all.named(told[0], told[1], 'log', told[2])
      }
      /** As the server does it: once, all of it or nothing. */
      const serve = (one: Sent): ApiResult<never> | undefined => {
        if (done.has(one.requestId)) {
          counts.again += 1
          return undefined
        }
        const places = placesOf(one)
        const wrong = places.flatMap(({ slot, name }, i) =>
          name === nameIn(real, slot) ? [] : [i],
        )
        if (wrong.length > 0) {
          counts.refused += 1
          return renamedAt(...wrong)
        }
        for (const { slot, id } of places)
          if (id !== null) expect(allowed, at).toContain(`${id} ${nameIn(real, slot)?.en ?? ''}`)
        done.add(one.requestId)
        counts.saved += 1
        return undefined
      }
      const answer = async (one: Sent | undefined, isLost: boolean): Promise<void> => {
        if (one === undefined || answered.has(one)) return
        answered.add(one)
        const result = isLost && random() < 0.5 ? undefined : serve(one)
        await one.answer(isLost ? failure('network_error') : result)
      }
      const look = (): void => {
        for (const one of all.sent.slice(seen))
          for (const { id, name } of placesOf(one))
            if (id !== null) expect(name, `${id}, ${at}`).toBe(meant.get(id))
        seen = all.sent.length
      }
      const agree = ({ id, record, cells, trouble }: Problem): void => {
        // Only to what they can read: at the cell, with the name it has now.
        for (const { spot } of cells) {
          const cell = all.store.seen().cellAt(record, spot)
          const isAsked = cell?.trouble?.code === 'place_renamed' && cell.isUnread !== true
          if (isAsked && cell.renamedTo !== undefined) mean(cell.text, cell.renamedTo)
        }
        if (trouble?.asks === undefined) all.store.retry(id)
        else all.store.insist(id)
      }
      for (let step = 0; step < 40; step += 1) {
        const luck = random()
        const problem = all.store.seen().problems[0]
        if (luck < 0.3) {
          serial += 1
          const place = oneOf(Object.keys(PLACES) as Place[])
          const id = `k${String(serial)}`
          mean(id, told[PLACES[place].slot])
          all.write(place, id, oneOf(['r1', 'r2']))
        } else if (luck < 0.38) {
          // a new row with some of the places, in any order; mostly they leave it at once
          serial += 1
          counts.rows += 1
          const record = `new${String(serial)}`
          const view = viewOf(told[0], told[1], 'log', told[2])
          const info = { place: serial, needs: [NO], number: NO }
          all.store.begin({ view, record }, { cells: [], waits: [], info })
          all.store.write({ view, record, spot: NO }, { text: record, value: record })
          for (const place of shuffled(Object.keys(PLACES) as Place[]).slice(random() * 3)) {
            const id = `k${String(serial)} ${place}`
            mean(id, told[PLACES[place].slot])
            all.write(place, id, record)
          }
          if (random() < 0.8) all.store.stand(null)
        } else if (luck < 0.47) {
          const [first = ROOT, second = CAP, third = LAST] = shuffled(NAMES)
          real = oneOf<Names>([
            [first, second, third],
            [real[1], real[0], real[2]],
          ])
          if (random() < 0.5) readAgain()
        } else if (luck < 0.5) readAgain()
        else if (luck < 0.75) {
          await answer(all.sent.at(-1 - Math.floor(random() * 2)), random() < 0.4)
        } else if (luck < 0.85) await all.parts.clock.pass(random() * 30_000)
        else if (luck < 0.95 && problem !== undefined) {
          counts.asked += 1
          if (problem.kind === 'create') counts.rowsAsked += 1
          if (random() < 0.7) agree(problem)
          else all.store.drop(problem.id)
        } else {
          const view = viewOf(told[0], told[1], 'log', told[2])
          all.store.undo(view)
          const { question } = all.store.seen().undoIn('log')
          if (question !== null) all.store.answer(question.id, false)
          else if (random() < 0.7) all.store.redo(view)
        }
        look()
      }
      // it comes to an end once they agree to all that is asked
      readAgain()
      all.store.stand(null)
      for (let round = 0; round < 50 && all.store.seen().unsaved > 0; round += 1) {
        for (const one of all.sent) await answer(one, false)
        all.store.seen().problems.forEach(agree)
        await all.parts.clock.pass(60_000)
        look()
      }
      expect(all.store.seen().unsaved, at).toBe(0)
    }
    expect(Math.min(...Object.values(counts))).toBeGreaterThan(20)
  }, 120_000)
})
