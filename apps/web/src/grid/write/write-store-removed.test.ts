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
import { answer, bringBack, erase, goes, isDeleted, seesDeleted } from './test-window.ts'
import { failure, newId, OTHER_VIEW, PERSON, SPOTS, VIEW } from './test-writes.ts'

// A record that a window has deleted, or brought back (decision 0023, NK-3 §2 and §3): the window asks the server itself
// and says here what came of it. From then on it is the last thing the person has done: it is undone before all else,
// nothing is deleted again without a question, and what was typed into the record is not lost.

/** `r2` was written, and then `r1` was deleted. */
async function erased(canDelete: boolean | null = true): Promise<Held> {
  const one = await held({ day: 'D0' })
  one.server.rights.canDelete = canDelete
  await saved(one, 'r2', 'day', 'OLDER')
  await erase(one, 'r1')
  return one
}

describe('whether a window may delete the record now', () => {
  const heldFrom = (one: Held, id = 'r1'): unknown => one.store.seen().heldFrom(id)

  it('not while something in it is on its way, waits, or is being undone; the others do not matter', async () => {
    const one = await held()
    one.write('r2', 'day', 'D')
    expect([heldFrom(one), heldFrom(one, 'r2')]).toEqual([null, 'saving'])
    one.write('r1', 'day', 'D1')
    one.write('r1', 'size', 'L')
    expect(heldFrom(one)).toBe('saving')
    for (let i = 0; i < 3; i += 1) for (const call of one.calls) await call.answer()
    expect(heldFrom(one)).toBeNull()
    undo(one)
    expect(heldFrom(one)).toBe('saving')
    await one.lastUndo().answer()
    expect(heldFrom(one)).toBeNull()
  })

  it('also not without a connection, for as long as that takes', async () => {
    const one = await held()
    one.write('r1', 'day', 'D1')
    await one.last().answer(failure('network_error'))
    expect(heldFrom(one)).toBe('saving')
    await one.clock.pass(60_000)
    expect(heldFrom(one)).toBe('saving')
  })

  it('not with something in it that will not be saved by itself: that is theirs to settle', async () => {
    const one = await held()
    one.write('r1', 'day', 'bad day')
    await one.last().answer()
    one.write('r1', 'size', 'L')
    expect(heldFrom(one)).toBe('unsaved')
    await one.last().answer()
    expect(heldFrom(one)).toBe('unsaved')
    one.store.drop(one.store.seen().problems[0]?.id ?? '')
    expect(heldFrom(one)).toBeNull()
    // somebody else was faster, and they are asked
    one.write('r1', 'day', 'MINE')
    one.server.byOther('r1', { day: 'THEIRS' })
    await one.last().answer()
    expect([heldFrom(one), one.store.seen().problems[0]?.trouble?.asks]).toEqual([
      'unsaved',
      'cell',
    ])
  })

  it('not with letters in its open cell, nor of a row that is no record yet', async () => {
    const one = await held()
    one.store.open(one.at('r1', 'day'))
    expect(heldFrom(one)).toBeNull()
    one.store.type('x')
    expect(heldFrom(one)).toBe('unsaved')
    one.store.close(VIEW.id)
    one.store.create({ view: VIEW, record: 'new' }, [{ spot: SPOTS.no, text: 'bad', value: 'bad' }])
    expect(heldFrom(one, 'new')).toBe('saving')
    await one.last().answer()
    expect(heldFrom(one, 'new')).toBe('unsaved')
  })

  it('an undoing that nobody knows the end of holds up nothing: the version says whether it was done', async () => {
    const one = await held()
    await saved(one, 'r1', 'day', 'D1')
    undo(one)
    for (let i = 0; i < 5; i += 1) {
      await one.lastUndo().answer(failure('internal_error'))
      await one.clock.pass(15_000)
    }
    expect([codeOf(one), heldFrom(one)]).toEqual(['undo_unknown', null])
  })
})

