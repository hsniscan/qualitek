import { describe, expect, it } from 'vitest'
import {
  answerAll,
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
import { failure, OTHER_VIEW, settled, SPOTS, storeOn, VIEW } from './test-writes.ts'
import { cardViewId } from './view-id.ts'
import type { WriteView } from './write-state.ts'

const CARD: WriteView = { ...VIEW, id: cardViewId(VIEW.id, VIEW.type) }

// Decision 0030, sections 6 and 8: the size says what the material is, by a rule of the server.
describe('a rule has written the cell beside', () => {
  const ruled = async (fields = {}): Promise<Held> => {
    const one = await held({ size: '1', material: 'M1', ...fields })
    one.server.rules.fill = ({ size }, { material }) => {
      const isTyped = material != null && !material.startsWith('M')
      return size === undefined || isTyped ? {} : { material: `M${size ?? ''}` }
    }
    return one
  }
  const pair = (one: Held): readonly unknown[] => [
    stored(one.server, 'r1', 'size'),
    stored(one.server, 'r1', 'material'),
  ]
  /** Nobody is asked, nothing is told to be of somebody else, and what is drawn is what the server has. */
  const quiet = (one: Held): void => {
    const { problems, meanwhile, unsaved } = one.store.seen()
    expect([problems, meanwhile, unsaved]).toEqual([[], new Map(), 0])
    expect([shownAt(one, 'r1', 'size'), shownAt(one, 'r1', 'material')]).toEqual(pair(one))
  }

  it('it goes back with the size in one step, and comes again with it', async () => {
    const one = await ruled()
    await saved(one, 'r1', 'size', '4')
    expect(pair(one)).toEqual(['4', 'M4'])
    for (const [press, stands] of [
      [undo, ['1', 'M1']],
      [redo, ['4', 'M4']],
      [undo, ['1', 'M1']],
    ] as const) {
      press(one)
      await one.lastUndo().answer()
      expect(pair(one)).toEqual(stands)
      quiet(one)
      // the person has typed the size, and is told of the size
      expect(noticeOf(one)?.done.map(({ spot }) => spot)).toEqual([SPOTS.size])
    }
    expect(seenIn(one)).toMatchObject({ canUndo: false, canRedo: true })
  })

  it('what is typed there while the undoing waits is written after it, without a question', async () => {
    const one = await ruled()
    await saved(one, 'r1', 'size', '4')
    undo(one)
    one.write('r1', 'material', 'mine')
    await one.lastUndo().answer()
    await one.last().answer()
    expect(pair(one)).toEqual(['1', 'mine'])
    quiet(one)
    undo(one)
    await one.lastUndo().answer()
    expect(pair(one)).toEqual(['1', 'M1'])
  })

  // The size was typed in the card, and only the list has shown what somebody else has written since (undo-random, 142536).
  it.each([VIEW, CARD])(
    'also where only the table knows the newest row (typed in $id)',
    async (view) => {
      const one = await ruled()
      one.write('r1', 'size', '4', CARD)
      await one.last().answer()
      one.server.byOther('r1', { heat: 'theirs' })
      one.refresh()
      undo(one)
      one.write('r1', 'material', 'mine', view)
      await one.lastUndo().answer()
      expect(problemsOf(one.store)).toEqual([])
      await one.last().answer()
      expect(pair(one)).toEqual(['1', 'mine'])
      expect(one.store.seen().unsaved).toBe(0)
    },
  )

  it('what somebody else has written there unseen is still asked about', async () => {
    const one = await ruled()
    one.write('r1', 'size', '4', CARD)
    await one.last().answer()
    one.server.byOther('r1', { heat: 'theirs' })
    one.refresh()
    undo(one)
    one.write('r1', 'material', 'mine', CARD)
    one.server.byOther('r1', { material: 'unseen' })
    await one.lastUndo().answer()
    expect(problemsOf(one.store)).toEqual([['r1', 'cell', 'mine']])
    expect(stored(one.server, 'r1', 'material')).toBe('unseen')
  })

  it('also when it is what is still shown there', async () => {
    const one = await ruled()
    await saved(one, 'r1', 'size', '4')
    undo(one)
    one.write('r1', 'material', 'M4')
    await one.lastUndo().answer()
    await one.last().answer()
    expect(pair(one)).toEqual(['1', 'M4'])
    quiet(one)
  })

  it('typed like that it is theirs: it comes back as it was typed, whatever the rule says of the size', async () => {
    const one = await ruled({ material: null })
    one.server.rules.again = (_spot, old, { size }, isRule) => (isRule ? `M${size ?? ''}` : old)
    await saved(one, 'r1', 'size', '4')
    undo(one)
    one.write('r1', 'material', 'M4')
    await one.lastUndo().answer()
    await one.last().answer()
    await saved(one, 'r1', 'material', 'mine')
    for (const stands of ['M4', null]) {
      undo(one)
      await one.lastUndo().answer()
      expect(pair(one)).toEqual(['1', stands])
      expect(noticeOf(one)).toMatchObject({ stayed: null, done: [{ spot: SPOTS.material }] })
      expect(noticeOf(one)).not.toHaveProperty('instead')
      quiet(one)
    }
    expect(seenIn(one)).toMatchObject({ canUndo: false, canRedo: true })
  })

  it('and when it stands there after all, nothing is sent', async () => {
    const one = await ruled({ material: 'theirs' })
    await saved(one, 'r1', 'size', '4')
    undo(one)
    one.write('r1', 'material', 'theirs')
    await one.lastUndo().answer()
    expect(one.calls).toHaveLength(1)
    expect(pair(one)).toEqual(['1', 'theirs'])
    quiet(one)
  })

  it('the size is typed again and then the cell beside it, all while the undoing waits', async () => {
    const one = await ruled()
    await saved(one, 'r1', 'size', '4')
    undo(one)
    one.write('r1', 'size', '6')
    one.write('r1', 'material', 'mine')
    await one.lastUndo().answer()
    await one.last().answer()
    await one.last().answer()
    expect(pair(one)).toEqual(['6', 'mine'])
    quiet(one)
  })

  it('the same of what has a meaning together with it', async () => {
    const one = await ruled()
    await saved(one, 'r1', 'size', '4')
    undo(one)
    one.write('r1', 'size', '6')
    one.write('r1', 'heat', 'H1')
    await one.lastUndo().answer()
    await one.last().answer()
    await one.last().answer()
    expect([...pair(one), stored(one.server, 'r1', 'heat')]).toEqual(['6', 'M6', 'H1'])
    quiet(one)
  })

  it('typed over what the rule has made: two steps, back and again', async () => {
    const one = await ruled()
    await saved(one, 'r1', 'size', '4')
    await saved(one, 'r1', 'material', 'mine')
    const seen: unknown[] = []
    for (const press of [undo, undo, redo, redo]) {
      press(one)
      await one.lastUndo().answer()
      seen.push(pair(one))
      quiet(one)
    }
    expect(seen).toEqual([
      ['4', 'M4'],
      ['1', 'M1'],
      ['4', 'M4'],
      ['4', 'mine'],
    ])
  })

  it('taken out before it was sent, it comes back over what the rule has made since', async () => {
    const one = await ruled()
    one.write('r1', 'size', '4')
    one.write('r1', 'material', 'mine')
    undo(one)
    await one.last().answer()
    expect(pair(one)).toEqual(['4', 'M4'])
    redo(one)
    await one.last().answer()
    expect(pair(one)).toEqual(['4', 'mine'])
    quiet(one)
  })

  it('emptied after the size was asked for once more, it is empty in the end', async () => {
    const one = await ruled({ day: 'D0' })
    one.write('r1', 'day', 'D1')
    one.write('r1', 'size', '4')
    // the size is taken out; the day is on its way, and what is pressed after it waits
    for (const press of [undo, undo, redo, redo]) press(one)
    one.write('r1', 'material', null)
    await one.last().answer()
    await one.undos[0]?.answer()
    await one.undos[1]?.answer()
    for (let i = one.calls.length; i <= 3; i += 1) await one.last().answer()
    expect(stored(one.server, 'r1', 'day')).toBe('D1')
    expect(pair(one)).toEqual(['4', null])
    quiet(one)
  })

  it('somebody else has changed the size: all of theirs stays, and typed beside it it is asked', async () => {
    const one = await ruled()
    await saved(one, 'r1', 'size', '4')
    undo(one)
    one.write('r1', 'material', 'mine')
    one.server.byOther('r1', { size: '9' })
    await one.lastUndo().answer()
    expect(codeOf(one)).toBe('changed')
    expect(noticeOf(one)?.stayed?.cells).toEqual([{ spot: SPOTS.size, to: { value: '9' } }])
    await one.last().answer()
    expect(problemsOf(one.store)).toEqual([['r1', 'cell', 'mine']])
    expect(pair(one)).toEqual(['9', 'M9'])
  })

  it('somebody else has written the cell beside: that stays, and the size goes back', async () => {
    const one = await ruled()
    await saved(one, 'r1', 'size', '4')
    one.server.byOther('r1', { material: 'theirs' })
    undo(one)
    await one.lastUndo().answer()
    expect(pair(one)).toEqual(['1', 'theirs'])
    expect(noticeOf(one)).toMatchObject({ stayed: null, done: [{ spot: SPOTS.size }] })
    expect(shownAt(one, 'r1', 'material')).toBe('theirs')
  })

  it('emptied while a value there and the size both wait: it stays empty', async () => {
    const one = await ruled()
    one.write('r1', 'day', 'D1')
    one.write('r1', 'material', 'mine')
    one.write('r1', 'size', '4')
    one.write('r1', 'material', null)
    expect(shownAt(one, 'r1', 'material')).toBeNull()
    // of a cell that is typed into twice it is told once
    expect(one.store.seen().waiting).toBe(3)
    await answerAll(one)
    expect(pair(one)).toEqual(['4', null])
    quiet(one)
    // each is a step of its own, as if it had been saved at once
    for (const stands of [
      ['4', 'mine'],
      ['1', 'mine'],
      ['1', 'M1'],
    ]) {
      undo(one)
      await one.lastUndo().answer()
      expect(pair(one)).toEqual(stands)
    }
  })

  it('what stood there typed again, after the size: it stays as it was typed', async () => {
    const one = await ruled()
    one.write('r1', 'day', 'D1')
    one.write('r1', 'material', 'mine')
    one.write('r1', 'size', '4')
    one.write('r1', 'material', 'M1')
    for (let i = 0; i < 4 && one.store.seen().waiting > 0; i += 1) await one.last().answer()
    expect(pair(one)).toEqual(['4', 'M1'])
    quiet(one)
  })

  it('emptied, and then the size emptied once more: no rule fills it in again', async () => {
    const one = await ruled()
    one.write('r1', 'day', 'D1')
    one.write('r1', 'size', null)
    one.write('r1', 'material', null)
    one.write('r1', 'size', null)
    for (let i = 0; i < 4 && one.store.seen().waiting > 0; i += 1) await one.last().answer()
    expect(pair(one)[1]).toBeNull()
    quiet(one)
  })

  it('emptied once more behind a size, while its undoing waits for another: it is empty in the end', async () => {
    const one = await ruled({ day: 'D0' })
    one.write('r1', 'day', 'D1')
    undo(one)
    one.write('r1', 'material', null)
    undo(one)
    one.write('r1', 'size', '4')
    one.write('r1', 'material', null)
    for (let i = 0; i < 6 && one.store.seen().unsaved > 0; i += 1) {
      const [asked, undone] = [one.calls.length, one.undos.length]
      await one.last().answer()
      if (one.calls.length === asked && undone > 0) await one.lastUndo().answer()
    }
    expect([...pair(one), stored(one.server, 'r1', 'day')]).toEqual(['4', null, 'D0'])
    quiet(one)
    // it is what was done last
    undo(one)
    await one.lastUndo().answer()
    expect(pair(one)).toEqual(['4', 'M4'])
  })

  it.each([
    ['emptied', [null]],
    ['what stood there typed', ['mine', 'M1']],
  ])(
    '%s once more while the size typed after it waits to be undone: it stays when that falls',
    async (_name, typed) => {
      const one = await ruled({ day: 'D0' })
      await saved(one, 'r1', 'day', 'D1')
      one.server.byOther('r1', { day: 'theirs' })
      // the day is on its way to be undone, and all the rest waits for it
      undo(one)
      for (const value of typed) one.write('r1', 'material', value)
      const last = typed.at(-1) ?? null
      one.write('r1', 'size', '4')
      undo(one)
      one.write('r1', 'material', last)
      await one.lastUndo().answer()
      // somebody else has the day by now: with it the undoing of the size falls, and the size is written
      expect(noticeOf(one)).toMatchObject({ stayed: { code: 'changed' }, passedOver: 1 })
      for (let i = 0; i < 4 && one.store.seen().waiting > 0; i += 1) await one.last().answer()
      expect(pair(one)).toEqual(['4', last])
      expect([shownAt(one, 'r1', 'size'), shownAt(one, 'r1', 'material')]).toEqual(['4', last])
      expect([one.store.seen().problems, one.store.seen().unsaved]).toEqual([[], 0])
    },
  )

  it('and when it does not fall, the size is as it was and the cell is empty', async () => {
    const one = await ruled({ day: 'D0' })
    await saved(one, 'r1', 'day', 'D1')
    undo(one)
    one.write('r1', 'material', null)
    one.write('r1', 'size', '4')
    undo(one)
    one.write('r1', 'material', null)
    await one.lastUndo().answer()
    for (let i = 0; i < 4 && one.store.seen().waiting > 0; i += 1) await one.last().answer()
    expect([...pair(one), stored(one.server, 'r1', 'day')]).toEqual(['1', null, 'D0'])
    quiet(one)
    // it was emptied last, over what stood there before
    undo(one)
    await one.lastUndo().answer()
    expect(pair(one)).toEqual(['1', 'M1'])
  })

  it('emptied with nothing of the record behind it, it takes the place of the value', async () => {
    const one = await ruled()
    one.write('r1', 'day', 'D1')
    one.write('r1', 'material', 'mine')
    one.write('r2', 'size', '4')
    one.write('r1', 'material', null)
    for (let i = 0; i < 3; i += 1) await one.calls[i]?.answer()
    expect(one.calls.filter(({ id }) => id === 'r1')).toHaveLength(2)
    expect(pair(one)).toEqual(['1', null])
  })

  // What waits comes to what it would have come to, had each been saved when it was typed (write-order.test.ts).
  describe('typed one after the other while the first is on its way', () => {
    type Typed = readonly ['size' | 'material' | 'heat', string | null]
    it.each<readonly [string, object, readonly Typed[], readonly unknown[], number]>([
      [
        'emptied, a size, emptied once more: it is empty',
        { material: 'M1' },
        [
          ['material', null],
          ['size', '4'],
          ['material', null],
        ],
        ['4', null],
        4,
      ],
      [
        'nothing there, a size, and nothing typed there: it is empty',
        { material: null },
        [
          ['size', '4'],
          ['material', null],
        ],
        ['4', null],
        3,
      ],
      [
        'a size, and what is still shown there: that stays',
        { material: 'M1' },
        [
          ['size', '4'],
          ['material', 'M1'],
        ],
        ['4', 'M1'],
        3,
      ],
      [
        'a size, emptied, another size: the rule fills it in',
        { material: 'M1' },
        [
          ['size', '4'],
          ['material', null],
          ['size', '6'],
        ],
        ['6', 'M6'],
        4,
      ],
      [
        'another size and the one before, over nothing: the rule fills it in',
        { material: null },
        [
          ['size', '4'],
          ['size', '1'],
        ],
        ['1', 'M1'],
        3,
      ],
      [
        'typed by themselves once more: nothing is sent for it',
        { material: 'M1' },
        [
          ['material', 'mine'],
          ['size', '4'],
          ['material', 'mine'],
        ],
        ['4', 'mine'],
        3,
      ],
      [
        'what the rule puts there as well, another size, and that once more: it stays',
        { material: 'M1' },
        [
          ['size', '4'],
          ['material', 'M4'],
          ['size', '6'],
          ['material', 'M4'],
        ],
        ['6', 'M4'],
        4,
      ],
      [
        'emptied once more, and no rule has filled it in: nothing is sent for it',
        { material: 'M1' },
        [
          ['material', null],
          ['heat', 'H1'],
          ['material', null],
        ],
        ['1', null],
        3,
      ],
      [
        'typed over at once: only the last one goes',
        { material: 'M1' },
        [
          ['size', '4'],
          ['material', 'mine'],
          ['material', 'newer'],
          ['material', null],
        ],
        ['4', null],
        3,
      ],
    ])('%s', async (_name, fields, typed, stands, requests) => {
      const one = await ruled(fields)
      one.write('r1', 'day', 'D1')
      for (const [spot, value] of typed) one.write('r1', spot, value)
      const [spot, last] = typed.at(-1) ?? ['size', null]
      expect(shownAt(one, 'r1', spot)).toBe(last)
      await answerAll(one)
      expect(pair(one)).toEqual(stands)
      expect(one.calls).toHaveLength(requests)
      quiet(one)
      // and all the way back
      while (seenIn(one).canUndo) {
        undo(one)
        await answerAll(one)
      }
      expect(pair(one)).toEqual(['1', { ...{ material: 'M1' }, ...fields }.material])
    })

    it('typed by themselves once more behind another cell is a step until its turn comes', async () => {
      const one = await ruled()
      one.write('r1', 'day', 'D1')
      one.write('r1', 'material', 'mine')
      one.write('r1', 'size', '4')
      one.write('r1', 'material', 'mine')
      expect(one.store.seen().waiting).toBe(3)
      // a rule may have written there by then, and nobody knows yet: the first press takes that away, the next the size
      undo(one)
      undo(one)
      await answerAll(one)
      expect(pair(one)).toEqual(['1', 'mine'])
    })

    it('typed by themselves once more with nothing in between is no step', async () => {
      const one = await ruled()
      one.write('r1', 'day', 'D1')
      one.write('r1', 'size', '4')
      one.write('r1', 'material', 'mine')
      one.write('r1', 'material', 'mine')
      undo(one)
      await answerAll(one)
      expect(pair(one)).toEqual(['4', 'M4'])
    })

    it('each row of a table once: one request for each cell', async () => {
      const one = await ruled()
      const spots = ['day', 'size', 'heat', 'material'] as const
      for (const record of ['r1', 'r2'])
        for (const spot of spots) one.write(record, spot, `${record} ${spot}`)
      for (let at = 0; at < one.calls.length; at += 1) await one.calls[at]?.answer()
      expect(one.calls).toHaveLength(8)
      quiet(one)
    })

    it('the page is loaded again: they go in the same order', async () => {
      const one = await ruled()
      one.write('r1', 'day', 'D1')
      one.write('r1', 'material', null)
      one.write('r1', 'size', '4')
      one.write('r1', 'material', null)
      one.locks.releaseAll()
      const store = storeOn(one)
      await settled()
      expect(store.seen().waiting).toBe(3)
      await answerAll(one)
      expect(pair(one)).toEqual(['4', null])
      expect(store.seen().unsaved).toBe(0)
    })

    it('what is undone before it was sent shows what waits under it', async () => {
      const one = await ruled()
      one.write('r1', 'day', 'D1')
      one.write('r1', 'material', null)
      one.write('r1', 'size', '4')
      one.write('r1', 'material', 'mine')
      undo(one)
      const [cell] = noticeOf(one)?.done ?? []
      expect(cell).toMatchObject({
        from: { typed: { value: 'mine' } },
        to: { typed: { value: null } },
      })
      expect(shownAt(one, 'r1', 'material')).toBeNull()
      redo(one)
      const [again] = noticeOf(one)?.done ?? []
      expect(again).toMatchObject({
        from: { typed: { value: null } },
        to: { typed: { value: 'mine' } },
      })
      await answerAll(one)
      expect(pair(one)).toEqual(['4', 'mine'])
    })
  })

  it.each([
    ['and the first undoing is done', undefined],
    ['and the first undoing falls', { day: 'theirs' }],
  ])(
    'the size emptied once more behind the emptied cell, while an undoing waits after both: it stays empty (%s)',
    async (_name, theirs) => {
      const one = await ruled({ day: 'D0' })
      await saved(one, 'r1', 'day', 'D1')
      if (theirs !== undefined) one.server.byOther('r1', theirs)
      undo(one)
      one.write('r1', 'size', null)
      one.write('r1', 'material', null)
      one.write('r1', 'heat', 'H1')
      undo(one)
      one.write('r1', 'size', null)
      expect([shownAt(one, 'r1', 'size'), shownAt(one, 'r1', 'material')]).toEqual([null, null])
      await answerAll(one)
      expect(pair(one)).toEqual([null, null])
      expect(one.store.seen().problems).toEqual([])
    },
  )

  it.each([
    ['it was undone', true, ['1', 'M1'], ['cell']],
    ['it was not', false, ['4', 'M4'], []],
  ])(
    'nobody knows whether the size was undone: what is shown beside it is not taken for no change (%s)',
    async (_name, isDone, stands, asks) => {
      const one = await ruled()
      await saved(one, 'r1', 'size', '4')
      const asItWasRead = one.at('r1', 'material')
      undo(one)
      // it is undone, and nobody hears of it
      if (isDone) await one.lastUndo().reach()
      for (let i = 0; i < 5; i += 1) {
        await one.lastUndo().answer(failure('internal_error'))
        await one.clock.pass(15_000)
      }
      expect(codeOf(one)).toBe('undo_unknown')
      one.store.write(asItWasRead, { text: 'M4', value: 'M4' })
      expect(one.calls).toHaveLength(2)
      await one.last().answer()
      expect(pair(one)).toEqual(stands)
      expect(one.store.seen().problems.map(({ trouble }) => trouble?.asks)).toEqual(asks)
    },
  )

  it('what was typed before both waits to be undone: typed over, only the last one goes', async () => {
    const one = await ruled({ day: 'D0' })
    await saved(one, 'r1', 'day', 'D1')
    undo(one)
    one.write('r1', 'material', 'mine')
    one.write('r1', 'material', 'newer')
    await answerAll(one)
    expect(one.calls).toHaveLength(2)
    expect(pair(one)).toEqual(['1', 'newer'])
    undo(one)
    await one.lastUndo().answer()
    expect(pair(one)).toEqual(['1', 'M1'])
  })

  it('what waits to be undone in another record is nothing between: typed over, only the last one goes', async () => {
    const one = await ruled()
    one.write('r2', 'size', '4', OTHER_VIEW)
    await one.last().answer()
    one.write('r1', 'day', 'D1')
    one.write('r1', 'material', 'mine')
    one.store.undo(OTHER_VIEW)
    one.write('r1', 'material', 'newer')
    await one.last().answer()
    await one.last().answer()
    await one.lastUndo().answer()
    expect(one.calls.filter(({ id }) => id === 'r1')).toHaveLength(2)
    expect([pair(one), stored(one.server, 'r2', 'size')]).toEqual([['1', 'newer'], '1'])
  })

  it('a size and the cell emptied, both twice, while an undoing of the size waits: it stays empty', async () => {
    const one = await ruled({ day: 'D0' })
    await saved(one, 'r1', 'size', '6')
    one.server.byOther('r1', { size: '9' })
    one.refresh()
    undo(one)
    one.write('r1', 'size', '1')
    undo(one)
    one.write('r1', 'material', null)
    one.write('r1', 'size', '1')
    one.write('r1', 'material', null)
    await answerAll(one)
    expect(pair(one)[1]).toBeNull()
    expect(shownAt(one, 'r1', 'material')).toBeNull()
  })

  // Section 6: what stood there was of a size that is not there any more.
  describe('somebody else has changed the size since something was typed beside it', () => {
    const retyped = async (value: string | null = 'mine'): Promise<Held> => {
      const one = await ruled({ day: 'D0' })
      one.server.rules.again = (_spot, old, { size }) =>
        old?.startsWith('M') === true ? `M${size ?? ''}` : old
      await saved(one, 'r1', 'day', 'D1')
      await saved(one, 'r1', 'material', value)
      one.server.byOther('r1', { size: '9' })
      if (value === null) one.server.byOther('r1', { material: null })
      one.refresh()
      return one
    }
    const told = (one: Held): unknown => {
      const { stayed, done, instead } = noticeOf(one) ?? {}
      return { stayed, done, instead }
    }
    const M9 = { spot: SPOTS.material, to: { value: 'M9' } }

    it('undone, the value of the rule stands there: that is told, and the step goes on', async () => {
      const one = await retyped()
      for (const [press, stands] of [
        [undo, 'M9'],
        [redo, 'mine'],
        [undo, 'M9'],
      ] as const) {
        press(one)
        await one.lastUndo().answer()
        expect(pair(one)).toEqual(['9', stands])
        expect(shownAt(one, 'r1', 'material')).toBe(stands)
        expect(one.store.seen().problems).toEqual([])
        expect(noticeOf(one)?.stayed).toBeNull()
        if (press === redo) expect(noticeOf(one)).not.toHaveProperty('instead')
        expect(seenIn(one)).toMatchObject({ canUndo: true, canRedo: press === undo })
      }
    })

    it('the first time it says so itself; a press behind it is carried out', async () => {
      const one = await retyped()
      undo(one)
      await one.lastUndo().answer()
      const instead = { wasEmptied: false, isKnown: true }
      expect(told(one)).toEqual({ stayed: null, done: [M9], instead })
      redo(one)
      await one.lastUndo().answer()
      undo(one)
      undo(one)
      await one.lastUndo().answer()
      await one.lastUndo().answer()
      expect([stored(one.server, 'r1', 'day'), ...pair(one)]).toEqual(['D0', '9', 'M9'])
    })

    it('typed there while it waits: that is written over it, and nobody is asked', async () => {
      const one = await retyped()
      undo(one)
      one.write('r1', 'material', 'newer')
      await one.lastUndo().answer()
      // what they look at is what they have typed since
      expect(noticeOf(one)).toBeNull()
      await one.last().answer()
      expect(pair(one)).toEqual(['9', 'newer'])
      expect(one.store.seen().problems).toEqual([])
    })

    it('it was emptied: that is told, and not that something typed was removed', async () => {
      const one = await retyped(null)
      undo(one)
      await one.lastUndo().answer()
      const instead = { wasEmptied: true, isKnown: true }
      expect(told(one)).toEqual({ stayed: null, done: [M9], instead })
    })

    it('the answer was lost: undone, and nobody says whose value it is', async () => {
      const one = await retyped()
      undo(one)
      await one.lastUndo().reach()
      await one.lastUndo().answer(failure('network_error'))
      await one.clock.pass(2000)
      await one.lastUndo().answer()
      const instead = { wasEmptied: false, isKnown: false }
      expect(told(one)).toEqual({ stayed: null, done: [M9], instead })
      redo(one)
      await one.lastUndo().answer()
      expect(pair(one)).toEqual(['9', 'mine'])
    })

    it('undone the second time, that value is what stood there before', async () => {
      const one = await retyped()
      for (const press of [undo, redo]) {
        press(one)
        await one.lastUndo().answer()
      }
      undo(one)
      await one.lastUndo().reach()
      await one.lastUndo().answer(failure('network_error'))
      await one.clock.pass(2000)
      await one.lastUndo().answer()
      const from = { value: 'mine' }
      expect(told(one)).toEqual({ stayed: null, done: [{ ...M9, from }], instead: undefined })
    })

    it('the rights change meanwhile: no value is told', async () => {
      const one = await retyped()
      undo(one)
      one.store.forgetRead()
      await one.lastUndo().answer()
      expect(told(one)).toEqual({ stayed: null, done: [], instead: undefined })
      expect(noticeOf(one)?.record).toBeNull()
    })
  })
})
