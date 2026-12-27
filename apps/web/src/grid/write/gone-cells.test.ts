import { describe, expect, it } from 'vitest'
import { spotKey } from './cell-spot.ts'
import { isDraft } from './drafts.ts'
import { cameApart } from './gone-cells.ts'
import { fresh, type Pending } from './pending.ts'
import { codeOf, held, problemsOf, redo, seenIn, stored, undo, type Held } from './test-held.ts'
import { failure, settled, SPOTS, storeOn, VIEW, type SpotName } from './test-writes.ts'
import type { WriteStore } from './write-store.ts'

// A column is taken away while somebody fills in a new row (decision 0024, section 5): the row is saved without it, once,
// and what they typed there is listed by itself, by the name the column had.

const NAMES = { no: { tr: 'Numara' }, day: { tr: 'Gün', en: 'Day' }, size: { tr: 'Boy' } } as const
type Name = keyof typeof NAMES
const cell = (spot: SpotName, value: string | null, more: object = {}): object => ({
  ...{ spot: SPOTS[spot], text: value ?? '', value },
  ...more,
})
const CAME = { isCarried: true } as const
function begin(store: WriteStore, cells: readonly object[] = [], more: object = {}): void {
  store.begin(
    { view: VIEW, record: 'new' },
    {
      ...{ cells: cells as never, waits: [] },
      info: { place: 1, needs: [SPOTS.no], number: SPOTS.no, ...more },
    },
  )
}
const type = (store: WriteStore, spot: Name, value: string | null): void => {
  store.write(
    { view: VIEW, record: 'new', spot: SPOTS[spot], heading: NAMES[spot] },
    { text: value ?? '', value },
  )
}
/** Number, day and size are typed, the column of `gone` is taken away, and the row is left. */
async function withRow(gone: SpotName = 'day'): Promise<Held> {
  const all = await held()
  begin(all.store)
  type(all.store, 'no', 'W07')
  type(all.store, 'day', 'D')
  type(all.store, 'size', 'S')
  all.server.closed.add(gone)
  all.store.stand(null)
  return all
}
const valuesOf = ({ calls }: Pick<Held, 'calls'>): readonly unknown[] =>
  calls.map((one) => one['values' as never])
const ids = ({ calls }: Pick<Held, 'calls'>): number =>
  new Set(calls.map(({ requestId }) => requestId)).size
const ALL = { no: 'W07', day: 'D', size: 'S' }
const REST = { no: 'W07', size: 'S' }

