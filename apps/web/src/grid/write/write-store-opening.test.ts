import { describe, expect, it } from 'vitest'
import {
  codeOf,
  failFive,
  held,
  noticeOf,
  problemsOf,
  redo,
  saved,
  seenIn,
  stored,
  undo,
  type Held,
} from './test-held.ts'
import { failure, OTHER_VIEW, SPOTS, VIEW } from './test-writes.ts'

// The opening of a record taken back (decision 0029, section 3): nothing is deleted before the person has said so, they
// are asked at once and never later, and what was deleted comes back as it was.

const SECOND = 1000

const questionIn = (one: Held): ReturnType<typeof seenIn>['question'] => seenIn(one).question
const answer = (one: Held, isYes: boolean): void => {
  const question = questionIn(one)
  if (question === null) throw new Error('nothing is asked')
  one.store.answer(question.id, isYes)
}
const create = (one: Held, record = 'new', no = 'W22'): void => {
  one.store.create({ view: VIEW, record }, [{ spot: SPOTS.no, text: no, value: no }])
}
/** `r1` was written before, and then a record was opened. */
async function opened(canDelete: boolean | null = true): Promise<Held> {
  const one = await held({ day: 'D0' })
  one.server.rights.canDelete = canDelete
  await saved(one, 'r1', 'day', 'OLD')
  create(one)
  await one.last().answer()
  return one
}
const isDeleted = (one: Held, id = 'new'): boolean => one.server.records.get(id)?.isDeleted === true
const seesDeleted = (one: Held): readonly string[] => [...one.store.seen().deleted.keys()]

describe('the question', () => {
  it('comes with the press, and nothing is sent before it is answered', async () => {
    const one = await opened()
    undo(one)
    expect(questionIn(one)).toMatchObject({ record: 'new', canDelete: true })
    expect(seenIn(one)).toMatchObject({ now: null, canUndo: true, canRedo: false, notice: null })
    await one.clock.pass(60 * SECOND)
    expect([one.undos, one.server.moves, one.store.seen().unsaved]).toEqual([[], [], 0])
    // whoever goes on pressing answers nothing by it
    const asked = questionIn(one)
    for (const press of [undo, redo]) {
      press(one)
      expect(questionIn(one)).toEqual(asked)
    }
    expect([one.undos, noticeOf(one)]).toEqual([[], null])
    answer(one, true)
    expect(questionIn(one)).toBeNull()
    expect(one.lastUndo().record?.id).toBe('new')
    await one.lastUndo().answer()
    expect(one.server.moves).toEqual(['new deleted'])
  })

  it('"no" changes nothing: not what is said, not what can be undone; and they are asked again', async () => {
    const one = await opened()
    one.write('new', 'day', 'D1')
    await one.last().answer()
    undo(one)
    await one.lastUndo().answer()
    const before = seenIn(one)
    undo(one)
    answer(one, false)
    expect(seenIn(one)).toEqual(before)
    expect([one.undos.length, isDeleted(one)]).toEqual([1, false])
    undo(one)
    expect(questionIn(one)?.record).toBe('new')
  })

  it('an answer to another question is none', async () => {
    const one = await opened()
    undo(one)
    const first = questionIn(one)?.id ?? ''
    answer(one, false)
    undo(one)
    one.store.answer(first, true)
    expect([one.undos, questionIn(one) === null]).toEqual([[], false])
  })

  it('is of its own table: in another one they press for what is there', async () => {
    const one = await opened()
    undo(one)
    one.store.undo(OTHER_VIEW)
    expect(seenIn(one, OTHER_VIEW)).toMatchObject({ question: null })
    expect(questionIn(one)).toBeNull()
    expect(one.undos).toEqual([])
  })

  it('of a record from a window as well, by the name it was given', async () => {
    const one = await held()
    const from = { view: VIEW.id, record: 'w', operation: 'op-w' }
    one.store.added({ ...from, name: 'A / W22', canDelete: false })
    undo(one)
    expect(questionIn(one)).toMatchObject({ record: 'w', name: 'A / W22', canDelete: false })
    expect(one.undos).toEqual([])
    answer(one, true)
    expect(one.lastUndo().operation).toBe('op-w')
  })

  it('once the rights have changed neither the name nor the right is known any more', async () => {
    const one = await held()
    const from = { view: VIEW.id, record: 'w', operation: 'op-w' }
    one.store.added({ ...from, name: 'A / W22', canDelete: true })
    undo(one)
    one.store.forgetRead()
    expect(questionIn(one)).toEqual({ id: expect.any(String) as string, record: 'w' })
  })

  it('what the list says of a record from a window is known by then', async () => {
    const one = await held()
    one.server.records.set('w', { version: 1, fields: { no: 'W9' } })
    one.store.added({ view: VIEW.id, record: 'w', operation: 'op-w' })
    one.server.rights.canDelete = false
    one.refresh()
    undo(one)
    expect(questionIn(one)?.canDelete).toBe(false)
  })
})