describe('deleted from a window', () => {
  it('it stays drawn as deleted, and the lists and the rules hear of it', async () => {
    const one = await held()
    const before = one.store.turn()
    let heard = 0
    one.store.subscribe(() => (heard += 1))
    await erase(one, 'r1')
    expect(heard).toBeGreaterThan(0)
    expect(seesDeleted(one)).toEqual(['r1'])
    expect([...one.store.seen().closed, ...one.store.seen().problems]).toEqual([])
    expect([...one.store.changedSince(before)]).toEqual(['r1'])
    expect(seenIn(one)).toMatchObject({ canUndo: true, canRedo: false, question: null })
    // a list of before does not bring it back
    one.store.saw(VIEW, [{ id: 'r1', version: 1, key: 'r1', closed: [], values: {} }], before)
    expect(seesDeleted(one)).toEqual(['r1'])
  })

  it('undo brings it back and asks nothing; what was done before is untouched until the next press', async () => {
    const one = await erased()
    undo(one)
    expect([seenIn(one).question, one.lastUndo().record?.id]).toEqual([null, 'r1'])
    await one.lastUndo().answer()
    expect([isDeleted(one), seesDeleted(one)]).toEqual([false, []])
    expect(noticeOf(one)).toMatchObject({
      ...{ way: 'undo', record: 'r1', stayed: null, opening: { isDone: true, of: 'deletion' } },
    })
    expect(stored(one.server, 'r2', 'day')).toBe('OLDER')
    one.write('r1', 'day', 'AGAIN')
    await one.last().answer()
    expect([stored(one.server, 'r1', 'day'), problemsOf(one.store)]).toEqual(['AGAIN', []])
  })

  it('redo deletes it again: it asks each time, and "no" changes nothing', async () => {
    const one = await erased()
    await goes(one, undo)
    redo(one)
    expect(seenIn(one).question).toMatchObject({ record: 'r1', was: 'deletion', canDelete: true })
    expect([one.undos.length, one.server.moves]).toEqual([1, ['r1 deleted', 'r1 there']])
    // whoever goes on pressing answers nothing by it
    redo(one)
    undo(one)
    await one.clock.pass(60_000)
    expect(one.undos).toHaveLength(1)
    answer(one, false)
    expect([seenIn(one).canRedo, isDeleted(one)]).toEqual([true, false])
    await goes(one, redo)
    expect([isDeleted(one), seesDeleted(one)]).toEqual([true, ['r1']])
    expect(noticeOf(one)).toMatchObject({ way: 'redo', stayed: null, opening: { isDone: true } })
    await goes(one, undo)
    expect([isDeleted(one), seesDeleted(one)]).toEqual([false, []])
  })

  it('what was written into it before goes back after it, and comes again before it', async () => {
    const one = await held({ day: 'D0' })
    await saved(one, 'r1', 'day', 'D1')
    await erase(one, 'r1')
    await goes(one, undo)
    expect(stored(one.server, 'r1', 'day')).toBe('D1')
    await goes(one, undo)
    expect(stored(one.server, 'r1', 'day')).toBe('D0')
    await goes(one, redo)
    expect([stored(one.server, 'r1', 'day'), isDeleted(one)]).toEqual(['D1', false])
    await goes(one, redo)
    expect([isDeleted(one), codeOf(one)]).toEqual([true, undefined])
  })

  it('of a record that was opened here: all the way back and forth, more than once', async () => {
    const one = await held()
    one.server.rights.canDelete = true
    one.store.create({ view: VIEW, record: 'new' }, [{ spot: SPOTS.no, text: 'W1', value: 'W1' }])
    await one.last().answer()
    await erase(one, 'new')
    for (let round = 0; round < 3; round += 1) {
      const seen: (boolean | undefined)[] = []
      for (const press of [undo, undo, redo, redo]) {
        await goes(one, press)
        expect(noticeOf(one)?.stayed, `round ${String(round)}`).toBeNull()
        seen.push(isDeleted(one, 'new'))
      }
      expect(seen).toEqual([false, true, false, true])
    }
  })

  it('of one that was opened here and that somebody else has written into: its opening still asks for that', async () => {
    const one = await held()
    one.server.rights.canDelete = true
    one.store.create({ view: VIEW, record: 'new' }, [{ spot: SPOTS.no, text: 'W1', value: 'W1' }])
    await one.last().answer()
    one.server.byOther('new', { day: 'THEIRS' })
    await erase(one, 'new')
    await goes(one, undo)
    await goes(one, undo)
    expect([codeOf(one), isDeleted(one, 'new')]).toEqual(['changed', false])
  })

  it('what is typed clears what could be done again', async () => {
    const one = await erased()
    await goes(one, undo)
    one.write('r2', 'size', 'L')
    expect(seenIn(one).canRedo).toBe(false)
    redo(one)
    expect([seenIn(one).question, codeOf(one)]).toEqual([null, 'none'])
  })

  it('what waits there all the same is listed and not lost, and can be saved once it is back', async () => {
    const one = await held({ day: 'D0' })
    one.write('r1', 'day', 'LATE')
    one.write('r1', 'size', 'L')
    await erase(one, 'r1')
    await one.last().answer()
    expect(problemsOf(one.store)).toEqual([
      ['r1', 'record_gone', 'LATE'],
      ['r1', 'record_gone', 'L'],
    ])
    await goes(one, undo)
    for (const { id } of one.store.seen().problems) one.store.retry(id)
    for (let i = 0; i < 2; i += 1) await one.last().answer()
    expect([stored(one.server, 'r1', 'day'), stored(one.server, 'r1', 'size')]).toEqual([
      ...['LATE', 'L'],
    ])
  })

  it('a press that waits for its turn is still for what it was pressed for', async () => {
    const one = await held({ day: 'D0' })
    await saved(one, 'r2', 'day', 'D2')
    undo(one)
    await erase(one, 'r1')
    await one.lastUndo().answer()
    expect([stored(one.server, 'r2', 'day'), isDeleted(one)]).toEqual(['D0', true])
    undo(one)
    expect(one.lastUndo().record?.id).toBe('r1')
  })

  it('the rows say that they may not delete, and the server lets them: it is back, and can be deleted again', async () => {
    const one = await held()
    one.server.rights.canDelete = false
    await saved(one, 'r1', 'day', 'D1')
    one.server.rights.canDelete = true
    await erase(one, 'r1')
    undo(one)
    expect(seenIn(one).canRedo).toBe(true)
    await one.lastUndo().answer()
    expect([isDeleted(one), seenIn(one).canRedo]).toEqual([false, true])
  })

  it('in another table it is not undone from here', async () => {
    const one = await erased()
    one.store.undo(OTHER_VIEW)
    expect([one.undos, seenIn(one, OTHER_VIEW).notice?.stayed?.code]).toEqual([[], 'none'])
  })
})