describe('a new row whose column is taken away', () => {
  it('is saved without it, once, and what was typed there is listed by the name it had', async () => {
    const all = await withRow()
    const { store, calls, server } = all
    await calls[0]?.answer()
    expect(valuesOf(all)).toEqual([ALL, REST])
    expect(ids(all)).toBe(2)
    expect(store.seen().problems).toMatchObject([
      {
        ...{ record: 'new', kind: 'update', trouble: { code: 'unknown_field' } },
        cells: [{ spot: SPOTS.day, text: 'D', heading: NAMES.day, isApart: true }],
      },
    ])
    expect(store.seen().stuckRows.size).toBe(0)
    await calls[1]?.answer()
    expect(calls).toHaveLength(2)
    expect(server.records.get('new')).toEqual({ version: 1, fields: REST })
    expect(store.seen()).toMatchObject({ unsaved: 1, newRows: [{ record: 'new', isSent: true }] })
    expect(problemsOf(store)).toEqual([['new', 'unknown_field', 'D']])
    store.drop(store.seen().problems[0]?.id ?? '')
    expect(store.seen()).toMatchObject({ unsaved: 0, problems: [] })
  })

  it('says nothing of what only came along there, and has the table read again', async () => {
    const all = await held()
    begin(all.store, [cell('day', 'D', CAME), cell('size', 'S', CAME)])
    type(all.store, 'no', 'W07')
    all.server.closed.add('day')
    all.store.stand(null)
    const before = all.store.seen().outdated
    await all.calls[0]?.answer()
    expect(valuesOf(all)).toEqual([ALL, REST])
    expect(all.store.seen()).toMatchObject({ problems: [], unsaved: 1 })
    expect(all.store.seen().outdated).toBe(before + 1)
  })

  it('may lose several columns: each is a line of its own, and all of it comes to an end', async () => {
    const all = await withRow()
    all.server.closed.add('size')
    await all.calls[0]?.answer()
    await all.calls[1]?.answer()
    await all.calls[2]?.answer()
    expect(all.calls).toHaveLength(3)
    expect(stored(all.server, 'new', 'no')).toBe('W07')
    expect(problemsOf(all.store).map(([, , text]) => text)).toEqual(['S', 'D'])
    all.store.drop(all.store.seen().problems[0]?.id ?? '')
    expect(problemsOf(all.store).map(([, , text]) => text)).toEqual(['D'])
  })

  it('may be one that was filled in on a page of its own', async () => {
    const all = await held()
    begin(all.store)
    all.store.fillOnPage('new')
    for (const spot of ['no', 'day', 'size'] as const) type(all.store, spot, ALL[spot])
    all.server.closed.add('day')
    all.store.stand(null)
    await all.calls[0]?.answer()
    expect(valuesOf(all)).toEqual([ALL, REST])
    expect(all.store.seen().heldBy.size).toBe(0)
  })

  it('no longer needs what stood there, and is not known by it', async () => {
    const all = await held()
    begin(all.store, [cell('day', 'D', CAME)], {
      ...{ needs: [SPOTS.size, SPOTS.day], number: SPOTS.day },
    })
    type(all.store, 'size', 'S')
    all.server.closed.add('day')
    all.store.stand(null)
    await all.calls[0]?.answer()
    expect(valuesOf(all)).toEqual([{ day: 'D', size: 'S' }, { size: 'S' }])
    // What the server says of the whole row is told where the row still has something.
    await all.calls[1]?.answer(failure('key_taken'))
    expect(all.store.seen().problems).toMatchObject([{ cells: [{ spot: SPOTS.size }] }])
  })

  it('keeps what came along with that cell: it stands on the screen, and is saved', async () => {
    const all = await held()
    begin(all.store, [cell('size', 'S', { ...CAME, on: spotKey(SPOTS.day) })], {
      needs: [SPOTS.no, SPOTS.size],
    })
    type(all.store, 'no', 'W07')
    const at = { view: VIEW, record: 'new', spot: SPOTS.day }
    // Typed to be the same, so that what came with it stays.
    all.store.refuse(at, 'D', { code: 'unknown_field' })
    expect(all.store.seen().cellAt('new', SPOTS.size)?.text).toBe('S')
    all.store.stand(null)
    expect(valuesOf(all)).toEqual([REST])
  })

  it('waits while the person is in it again', async () => {
    const all = await withRow()
    all.store.stand('new')
    await all.calls[0]?.answer()
    expect(all.calls).toHaveLength(1)
    expect(problemsOf(all.store)).toEqual([['new', 'unknown_field', 'D']])
    all.store.stand(null)
    expect(valuesOf(all)).toEqual([ALL, REST])
  })

  it('of which something else is wrong too is told of that next', async () => {
    const all = await withRow()
    const fields = [
      { path: 'size', code: 'pattern' },
      { path: 'day', code: 'unknown_field' },
    ]
    await all.calls[0]?.answer(failure('validation_failed', { recordRefusal: { fields } }))
    expect(valuesOf(all)).toEqual([ALL, REST])
    const only = failure('validation_failed', { recordRefusal: { fields: fields.slice(0, 1) } })
    await all.calls[1]?.answer(only)
    expect(all.calls).toHaveLength(2)
    expect(problemsOf(all.store)).toEqual([
      ['new', 'pattern', 'S'],
      ['new', 'unknown_field', 'D'],
    ])
  })

  it('takes nothing apart while nobody knows whether it was opened: it is asked anew first', async () => {
    const all = await withRow()
    const { store, calls, clock } = all
    await calls[0]?.answer(failure('network_error'))
    await clock.pass(3_000)
    expect(ids(all)).toBe(1)
    await calls[1]?.answer()
    expect(store.seen().problems).toEqual([])
    expect(valuesOf(all)).toEqual([ALL, ALL, ALL])
    expect(ids(all)).toBe(2)
    await calls[2]?.answer()
    expect(valuesOf(all)[3]).toEqual(REST)
    await calls[3]?.answer()
    expect(all.server.records.get('new')?.version).toBe(1)
    expect(problemsOf(store)).toEqual([['new', 'unknown_field', 'D']])
  })

  it('that was opened all the same, and only the answer was lost, is not taken apart', async () => {
    const all = await held()
    begin(all.store)
    for (const spot of ['no', 'day', 'size'] as const) type(all.store, spot, ALL[spot])
    all.store.stand(null)
    await all.calls[0]?.reach()
    all.server.closed.add('day')
    await all.calls[0]?.answer(failure('network_error'))
    await all.clock.pass(3_000)
    await all.calls[1]?.answer()
    expect(all.calls).toHaveLength(2)
    expect(all.store.seen()).toMatchObject({ problems: [], unsaved: 0 })
    expect(stored(all.server, 'new', 'day')).toBe('D')
  })
})

