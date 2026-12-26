import { describe, expect, it } from 'vitest'
import type { RulesNews } from './rules-step.ts'
import {
  codeOf,
  held,
  noticeOf,
  redo,
  saved,
  seenIn,
  stored,
  undo,
  type Held,
} from './test-held.ts'
import { failure, OTHER_VIEW, VIEW } from './test-writes.ts'

// The rules of a table were put to the records that stand by the strip over it, and that is undone with Ctrl+Z
// (decision 0029, "Uygula"dan sonra Ctrl+Z): a strip that says what the test tells it to. With the real one it is in
// standing/undo-rules-random.test.ts.

type News = RulesNews extends infer One ? (One extends RulesNews ? Omit<One, 'id'> : never) : never

interface World extends Held {
  readonly says: (news: News, id?: string, view?: string) => void
  /** So often it was asked to undo it, by the ids. */
  readonly asked: string[]
  /** Whether it is at something else. */
  isBusy: boolean
}
async function world(): Promise<World> {
  const one = await held({ day: 'D0' })
  const all: World = {
    ...one,
    asked: [],
    isBusy: false,
    says: (news, id = 'a1', view = VIEW.id) => {
      one.store.ruled(view, { ...news, id }, () => {
        if (all.isBusy) return false
        all.asked.push(id)
        all.says({ is: 'undoing' }, id)
        return true
      })
    },
  }
  return all
}
const APPLIED = { is: 'applied', operation: 'op-1' } as const
/** A rule was typed, and then all of them were put to the records. */
async function applied(): Promise<World> {
  const all = await world()
  await saved(all, 'r1', 'day', 'D1')
  all.says({ is: 'applying' })
  all.says(APPLIED)
  return all
}
const DONE = { is: 'undone', reverted: 312, skipped: 0 } as const