it('what the page had not shown before the window deleted it is not written over unseen', async () => {
  const one = await held({ day: 'D0' })
  one.refresh()
  const old = one.at('r1', 'day')
  // the window has shown what somebody else has written there, and they deleted it all the same
  one.server.byOther('r1', { day: 'THEIRS' })
  one.write('r2', 'day', 'D2')
  await one.last().answer()
  one.store.write(old, { text: 'D0', value: 'D0' })
  await erase(one, 'r1')
  undo(one)
  one.store.write(old, { text: 'MINE', value: 'MINE' })
  await one.lastUndo().answer()
  if (one.last().id === 'r1') await one.last().answer()
  expect([stored(one.server, 'r1', 'day'), problemsOf(one.store)]).toEqual([
    'THEIRS',
    [['r1', 'cell', 'MINE']],
  ])
})

describe('not undone', () => {
  it.each([
    [
      'somebody else has brought it back',
      'changed',
      (one: Held) => {
        one.server.backByOther('r1')
      },
    ],
    [
      'the person may not any more',
      'forbidden',
      (one: Held) => {
        one.server.rights.canDelete = false
      },
    ],
  ] as const)('%s: that is said, and nothing older is undone', async (_what, code, before) => {
    const one = await erased()
    before(one)
    undo(one)
    await one.lastUndo().answer()
    expect(codeOf(one)).toBe(code)
    expect(noticeOf(one)?.opening).toEqual({ isDone: false, of: 'deletion' })
    // what is there is not drawn as deleted
    expect(seesDeleted(one)).toEqual(code === 'changed' ? [] : ['r1'])
    expect(stored(one.server, 'r2', 'day')).toBe('OLDER')
    undo(one)
    expect(one.lastUndo().record?.id).toBe('r2')
  })

  it('done again after somebody else has written into it: it stays, with what they wrote', async () => {
    const one = await erased()
    await goes(one, undo)
    one.server.byOther('r1', { day: 'THEIRS' })
    redo(one)
    answer(one)
    await one.lastUndo().answer()
    expect([codeOf(one), isDeleted(one), stored(one.server, 'r1', 'day')]).toEqual([
      ...['changed', false, 'THEIRS'],
    ])
    expect(seenIn(one).canRedo).toBe(false)
  })

  it('done again with another record linked to it by now: it stays', async () => {
    const one = await erased()
    await goes(one, undo)
    one.server.linked.add('r1')
    redo(one)
    answer(one)
    await one.lastUndo().answer()
    expect([codeOf(one), isDeleted(one)]).toEqual(['linked', false])
  })

  it('the answer is lost: it is asked for once more with the same id, and comes back once', async () => {
    const one = await erased()
    undo(one)
    const { requestId } = one.lastUndo()
    await one.lastUndo().reach()
    await one.lastUndo().answer(failure('network_error'))
    await one.clock.pass(2000)
    expect(one.lastUndo().requestId).toBe(requestId)
    await one.lastUndo().answer()
    expect([one.server.moves, seesDeleted(one)]).toEqual([['r1 deleted', 'r1 there'], []])
  })
})

