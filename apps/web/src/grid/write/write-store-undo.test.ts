import { describe, expect, it } from 'vitest'
import type { ErrorCode } from '../../api/contract.ts'
import {
  answerAll,
  codeOf,
  firstOf,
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
import { NAMED_VIEW, namedRig } from './test-names.ts'
import { failure, OTHER_VIEW, SPOTS, VIEW, type SpotName } from './test-writes.ts'

// Undoing in the queue (decision 0029, sections 1, 2 and 4): what a press is bound to, what becomes of what is typed
// while it waits, and what is told of it. The names of some are those of the reviews of the design.

const SECOND = 1000

describe('one step', () => {
  it('goes back at the server, comes again with redo, and goes back again', async () => {
    const one = await held({ day: 'D0' })
    expect(seenIn(one)).toMatchObject({ canUndo: false, canRedo: false, now: null })
    await saved(one, 'r1', 'day', 'D1')
    const operation = one.last().requestId
    expect(seenIn(one)).toMatchObject({ canUndo: true, canRedo: false })
    undo(one)
    expect(one.lastUndo()).toMatchObject({
      ...{ operation, person: 'person-1' },
      record: { type: 'thing', id: 'r1', columns: VIEW.columns },
    })
    // until it has its answer the cell shows what it had
    expect(seenIn(one)).toMatchObject({ now: 'undo', canUndo: false, canRedo: true, notice: null })
    expect(one.store.seen().isUndoing('r1', SPOTS.day)).toBe(true)
    expect(one.store.seen().unsaved).toBe(1)
    await one.lastUndo().answer()
    expect(stored(one.server, 'r1', 'day')).toBe('D0')
    expect(noticeOf(one)).toMatchObject({
      ...{ way: 'undo', record: 'r1', stayed: null, passedOver: 0 },
      done: [{ spot: SPOTS.day, from: { value: 'D1' }, to: { value: 'D0' } }],
    })
    expect(one.store.seen()).toMatchObject({ unsaved: 0, meanwhile: new Map() })
    const undoing = one.lastUndo().requestId
    redo(one)
    expect(one.lastUndo().operation).toBe(undoing)
    await one.lastUndo().answer()
    expect(stored(one.server, 'r1', 'day')).toBe('D1')
    expect(noticeOf(one)).toMatchObject({ way: 'redo', done: [{ to: { value: 'D1' } }] })
    expect(seenIn(one)).toMatchObject({ canUndo: true, canRedo: false })
    undo(one)
    await one.lastUndo().answer()
    expect(stored(one.server, 'r1', 'day')).toBe('D0')
  })

  it('a cell that was emptied has its value again', async () => {
    const one = await held({ day: 'D0' })
    await saved(one, 'r1', 'day', null)
    undo(one)
    await one.lastUndo().answer()
    expect(stored(one.server, 'r1', 'day')).toBe('D0')
  })

  it('without one nothing is sent, and that is said', async () => {
    const one = await held()
    undo(one)
    expect(codeOf(one)).toBe('none')
    redo(one)
    expect(noticeOf(one)).toMatchObject({ way: 'redo', stayed: { code: 'none' } })
    expect(one.undos).toEqual([])
  })
})

describe('the order', () => {
  it('three writes into one cell, each saved, go back one by one', async () => {
    const one = await held({ day: 'D0' })
    for (const value of ['D1', 'D2', 'D3']) await saved(one, 'r1', 'day', value)
    const seen: unknown[] = []
    for (let i = 0; i < 3; i += 1) {
      undo(one)
      await one.lastUndo().answer()
      seen.push(stored(one.server, 'r1', 'day'))
    }
    expect(seen).toEqual(['D2', 'D1', 'D0'])
    for (let i = 0; i < 3; i += 1) {
      redo(one)
      await one.lastUndo().answer()
      seen.push(stored(one.server, 'r1', 'day'))
    }
    expect(seen.slice(3)).toEqual(['D1', 'D2', 'D3'])
  })

  it('the one that was typed last goes first, though its answer came first', async () => {
    const one = await held()
    one.write('r1', 'day', 'D1')
    one.write('r2', 'day', 'D2')
    await one.calls[1]?.answer()
    await one.calls[0]?.answer()
    undo(one)
    expect(one.lastUndo().record?.id).toBe('r2')
  })

  it('one that is tried again is the last thing that was done', async () => {
    const one = await held()
    one.write('r1', 'day', 'D1')
    await one.last().answer(failure('validation_failed'))
    await saved(one, 'r2', 'day', 'D2')
    one.store.retry(firstOf(one.store))
    await one.last().answer()
    undo(one)
    expect(one.lastUndo().record?.id).toBe('r1')
  })

  it('typed over before it was sent it is one step', async () => {
    const one = await held({ day: 'D0' })
    one.write('r1', 'size', 'S1')
    one.write('r1', 'day', 'D1')
    one.write('r1', 'day', 'D2')
    undo(one)
    expect(shownAt(one, 'r1', 'day')).toBe('D0')
    await one.last().answer()
    expect(one.calls).toHaveLength(1)
    undo(one)
    await one.lastUndo().answer()
    expect(stored(one.server, 'r1', 'size')).toBe('S')
  })

  it('something new takes away what could be done again', async () => {
    const one = await held()
    await saved(one, 'r1', 'day', 'D1')
    undo(one)
    await one.lastUndo().answer()
    await saved(one, 'r2', 'day', 'D2')
    expect(seenIn(one).canRedo).toBe(false)
    redo(one)
    expect(codeOf(one)).toBe('none')
    expect(one.undos).toHaveLength(1)
  })

  it('O2: also while the undoing is on its way', async () => {
    const one = await held()
    await saved(one, 'r1', 'day', 'D1')
    undo(one)
    one.write('r2', 'day', 'D2')
    await one.lastUndo().answer()
    await one.last().answer()
    expect(seenIn(one)).toMatchObject({ canUndo: true, canRedo: false })
    undo(one)
    expect(one.lastUndo().record?.id).toBe('r2')
  })

  it('of another table nothing is undone; back in it its steps are there', async () => {
    const one = await held()
    await saved(one, 'r1', 'day', 'D1')
    one.write('r2', 'size', 'S2', OTHER_VIEW)
    await one.last().answer()
    undo(one)
    expect(one.lastUndo().record?.id).toBe('r1')
    await one.lastUndo().answer()
    undo(one)
    expect(codeOf(one)).toBe('none')
    expect(seenIn(one, OTHER_VIEW)).toMatchObject({ canUndo: true, notice: null })
  })

  it('at most a thousand are kept, and the oldest goes', async () => {
    const one = await held()
    for (let i = 0; i < 1002; i += 1) await saved(one, 'r1', 'day', `D${String(i)}`)
    for (let i = 0; i < 1000; i += 1) {
      undo(one)
      await one.lastUndo().answer()
    }
    expect(stored(one.server, 'r1', 'day')).toBe('D1')
    expect(seenIn(one).canUndo).toBe(false)
  }, 60_000)

  it('D5: what a page before had kept is no step', async () => {
    const one = await held()
    one.write('r1', 'day', 'D1')
    one.store.flush()
    one.locks.releaseAll()
    const { rig, settled, storeOn } = await import('./test-writes.ts')
    const store = storeOn(rig({ ...one, client: rig({ server: one.server }).client }))
    await settled()
    expect(stored(one.server, 'r1', 'day')).toBe('D1')
    store.undo(VIEW)
    expect(store.seen().undoIn(VIEW.id).notice?.stayed?.code).toBe('none')
  })
})

describe('in every state it may be in', () => {
  it('not sent yet: it is taken out, and comes back with its text', async () => {
    const one = await held({ day: 'D0' })
    one.write('r1', 'size', 'S1')
    one.write('r1', 'day', 'D1')
    undo(one)
    expect(shownAt(one, 'r1', 'day')).toBe('D0')
    expect(noticeOf(one)).toMatchObject({
      done: [{ from: { typed: { text: 'D1' } }, to: { value: 'D0' } }],
    })
    expect(one.undos).toEqual([])
    redo(one)
    expect(shownAt(one, 'r1', 'day')).toBe('D1')
    await one.last().answer()
    await one.last().answer()
    expect(stored(one.server, 'r1', 'day')).toBe('D1')
    undo(one)
    await one.lastUndo().answer()
    expect(stored(one.server, 'r1', 'day')).toBe('D0')
  })

  it('on its way: its answer is awaited, then it is undone', async () => {
    const one = await held({ day: 'D0' })
    one.write('r1', 'day', 'D1')
    undo(one)
    expect(one.undos).toEqual([])
    expect(seenIn(one).now).toBe('undo')
    await one.last().answer()
    await one.lastUndo().answer()
    expect(stored(one.server, 'r1', 'day')).toBe('D0')
  })

  it('on its way and refused then: what was typed is left', async () => {
    const one = await held({ day: 'D0' })
    one.write('r1', 'day', 'bad')
    undo(one)
    await one.last().answer()
    expect(one.store.seen().problems).toEqual([])
    expect(shownAt(one, 'r1', 'day')).toBe('D0')
    expect(noticeOf(one)?.stayed).toBeNull()
  })

  it('in the list: it is left as with the button there, and redo brings it back', async () => {
    const one = await held({ day: 'D0' })
    one.store.refuse(one.at('r1', 'day'), '31.31', { code: 'invalid_date' })
    undo(one)
    expect(one.store.seen().problems).toEqual([])
    redo(one)
    expect(problemsOf(one.store)).toEqual([['r1', 'invalid_date', '31.31']])
  })

  it('O6: nobody knows whether it was saved: asked again with the same id, then undone', async () => {
    const one = await held({ day: 'D0' })
    one.write('r1', 'day', 'D1')
    const { requestId } = one.last()
    await one.last().reach()
    for (let i = 0; i < 5; i += 1) {
      await one.last().answer(failure('internal_error'))
      await one.clock.pass(15 * SECOND)
    }
    expect(problemsOf(one.store)).toEqual([['r1', 'server_error', 'D1']])
    undo(one)
    expect(one.last().requestId).toBe(requestId)
    // what is typed there meanwhile comes behind it, also what is shown there still
    expect(one.store.seen().isUndoing('r1', SPOTS.day)).toBe(true)
    await one.last().answer()
    await one.lastUndo().answer()
    expect(stored(one.server, 'r1', 'day')).toBe('D0')
  })

  it('and still nobody knows: it stays, that is said, and nothing older is touched', async () => {
    const one = await held({ day: 'D0' })
    await saved(one, 'r2', 'day', 'OLD')
    one.write('r1', 'day', 'D1')
    const fail = async (): Promise<void> => {
      for (let i = 0; i < 5; i += 1) {
        await one.last().answer(failure('internal_error'))
        await one.clock.pass(15 * SECOND)
      }
    }
    await fail()
    undo(one)
    undo(one)
    await fail()
    expect(noticeOf(one)).toMatchObject({ stayed: { code: 'write_unknown' }, passedOver: 1 })
    expect(one.undos).toEqual([])
    undo(one)
    await one.last().answer()
    expect(one.lastUndo().record?.id).toBe('r1')
  })

  it('that changed nothing is no step', async () => {
    const one = await held({ day: 'D0' })
    await saved(one, 'r2', 'day', 'D2')
    one.write('r1', 'day', 'D1')
    one.server.byOther('r1', { day: 'D1' })
    await one.last().answer()
    undo(one)
    expect(one.lastUndo().record?.id).toBe('r2')
  })
})

describe('E1: while an undoing waits', () => {
  it.each<readonly [string, SpotName, string | null, string | null]>([
    ['the value that is still shown', 'day', 'D1', 'D1'],
    ['nothing, where nothing is shown', 'day', null, null],
    ['something else', 'day', 'D1', 'D9'],
    ['a number', 'no', 'N1', 'N2'],
    ['the number that is still shown', 'no', 'N1', 'N1'],
  ])(
    '%s is typed: it is written behind it, and nobody is asked',
    async (_name, spot, first, then) => {
      const one = await held({ day: 'D0', no: 'N0' })
      await saved(one, 'r1', spot, first)
      const before = one.calls.length
      undo(one)
      one.write('r1', spot, then)
      expect(one.calls).toHaveLength(before)
      await one.lastUndo().answer()
      expect(one.calls).toHaveLength(before + 1)
      await one.last().answer()
      expect(stored(one.server, 'r1', spot)).toBe(then)
      expect(one.store.seen().problems).toEqual([])
      expect(one.store.seen().meanwhile.size).toBe(0)
    },
  )

  it('and the write itself is still on its way: the same value once more is a write of its own', async () => {
    const one = await held({ day: 'D0' })
    one.write('r1', 'day', 'D1')
    undo(one)
    one.write('r1', 'day', 'D1')
    await one.last().answer()
    await one.lastUndo().answer()
    await one.last().answer()
    expect(one.server.commits.map(({ value }) => value)).toEqual(['D1', 'D0', 'D1'])
    expect(one.store.seen()).toMatchObject({ problems: [], unsaved: 0 })
  })

  it('the value that it brings is typed: it stands there', async () => {
    const one = await held({ day: 'D0' })
    await saved(one, 'r1', 'day', 'D1')
    undo(one)
    one.write('r1', 'day', 'D0')
    await one.lastUndo().answer()
    await one.last().answer()
    expect(stored(one.server, 'r1', 'day')).toBe('D0')
    expect(one.store.seen().problems).toEqual([])
  })

  it('O2 of the second review: a number beside it is no change of somebody else', async () => {
    const one = await held({ day: 'D0' })
    await saved(one, 'r1', 'day', 'D1')
    undo(one)
    one.write('r1', 'no', 'N2')
    await one.lastUndo().answer()
    expect(one.last()).toMatchObject({ version: 3, changes: { no: 'N2' } })
    await one.last().answer()
    expect(one.store.seen().problems).toEqual([])
  })

  it.each([
    ['alone', false],
    ['though somebody else has written elsewhere in the row', true],
  ])(
    'a material beside its heat number, %s: what it had and what it gets are ours',
    async (_name, others) => {
      const one = await held({ heat: 'H0' })
      await saved(one, 'r1', 'heat', 'H1')
      undo(one)
      one.write('r1', 'material', 'M1')
      if (others) one.server.byOther('r1', { size: 'X' })
      await one.lastUndo().answer()
      await one.last().answer()
      expect(one.store.seen().problems).toEqual([])
      expect(one.server.records.get('r1')?.fields).toMatchObject({ heat: 'H0', material: 'M1' })
    },
  )

  it('somebody else was between: then it is asked', async () => {
    const one = await held({ day: 'D0' })
    await saved(one, 'r1', 'day', 'D1')
    undo(one)
    one.write('r1', 'day', 'D2')
    one.server.byOther('r1', { day: 'X' })
    await one.lastUndo().answer()
    await one.last().answer()
    expect(problemsOf(one.store)).toEqual([['r1', 'cell', 'D2']])
    expect(stored(one.server, 'r1', 'day')).toBe('X')
    expect(noticeOf(one)).toMatchObject({
      stayed: { code: 'changed', cells: [{ to: { value: 'X' } }] },
    })
  })

  it('what somebody else has there is typed, and they write again: it is asked, and not left as no change', async () => {
    const one = await held({ day: 'D0' })
    await saved(one, 'r1', 'day', 'D1')
    one.server.byOther('r1', { day: 'X' })
    one.refresh()
    undo(one)
    one.write('r1', 'day', 'X')
    one.server.byOther('r1', { day: 'Y' })
    await one.lastUndo().answer()
    await one.last().answer()
    expect(stored(one.server, 'r1', 'day')).toBe('Y')
    expect(problemsOf(one.store)).toEqual([['r1', 'cell', 'X']])
  })

  it('what the answer shows elsewhere in the row is no change of somebody else either', async () => {
    const one = await held({ day: 'D0', size: 'S0' })
    await saved(one, 'r1', 'day', 'D1')
    undo(one)
    one.write('r1', 'size', 'S2')
    // as where a value is filled in by a rule: undone, the server changes the other cell as well
    const call = one.lastUndo()
    const answer = await call.reach()
    const row = one.server.records.get('r1')
    one.server.records.set('r1', { version: 3, fields: { ...row?.fields, size: 'BY RULE' } })
    if (!answer.ok || answer.data.record == null) throw new Error('not undone')
    const values = { ...answer.data.record.values, size: 'BY RULE' }
    await call.answer({
      ...answer,
      data: { ...answer.data, record: { ...answer.data.record, values } },
    })
    await one.last().answer()
    expect(one.store.seen().problems).toEqual([])
    expect(stored(one.server, 'r1', 'size')).toBe('S2')
  })
})

describe('E2: a press', () => {
  it('puts nothing back into a cell in which something else was typed while it waited', async () => {
    const one = await held({ day: 'D0' })
    one.write('r1', 'day', 'D1')
    one.write('r1', 'size', 'S1')
    // the size is taken out; the day is on its way, and what is pressed after it waits
    for (const press of [undo, undo, redo, redo]) press(one)
    one.write('r1', 'size', 'S9')
    await one.last().answer()
    await one.undos[0]?.answer()
    await one.undos[1]?.answer()
    await one.last().answer()
    expect(one.server.commits.map(({ value }) => value)).toEqual(['D1', 'D0', 'D1', 'S9'])
    expect(one.store.seen()).toMatchObject({ problems: [], unsaved: 0 })
  })

  it('of what is looked for beside a cell that goes back: it is listed, and not looked for elsewhere', async () => {
    const things = await namedRig({ drawing: 'd1', part: null })
    things.value('r1', 'note', 'x')
    things.name('r1', 'drawing', 'DR-2', ['d2'])
    things.name('r1', 'part', 'P-01')
    // chosen again before it has gone: that was done last
    things.name('r1', 'drawing', 'DR-3', ['d3'])
    things.store.undo(NAMED_VIEW)
    await things.answerAll()
    expect(problemsOf(things.store)).toEqual([['r1', 'ground_left', 'P-01']])
    expect(things.names).toHaveLength(0)
    expect(things.records.get('r1')?.fields).toMatchObject({ drawing: 'd1', part: null })
  })

  it('is bound to its step: what is typed while it waits stays', async () => {
    const one = await held({ day: 'D0' })
    one.write('r1', 'day', 'D1')
    undo(one)
    one.write('r2', 'day', 'D2')
    await one.calls[0]?.answer()
    await one.calls[1]?.answer()
    await one.lastUndo().answer()
    expect([stored(one.server, 'r1', 'day'), stored(one.server, 'r2', 'day')]).toEqual(['D0', 'D2'])
    undo(one)
    expect(one.lastUndo().record?.id).toBe('r2')
  })

  it('O1 b: typed over while it is on its way: it is undone, and the new value follows', async () => {
    const one = await held({ day: 'D0' })
    one.write('r1', 'day', 'A')
    undo(one)
    one.write('r1', 'day', 'C')
    await one.last().answer()
    expect(one.calls).toHaveLength(1)
    await one.lastUndo().answer()
    await one.last().answer()
    expect(one.server.commits.map(({ value }) => value)).toEqual(['A', 'D0', 'C'])
    expect(one.store.seen().problems).toEqual([])
  })

  it('three at once are done one after the other, the last first', async () => {
    const one = await held({ day: 'D0' })
    for (const id of ['r1', 'r2', 'r3']) await saved(one, id, 'day', `of ${id}`)
    for (let i = 0; i < 3; i += 1) undo(one)
    const asked: (string | undefined)[] = []
    for (let i = 0; i < 3; i += 1) {
      expect(one.undos).toHaveLength(i + 1)
      asked.push(one.lastUndo().record?.id)
      await one.lastUndo().answer()
    }
    expect(asked).toEqual(['r3', 'r2', 'r1'])
  })

  it('that cannot be done lets the others fall, and nothing older changes', async () => {
    const one = await held({ day: 'D0' })
    for (const id of ['r1', 'r2', 'r3']) await saved(one, id, 'day', `of ${id}`)
    one.server.byOther('r3', { day: 'X' })
    for (let i = 0; i < 3; i += 1) undo(one)
    await one.lastUndo().answer()
    expect(noticeOf(one)).toMatchObject({
      record: 'r3',
      stayed: { code: 'changed' },
      passedOver: 2,
    })
    // that says it: it is not told once more as news
    expect(one.store.seen().meanwhile.get('r3')?.mine ?? [SPOTS.day]).toContainEqual(SPOTS.day)
    await one.clock.pass(60 * SECOND)
    expect(one.undos).toHaveLength(1)
    expect(stored(one.server, 'r2', 'day')).toBe('of r2')
    // pressed once more it is the one before
    undo(one)
    expect(one.lastUndo().record?.id).toBe('r2')
  })

  it('O1 a: a press of before undoes the write that was not sent, and not what is typed over it', async () => {
    const one = await held({ day: 'D0' })
    await saved(one, 'r1', 'size', 'S1')
    undo(one)
    one.write('r1', 'day', '05')
    undo(one)
    one.write('r1', 'day', '06')
    await one.lastUndo().answer()
    expect(shownAt(one, 'r1', 'day')).toBe('06')
    expect(codeOf(one)).toBeUndefined()
    await one.last().answer()
    // the first of them has never been sent
    expect(one.server.commits.slice(2).map(({ value }) => value)).toEqual(['06'])
    expect(stored(one.server, 'r1', 'day')).toBe('06')
    undo(one)
    await one.lastUndo().answer()
    expect(stored(one.server, 'r1', 'day')).toBe('D0')
  })

  it('typed over with what the undoing brings back: both are written, and each goes back by itself', async () => {
    const one = await held({ day: 'D0' })
    one.write('r1', 'day', 'D1')
    undo(one)
    one.write('r1', 'day', 'D2')
    await one.last().answer()
    one.write('r1', 'day', 'D0')
    await answerAll(one)
    expect(one.server.commits.map(({ value }) => value)).toEqual(['D1', 'D0', 'D2', 'D0'])
    for (const stands of ['D2', 'D0']) {
      undo(one)
      await one.lastUndo().answer()
      expect(stored(one.server, 'r1', 'day')).toBe(stands)
    }
    expect(seenIn(one).canUndo).toBe(false)
  })

  it('O1 d: undone, done again and something else typed, all without a connection', async () => {
    const one = await held({ day: 'D0' })
    await saved(one, 'r1', 'day', 'D1')
    undo(one)
    await one.lastUndo().answer(failure('network_error'))
    redo(one)
    one.write('r2', 'day', 'D2')
    await one.clock.pass(SECOND)
    for (let i = 0; i < 4; i += 1) {
      await one.undos.at(-1)?.answer()
      await one.calls.at(-1)?.answer()
      await one.clock.pass(15 * SECOND)
    }
    expect([stored(one.server, 'r1', 'day'), stored(one.server, 'r2', 'day')]).toEqual(['D1', 'D2'])
    expect(one.undos.map(({ requestId }) => requestId)[0]).toBe(one.undos[1]?.requestId)
    // in the order they were typed
    undo(one)
    expect(one.lastUndo().record?.id).toBe('r2')
    await one.lastUndo().answer()
    undo(one)
    await one.lastUndo().answer()
    expect(stored(one.server, 'r1', 'day')).toBe('D0')
  })

  it('O4: too many presses take nothing from what can be done again', async () => {
    const one = await held({ day: 'D0' })
    one.store.added({ view: VIEW.id, record: 'w', operation: 'op-w', name: 'A / W22' })
    for (const id of ['r1', 'r2', 'r3']) await saved(one, id, 'day', `of ${id}`)
    for (let i = 0; i < 3; i += 1) {
      undo(one)
      await one.lastUndo().answer()
    }
    undo(one)
    one.store.answer(seenIn(one).question?.id ?? '', true)
    await one.lastUndo().answer(failure('forbidden'))
    expect(codeOf(one)).toBe('forbidden')
    for (let i = 0; i < 3; i += 1) {
      redo(one)
      await one.lastUndo().answer()
    }
    expect(['r1', 'r2', 'r3'].map((id) => stored(one.server, id, 'day'))).toEqual([
      ...['of r1', 'of r2', 'of r3'],
    ])
  })
})

describe('Y1: done again', () => {
  it('a number that was not sent goes on from what was undone since: nobody else was there', async () => {
    const one = await held({ day: 'D0', no: 'N0' })
    await saved(one, 'r1', 'day', 'D1')
    one.write('r1', 'size', 'S1')
    one.write('r1', 'no', 'N1')
    undo(one)
    await one.last().answer()
    for (const press of [undo, undo, redo, redo, redo]) press(one)
    for (let i = 0; i < 4; i += 1) await one.undos[i]?.answer()
    await one.last().answer()
    expect(one.store.seen().problems).toEqual([])
    expect(one.server.records.get('r1')?.fields).toMatchObject({ day: 'D1', size: 'S1', no: 'N1' })
  })

  it.each(['listed', 'waiting'] as const)(
    'over the value of somebody else it asks (%s)',
    async (state) => {
      const one = await held({ day: 'D0' })
      if (state === 'waiting') one.write('r1', 'size', 'S1')
      one.write('r1', 'day', 'D1')
      if (state === 'listed') {
        one.server.byOther('r1', { day: 'X' })
        await one.last().answer()
        expect(problemsOf(one.store)).toEqual([['r1', 'cell', 'D1']])
      }
      undo(one)
      if (state === 'waiting') {
        await one.last().answer()
        one.server.byOther('r1', { day: 'X' })
      }
      one.refresh()
      expect(one.store.seen().problems).toEqual([])
      redo(one)
      expect(problemsOf(one.store)).toEqual([['r1', 'cell', 'D1']])
      expect(stored(one.server, 'r1', 'day')).toBe('X')
    },
  )

  it('a company with which others see the record is asked about again', async () => {
    const things = await namedRig({ owner: 'o1' })
    things.name('r1', 'owner', 'Ana Firma')
    await things.answerAll()
    const [problem] = things.store.seen().problems
    expect(problem?.trouble?.asks).toBe('shares')
    things.store.undo(NAMED_VIEW)
    expect(things.store.seen().problems).toEqual([])
    things.store.redo(NAMED_VIEW)
    await things.answerAll()
    expect(things.store.seen().problems.map(({ trouble }) => trouble?.asks)).toEqual(['shares'])
    expect(things.commits).toEqual([])
    // also when it had been agreed to and was not sent yet
    things.value('r1', 'note', 'x')
    things.store.insist(things.store.seen().problems[0]?.id ?? '')
    things.store.undo(NAMED_VIEW)
    things.store.redo(NAMED_VIEW)
    await things.answerAll()
    expect(things.store.seen().problems.map(({ trouble }) => trouble?.asks)).toEqual(['shares'])
    expect(things.records.get('r1')?.fields.owner).toBe('o1')
  })

  it('that did not work takes the others with it', async () => {
    const one = await held({ day: 'D0' })
    for (const id of ['r1', 'r2']) await saved(one, id, 'day', `of ${id}`)
    for (let i = 0; i < 2; i += 1) {
      undo(one)
      await one.lastUndo().answer()
    }
    one.server.byOther('r1', { day: 'X' })
    redo(one)
    await one.lastUndo().answer()
    expect(noticeOf(one)).toMatchObject({ way: 'redo', stayed: { code: 'changed' } })
    expect(seenIn(one).canRedo).toBe(false)
  })
})

describe('what is looked for beside it', () => {
  it('D4: is not looked for on what stands there instead', async () => {
    const things = await namedRig({ drawing: 'd1' })
    things.value('r1', 'note', 'x')
    things.name('r1', 'drawing', 'DR-2', ['d2'])
    things.name('r1', 'part', 'P-03')
    // the part last, then the drawing
    things.store.undo(NAMED_VIEW)
    things.store.redo(NAMED_VIEW)
    things.store.undo(NAMED_VIEW)
    things.store.undo(NAMED_VIEW)
    things.store.redo(NAMED_VIEW)
    things.store.redo(NAMED_VIEW)
    await things.answerAll()
    expect(things.records.get('r1')?.fields).toMatchObject({ drawing: 'd2', part: 'p23' })
  })

  it('waits for the answer of the undoing, and is looked for on what stands there then', async () => {
    const things = await namedRig({ drawing: 'd1' })
    things.name('r1', 'drawing', 'DR-2', ['d2'])
    await things.answerAll()
    things.store.undo(NAMED_VIEW)
    things.name('r1', 'part', 'P-02')
    expect(things.names).toHaveLength(0)
    await things.undos[0]?.answer()
    expect(things.names.at(-1)?.asked.resolve).toEqual([{ text: 'P-02', with: { drawing: 'd1' } }])
    await things.answerAll()
    expect(things.records.get('r1')?.fields).toMatchObject({ drawing: 'd1', part: 'p12' })
    expect(things.store.seen().problems).toEqual([])
  })
})

describe('two cells in one step', () => {
  const emptied = async (): Promise<Awaited<ReturnType<typeof namedRig>>> => {
    const things = await namedRig({ drawing: 'd1', part: 'p11' })
    things.name('r1', 'drawing', 'DR-2', ['d2'])
    await things.answerAll()
    const [problem] = things.store.seen().problems
    things.store.emptyBeside(problem?.id ?? '', [
      { field: 'part', link: true, key: true, within: ['drawing'] },
    ])
    await things.answerAll()
    expect(things.records.get('r1')?.fields).toMatchObject({ drawing: 'd2', part: null })
    return things
  }
  it('go back together', async () => {
    const things = await emptied()
    things.store.undo(NAMED_VIEW)
    await things.answerAll()
    expect(things.records.get('r1')?.fields).toMatchObject({ drawing: 'd1', part: 'p11' })
    expect(things.store.seen().undoIn(NAMED_VIEW.id).notice?.done).toHaveLength(2)
  })

  it('D6: one has stayed: both are told, and what was pressed after it falls', async () => {
    const things = await emptied()
    things.byOther('r1', { part: 'p23' })
    things.store.undo(NAMED_VIEW)
    await things.answerAll()
    const { notice: told } = things.store.seen().undoIn(NAMED_VIEW.id)
    expect(told?.done.map(({ spot }) => spot.field)).toEqual(['drawing'])
    expect(told?.stayed).toMatchObject({ code: 'changed', cells: [{ spot: { field: 'part' } }] })
    things.store.redo(NAMED_VIEW)
    await things.answerAll()
    expect(things.records.get('r1')?.fields).toMatchObject({ drawing: 'd2', part: 'p23' })
  })
})

describe('the way to the server', () => {
  it('O7: one that is told to wait holds up its own row alone', async () => {
    const one = await held({ day: 'D0' })
    await saved(one, 'r1', 'day', 'D1')
    undo(one)
    await one.lastUndo().answer(failure('service_busy', { retryAfterSeconds: 5 }))
    one.write('r1', 'size', 'S1')
    one.write('r2', 'size', 'S2')
    one.write('r3', 'size', 'S3')
    expect(one.calls.slice(1).map(({ id }) => id)).toEqual(['r2', 'r3'])
    await one.clock.pass(4 * SECOND)
    expect(one.undos).toHaveLength(1)
    await one.clock.pass(2 * SECOND)
    expect(one.undos).toHaveLength(2)
    expect(one.undos[1]?.requestId).toBe(one.undos[0]?.requestId)
    await one.lastUndo().answer()
    await one.last().answer()
    expect(one.last()).toMatchObject({ id: 'r1', changes: { size: 'S1' } })
  })

  it('that has no answer is asked again with the same id, and is done once', async () => {
    const one = await held({ day: 'D0' })
    await saved(one, 'r1', 'day', 'D1')
    undo(one)
    await one.lastUndo().reach()
    await one.lastUndo().answer(failure('network_error'))
    expect(one.store.seen().isOffline).toBe(true)
    await one.clock.pass(2 * SECOND)
    expect(one.undos[1]?.requestId).toBe(one.undos[0]?.requestId)
    await one.lastUndo().answer()
    expect(one.server.commits.filter(({ value }) => value === 'D0')).toHaveLength(1)
    expect(noticeOf(one)).toMatchObject({ stayed: null, done: [{ to: { value: 'D0' } }] })
  })

  it('and somebody else has written since: undone, and what stands there now is told', async () => {
    const one = await held({ day: 'D0' })
    await saved(one, 'r1', 'day', 'D1')
    undo(one)
    await one.lastUndo().reach()
    one.server.byOther('r1', { day: 'X' })
    await one.lastUndo().answer(failure('network_error'))
    await one.clock.pass(2 * SECOND)
    await one.lastUndo().answer()
    expect(noticeOf(one)).toMatchObject({
      ...{ done: [{ to: { value: 'X' } }], stayed: null },
      instead: { wasEmptied: false, isKnown: false },
    })
    // theirs is not written over by doing it again
    redo(one)
    await one.lastUndo().answer()
    expect(stored(one.server, 'r1', 'day')).toBe('X')
    expect(codeOf(one)).toBe('changed')
  })

  const failFive = async (one: Held): Promise<void> => {
    for (let i = 0; i < 5; i += 1) {
      await one.lastUndo().answer(failure('internal_error'))
      await one.clock.pass(15 * SECOND)
    }
  }
  it('five errors: it is given up, the row goes on, and the next press asks with the same id', async () => {
    const one = await held({ day: 'D0' })
    await saved(one, 'r2', 'day', 'OLD')
    await saved(one, 'r1', 'day', 'D1')
    undo(one)
    undo(one)
    one.write('r1', 'size', 'S1')
    await one.lastUndo().reach()
    await failFive(one)
    expect(one.undos).toHaveLength(5)
    expect(noticeOf(one)).toMatchObject({ stayed: { code: 'undo_unknown' }, passedOver: 1 })
    // compared by the server, that has another version
    expect(one.last()).toMatchObject({ changes: { size: 'S1' } })
    await one.last().answer()
    await one.last().answer()
    expect(one.store.seen().problems).toEqual([])
    // that one is the last now; under it the one of which nobody knows
    undo(one)
    await one.lastUndo().answer()
    undo(one)
    expect(one.lastUndo().requestId).toBe(one.undos[0]?.requestId)
    await one.lastUndo().answer()
    expect(noticeOf(one)).toMatchObject({ record: 'r1', stayed: null })
    expect(one.server.commits.filter(({ value }) => value === 'D0')).toHaveLength(1)
  })

  it.each(['D1', 'D0', 'D9'])(
    'given up, nobody knows what stands there: %s is written without a question',
    async (value) => {
      const one = await held({ day: 'D0' })
      await saved(one, 'r1', 'day', 'D1')
      undo(one)
      // the row as the table has it by then
      const at = one.at('r1', 'day')
      await one.lastUndo().reach()
      await failFive(one)
      one.store.write(at, { text: value, value })
      expect(one.last().changes).toEqual({ day: value })
      await one.last().answer()
      await one.last().answer()
      expect(one.store.seen().problems).toEqual([])
      expect(stored(one.server, 'r1', 'day')).toBe(value)
    },
  )

  it('nor is it asked about what goes with the cell', async () => {
    const one = await held({ heat: 'H0' })
    await saved(one, 'r1', 'heat', 'H1')
    undo(one)
    const at = one.at('r1', 'material')
    await one.lastUndo().reach()
    await failFive(one)
    one.store.write(at, { text: 'M1', value: 'M1' })
    await one.last().answer()
    await one.last().answer()
    expect(one.store.seen().problems).toEqual([])
    expect(one.server.records.get('r1')?.fields).toMatchObject({ heat: 'H0', material: 'M1' })
  })

  it('and once the row was read again it is known: the same value is no change any more', async () => {
    const one = await held({ day: 'D0' })
    await saved(one, 'r1', 'day', 'D1')
    undo(one)
    await failFive(one)
    one.refresh()
    const calls = one.calls.length
    one.write('r1', 'day', 'D1')
    expect(one.calls).toHaveLength(calls)
  })

  it.each(['forbidden', 'not_found'] as const)(
    '%s for the write before it: the undoing keeps its place, and has an answer of its own',
    async (code) => {
      const one = await held()
      await saved(one, 'r1', 'no', 'N1')
      one.write('r1', 'size', 'S1')
      undo(one)
      undo(one)
      // behind a number that goes back: it waits, though it is of another record
      one.write('r2', 'day', 'D2')
      await one.last().answer(failure(code))
      expect(one.undos).toHaveLength(1)
      expect(one.calls.filter(({ id }) => id === 'r2')).toEqual([])
      await one.lastUndo().answer()
      expect(stored(one.server, 'r1', 'no')).toBe('r1')
      await one.last().answer()
      expect(stored(one.server, 'r2', 'day')).toBe('D2')
      expect(one.store.seen()).toMatchObject({ problems: [], unsaved: 0 })
    },
  )

  it('a number is undone alone: what is before it goes first, what is behind it waits', async () => {
    const one = await held()
    await saved(one, 'r1', 'no', 'N1')
    one.write('r2', 'day', 'D2')
    // of the write of r2 its answer is awaited first
    undo(one)
    undo(one)
    one.write('r3', 'day', 'D3')
    await one.calls[1]?.answer()
    await one.lastUndo().answer()
    expect(one.lastUndo().record?.id).toBe('r1')
    expect(one.calls).toHaveLength(2)
    await one.lastUndo().answer()
    expect(one.last().id).toBe('r3')
  })

  it.each<readonly [ErrorCode, string]>([
    ['forbidden', 'forbidden'],
    ['record_linked', 'linked'],
    ['not_found', 'not_found'],
    ['already_reverted', 'already_reverted'],
    ['not_revertible', 'not_revertible'],
    ['time_zone_unknown', 'time_zone_unknown'],
    ['type_not_ready', 'type_not_ready'],
    ['request_taken', 'program_error'],
    ['validation_failed', 'program_error'],
  ])('O8: %s is told, and says nothing of the other writes of the record', async (sent, told) => {
    const one = await held({ day: 'D0' })
    await saved(one, 'r1', 'day', 'D1')
    undo(one)
    one.write('r1', 'size', 'S1')
    await one.lastUndo().answer(failure(sent))
    expect(codeOf(one)).toBe(told)
    expect(one.store.seen()).toMatchObject({ problems: [], halted: null, closed: new Set() })
    await one.last().answer()
    expect(stored(one.server, 'r1', 'size')).toBe('S1')
  })

  it.each([
    ['changed', 'changed'],
    ['key_taken', 'key_taken'],
    ['target_deleted', 'target_deleted'],
    ['invalid', 'does_not_fit'],
    ['too_many', 'does_not_fit'],
    ['duplicate', 'does_not_fit'],
    ['field_gone', 'does_not_fit'],
    ['too_many_dependents', 'too_many_dependents'],
    ['type_not_ready', 'type_not_ready'],
    ['record_deleted', 'record_deleted'],
    ['not_found', 'not_found'],
    ['something_new', 'program_error'],
  ])('left as it is because of %s', async (sent, told) => {
    const one = await held({ day: 'D0' })
    await saved(one, 'r1', 'day', 'D1')
    undo(one)
    const skipped = { type: 'thing', id: 'r1', key: null, code: sent, whole: true, fields: [] }
    await one.lastUndo().answer({
      ok: true,
      data: { operationId: null, reverted: 0, skipped: [skipped], record: null },
    })
    expect(codeOf(one)).toBe(told)
    expect(seenIn(one)).toMatchObject({ canUndo: false, canRedo: false, now: null })
  })

  it.each(['signed_out', 'person_changed'] as const)(
    '%s: it waits like the others, and goes on when the person is back',
    async (halt) => {
      const one = await held({ day: 'D0' })
      await saved(one, 'r1', 'day', 'D1')
      undo(one)
      const sent = halt === 'signed_out' ? 'not_authenticated' : halt
      await one.lastUndo().answer(failure(sent))
      expect(one.store.seen().halted).toBe(halt)
      if (halt === 'person_changed')
        expect(seenIn(one)).toEqual({
          ...{ canUndo: false, canRedo: false, now: null, notice: null, question: null },
        })
      one.store.resume()
      await one.lastUndo().answer()
      expect(stored(one.server, 'r1', 'day')).toBe('D0')
    },
  )
})

it('while somebody else is signed in nothing is undone', async () => {
  const one = await held({ day: 'D0' })
  one.write('r1', 'day', 'D1')
  await one.last().answer(failure('person_changed'))
  undo(one)
  one.store.resume()
  await one.last().answer()
  expect(stored(one.server, 'r1', 'day')).toBe('D1')
  expect(one.undos).toEqual([])
})

describe('O9: the rights change', () => {
  it('nothing is named any more, and the step is still there', async () => {
    const one = await held({ day: 'D0' })
    await saved(one, 'r1', 'day', 'D1')
    await saved(one, 'r1', 'size', 'S1')
    undo(one)
    await one.lastUndo().answer()
    one.store.forgetRead()
    expect(noticeOf(one)).toMatchObject({ record: null, done: [], stayed: null })
    expect(JSON.stringify(noticeOf(one))).not.toContain('S1')
    undo(one)
    one.store.forgetRead()
    await one.lastUndo().answer()
    // asked for before: without a value
    expect(noticeOf(one)).toMatchObject({ record: null, done: [], stayed: null })
    expect(stored(one.server, 'r1', 'day')).toBe('D0')
  })

  it('what was taken out of the queue keeps its text, its value and what it is compared with', async () => {
    const things = await namedRig({ drawing: 'd1' })
    things.value('r1', 'note', 'x')
    things.choose('r1', 'first', 'K', 'm14')
    things.store.undo(NAMED_VIEW)
    things.store.forgetRead()
    things.store.redo(NAMED_VIEW)
    expect(things.store.seen().cellAt('r1', { field: 'makers', slot: 0 })).toMatchObject({
      text: 'K',
    })
    expect(things.store.seen().cellAt('r1', { field: 'makers', slot: 0 })?.shown).toBeUndefined()
    await things.answerAll()
    expect(things.records.get('r1')?.fields.makers).toEqual(['m14', null])
  })
})

describe('a record that is being opened', () => {
  it('nothing is undone in it until it is there, and the step stays', async () => {
    const one = await held()
    await saved(one, 'r1', 'day', 'OLD')
    one.store.create({ view: VIEW, record: 'new' }, [{ spot: SPOTS.no, text: 'W22', value: 'W22' }])
    one.write('new', 'day', 'D1')
    for (let i = 0; i < 2; i += 1) {
      undo(one)
      expect(noticeOf(one)).toMatchObject({ record: 'new', stayed: { code: 'row_unsaved' } })
    }
    expect(one.undos).toEqual([])
    await one.last().answer()
    await one.last().answer()
    // it is a record now: first its cell, then its opening
    undo(one)
    await one.lastUndo().answer()
    expect(stored(one.server, 'new', 'day')).toBeNull()
    undo(one)
    expect(seenIn(one).question).toMatchObject({ record: 'new' })
    expect(one.undos).toHaveLength(1)
  })

  it('O5: refused after the press it is not passed over', async () => {
    const one = await held()
    await saved(one, 'r1', 'day', 'OLD')
    one.store.create({ view: VIEW, record: 'new' }, [{ spot: SPOTS.no, text: 'bad', value: 'bad' }])
    undo(one)
    one.store.answer(seenIn(one).question?.id ?? '', true)
    await one.last().answer()
    expect(codeOf(one)).toBe('row_unsaved')
    undo(one)
    expect(codeOf(one)).toBe('row_unsaved')
    expect([one.undos, seenIn(one).question]).toEqual([[], null])
  })

  it('from a window, and nobody knows whether it is there: that is said, and then the step goes', async () => {
    const one = await held()
    await saved(one, 'r1', 'day', 'OLD')
    one.store.added({ view: VIEW.id, record: 'w2', operation: null })
    undo(one)
    expect(codeOf(one)).toBe('opening_unsure')
    expect([one.undos, seenIn(one).question]).toEqual([[], null])
    undo(one)
    expect(one.lastUndo().record?.id).toBe('r1')
  })
})

describe('leaving', () => {
  it('all that waits is left: what was saved can still be undone', async () => {
    const one = await held({ day: 'D0' })
    await saved(one, 'r1', 'day', 'D1')
    one.write('r2', 'day', 'D2')
    undo(one)
    one.store.dropAll()
    expect(seenIn(one)).toMatchObject({ now: null, canUndo: true })
    undo(one)
    expect(one.lastUndo().record?.id).toBe('r1')
  })

  it('an undoing is not kept with the tab', async () => {
    const one = await held({ day: 'D0' })
    await saved(one, 'r1', 'day', 'D1')
    undo(one)
    one.store.flush()
    expect(one.storage).toHaveLength(0)
  })
})

it('the rights changed, and the answer was lost: what somebody else has written since is asked about', async () => {
  const one = await held({ day: 'D0' })
  await saved(one, 'r1', 'day', 'D1')
  one.store.forgetRead()
  undo(one)
  await one.lastUndo().reach()
  await one.lastUndo().answer(failure('network_error'))
  one.refresh()
  // what this person sees there is what stood before; then somebody else writes
  one.write('r1', 'size', 'L')
  const old = one.at('r1', 'day')
  one.server.byOther('r1', { day: 'THEIRS' })
  one.store.write(old, { text: 'MINE', value: 'MINE' })
  await one.clock.pass(2 * SECOND)
  await one.lastUndo().answer()
  for (let i = 0; i < 3; i += 1) await one.last().answer()
  expect([stored(one.server, 'r1', 'day'), problemsOf(one.store)]).toEqual([
    'THEIRS',
    [['r1', 'cell', 'MINE']],
  ])
})

// Decision 0029, section 1: a press never passes over the last that was done.
describe('the last that was done, whatever was tried again or left meanwhile', () => {
  it('what is left out of a row on its way does not make the rest of the row newer', async () => {
    const one = await held({ day: 'D0' })
    one.store.create({ view: VIEW, record: 'n1' }, [{ spot: SPOTS.size, text: 'S1', value: 'S1' }])
    const opening = one.last()
    one.store.write({ view: VIEW, record: 'n1', spot: SPOTS.heat }, { text: 'H1', value: 'H1' })
    one.write('r2', 'heat', 'H2')
    one.store.refuse({ view: VIEW, record: 'n1', spot: SPOTS.day }, 'soon', {
      code: 'invalid_date',
    })
    one.store.drop(one.store.seen().problems[0]?.id ?? '')
    await opening.answer()
    for (const call of one.calls) if (call !== opening) await call.answer()
    expect(one.store.seen()).toMatchObject({ unsaved: 0 })
    undo(one)
    expect(one.store.seen().undoIn(VIEW.id).question).toBeNull()
    expect(one.lastUndo().record?.id).toBe('r2')
  })

  it('a write typed over in another table and tried again there is a step of that table', async () => {
    const one = await held({ day: 'D0' })
    one.write('r1', 'size', 'S1')
    const first = one.last()
    one.write('r1', 'day', 'D1')
    one.write('r2', 'day', 'D8', OTHER_VIEW)
    await one.last().answer()
    one.write('r1', 'day', 'D2', OTHER_VIEW)
    expect(one.store.seen().undoIn(OTHER_VIEW.id).canUndo).toBe(true)
    await first.answer()
    await one.last().answer(failure('validation_failed'))
    one.store.retry(firstOf(one.store))
    await one.last().answer()
    expect([stored(one.server, 'r1', 'day'), stored(one.server, 'r2', 'day')]).toEqual(['D2', 'D8'])
    one.store.undo(OTHER_VIEW)
    expect(one.lastUndo().record?.id).toBe('r1')
  })
})