describe('a new row stays as it is', () => {
  it('where nothing else was typed into it; with something else it goes', async () => {
    const all = await held()
    begin(all.store, [cell('no', 'W07', CAME)])
    type(all.store, 'day', 'D')
    all.server.closed.add('day')
    all.store.stand(null)
    await all.calls[0]?.answer()
    expect(all.calls).toHaveLength(1)
    expect(all.store.seen().stuckRows.has('new')).toBe(true)
    expect(all.store.seen().problems).toMatchObject([
      { kind: 'create', cells: [{ text: 'D', heading: NAMES.day, isOfRow: true }] },
    ])
    type(all.store, 'size', 'S')
    await all.calls[1]?.answer()
    expect(valuesOf(all).at(-1)).toEqual(REST)
    expect(problemsOf(all.store)).toEqual([['new', 'unknown_field', 'D']])
  })

  it('but for one that was said to be meant', async () => {
    const all = await held()
    begin(all.store, [cell('no', 'W07', CAME)])
    type(all.store, 'day', 'D')
    all.store.accept('new')
    all.server.closed.add('day')
    all.store.stand(null)
    await all.calls[0]?.answer()
    expect(valuesOf(all).at(-1)).toEqual({ no: 'W07' })
  })

  it('where a part of its number is gone: another record would be opened', async () => {
    const all = await withRow('no')
    await all.calls[0]?.answer()
    expect(all.calls).toHaveLength(1)
    expect(all.store.seen().stuckRows.has('new')).toBe(true)
    expect(all.store.seen().problems).toMatchObject([{ kind: 'create', cells: [{ text: 'W07' }] }])
  })
})

describe('what was typed while the row was on its way', () => {
  it('into the same cell is what is listed, and nothing else', async () => {
    const all = await withRow()
    type(all.store, 'day', 'E')
    await all.calls[0]?.answer()
    expect(valuesOf(all).at(-1)).toEqual({ ...ALL, day: 'E' })
    await all.calls[1]?.answer()
    expect(valuesOf(all).at(-1)).toEqual(REST)
    await all.calls[2]?.answer()
    expect(all.calls).toHaveLength(3)
    expect(problemsOf(all.store)).toEqual([['new', 'unknown_field', 'E']])
  })

  it('and could not be read stands beside it: neither is lost', async () => {
    const all = await withRow()
    const at = { view: VIEW, record: 'new', spot: SPOTS.day }
    all.store.refuse(at, 'soon', { code: 'invalid_date' })
    await all.calls[0]?.answer()
    expect(problemsOf(all.store).map(([, , text]) => text)).toEqual(['D', 'soon'])
  })

  it('into another cell goes with the row', async () => {
    const all = await withRow()
    type(all.store, 'size', 'M')
    await all.calls[0]?.answer()
    expect(valuesOf(all).at(-1)).toEqual({ no: 'W07', size: 'M' })
  })
})