/** Deleted again and brought back again; `no` is typed before either, and a list has it before the second answer. */
async function typedBeforeItWent(one: Held, meanwhile: () => void): Promise<void> {
  await erase(one, 'r1')
  await goes(one, undo)
  redo(one)
  answer(one)
  undo(one)
  one.write('r1', 'no', 'N9')
  await one.lastUndo().answer()
  await one.lastUndo().reach()
  await one.lastUndo().answer(failure('network_error'))
  meanwhile()
  one.refresh()
  await one.clock.pass(2000)
  await one.lastUndo().answer()
}

describe('a number that was typed before the record went and came', () => {
  it('is saved unasked, also when a list has shown the record before the answer', async () => {
    const one = await held()
    await typedBeforeItWent(one, () => undefined)
    expect(problemsOf(one.store)).toEqual([])
    await one.last().answer()
    expect(stored(one.server, 'r1', 'no')).toBe('N9')
  })

  it('is asked about once somebody else has written into the record since', async () => {
    const one = await held()
    await typedBeforeItWent(one, () => {
      one.server.byOther('r1', { heat: 'H9' })
    })
    expect(problemsOf(one.store)).toEqual([['r1', 'beside', 'N9']])
    expect(stored(one.server, 'r1', 'no')).toBe('r1')
  })
})

describe('nobody knows whether it was deleted', () => {
  async function unsure(): Promise<Held> {
    const one = await held({ day: 'D0' })
    await saved(one, 'r2', 'day', 'OLDER')
    const asked = one.store.turn()
    one.store.removed({ view: VIEW, record: 'r1', operation: null, name: 'A / R1' }, asked)
    return one
  }

  it('it is not drawn as deleted, and the lists and the rules are read anew', async () => {
    const one = await held()
    const before = one.store.turn()
    one.store.removed({ view: VIEW, record: 'r1', operation: null }, before)
    expect(seesDeleted(one)).toEqual([])
    expect([...one.store.changedSince(before)]).toEqual(['r1'])
    expect(one.store.seen().savedAt).toBeNull()
  })

  it('undo says so and changes nothing, not what is older either; the next press is for that', async () => {
    const one = await unsure()
    undo(one)
    expect(noticeOf(one)).toMatchObject({ name: 'A / R1', stayed: { code: 'deletion_unsure' } })
    expect([one.undos, stored(one.server, 'r2', 'day')]).toEqual([[], 'OLDER'])
    undo(one)
    expect(one.lastUndo().record?.id).toBe('r2')
  })

  it('it was: what is typed then is refused by the server, and listed', async () => {
    const one = await unsure()
    one.write('r1', 'day', 'TYPED')
    one.server.remove('r1')
    await one.last().answer()
    expect(problemsOf(one.store)).toEqual([['r1', 'record_gone', 'TYPED']])
  })

  it('it was not: what is typed then is written', async () => {
    const one = await unsure()
    await saved(one, 'r1', 'day', 'TYPED')
    expect([stored(one.server, 'r1', 'day'), problemsOf(one.store)]).toEqual(['TYPED', []])
  })

  it('and that it is gone already, as the server says, is nothing they did: undo is for what is older', async () => {
    const one = await held({ day: 'D0' })
    await saved(one, 'r2', 'day', 'D2')
    one.server.remove('r1')
    one.store.foundDeleted('r1')
    expect(seesDeleted(one)).toEqual(['r1'])
    undo(one)
    expect(one.lastUndo().record?.id).toBe('r2')
  })
})

