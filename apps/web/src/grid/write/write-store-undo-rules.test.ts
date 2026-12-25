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
import { SPOTS } from './test-writes.ts'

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
})