describe('Ctrl+Z after the rules were put to the records', () => {
  it('undoes that, by the strip, and only then what was typed before it', async () => {
    const all = await applied()
    undo(all)
    expect([all.asked, all.undos]).toEqual([['a1'], []])
    expect(codeOf(all)).toBe('rules_undoing')
    all.says(DONE)
    expect(noticeOf(all)).toMatchObject({ stayed: null, record: null, rules: { skipped: 0 } })
    expect(stored(all.server, 'r1', 'day')).toBe('D1')
    undo(all)
    await all.lastUndo().answer()
    expect(stored(all.server, 'r1', 'day')).toBe('D0')
    expect(all.asked).toEqual(['a1'])
  })

  it('goes no further while it is being undone, however often it is pressed', async () => {
    const all = await applied()
    for (let i = 0; i < 4; i += 1) undo(all)
    redo(all)
    expect([all.asked, all.undos, codeOf(all)]).toEqual([['a1'], [], 'rules_undoing'])
    all.says(DONE)
    expect(all.undos).toEqual([])
  })

  it('does nothing while they are still being put to them, and says so', async () => {
    const all = await world()
    await saved(all, 'r1', 'day', 'D1')
    all.says({ is: 'applying' })
    undo(all)
    expect([all.asked, all.undos, codeOf(all)]).toEqual([[], [], 'rules_applying'])
    all.says(APPLIED)
    // nobody has asked for it since: it is not undone by itself
    expect([all.asked, seenIn(all).canUndo]).toEqual([[], true])
    // and it is not told any more that it is on its way
    expect(noticeOf(all)).toBeNull()
  })

  it('does nothing while nobody knows whether they were, as long as the strip can find out', async () => {
    const all = await world()
    await saved(all, 'r1', 'day', 'D1')
    all.says({ is: 'applying' })
    all.says({ is: 'unsure', canRetry: true })
    for (let i = 0; i < 3; i += 1) undo(all)
    expect([all.asked, all.undos, codeOf(all)]).toEqual([[], [], 'rules_unsure'])
    // "Yeniden dene": the same request, and it is the last thing they have done
    all.says({ is: 'applying' })
    all.says(APPLIED)
    undo(all)
    expect(all.asked).toEqual(['a1'])
  })

  it('says once that nobody will know any more, and the press after that is for what is older', async () => {
    const all = await world()
    await saved(all, 'r1', 'day', 'D1')
    all.says({ is: 'applying' })
    all.says({ is: 'unsure', canRetry: true })
    all.says({ is: 'unsure', canRetry: false })
    undo(all)
    expect([all.undos, codeOf(all)]).toEqual([[], 'rules_lost'])
    undo(all)
    expect(all.undos).toHaveLength(1)
  })

  // As with a deletion nobody knows the end of: whoever presses fast must not come further than whoever looks each time.
  describe.each(['rules', 'deletion'] as const)(
    'what is lost (%s), with a rule typed since',
    (what) => {
      async function lost(): Promise<World> {
        const all = await world()
        await saved(all, 'r1', 'day', 'D1')
        if (what === 'deletion')
          all.store.removed({ view: VIEW, record: 'r3', operation: null }, all.store.turn())
        else {
          all.says({ is: 'applying' })
          all.says({ is: 'unsure', canRetry: true })
        }
        await saved(all, 'r2', 'day', 'D2')
        if (what === 'rules') all.says({ is: 'unsure', canRetry: false })
        return all
      }
      const code = what === 'rules' ? 'rules_lost' : 'deletion_unsure'
      const days = (all: World): unknown => ['r1', 'r2'].map((id) => stored(all.server, id, 'day'))

      it.each([2, 3, 4])('pressed %i times at once: nothing older is undone', async (presses) => {
        const all = await lost()
        for (let i = 0; i < presses; i += 1) undo(all)
        await all.lastUndo().answer()
        expect([days(all), all.undos.length, all.asked]).toEqual([['D1', 'D0'], 1, []])
        expect([codeOf(all), noticeOf(all)?.passedOver]).toEqual([code, presses > 2 ? 1 : 0])
        // told once, and the press after that is for what is older
        undo(all)
        await all.lastUndo().answer()
        expect(days(all)).toEqual(['D0', 'D0'])
      })

      it('pressed one after the other: the second is only told', async () => {
        const all = await lost()
        undo(all)
        await all.lastUndo().answer()
        undo(all)
        expect([days(all), all.undos.length, codeOf(all)]).toEqual([['D1', 'D0'], 1, code])
        undo(all)
        await all.lastUndo().answer()
        expect(days(all)).toEqual(['D0', 'D0'])
      })
    },
  )

  it('is for what is older at once where nothing was written', async () => {
    const all = await world()
    await saved(all, 'r1', 'day', 'D1')
    all.says({ is: 'applying' })
    all.says({ is: 'not_applied' })
    undo(all)
    expect([all.asked, all.undos.length]).toEqual([[], 1])
  })

  it('nothing goes past an undoing nobody knows the end of', async () => {
    const all = await applied()
    undo(all)
    all.says({ is: 'undo_unsure', canRetry: true })
    expect(codeOf(all)).toBe('rules_undo_unsure')
    undo(all)
    redo(all)
    expect([all.asked, all.undos, codeOf(all)]).toEqual([['a1'], [], 'rules_undo_unsure'])
  })

  it('without a strip that finds out what came of the undoing it is asked for anew', async () => {
    const all = await applied()
    undo(all)
    all.says({ is: 'undo_unsure', canRetry: false })
    expect(codeOf(all)).toBe('rules_undo_lost')
    undo(all)
    all.says({ is: 'undone_before' })
    expect([all.asked, all.undos, codeOf(all)]).toEqual([['a1', 'a1'], [], 'rules_before'])
  })

  it('sends nobody to a button that has gone', async () => {
    const all = await applied()
    undo(all)
    all.says({ is: 'undo_unsure', canRetry: true })
    all.says({ is: 'not_undone' })
    expect(noticeOf(all)).toBeNull()
    all.says({ is: 'applying' }, 'a2')
    all.says({ is: 'unsure', canRetry: true }, 'a2')
    undo(all)
    expect(codeOf(all)).toBe('rules_unsure')
    all.says({ is: 'unsure', canRetry: false }, 'a2')
    expect(noticeOf(all)).toBeNull()
  })

  it('asks once more where nothing was undone', async () => {
    const all = await applied()
    undo(all)
    all.says({ is: 'not_undone' })
    expect(codeOf(all)).toBe('rules_nothing_done')
    undo(all)
    expect([all.asked, all.undos]).toEqual([['a1', 'a1'], []])
  })

  it.each([
    [{ is: 'undone', reverted: 0, skipped: 3 }, 'rules_none_left'],
    [{ is: 'undone_before' }, 'rules_before'],
    [{ is: 'undo_refused' }, 'rules_refused'],
  ] as const)('says that there is nothing to undo any more: %o', async (news, code) => {
    const all = await applied()
    undo(all)
    all.says(news)
    expect([codeOf(all), all.undos, seenIn(all).canRedo]).toEqual([code, [], false])
    undo(all)
    expect([all.asked.length, all.undos.length]).toEqual([1, 1])
  })

  it('stays where it is while the strip is at something else', async () => {
    const all = await applied()
    all.isBusy = true
    undo(all)
    expect([codeOf(all), all.undos]).toEqual(['rules_busy', []])
    all.isBusy = false
    undo(all)
    expect(all.asked).toEqual(['a1'])
  })

  it('says how many did not go back completely', async () => {
    const all = await applied()
    undo(all)
    all.says({ is: 'undone', reverted: 300, skipped: 12 })
    expect(noticeOf(all)?.rules).toEqual({ step: 'a1', skipped: 12 })
  })
})