describe('an opening that has no answer yet', () => {
  it('is asked about at once; no question comes when the answer is there, and typing goes on', async () => {
    const one = await held()
    create(one)
    undo(one)
    expect(questionIn(one)).toEqual({ id: expect.any(String) as string, record: 'new' })
    answer(one, true)
    // what is typed meanwhile is not held up by a window
    one.write('r1', 'day', 'D1')
    expect(seenIn(one)).toMatchObject({ now: 'undo', question: null })
    expect(one.undos).toEqual([])
    await one.calls[0]?.answer()
    expect(questionIn(one)).toBeNull()
    await one.lastUndo().answer()
    await one.last().answer()
    expect([isDeleted(one), stored(one.server, 'r1', 'day')]).toEqual([true, 'D1'])
  })

  it('pressed behind another press it is asked at once too, and waits for that one', async () => {
    const one = await opened()
    await saved(one, 'new', 'day', 'D1')
    undo(one)
    undo(one)
    expect(questionIn(one)?.record).toBe('new')
    await one.lastUndo().answer()
    // the answer opens no other window, and does not take the place of theirs
    expect([questionIn(one)?.record, one.undos.length]).toEqual(['new', 1])
    answer(one, true)
    await one.lastUndo().answer()
    expect(isDeleted(one)).toBe(true)
  })

  it('the press before it fails: the question goes, and that is said', async () => {
    const one = await opened()
    await saved(one, 'r2', 'day', 'D2')
    undo(one)
    undo(one)
    one.server.byOther('r2', { day: 'THEIRS' })
    await one.lastUndo().answer()
    expect(questionIn(one)).toBeNull()
    expect(noticeOf(one)).toMatchObject({ record: 'r2', passedOver: 1 })
    expect([one.undos.length, isDeleted(one)]).toEqual([1, false])
  })

  it('refused after they have said yes: there is nothing to delete, and it is not passed over', async () => {
    const one = await held()
    await saved(one, 'r1', 'day', 'OLD')
    create(one, 'new', 'bad')
    undo(one)
    answer(one, true)
    await one.last().answer()
    expect(codeOf(one)).toBe('row_unsaved')
    expect([one.undos, one.server.moves]).toEqual([[], []])
    expect(problemsOf(one.store)).toHaveLength(1)
  })

  it('nobody knows whether it was saved: it is asked for once more with the same id, then deleted', async () => {
    const one = await held()
    create(one)
    const { requestId } = one.last()
    await one.last().reach()
    await failFive(one)
    undo(one)
    expect(questionIn(one)).not.toBeNull()
    expect(one.last().requestId).toBe(requestId)
    const asked = one.calls.length
    answer(one, true)
    expect([one.calls.length, one.last().requestId]).toEqual([asked + 1, requestId])
    await one.last().answer()
    await one.lastUndo().answer()
    expect(isDeleted(one)).toBe(true)
  })

  it('and still nobody knows: that is said, and the step stays', async () => {
    const one = await held()
    create(one)
    await failFive(one)
    undo(one)
    answer(one, true)
    await failFive(one)
    expect(codeOf(one)).toBe('write_unknown')
    expect([one.undos, seenIn(one).canUndo]).toEqual([[], true])
  })

  it('not sent when they pressed, saved by the time of its turn: nothing is deleted unasked', async () => {
    const one = await held()
    one.store.begin(
      { view: VIEW, record: 'new' },
      { cells: [], waits: [], info: { place: 1, needs: [SPOTS.no], number: SPOTS.no } },
    )
    one.write('new', 'no', 'W22')
    one.write('r1', 'day', 'D1')
    undo(one)
    undo(one)
    expect([questionIn(one), one.calls.map(({ id }) => id)]).toEqual([null, ['r1']])
    // they go from the row, and it is saved while the first press still waits
    one.store.stand(null)
    await one.last().answer()
    expect(one.server.records.has('new')).toBe(true)
    await one.calls[0]?.answer()
    await one.lastUndo().answer()
    expect(codeOf(one)).toBe('opening')
    expect([one.server.moves, questionIn(one)]).toEqual([[], null])
    undo(one)
    expect(questionIn(one)?.record).toBe('new')
  })
})

