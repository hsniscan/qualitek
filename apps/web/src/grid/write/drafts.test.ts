import { describe, expect, it } from 'vitest'
import { spotKey } from './cell-spot.ts'
import { failFive, held, stored, type Held } from './test-held.ts'
import { failure, settled, SPOTS, storeOn, VIEW, type SpotName } from './test-writes.ts'
import type { WriteStore } from './write-store.ts'

// A new row in the queue (decision 0024, section 5): when it goes, and what becomes of it when it is refused, when
// nobody knows, and when the page or the session is over.

const HOUR = 3_600_000
const cell = (spot: SpotName, value: string | null, more: object = {}): object => ({
  ...{ spot: SPOTS[spot], text: value ?? '', value },
  ...more,
})
/** `number` came along, as the one after that of the row before. */
function begin(store: WriteStore, record: string, place = 1, cells: readonly object[] = []): void {
  store.begin(
    { view: VIEW, record },
    {
      cells: cells as never,
      waits: [],
      info: { place, needs: [SPOTS.no, SPOTS.size], number: SPOTS.no },
    },
  )
}
const type = (store: WriteStore, record: string, spot: SpotName, value: string | null): void => {
  store.write({ view: VIEW, record, spot: SPOTS[spot] }, { text: value ?? '', value })
}
const row = (store: WriteStore, record: string): boolean =>
  store.seen().newRows.some((one) => one.record === record)

async function withRow(): Promise<Held> {
  const all = await held()
  begin(all.store, 'new')
  type(all.store, 'new', 'no', 'W07')
  type(all.store, 'new', 'size', 'S')
  return all
}

describe('a new row', () => {
  it('goes when it is left, once, and all that is typed after that is written behind it', async () => {
    const { store, calls, server } = await withRow()
    expect(calls).toHaveLength(0)
    expect(store.seen()).toMatchObject({ unsaved: 2, waiting: 0, problems: [] })
    store.stand(null)
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({ id: 'new', values: { no: 'W07', size: 'S' } })
    type(store, 'new', 'no', 'W08')
    await calls[0]?.answer()
    expect(calls[1]).toMatchObject({ id: 'new', version: 1, changes: { no: 'W08' } })
    await calls[1]?.answer()
    expect(stored(server, 'new', 'no')).toBe('W08')
    expect(store.seen()).toMatchObject({ unsaved: 0, newRows: [{ record: 'new', isSent: true }] })
  })

  it('waits for as long as somebody is in it again before it is on its way', async () => {
    const { store, write, calls } = await withRow()
    write('r1', 'no', 'X')
    store.stand(null)
    // The number of another record changes: that one goes alone.
    expect(calls.map(({ id }) => id)).toEqual(['r1'])
    store.stand('new')
    await calls[0]?.answer()
    expect(calls).toHaveLength(1)
    type(store, 'new', 'no', 'W09')
    store.stand('r2')
    expect(calls[1]).toMatchObject({ values: { no: 'W09' } })
  })

  it('goes behind what was typed before it was left: a number may have become free by that', async () => {
    const { store, write, calls } = await withRow()
    write('r1', 'no', 'W07A')
    write('r2', 'day', 'D')
    store.stand(null)
    for (let i = 0; i < 3; i += 1) await calls[i]?.answer()
    expect(calls.map(({ id }) => id)).toEqual(['r1', 'r2', 'new'])
  })

  it('that lacks something does not go, wherever the person is; nor one nobody has begun', async () => {
    const { store, calls } = await held()
    begin(store, 'half', 1)
    type(store, 'half', 'no', 'W01')
    begin(store, 'bare', 2, [
      cell('no', 'W02', { isCarried: true }),
      cell('size', 'S', { isCarried: true }),
    ])
    expect(store.seen().stuckRows).toEqual(new Set(['half']))
    expect(store.seen().problems).toMatchObject([
      { record: 'half', cells: [{ spot: SPOTS.size, trouble: { code: 'required' } }] },
    ])
    store.stand('r1')
    expect(calls).toHaveLength(0)
    expect([row(store, 'half'), row(store, 'bare')]).toEqual([true, false])
    // An empty text is no value.
    type(store, 'half', 'size', null)
    expect(calls).toHaveLength(0)
    type(store, 'half', 'size', 'S')
    expect(calls).toHaveLength(1)
  })

  it('as it came along goes when it is said to be meant', async () => {
    const { store, calls } = await held()
    begin(store, 'new', 1, [
      cell('no', 'W02', { isCarried: true }),
      cell('size', 'S', { isCarried: true }),
    ])
    store.accept('new')
    store.stand(null)
    expect(calls[0]).toMatchObject({ values: { no: 'W02', size: 'S' } })
  })

  it('what somebody else fills in by itself is shown and not sent', async () => {
    const { store, calls } = await held()
    begin(store, 'new', 1, [cell('day', 'D', { isFixed: true })])
    type(store, 'new', 'no', 'W01')
    type(store, 'new', 'size', 'S')
    expect(store.seen().cellAt('new', SPOTS.day)?.text).toBe('D')
    store.stand(null)
    expect(calls[0]?.['values' as never]).toEqual({ no: 'W01', size: 'S' })
  })

  it('is not opened with a value under a text that could not be read', async () => {
    const { store, calls } = await withRow()
    type(store, 'new', 'day', 'D')
    store.refuse({ view: VIEW, record: 'new', spot: SPOTS.day }, 'soon', { code: 'invalid_date' })
    store.stand(null)
    expect(calls[0]?.['values' as never]).toEqual({ no: 'W07', size: 'S' })
    await calls[0]?.answer()
    expect(store.seen().cellAt('new', SPOTS.day)).toMatchObject({ text: 'soon', state: 'refused' })
  })
})