describe('with what is typed besides', () => {
  it('that comes first when it was typed after it, and it goes back all the same', async () => {
    const all = await applied()
    await saved(all, 'r2', 'day', 'D2')
    undo(all)
    expect(all.asked).toEqual([])
    await all.lastUndo().answer()
    undo(all)
    expect([all.asked, all.undos.length]).toEqual([['a1'], 1])
  })

  it('that waits for it is not undone by a press for the rules, and the rules wait for a press before them', async () => {
    const all = await applied()
    await saved(all, 'r2', 'day', 'D2')
    // the first is on its way; the second is for the rules, and nobody goes past those
    for (let i = 0; i < 4; i += 1) undo(all)
    expect([all.asked, all.undos.length]).toEqual([[], 1])
    // it waits in the line of no record
    expect([...all.store.seen().unsettled]).toEqual(['r2'])
    await all.lastUndo().answer()
    expect([all.asked, all.undos.length]).toEqual([['a1'], 1])
    all.says(DONE)
    expect([stored(all.server, 'r1', 'day'), all.undos.length]).toEqual(['D1', 1])
  })

  it('is not undone when the one before it was not', async () => {
    const all = await applied()
    await saved(all, 'r2', 'day', 'D2')
    undo(all)
    undo(all)
    await all.lastUndo().answer(failure('forbidden'))
    expect([all.asked, noticeOf(all)?.passedOver]).toEqual([[], 1])
  })

  it('typed while it is being undone it is newer', async () => {
    const all = await applied()
    undo(all)
    await saved(all, 'r2', 'day', 'D2')
    undo(all)
    await all.lastUndo().answer()
    expect(stored(all.server, 'r2', 'day')).toBe('D0')
    undo(all)
    expect([codeOf(all), all.undos.length]).toEqual(['rules_undoing', 1])
  })

  it('takes away what could be done again, like anything new', async () => {
    const all = await world()
    await saved(all, 'r1', 'day', 'D1')
    undo(all)
    await all.lastUndo().answer()
    all.says({ is: 'applying' })
    all.says(APPLIED)
    expect(seenIn(all)).toMatchObject({ canUndo: true, canRedo: false, notice: null })
  })

  it('is a step of the table whose strip it was, and of no other', async () => {
    const all = await applied()
    all.store.undo(OTHER_VIEW)
    expect([all.asked, seenIn(all, OTHER_VIEW).notice?.stayed?.code]).toEqual([[], 'none'])
  })
})