describe('typed again into the column that is gone', () => {
  it('it takes the place of what is listed, and comes to the list itself', async () => {
    const all = await withRow()
    all.store.stand('new')
    await all.calls[0]?.answer()
    type(all.store, 'day', 'F')
    expect(all.store.seen().problems).toEqual([])
    all.store.stand(null)
    await all.calls[1]?.answer()
    await all.calls[2]?.answer()
    expect(all.calls).toHaveLength(3)
    expect(problemsOf(all.store)).toEqual([['new', 'unknown_field', 'F']])
    expect(new Set(all.store.seen().problems.map(({ id }) => id)).size).toBe(1)
  })

  it('with the rest emptied the row is still there; left in the list, it goes with the row', async () => {
    const all = await withRow()
    all.store.stand('new')
    await all.calls[0]?.answer()
    type(all.store, 'no', null)
    type(all.store, 'size', null)
    all.store.stand(null)
    expect(all.store.seen().stuckRows.has('new')).toBe(true)
    expect(problemsOf(all.store).at(-1)).toEqual(['new', 'unknown_field', 'D'])
    all.store.drop(all.store.seen().problems.at(-1)?.id ?? '')
    expect(all.store.seen()).toMatchObject({ unsaved: 0, newRows: [] })
  })
})

describe('undone', () => {
  it('nothing goes while the row is not saved; then first the cell, and of the row the person is asked', async () => {
    const all = await withRow()
    const { store, calls } = all
    await calls[0]?.answer()
    undo(all)
    expect(codeOf(all)).toBe('row_unsaved')
    expect(problemsOf(store)).toHaveLength(1)
    await calls[1]?.answer()
    undo(all)
    expect(seenIn(all).question).toBeNull()
    expect(store.seen().problems).toEqual([])
    undo(all)
    expect(seenIn(all).question).toMatchObject({ record: 'new' })
  })

  it('and done again the text is there again, as unsaved as before', async () => {
    const all = await withRow()
    await all.calls[0]?.answer()
    await all.calls[1]?.answer()
    undo(all)
    redo(all)
    await all.calls[2]?.answer()
    expect(all.calls).toHaveLength(3)
    expect(problemsOf(all.store)).toEqual([['new', 'unknown_field', 'D']])
  })

  it('after it what was typed later is undone first', async () => {
    const all = await withRow()
    all.write('r1', 'size', 'L')
    await all.calls[0]?.answer()
    for (const call of all.calls.slice(1)) await call.answer()
    undo(all)
    expect(problemsOf(all.store)).toHaveLength(1)
    expect(all.undos).toHaveLength(1)
  })
})

it('a page that is loaded again has the row and the cell, by its name; nothing can be undone of it', async () => {
  const all = await withRow()
  await all.calls[0]?.answer()
  all.store.stop()
  all.locks.releaseAll()
  const store = storeOn(all)
  await settled()
  expect(store.seen().problems).toMatchObject([
    { record: 'new', cells: [{ text: 'D', heading: NAMES.day, isApart: true }] },
  ])
  expect(store.seen().undoIn(VIEW.id).canUndo).toBe(false)
  await all.calls.at(-1)?.answer()
  expect(stored(all.server, 'new', 'no')).toBe('W07')
  expect(problemsOf(store)).toEqual([['new', 'unknown_field', 'D']])
})

describe('the row it was typed in', () => {
  const rowOf = (store: WriteStore): string | undefined =>
    store.seen().problems.flatMap(({ cells }) => cells)[0]?.row?.text

  it('is told by its number, also when nothing is known of the record', async () => {
    const all = await withRow()
    await all.calls[0]?.answer()
    expect(rowOf(all.store)).toBe('W07')
    await all.calls[1]?.answer()
    all.store.forgetRead()
    expect(rowOf(all.store)).toBe('W07')
  })

  it('by the one that stands there now: typed since, undone or changed by somebody else', async () => {
    const all = await withRow()
    await all.calls[0]?.answer()
    await all.calls[1]?.answer(failure('key_taken'))
    type(all.store, 'no', 'W08')
    expect(rowOf(all.store)).toBe('W08')
    await all.calls[2]?.answer()
    all.write('new', 'no', 'W09')
    expect(rowOf(all.store)).toBe('W09')
    await all.calls[3]?.answer()
    undo(all)
    await all.lastUndo().answer()
    expect(rowOf(all.store)).toBe('W08')
    all.server.byOther('new', { no: 'W10' })
    all.refresh()
    expect(rowOf(all.store)).toBe('W10')
    all.store.forgetRead()
    expect(rowOf(all.store)).toBe('W10')
  })

  it('and still is when the page is loaded again after the row was saved', async () => {
    const all = await withRow()
    await all.calls[0]?.answer()
    await all.calls[1]?.answer()
    all.store.stop()
    all.locks.releaseAll()
    const store = storeOn(all)
    await settled()
    expect(rowOf(store)).toBe('W07')
  })
})

