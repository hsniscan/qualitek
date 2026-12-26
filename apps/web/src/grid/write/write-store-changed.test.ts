import { describe, expect, it } from 'vitest'
import {
  codeOf,
  held,
  noticeOf,
  problemsOf,
  redo,
  saved,
  seenIn,
  shownAt,
  stored,
  undo,
  type Held,
} from './test-held.ts'
import { bringBack, change, erase, goes } from './test-window.ts'
import { newId, OTHER_VIEW, PERSON, SPOTS, VIEW } from './test-writes.ts'

// Several cells of a record that a window has changed at once (decision 0023, NK-3 §4): one step, which goes back and
// comes again as one, before all that is older; and while its answer is still to come nothing is undone past it.

/** `r2` was written, and then three cells of `r1` were in a window. */
async function changed(): Promise<Held> {
  const one = await held({ day: 'D0', material: 'M0' })
  await saved(one, 'r2', 'day', 'OLDER')
  await change(one, 'r1', { day: 'D1', size: null, material: 'M1' })
  return one
}
const fieldsOf = ({ server }: Held, id = 'r1'): unknown => {
  const { day, size, material } = server.records.get(id)?.fields ?? {}
  return [day, size, material]
}
const drawn = (one: Held, id = 'r1'): unknown => {
  const row = one.store.seen().rowOf({ id, version: 0, key: null, closed: [], values: {} }, VIEW.id)
  const { day, size, sides } = row.values as {
    readonly day: unknown
    readonly size: unknown
    readonly sides: { readonly one: { readonly material: unknown } }
  }
  return [day, size, sides.one.material]
}

describe('changed', () => {
  it('the row says it at once, and the lists hear of it', async () => {
    const one = await changed()
    expect(drawn(one)).toEqual(['D1', null, 'M1'])
    expect([...one.store.changedSince(0)].toSorted()).toEqual(['r1', 'r2'])
    expect(one.store.seen().savedAt).toBe(one.clock.now())
    expect(noticeOf(one)).toBeNull()
  })

  it('one "Undo" brings all of it back, and one "Redo" does it again', async () => {
    const one = await changed()
    await goes(one, undo)
    expect(one.undos).toHaveLength(1)
    expect(fieldsOf(one)).toEqual(['D0', 'S', 'M0'])
    expect(noticeOf(one)?.done).toHaveLength(3)
    expect(stored(one.server, 'r2', 'day')).toBe('OLDER')
    await goes(one, redo)
    expect(fieldsOf(one)).toEqual(['D1', null, 'M1'])
    await goes(one, undo)
    await goes(one, undo)
    expect(stored(one.server, 'r2', 'day')).toBe('D0')
  })

  it('what somebody else has written since stays, and the rest goes back', async () => {
    const one = await changed()
    one.server.byOther('r1', { size: 'THEIRS' })
    await goes(one, undo)
    expect(fieldsOf(one)).toEqual(['D0', 'THEIRS', 'M0'])
    expect(noticeOf(one)?.done).toHaveLength(2)
    expect(noticeOf(one)?.stayed).toMatchObject({ code: 'changed', cells: [{ spot: SPOTS.size }] })
  })

  it('what could be done again before it cannot any more', async () => {
    const one = await held({ day: 'D0' })
    await saved(one, 'r2', 'day', 'D1')
    await goes(one, undo)
    expect(seenIn(one).canRedo).toBe(true)
    await change(one, 'r1', { day: 'D1' })
    expect(seenIn(one).canRedo).toBe(false)
  })

  it('that has changed nothing is no step', async () => {
    const one = await held({ day: 'D0' })
    await change(one, 'r1', { day: 'D0' })
    expect(seenIn(one).canUndo).toBe(false)
  })

  it('is brought back from the table it was done in, and seen in the others', async () => {
    const one = await held({ day: 'D0' })
    one.store.write(one.at('r1', 'size', OTHER_VIEW), { text: 'L', value: 'L' })
    await one.last().answer()
    await change(one, 'r1', { day: 'D1' })
    expect(seenIn(one, OTHER_VIEW).canUndo).toBe(true)
    undo(one)
    await one.lastUndo().answer()
    expect(stored(one.server, 'r1', 'size')).toBe('L')
    expect(stored(one.server, 'r1', 'day')).toBe('D0')
  })

  it('with the record out of their sight by it, it is closed to them, and what waits in it is listed', async () => {
    const one = await held({ day: 'D0' })
    one.write('r1', 'size', 'L')
    const frame = { record: 'r1', view: VIEW, request: 'q' }
    const written = { operation: 'o', row: null, over: 1, cells: [], warnings: [] } as const
    one.store.changed({ ...frame, became: { is: 'written', ...written } }, one.store.turn())
    expect(one.store.seen().closed.has('r1')).toBe(true)
    expect(problemsOf(one.store)).toEqual([['r1', 'record_gone', 'L']])
  })
})