describe('a new row that is refused', () => {
  it('says which cell it is about, and goes when that is another value', async () => {
    const { store, calls } = await held()
    begin(store, 'new')
    type(store, 'new', 'no', 'W07')
    type(store, 'new', 'size', 'bad size')
    store.stand(null)
    await calls[0]?.answer()
    expect(store.seen().cellAt('new', SPOTS.size)).toMatchObject({
      ...{ text: 'bad size', state: 'refused', isOfRow: true, trouble: { code: 'pattern' } },
    })
    expect(store.seen().cellAt('new', SPOTS.no)?.state).toBe('draft')
    expect(calls).toHaveLength(1)
    type(store, 'new', 'size', 'S')
    expect(calls[1]).toMatchObject({ values: { no: 'W07', size: 'S' } })
    expect(calls[1]?.requestId).not.toBe(calls[0]?.requestId)
  })

  it('for its number does not go again for anything else that is typed', async () => {
    const { store, calls } = await withRow()
    store.stand(null)
    await calls[0]?.answer(failure('key_taken'))
    type(store, 'new', 'day', 'D')
    expect(calls).toHaveLength(1)
    expect(store.seen().cellAt('new', SPOTS.no)?.trouble?.code).toBe('key_taken')
    type(store, 'new', 'no', 'W08')
    expect(calls[1]).toMatchObject({ values: { no: 'W08', day: 'D' } })
  })

  it('has with it what was typed while it was on its way', async () => {
    const { store, calls } = await withRow()
    store.stand(null)
    type(store, 'new', 'day', 'D')
    await calls[0]?.answer(failure('key_taken'))
    expect(store.seen().cellAt('new', SPOTS.day)?.text).toBe('D')
    expect(store.seen().stuckRows).toEqual(new Set(['new']))
    type(store, 'new', 'no', 'W08')
    expect(calls).toHaveLength(2)
    expect(calls[1]).toMatchObject({ values: { no: 'W08', day: 'D' } })
  })

  it('as a whole says so at its number, and is tried again when the person says so', async () => {
    const { store, calls } = await withRow()
    store.stand(null)
    await calls[0]?.answer(failure('not_found'))
    const [problem] = store.seen().problems
    expect(problem).toMatchObject({
      cells: [{ spot: SPOTS.no, trouble: { code: 'forbidden' }, isOfRow: true }],
    })
    store.retry(problem?.id ?? '')
    expect(calls).toHaveLength(2)
  })

  it('is thrown away whole', async () => {
    const { store, calls } = await withRow()
    store.stand(null)
    await calls[0]?.answer(failure('key_taken'))
    store.refuse({ view: VIEW, record: 'new', spot: SPOTS.day }, 'soon', { code: 'invalid_date' })
    store.discard('new')
    expect(store.seen()).toMatchObject({ unsaved: 0, problems: [], newRows: [] })
  })
})