describe('brought back from a window', () => {
  /** Somebody else has deleted it, and this person has just written elsewhere. */
  async function back(): Promise<Held> {
    const one = await held({ day: 'D0' })
    one.server.rights.canDelete = true
    await saved(one, 'r2', 'day', 'OLDER')
    one.server.remove('r1')
    one.store.foundDeleted('r1')
    await bringBack(one, 'r1')
    return one
  }

  it('it is there, can be typed into, and the lists and the rules hear of it', async () => {
    const one = await held()
    one.server.remove('r1')
    const before = one.store.turn()
    await bringBack(one, 'r1')
    expect([seesDeleted(one), isDeleted(one)]).toEqual([[], false])
    expect([...one.store.changedSince(before)]).toEqual(['r1'])
    await saved(one, 'r1', 'day', 'D1')
    expect(stored(one.server, 'r1', 'day')).toBe('D1')
  })

  it('undo is for that and nothing older: it asks, and deletes only after "yes"', async () => {
    const one = await back()
    undo(one)
    expect(seenIn(one).question).toMatchObject({ record: 'r1', was: 'return', canDelete: true })
    await one.clock.pass(60_000)
    expect([one.undos, isDeleted(one), stored(one.server, 'r2', 'day')]).toEqual([
      ...[[], false, 'OLDER'],
    ])
    answer(one, false)
    undo(one)
    answer(one)
    await one.lastUndo().answer()
    expect([isDeleted(one), seesDeleted(one)]).toEqual([true, ['r1']])
    expect(noticeOf(one)).toMatchObject({ way: 'undo', opening: { isDone: true, of: 'return' } })
    // that brings it back: nobody is asked
    redo(one)
    expect(seenIn(one).question).toBeNull()
    await one.lastUndo().answer()
    expect(isDeleted(one)).toBe(false)
  })

  it('after it was deleted here: each press is one of them, back and forth', async () => {
    const one = await erased()
    await bringBack(one, 'r1')
    for (let round = 0; round < 2; round += 1) {
      const seen: boolean[] = []
      for (const press of [undo, undo, redo, redo]) {
        await goes(one, press)
        expect(noticeOf(one)?.stayed, `round ${String(round)}`).toBeNull()
        seen.push(isDeleted(one))
      }
      expect(seen).toEqual([true, false, true, false])
    }
    expect(stored(one.server, 'r2', 'day')).toBe('OLDER')
  })

  it('what somebody else has written into it before is not written over unseen', async () => {
    const one = await held({ day: 'D0' })
    one.refresh()
    one.write('r1', 'day', 'MINE')
    one.server.byOther('r1', { day: 'THEIRS' })
    one.server.remove('r1')
    await one.last().answer()
    expect(problemsOf(one.store)).toEqual([['r1', 'record_gone', 'MINE']])
    await bringBack(one, 'r1')
    expect(stored(one.server, 'r1', 'day')).toBe('THEIRS')
    expect([...one.store.seen().meanwhile.keys()]).toEqual(['r1'])
  })

  it('the rights have changed since it was asked: neither its values nor its name are kept', async () => {
    const one = await held({ day: 'D0' })
    one.server.remove('r1')
    const asked = one.store.turn()
    const row = { id: 'r1', version: 3, key: 'r1', closed: [], values: { day: 'SECRET' } }
    one.store.forgetRead()
    const back_ = { view: VIEW, record: 'r1', operation: 'op', name: 'SECRET', row }
    one.store.restored(back_, asked)
    const blank = { id: 'r1', version: 0, key: null, closed: [], values: {} }
    expect(JSON.stringify(one.store.seen().rowOf(blank, VIEW.id))).not.toContain('SECRET')
    undo(one)
    expect(seenIn(one).question).toMatchObject({ record: 'r1' })
    expect(seenIn(one).question).not.toHaveProperty('name')
  })

  it('nobody knows whether it was: undo says so, and changes nothing', async () => {
    const one = await held({ day: 'D0' })
    await saved(one, 'r2', 'day', 'OLDER')
    const from = { view: VIEW, record: 'r1', operation: null, row: null }
    one.store.restored(from, one.store.turn())
    undo(one)
    expect([codeOf(one), one.undos, seenIn(one).question]).toEqual(['return_unsure', [], null])
  })
})