describe('deleted', () => {
  it('it is said so and stays drawn; it is not a record that is closed to them', async () => {
    const one = await opened()
    undo(one)
    answer(one, true)
    expect(seenIn(one).now).toBe('undo')
    await one.lastUndo().answer()
    expect(noticeOf(one)).toMatchObject({
      ...{ way: 'undo', record: 'new', stayed: null, done: [], opening: { isDone: true } },
    })
    expect(seesDeleted(one)).toEqual(['new'])
    expect(one.store.seen().closed.size).toBe(0)
    expect(one.store.seen().problems).toEqual([])
    expect(seenIn(one)).toMatchObject({ canUndo: true, canRedo: true, now: null })
  })

  it('comes back with redo and can be typed into, and goes again; each with a question of its own', async () => {
    const one = await opened()
    await saved(one, 'new', 'day', 'D1')
    undo(one)
    await one.lastUndo().answer()
    undo(one)
    answer(one, true)
    await one.lastUndo().answer()
    const deletion = one.lastUndo().requestId
    redo(one)
    // that deletes nothing: nobody is asked
    expect([questionIn(one), one.lastUndo().operation]).toEqual([null, deletion])
    await one.lastUndo().answer()
    expect([isDeleted(one), seesDeleted(one)]).toEqual([false, []])
    expect(noticeOf(one)).toMatchObject({ way: 'redo', stayed: null, opening: { isDone: true } })
    expect(one.store.seen().meanwhile.size).toBe(0)
    // the record first, and then what was in it
    redo(one)
    expect(one.lastUndo().record?.id).toBe('new')
    await one.lastUndo().answer()
    expect(stored(one.server, 'new', 'day')).toBe('D1')
    one.write('new', 'no', 'W23')
    await one.last().answer()
    expect([stored(one.server, 'new', 'no'), problemsOf(one.store)]).toEqual(['W23', []])
    for (let i = 0; i < 2; i += 1) {
      undo(one)
      await one.lastUndo().answer()
    }
    undo(one)
    expect(one.server.moves).toEqual(['new deleted', 'new there'])
    answer(one, true)
    await one.lastUndo().answer()
    expect(one.server.moves).toEqual(['new deleted', 'new there', 'new deleted'])
  })

  it('what was typed into it meanwhile is not lost: it is listed', async () => {
    const one = await opened()
    undo(one)
    answer(one, true)
    one.write('new', 'day', 'LATE')
    await one.lastUndo().answer()
    expect(problemsOf(one.store)).toEqual([['new', 'record_gone', 'LATE']])
    expect(one.calls).toHaveLength(2)
  })

  it('but behind a redo that was pressed already it waits, and is written into the record that is back', async () => {
    const one = await opened()
    undo(one)
    answer(one, true)
    redo(one)
    // the number as well: of that they would be asked if anybody else had been there
    one.write('new', 'day', 'LATE')
    one.write('new', 'no', 'W23')
    await one.lastUndo().answer()
    expect(problemsOf(one.store)).toEqual([])
    await one.lastUndo().answer()
    await one.last().answer()
    await one.last().answer()
    expect(problemsOf(one.store)).toEqual([])
    expect(one.server.records.get('new')?.fields).toMatchObject({ day: 'LATE', no: 'W23' })
  })

  it('goes alone: what was typed before is written first, and nothing overtakes it', async () => {
    const one = await opened()
    one.write('r1', 'day', 'D1')
    undo(one)
    undo(one)
    expect(questionIn(one)).not.toBeNull()
    answer(one, true)
    one.write('r2', 'day', 'D2')
    const sentBefore = one.calls.length
    for (let i = 0; i < 4 && one.undos.length < 2; i += 1) {
      await one.last().answer()
      await one.undos.at(-1)?.answer()
    }
    expect(one.lastUndo().record?.id).toBe('new')
    expect(one.calls.slice(sentBefore).filter(({ id }) => id === 'r2')).toEqual([])
    await one.lastUndo().answer()
    expect(one.last().id).toBe('r2')
  })

  it('the answer is lost: it is asked for once more with the same id, and deleted once', async () => {
    const one = await opened()
    undo(one)
    answer(one, true)
    const { requestId } = one.lastUndo()
    await one.lastUndo().reach()
    await one.lastUndo().answer(failure('network_error'))
    await one.clock.pass(2 * SECOND)
    expect(one.lastUndo().requestId).toBe(requestId)
    await one.lastUndo().answer()
    expect([one.server.moves, seesDeleted(one)]).toEqual([['new deleted'], ['new']])
  })

  it('and somebody has brought it back before it was asked for once more: it is there', async () => {
    const one = await opened()
    undo(one)
    answer(one, true)
    await one.lastUndo().reach()
    await one.lastUndo().answer(failure('network_error'))
    const { version, fields } = one.server.records.get('new') ?? { version: 0, fields: {} }
    one.server.records.set('new', { version: version + 1, fields })
    await one.clock.pass(2 * SECOND)
    await one.lastUndo().answer()
    expect([one.server.moves, seesDeleted(one)]).toEqual([['new deleted'], []])
    one.write('new', 'day', 'D1')
    await one.last().answer()
    expect(stored(one.server, 'new', 'day')).toBe('D1')
  })

  it('five failures: nobody knows; pressed again they are asked again, and the id is the same', async () => {
    const one = await opened()
    undo(one)
    answer(one, true)
    const { requestId } = one.lastUndo()
    await one.lastUndo().reach()
    for (let i = 0; i < 5; i += 1) {
      await one.lastUndo().answer(failure('internal_error'))
      await one.clock.pass(15 * SECOND)
    }
    expect(codeOf(one)).toBe('undo_unknown')
    const asked = one.undos.length
    undo(one)
    expect([questionIn(one) === null, one.undos.length]).toEqual([false, asked])
    answer(one, true)
    expect(one.lastUndo().requestId).toBe(requestId)
    await one.lastUndo().answer()
    expect(one.server.moves).toEqual(['new deleted'])
  })
})