describe('a new row of which nobody knows whether it was opened', () => {
  it('goes with the same request, and cannot be thrown away while that is on its way', async () => {
    const { store, calls, clock, server } = await withRow()
    store.stand(null)
    await calls[0]?.reach()
    store.discard('new')
    expect(row(store, 'new')).toBe(true)
    await failFive({ calls, clock })
    expect(calls).toHaveLength(5)
    expect(store.seen().stuckRows).toEqual(new Set(['new']))
    type(store, 'new', 'day', 'D')
    expect(calls).toHaveLength(5)
    store.retry(store.seen().problems[0]?.id ?? '')
    expect(calls[5]?.requestId).toBe(calls[0]?.requestId)
    await calls[5]?.answer()
    await calls[6]?.answer()
    expect(server.records.get('new')).toMatchObject({ version: 2, fields: { no: 'W07', day: 'D' } })
    expect(store.seen()).toMatchObject({ unsaved: 0, problems: [] })
  })
})

describe('what came along with a cell that became another one while the row was on its way', () => {
  /** The write of W08 is on its way, and empties the day that came along with W07. */
  async function redrawn(): Promise<Held> {
    const all = await held()
    begin(all.store, 'new', 1, [
      cell('no', 'W07', { isCarried: true }),
      cell('day', 'D', { isCarried: true, on: spotKey(SPOTS.no) }),
    ])
    type(all.store, 'new', 'size', 'S')
    all.store.stand(null)
    type(all.store, 'new', 'no', 'W08')
    await all.calls[0]?.answer()
    expect(all.calls[1]).toMatchObject({ changes: { no: 'W08', day: null } })
    return all
  }

  it('is emptied by what was typed after that, when that was refused', async () => {
    const { store, calls } = await redrawn()
    type(store, 'new', 'no', 'W09')
    await calls[1]?.answer(failure('key_taken'))
    expect(calls[2]).toMatchObject({ changes: { no: 'W09', day: null } })
  })

  it('is not when the person has typed something there since', async () => {
    const { store, calls, server } = await redrawn()
    type(store, 'new', 'day', 'E')
    await calls[1]?.answer(failure('key_taken'))
    await calls[2]?.answer()
    expect(store.seen().problems).toMatchObject([{ cells: [{ text: 'W08' }] }])
    type(store, 'new', 'no', 'W10')
    await calls[3]?.answer()
    expect([stored(server, 'new', 'no'), stored(server, 'new', 'day')]).toEqual(['W10', 'E'])
  })
})

it('a record that was opened from a row is under the list no more when the rights change', async () => {
  const { store, calls } = await withRow()
  store.stand(null)
  await calls[0]?.answer()
  expect(row(store, 'new')).toBe(true)
  store.forgetRead()
  expect(row(store, 'new')).toBe(false)
})