describe('what the table goes on saying', () => {
  it('a warning about what stood in it goes with the record', async () => {
    const one = await held()
    one.write('r1', 'day', 'D1')
    const told = await one.last().reach()
    if (!told.ok) throw new Error('refused')
    const warnings = [{ id: 'w1', code: 'late', path: 'day' }]
    await one.last().answer({ ok: true, data: { ...told.data, warnings } })
    expect([...one.store.seen().warnings.keys()]).toEqual(['r1'])
    await erase(one, 'r1')
    expect([...one.store.seen().warnings.keys()]).toEqual([])
  })

  it('brought back or not, nobody knows: it is not closed to them, and can be typed into', async () => {
    const one = await held({ day: 'D0' })
    one.server.remove('r1')
    await bringBack(one, 'r1', { isUnsure: true })
    expect([...one.store.seen().closed]).toEqual([])
    await saved(one, 'r1', 'day', 'D1')
    expect(stored(one.server, 'r1', 'day')).toBe('D1')
  })

  it('that it was deleted already the lists and the rules hear of as well', async () => {
    const one = await held()
    one.server.remove('r1')
    const before = one.store.turn()
    one.store.foundDeleted('r1')
    expect([...one.store.changedSince(before)]).toEqual(['r1'])
    expect(one.store.seen().savedAt).toBeNull()
  })

  it('of a record of another type: nothing in the table is deleted by it', async () => {
    const one = await held()
    one.server.rights.canDelete = true
    const values = { no: 'K-1' }
    const asked = { requestId: newId(), person: PERSON, columns: VIEW.columns, id: 'k1', values }
    const made = await one.server.create('', '', asked)
    if (!made.ok) throw new Error('refused')
    const of = { type: 'part', label: { tr: 'Parça', en: 'Part' } }
    const operation = made.data.operationId
    one.store.added({ view: VIEW.id, record: 'k1', operation, name: 'K-1', of })
    expect([await goes(one, undo), isDeleted(one, 'k1')]).toEqual([true, true])
    expect([seesDeleted(one), noticeOf(one)?.of]).toEqual([[], of])
  })
})

it('whether they may delete it is read anew with the list, once the rights have changed', async () => {
  const one = await erased()
  await goes(one, undo)
  one.store.forgetRead()
  one.refresh()
  redo(one)
  expect(seenIn(one).question).toMatchObject({ record: 'r1', canDelete: true })
})

it('what was typed over a list that came before the late answer is not written over what is newer', async () => {
  const one = await held({ day: 'D0' })
  one.server.remove('r1')
  one.store.foundDeleted('r1')
  const asked = one.store.turn()
  const frame = { requestId: newId(), person: PERSON, columns: VIEW.columns }
  await one.server.bringBack('', '', 'r1', frame)
  // The answer was lost; a list has the record, and they type there.
  one.refresh()
  one.write('r1', 'size', 'L')
  one.write('r1', 'day', 'MINE')
  one.server.byOther('r1', { day: 'THEIRS' })
  const again = await one.server.bringBack('', '', 'r1', frame)
  if (!again.ok) throw new Error('refused')
  const { operationId: operation, record: row } = again.data
  one.store.restored({ view: VIEW, record: 'r1', operation, row }, asked)
  for (let i = 0; i < 4; i += 1) for (const call of one.calls) await call.answer()
  expect([stored(one.server, 'r1', 'day'), problemsOf(one.store)]).toEqual([
    ...['THEIRS', [['r1', 'cell', 'MINE']]],
  ])
})

it('a write that nobody knows the end of keeps its id when the record is deleted after all', async () => {
  const one = await held()
  one.write('r1', 'day', 'D1')
  const { requestId } = one.last()
  await one.last().reach()
  await failFive(one)
  await erase(one, 'r1')
  await goes(one, undo)
  one.store.retry(one.store.seen().problems[0]?.id ?? '')
  expect(one.last().requestId).toBe(requestId)
})

describe('a record that is closed to them by their own write', () => {
  const closed = (one: Held): readonly string[] => [...one.store.seen().closed]

  it('a list that was asked for while the write was on its way does not open it, a later one does', async () => {
    const one = await held({ day: 'D0' })
    one.write('r1', 'day', 'D1')
    const told = await one.last().reach()
    if (!told.ok) throw new Error('refused')
    const [asked, rows] = [one.store.turn(), one.server.rows()]
    await one.last().answer({ ok: true, data: { ...told.data, record: null } })
    one.store.saw(VIEW, rows, asked)
    expect(closed(one)).toEqual(['r1'])
    one.store.saw(OTHER_VIEW, one.server.rows(OTHER_VIEW), one.store.turn())
    expect(closed(one)).toEqual([])
  })

  it('nor does one that was asked for while the undoing was', async () => {
    const one = await held({ day: 'D0' })
    await saved(one, 'r1', 'day', 'D1')
    undo(one)
    const told = await one.lastUndo().reach()
    if (!told.ok) throw new Error('refused')
    const [asked, rows] = [one.store.turn(), one.server.rows()]
    await one.lastUndo().answer({ ok: true, data: { ...told.data, record: null } })
    one.store.saw(VIEW, rows, asked)
    expect(closed(one)).toEqual(['r1'])
    one.refresh()
    expect(closed(one)).toEqual([])
  })
})