describe('a name in a column that is gone', () => {
  const LOOK = { path: 'day', of: 'link', parts: [{ text: 'T-1' }] } as const
  async function named(
    cells: readonly object[] = [],
    waits: readonly object[] = [],
  ): Promise<Held> {
    const all = await held(
      {},
      {
        resolve: () => Promise.resolve(failure('unknown_field')),
      },
    )
    all.server.closed.add('day')
    all.store.begin(
      { view: VIEW, record: 'new' },
      {
        cells: cells as never,
        waits: waits as never,
        info: { place: 1, needs: [], number: SPOTS.no },
      },
    )
    return all
  }

  it('is not known by anybody: it is listed, and the row does not wait, nor go with what was under it', async () => {
    const all = await named([cell('day', 'older', CAME)])
    type(all.store, 'no', 'W07')
    const at = { view: VIEW, record: 'new', spot: SPOTS.day, heading: NAMES.day }
    all.store.lookUp(at, { text: 'T-1', look: LOOK })
    await settled()
    expect(problemsOf(all.store)).toEqual([['new', 'unknown_field', 'T-1']])
    all.store.stand(null)
    expect(valuesOf(all)).toEqual([{ no: 'W07' }])
  })

  it('that only came along goes without a word', async () => {
    const all = await named(
      [],
      [
        {
          cell: cell('day', null, { ...CAME, value: undefined, text: 'T-1', look: LOOK }),
          trouble: null,
        },
      ],
    )
    type(all.store, 'no', 'W07')
    await settled()
    all.store.stand(null)
    expect(valuesOf(all)).toEqual([{ no: 'W07' }])
    expect(all.store.seen()).toMatchObject({ problems: [], outdated: 1 })
  })
})

describe('which cells an answer is of', () => {
  const [one, other] = ['one', 'other'].map((item) => ({ field: 'sides.heat', item }))
  const row = (more: Partial<Pending> = {}): Pending => ({
    ...{ ...fresh, id: 'p', kind: 'create', record: 'r', view: 'log', near: [], at: 1 },
    ...{ version: null, phase: 'sent', request: { id: 'q', version: 0 } },
    draft: { place: 1, needs: [], number: null },
    cells: [{ field: 'no' }, one, other].flatMap((spot) =>
      spot === undefined ? [] : [{ spot, text: 'x', value: 'x', bases: [''] }],
    ),
    ...more,
  })
  const apartBy = (field: object, own = row()): readonly unknown[] | undefined =>
    cameApart([own], own, {
      code: 'unknown_field',
      fields: [{ code: 'unknown_field', path: '', ...field }],
    })?.apart.map(({ cells }) => cells[0]?.spot)

  it.each<readonly [string, object, readonly unknown[] | undefined]>([
    ['a field of one item', { path: 'sides.heat', item: 'one' }, [one]],
    ['a field of all of them', { path: 'sides.heat' }, [one, other]],
    ['an item of a group', { path: 'sides', item: 'other' }, [other]],
    ['a whole group', { path: 'sides' }, [one, other]],
    ['one that only begins the same', { path: 'side' }, undefined],
    ['one that is not in the row', { path: 'day' }, undefined],
    ['another reason', { path: 'sides.heat', code: 'too_long' }, undefined],
  ])('%s', (_name, field, found) => {
    expect(apartBy(field)).toEqual(found)
  })

  it('is asked of a row under the table only', () => {
    const { draft, ...plain } = row()
    expect(draft).toBeDefined()
    expect(isDraft(plain)).toBe(false)
    expect(apartBy({ path: 'sides' }, plain)).toBeUndefined()
  })
})