describe('a new row and the page', () => {
  const again = async ({ locks, ...all }: Held): Promise<WriteStore> => {
    all.store.stop()
    locks.releaseAll()
    const store = storeOn({ ...all, locks })
    await settled()
    return store
  }

  it('goes on the page that is loaded after it when it is whole, and is there when it is not', async () => {
    const all = await withRow()
    begin(all.store, 'half', 2)
    type(all.store, 'half', 'day', 'D')
    begin(all.store, 'bare', 3, [cell('no', 'W', { isCarried: true })])
    // The first of them has been left.
    expect(all.calls).toHaveLength(1)
    const store = await again(all)
    expect(all.calls[1]?.requestId).toBe(all.calls[0]?.requestId)
    expect(store.seen().stuckRows).toEqual(new Set(['half']))
    expect(row(store, 'bare')).toBe(false)
    expect(store.seen().cellAt('half', SPOTS.day)?.text).toBe('D')
  })

  it('is asked about after half a day, whole or not', async () => {
    const all = await withRow()
    await all.clock.pass(13 * HOUR)
    const store = await again(all)
    expect(all.calls).toHaveLength(0)
    expect(store.seen().halted).toBe('left_over')
    store.resume()
    expect(all.calls).toHaveLength(1)
  })

  it('is shown to nobody else, and is gone when the person signs out', async () => {
    const { store, write, calls, storage } = await withRow()
    write('r1', 'day', 'D')
    await calls[0]?.answer(failure('person_changed'))
    expect(store.seen()).toMatchObject({ newRows: [], problems: [], unsaved: 3 })
    expect(store.seen().cellAt('new', SPOTS.no)).toBeUndefined()
    store.stand(null)
    expect(calls).toHaveLength(1)
    store.dropAll()
    expect(storage.length).toBe(0)
  })
})

describe('a new row that was filled in on its page', () => {
  /** Whole, but for the day: that is no part of the number, and may be empty. */
  async function withWrong(isOfPage = true): Promise<Held> {
    const all = await withRow()
    if (isOfPage) all.store.fillOnPage('new')
    const day = { view: VIEW, record: 'new', spot: SPOTS.day }
    all.store.refuse(day, 'some day', { code: 'ambiguous_number' })
    return all
  }

  it('is not opened for as long as anything in it is wrong, and that is said', async () => {
    const { store, calls } = await withWrong()
    store.stand(null)
    store.wake()
    store.accept('new')
    expect(calls).toHaveLength(0)
    expect(store.seen().stuckRows).toEqual(new Set(['new']))
    expect(store.seen().heldBy.get('new')).toEqual([SPOTS.day])
    type(store, 'new', 'size', null)
    expect(store.seen().heldBy.get('new')).toEqual([SPOTS.size, SPOTS.day])
  })

  it('names only what holds it: not what came along with a cell that is another one by now', async () => {
    const all = await held()
    all.store.begin(
      { view: VIEW, record: 'new' },
      {
        cells: [cell('no', 'W07'), cell('size', 'S', { isCarried: true })] as never,
        waits: [
          {
            cell: { spot: SPOTS.day, text: 'some day', isCarried: true, on: spotKey(SPOTS.size) },
            trouble: { code: 'ambiguous_number' },
          },
        ],
        info: { place: 1, needs: [SPOTS.no, SPOTS.size], number: SPOTS.no },
      },
    )
    all.store.fillOnPage('new')
    all.store.stand(null)
    expect(all.store.seen().heldBy.get('new')).toEqual([SPOTS.day])
    all.store.refuse({ view: VIEW, record: 'new', spot: SPOTS.size }, 'big', {
      code: 'ambiguous_number',
    })
    expect(all.store.seen().heldBy.get('new')).toEqual([SPOTS.size])
  })

  it.each([
    ['put right', 'D'],
    ['emptied', null],
  ])('goes by itself once that is %s', async (_, value) => {
    const { store, calls } = await withWrong()
    store.stand(null)
    type(store, 'new', 'day', value)
    expect(calls).toHaveLength(1)
    expect(store.seen().heldBy.size).toBe(0)
    expect(calls[0]).toMatchObject({ values: { no: 'W07', size: 'S' } })
  })

  it('nor is it when the page is loaded again, also with the text of a box that was open', async () => {
    const all = await withRow()
    const { store, calls } = all
    store.fillOnPage('new')
    store.open({ view: VIEW, record: 'new', spot: SPOTS.day })
    store.type('some day')
    store.flush()
    store.stop()
    const again = storeOn(all)
    await settled()
    again.stand('r1')
    again.stand(null)
    expect(calls).toHaveLength(0)
    expect(again.seen().heldBy.get('new')).toEqual([SPOTS.day])
  })

  it('under the table it goes without what could not be read, as ever', async () => {
    const { store, calls } = await withWrong(false)
    store.stand(null)
    expect(calls).toHaveLength(1)
    expect(store.seen().heldBy.size).toBe(0)
  })
})