describe('not deleted', () => {
  it.each([
    ['somebody else has written into it', 'changed', true],
    ['another record is linked to it', 'linked', true],
    ['somebody else has deleted it', 'record_deleted', true],
    ['touched, and this person may not delete', 'forbidden', false],
  ])('%s: that is said, and nothing older is undone', async (what, code, canDelete) => {
    const one = await opened(canDelete)
    if (code === 'linked') one.server.linked.add('new')
    else if (code === 'record_deleted') one.server.remove('new')
    else one.server.byOther('new', { size: 'THEIRS' })
    undo(one)
    answer(one, true)
    await one.lastUndo().answer()
    expect(codeOf(one), what).toBe(code)
    expect(noticeOf(one)?.opening).toEqual({ isDone: false })
    expect([one.server.moves, stored(one.server, 'r1', 'day')]).toEqual([[], 'OLD'])
    expect(seesDeleted(one)).toEqual(code === 'record_deleted' ? ['new'] : [])
    undo(one)
    expect(one.lastUndo().record?.id).toBe('r1')
  })

  it('403 and 404 say nothing of what else was typed into the record', async () => {
    const one = await opened()
    undo(one)
    answer(one, true)
    one.write('new', 'day', 'D9')
    await one.lastUndo().answer(failure('forbidden'))
    await one.last().answer()
    expect([stored(one.server, 'new', 'day'), problemsOf(one.store)]).toEqual(['D9', []])
  })
})