describe('undone in the strip', () => {
  it('Ctrl+Z is for what is older, and does not undo it twice', async () => {
    const all = await applied()
    all.says({ is: 'undoing' })
    undo(all)
    expect([all.asked, all.undos, codeOf(all)]).toEqual([[], [], 'rules_undoing'])
    all.says(DONE)
    undo(all)
    expect([all.asked, all.undos.length]).toEqual([[], 1])
  })

  it('is not asked for again by a press that waited behind another one until then', async () => {
    const all = await applied()
    await saved(all, 'r2', 'day', 'D2')
    undo(all)
    undo(all)
    all.says({ is: 'undoing' })
    all.says(DONE)
    await all.lastUndo().answer()
    expect([all.asked, all.undos.length, codeOf(all)]).toEqual([[], 1, 'no_longer'])
    undo(all)
    await all.lastUndo().answer()
    expect(stored(all.server, 'r1', 'day')).toBe('D0')
  })

  it('and is told of to such a press when it is still going on', async () => {
    const all = await applied()
    await saved(all, 'r2', 'day', 'D2')
    undo(all)
    undo(all)
    all.says({ is: 'undoing' })
    await all.lastUndo().answer()
    expect([all.asked, codeOf(all)]).toEqual([[], 'rules_undoing'])
    all.says({ ...DONE, skipped: 12 })
    expect(noticeOf(all)).toMatchObject({ stayed: null, rules: { skipped: 12 } })
  })

  it('what is undone after it is done again before it', async () => {
    const all = await applied()
    all.says({ is: 'undoing' })
    all.says(DONE)
    undo(all)
    await all.lastUndo().answer()
    redo(all)
    await all.lastUndo().answer()
    expect(stored(all.server, 'r1', 'day')).toBe('D1')
  })

  it('says nothing under the table to whoever has not pressed there', async () => {
    const all = await applied()
    all.says({ is: 'undoing' })
    all.says(DONE)
    expect(noticeOf(all)).toBeNull()
  })
})

describe('Ctrl+Y', () => {
  it('does not put them to the records again: it says where, and goes no further', async () => {
    const all = await applied()
    await saved(all, 'r2', 'day', 'D2')
    undo(all)
    await all.lastUndo().answer()
    undo(all)
    all.says(DONE)
    for (let i = 0; i < 3; i += 1) redo(all)
    expect([codeOf(all), all.undos.length, seenIn(all).canRedo]).toEqual(['rules_again', 1, false])
    expect(stored(all.server, 'r2', 'day')).toBe('D0')
  })

  it('does again what was undone after it, and then stops at it: from there on without a button', async () => {
    const all = await applied()
    undo(all)
    expect(seenIn(all).canRedo).toBe(false)
    all.says(DONE)
    expect(seenIn(all).canRedo).toBe(false)
    undo(all)
    await all.lastUndo().answer()
    expect(seenIn(all).canRedo).toBe(true)
    redo(all)
    await all.lastUndo().answer()
    expect(stored(all.server, 'r1', 'day')).toBe('D1')
    expect(seenIn(all).canRedo).toBe(false)
    redo(all)
    expect([codeOf(all), all.undos.length]).toEqual(['rules_again', 2])
  })
})

it('is still there when the rights have changed, and names nothing', async () => {
  const all = await applied()
  all.store.forgetRead()
  undo(all)
  all.says(DONE)
  expect([all.asked, noticeOf(all)?.record]).toEqual([['a1'], null])
})

it('is still as far as it was when the rights have changed', async () => {
  const all = await world()
  await saved(all, 'r1', 'day', 'D1')
  all.says({ is: 'applying' })
  all.says({ is: 'unsure', canRetry: true })
  all.store.forgetRead()
  undo(all)
  expect([all.undos, codeOf(all)]).toEqual([[], 'rules_unsure'])
})

it('is still there when all that waits is left, and is of nobody once it is over', async () => {
  const all = await world()
  await saved(all, 'r1', 'day', 'D1')
  all.says({ is: 'applying' })
  all.store.dropAll()
  // nothing of it is known to be written yet
  undo(all)
  expect([all.undos, codeOf(all)]).toEqual([[], 'rules_applying'])
  all.says(APPLIED)
  all.store.stop()
  undo(all)
  expect(all.asked).toEqual([])
})
