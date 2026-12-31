import { describe, expect, it } from 'vitest'
import type { ApiResult } from '../../api/contract.ts'
import type { RevertedOperation, WroteRecord } from '../../api/records-client.ts'
import type { Label } from '../types.ts'
import { spotKey, type CellSpot } from './cell-spot.ts'
import { failure, rig, settled, storeOn, type Rig } from './test-writes.ts'
import { cardViewId } from './view-id.ts'
import type { WriteView } from './write-state.ts'
import type { WriteStore } from './write-store.ts'

// Decision 0031, K87: no value is saved under a name of its place that it was not typed under, unless the person says so.

const PLACES = {
  first: { field: 'makers', link: true, slot: 0 },
  second: { field: 'makers', link: true, slot: 1 },
} as const satisfies Record<string, CellSpot>
type Place = keyof typeof PLACES
const NO: CellSpot = { field: 'no', key: true }
const DAY: CellSpot = { field: 'day' }
const ROOT = { tr: 'Kök, Kaynakçı 1', en: 'Root, Welder 1' }
const CAP = { tr: 'Kapak, Kaynakçı 1', en: 'Cap, Welder 1' }
const FILL = { tr: 'Dolgu, Kaynakçı 1', en: 'Fill, Welder 1' }

const viewOf = (first: Label, second: Label, id = 'log'): WriteView => ({
  ...{ id, type: 'thing', columns: ['no', 'day', 'makers[0]', 'makers[1]'] },
  spots: [NO, DAY, ...Object.values(PLACES)],
  names: { [spotKey(PLACES.first)]: first, [spotKey(PLACES.second)]: second },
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
  readonly named: (first: Label, second: Label, id?: string) => void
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
    named: (first, second, id) => {
      now = viewOf(first, second, id)
      store.saw(now, [], store.turn())
    },
    write: (place, id, record = 'r1') => {
      const spot = PLACES[place]
      const heading = now.names?.[spotKey(spot)] ?? {}
      store.write({ view: now, record, spot, heading }, { text: id ?? '', value: id })
    },
  }
}
const setOf = ({ values }: Sent): unknown =>
  (values['makers'] as { set?: unknown } | undefined)?.set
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
      { no: 'W1', makers: { set: [{ slot: 1, id: 'k4' }] } },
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

const RUNS = Number(process.env['PLACE_RUNS'] ?? 150)
const randomOf = (seed: number): (() => number) => {
  let state = seed
  return () => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) & 0x7fffffff
    return state / 0x80000000
  }
}

describe('whatever happens on the way', () => {
  it('no value goes under a name that it was not typed under, or agreed to', async () => {
    const counts = { sent: 0, asked: 0, again: 0 }
    for (let seed = 1; seed <= RUNS; seed += 1) {
      const [random, all] = [randomOf(seed), await bench()]
      const oneOf = <T>(some: readonly T[]): T => some[Math.floor(random() * some.length)] as T
      const NAMES = [ROOT, CAP, FILL]
      let now: [Label, Label] = [ROOT, CAP]
      /** By value: under which names it may go. */
      const meant = new Map<string, Label>()
      let [seen, serial] = [0, 0]
      const look = (): void => {
        for (const { values, requestId } of all.sent.slice(seen)) {
          const { set = [] } = (values['makers'] ?? {}) as {
            readonly set?: readonly { readonly slot: 0 | 1; readonly id: string | null }[]
          }
          for (const { slot, id } of set)
            if (id !== null) expect(meant.get(id), `${id}, seed ${String(seed)}`).toBe(now[slot])
          counts.sent += 1
          if (all.sent.filter((one) => one.requestId === requestId).length > 1) counts.again += 1
        }
        seen = all.sent.length
      }
      for (let step = 0; step < 40; step += 1) {
        const luck = random()
        const problem = all.store.seen().problems[0]
        if (luck < 0.35) {
          serial += 1
          const [slot, id] = [oneOf([0, 1] as const), `k${String(serial)}`]
          meant.set(id, now[slot])
          all.write(slot === 0 ? 'first' : 'second', id, oneOf(['r1', 'r2']))
        } else if (luck < 0.5) {
          const first = oneOf(NAMES)
          now = [first, oneOf(NAMES.filter((one) => one !== first))]
          all.named(...now)
        } else if (luck < 0.75) {
          await all.sent
            .at(-1 - Math.floor(random() * 2))
            ?.answer(random() < 0.4 ? failure('network_error') : undefined)
        } else if (luck < 0.85) await all.parts.clock.pass(random() * 30_000)
        else if (luck < 0.95 && problem !== undefined) {
          counts.asked += 1
          if (random() < 0.7) {
            for (const { spot, text } of problem.cells)
              meant.set(text, now[spot.slot === 0 ? 0 : 1])
            if (problem.trouble?.asks === undefined) all.store.retry(problem.id)
            else all.store.insist(problem.id)
          } else all.store.drop(problem.id)
        } else {
          all.store.undo(viewOf(...now))
          if (random() < 0.7) all.store.redo(viewOf(...now))
        }
        look()
      }
    }
    expect(Math.min(counts.sent, counts.asked, counts.again)).toBeGreaterThan(20)
  })
})