describe('whoever may not delete', () => {
  it('takes their own opening back for good: no redo, not of what was undone before it either', async () => {
    const one = await opened(false)
    await saved(one, 'new', 'day', 'D1')
    undo(one)
    await one.lastUndo().answer()
    expect(seenIn(one).canRedo).toBe(true)
    undo(one)
    expect(questionIn(one)?.canDelete).toBe(false)
    answer(one, true)
    // not while it is on its way either
    expect(seenIn(one).canRedo).toBe(false)
    redo(one)
    await one.lastUndo().answer()
    expect([isDeleted(one), seenIn(one).canRedo]).toEqual([true, false])
    expect(one.undos).toHaveLength(2)
  })

  it('nobody has said so: the server refuses to bring it back, and what lies under it stays', async () => {
    const one = await opened(null)
    await saved(one, 'new', 'day', 'D1')
    undo(one)
    await one.lastUndo().answer()
    undo(one)
    expect(questionIn(one)?.canDelete).toBeUndefined()
    answer(one, true)
    await one.lastUndo().answer()
    one.server.rights.canDelete = false
    redo(one)
    await one.lastUndo().answer()
    expect(noticeOf(one)).toMatchObject({ way: 'redo', stayed: { code: 'forbidden' } })
    expect([isDeleted(one), seenIn(one).canRedo, seesDeleted(one)]).toEqual([true, false, ['new']])
  })
})

describe('brought back', () => {
  it('without a link to what was deleted meanwhile: it is there, and what is missing is named', async () => {
    const one = await opened()
    undo(one)
    answer(one, true)
    await one.lastUndo().answer()
    redo(one)
    const answered = await one.lastUndo().reach()
    if (!answered.ok) throw new Error('refused')
    const skip = { type: 'thing', id: 'new', key: null, code: 'target_deleted', whole: false }
    const skipped = [{ ...skip, fields: [{ path: 'day' }] }]
    await one.lastUndo().answer({ ok: true, data: { ...answered.data, skipped } })
    expect(noticeOf(one)).toMatchObject({
      opening: { isDone: true },
      stayed: { code: 'target_deleted', cells: [{ spot: SPOTS.day }] },
    })
    expect([seesDeleted(one), seenIn(one).canUndo]).toEqual([[], true])
  })

  it('by somebody else, as a list says that was read since: it is a record like the others', async () => {
    const one = await opened()
    undo(one)
    answer(one, true)
    const early = one.store.turn()
    await one.lastUndo().answer()
    const row = { version: 4, key: 'W22', closed: [], values: { no: 'W22' }, id: 'new' }
    one.store.saw(VIEW, [row], early)
    expect(seesDeleted(one)).toEqual(['new'])
    one.store.saw(VIEW, [row], one.store.turn())
    expect(seesDeleted(one)).toEqual([])
  })

  it('stands under the list when that was read while it was deleted, and only then', async () => {
    const one = await opened()
    const under = (since: number): boolean =>
      one.store
        .seen()
        .newRows.some(({ openedAt, away }) =>
          [openedAt ?? Infinity].some(
            (at) => at > since || away.some(({ from, to }) => from < since && since < to),
          ),
        )
    const before = one.store.turn()
    undo(one)
    answer(one, true)
    await one.lastUndo().answer()
    const between = one.store.turn()
    redo(one)
    await one.lastUndo().answer()
    expect([before, between, one.store.turn()].map(under)).toEqual([false, true, false])
  })
})

it('what the first person was asked is not asked of the next, and nothing is kept of it with the tab', async () => {
  const one = await opened()
  undo(one)
  one.store.flush()
  expect(one.storage).toHaveLength(0)
  await one.clock.pass(0)
  one.write('r1', 'day', 'X')
  await one.last().answer(failure('person_changed'))
  expect(questionIn(one)).toBeNull()
})