describe('nobody waits in the window any more', () => {
  const frame = { record: 'r1', view: VIEW, request: 'q', name: 'A / r1' }
  async function left(): Promise<Held> {
    const one = await held({ day: 'D0' })
    await saved(one, 'r2', 'day', 'OLDER')
    one.store.changed({ ...frame, became: { is: 'under_way' } }, one.store.turn())
    return one
  }

  it('no press goes past it, however often: it is only said that it is on its way', async () => {
    const one = await left()
    for (const press of [undo, undo, redo, undo]) {
      press(one)
      expect(codeOf(one)).toBe('changing')
      expect(seenIn(one)).toMatchObject({ canUndo: true, question: null, now: null })
    }
    expect(one.undos).toHaveLength(0)
    // whoever signs out now is asked first
    expect(one.store.seen().unsaved).toBe(1)
    // nor is the record deleted or changed from another window meanwhile
    expect(one.store.seen().heldFrom('r1')).toBe('saving')
    expect(one.store.seen().isBroughtBack('r1')).toBe(false)
  })

  it('written after all, that is said, and it stands where it was asked for', async () => {
    const one = await held({ day: 'D0', material: 'M0' })
    await saved(one, 'r2', 'day', 'OLDER')
    await change(one, 'r1', { day: 'D1', material: 'M1' }, { isLeft: true })
    expect(noticeOf(one)).toMatchObject({ moved: 'change', stayed: null, record: 'r1' })
    await goes(one, undo)
    expect(fieldsOf(one)).toEqual(['D0', 'S', 'M0'])
    expect(stored(one.server, 'r2', 'day')).toBe('OLDER')
  })

  it('not written, that is said, and there is nothing of it to undo', async () => {
    const one = await left()
    one.store.changed({ ...frame, became: { is: 'not_changed' } }, one.store.turn())
    expect(codeOf(one)).toBe('not_changed')
    await goes(one, undo)
    expect(stored(one.server, 'r2', 'day')).toBe('D0')
  })

  it('and nobody will ever know: the first press says so and changes nothing', async () => {
    const one = await left()
    one.store.changed({ ...frame, became: { is: 'unsure' } }, one.store.turn())
    expect(codeOf(one)).toBe('change_unsure')
    undo(one)
    expect(codeOf(one)).toBe('change_unsure')
    expect(one.undos).toHaveLength(0)
    expect(one.store.seen().heldFrom('r1')).toBeNull()
    expect(one.store.changedSince(0).has('r1')).toBe(true)
  })

  it('after the rights have changed neither it nor its values are named', async () => {
    const one = await held({ day: 'D0' })
    const turn = one.store.turn()
    one.store.forgetRead()
    one.store.changed({ ...frame, became: { is: 'unsure' } }, turn)
    expect(noticeOf(one)).toMatchObject({ record: null })
    expect(noticeOf(one)?.name).toBeUndefined()
  })
})

describe('typed into the record while the window still waits for its answer', () => {
  /** `r1` is on its way with `day` and `size`; the person types before they are told. */
  async function typing(spot: 'day' | 'material', value: string): Promise<Held> {
    const one = await held({ day: 'D0', material: 'M0' })
    const { store, server } = one
    const request = newId()
    const frame = { record: 'r1', view: VIEW, request }
    const asked = store.turn()
    store.changed({ ...frame, became: { is: 'under_way' } }, asked)
    one.write('r1', spot, value)
    const changes = { day: 'D1', size: 'L' }
    const body = { requestId: request, person: PERSON, columns: VIEW.columns }
    const result = await server.update('', '', 'r1', { ...body, version: 1, changes })
    if (!result.ok) throw new Error(result.error.code)
    const { operationId: operation, record: row } = result.data
    const cells = [{ spot: SPOTS.day, value: '"D1"', bases: ['"D0"'] }]
    const written = { operation, row, over: 1, cells, warnings: [] }
    store.changed({ ...frame, became: { is: 'written', ...written } }, asked)
    return one
  }

  it('in another cell: it is saved over that', async () => {
    const one = await typing('material', 'MINE')
    // the first goes over the version of before, and is asked for again
    for (let i = 0; i < 2; i += 1) await one.last().answer()
    expect(one.calls).toHaveLength(2)
    expect(problemsOf(one.store)).toEqual([])
    expect(fieldsOf(one)).toEqual(['D1', 'L', 'MINE'])
  })

  it('in the same one: nobody is told that somebody else has written what they wrote themselves', async () => {
    const one = await typing('day', 'MINE')
    // the first goes over the version of before, and is asked for again
    for (let i = 0; i < 2; i += 1) await one.last().answer()
    expect(one.calls).toHaveLength(2)
    expect(problemsOf(one.store)).toEqual([])
    expect(shownAt(one, 'r1', 'day')).toBe('MINE')
    expect(stored(one.server, 'r1', 'day')).toBe('MINE')
  })

  it('what is still shown there: nobody knows yet that it stands there, so it is written as well', async () => {
    const one = await typing('day', 'D0')
    for (let i = 0; i < 2; i += 1) await one.last().answer()
    expect(problemsOf(one.store)).toEqual([])
    expect(shownAt(one, 'r1', 'day')).toBe('D0')
    expect(fieldsOf(one)).toEqual(['D0', 'L', 'M0'])
  })
})

it('that it was brought back is not forgotten over a change nobody knows the end of', async () => {
  const one = await held({ day: 'D0' })
  one.server.rights.canDelete = true
  one.server.remove('r1')
  await bringBack(one, 'r1')
  await change(one, 'r1', { day: 'D1' }, { isUnsure: true })
  expect(one.store.seen().isBroughtBack('r1')).toBe(true)
})

it('a record that was changed and then deleted goes back in that order', async () => {
  const one = await held({ day: 'D0' })
  one.server.rights.canDelete = true
  await change(one, 'r1', { day: 'D1' })
  await erase(one, 'r1')
  await goes(one, undo)
  expect(one.server.records.get('r1')?.isDeleted).toBeUndefined()
  expect(stored(one.server, 'r1', 'day')).toBe('D1')
  await goes(one, undo)
  expect(stored(one.server, 'r1', 'day')).toBe('D0')
})
