import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiResult } from '../api/contract.ts'
import type { ReadRecord, WroteRecord } from '../api/records-client.ts'
import {
  held,
  noticeOf,
  redo,
  saved,
  seenIn,
  stored,
  undo,
  type Held,
} from '../grid/write/test-held.ts'
import { answer, erase, isDeleted, readOf } from '../grid/write/test-window.ts'
import { failure, PERSON, VIEW } from '../grid/write/test-writes.ts'
import { HOLD_MS } from '../ui/hold.ts'
import {
  createRestoringRun,
  type RestoringOptions,
  type RestoringRun,
  type RowStage,
} from './restoring-run.ts'

// Bringing records back from the bin (decision 0023, NK-3 §3): once however they press, never said to be back, or not to
// be, when nobody knows, and always the last thing they have done.

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})
const pass = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)
const PAUSE_MS = 1_000

interface Asked extends Held {
  readonly run: RestoringRun
  readonly sent: { readonly record: string; readonly requestId: string }[]
  /** What the next requests are answered; after them the server does as it does. */
  readonly answers: (ApiResult<WroteRecord> | 'lost after it was done')[]
  readonly told: string[]
  readonly press: (record?: string) => void
  /** Another window, with a list from before. */
  readonly again: () => RestoringRun
  readonly stage: (record?: string) => RowStage | undefined
  /** The next answers wait for it. */
  hold: Promise<void> | null
  /** Nor is the record itself read. */
  isSilent: boolean
  /** What the next looks at a record are answered. */
  readonly reads: (ApiResult<ReadRecord> | Promise<ApiResult<ReadRecord>>)[]
}
/** Others have deleted r1, r2 and r3; `before` that. */
async function asked(before?: (one: Held) => Promise<void>): Promise<Asked> {
  const one = await held({ day: 'D0' })
  one.server.rights.canDelete = true
  one.refresh()
  await before?.(one)
  for (const id of ['r1', 'r2', 'r3']) one.server.remove(id)
  const sent: Asked['sent'] = []
  const answers: Asked['answers'] = []
  const told: string[] = []
  let ids = 0
  const options: RestoringOptions = {
    ...{ store: one.store, view: VIEW },
    newId: () => {
      ids += 1
      return `request-${String(ids - 1)}`
    },
    send: async (record, requestId) => {
      sent.push({ record, requestId })
      const next = answers.shift()
      const send = (): Promise<ApiResult<WroteRecord>> =>
        one.server.bringBack('', '', record, { requestId, person: PERSON, columns: VIEW.columns })
      await all.hold
      if (next === undefined) return send()
      if (next !== 'lost after it was done') return next
      await send()
      return failure('network_error')
    },
    read: (record) =>
      Promise.resolve(
        all.reads.shift() ?? (all.isSilent ? failure('network_error') : readOf(one, record)),
      ),
    onSession: (whose) => {
      told.push(`session: ${whose}`)
      return Promise.resolve()
    },
    onReturned: (isGone) => told.push(isGone ? 'read where it stands' : 'read again'),
    onEnd: () => told.push('closed'),
  }
  const run = createRestoringRun(options)
  const all: Asked = {
    ...{ ...one, run, sent, answers, told, hold: null, isSilent: false, reads: [] },
    press: (record = 'r1') => {
      run.press({ id: record, key: `A / ${record}` })
    },
    again: () => createRestoringRun(options),
    stage: (record = 'r1') => run.seen().stages.get(record),
  }
  return all
}

describe('the press', () => {
  it('brings it back once, however often they press; "Undo" is about that and asks first', async () => {
    const one = await asked((store) => saved(store, 'r2', 'day', 'D1'))
    one.press()
    one.press()
    await pass(0)
    one.press()
    await pass(60_000)
    expect(one.sent).toEqual([{ record: 'r1', requestId: 'request-0' }])
    expect(one.stage()).toMatchObject({ is: 'back', lost: [] })
    expect([isDeleted(one), one.told]).toEqual([false, ['read again']])
    expect(noticeOf(one)).toMatchObject({ record: 'r1', moved: 'return', stayed: null })
    undo(one)
    expect(seenIn(one).question).toMatchObject({ record: 'r1' })
    expect([one.undos.length, isDeleted(one)]).toEqual([0, false])
    answer(one)
    await one.lastUndo().answer()
    expect(isDeleted(one)).toBe(true)
  })

  it('is not taken while what stands there has only just come, and each one makes that longer', async () => {
    const one = await asked()
    one.run.moved()
    expect(one.run.seen().isHeld).toBe(true)
    one.press()
    await pass(HOLD_MS - 1)
    one.press()
    await pass(HOLD_MS - 1)
    one.press()
    expect(one.sent).toEqual([])
    await pass(HOLD_MS)
    expect(one.run.seen().isHeld).toBe(false)
    one.press()
    await pass(0)
    expect(one.sent).toHaveLength(1)
  })

  it('on one and on the next: one after the other, and "Undo" takes the last of them first', async () => {
    const one = await asked()
    let go = (): void => undefined
    one.hold = new Promise((resolve) => {
      go = resolve
    })
    one.press('r2')
    one.press('r1')
    await pass(0)
    expect(one.sent.map(({ record }) => record)).toEqual(['r2'])
    expect([one.stage('r2')?.is, one.stage('r1')?.is]).toEqual(['sent', 'sent'])
    go()
    await pass(0)
    expect(one.server.moves).toEqual(['r2 there', 'r1 there'])
    undo(one)
    expect(seenIn(one).question?.record).toBe('r1')
  })

  it('waits for what they did with it before', async () => {
    const one = await held({ day: 'D0' })
    one.server.rights.canDelete = true
    one.refresh()
    await erase(one, 'r1')
    // on its way, without an answer
    undo(one)
    const sent: string[] = []
    const run = createRestoringRun({
      ...{ store: one.store, view: VIEW, onReturned: () => undefined, onEnd: () => undefined },
      send: (record) => {
        sent.push(record)
        return Promise.resolve(failure('network_error'))
      },
      onSession: () => Promise.resolve(),
      read: (record) => Promise.resolve(readOf(one, record)),
    })
    run.press({ id: 'r1', key: '' })
    await pass(60_000)
    expect(sent).toEqual([])
    expect(run.seen().stages.get('r1')).toEqual({ is: 'refused', reason: 'saving' })
  })
})

describe('it does not come back', () => {
  it.each(['key_taken', 'target_deleted', 'forbidden', 'project_archived'] as const)(
    '%s: that is said, the others are held for a moment, and another press asks anew',
    async (code) => {
      const one = await asked()
      one.answers.push(failure(code))
      one.press()
      await pass(0)
      expect(one.stage()).toEqual({ is: 'refused', reason: code })
      expect([noticeOf(one), one.told]).toEqual([null, []])
      // what is said has moved the rows under it
      one.press('r2')
      expect(one.stage('r2')).toBeUndefined()
      await pass(HOLD_MS)
      one.press()
      expect(one.stage()).toEqual({ is: 'sent', after: { is: 'refused', reason: code } })
      await pass(0)
      expect(one.sent.map(({ requestId }) => requestId)).toEqual(['request-0', 'request-1'])
      expect(one.stage()?.is).toBe('back')
    },
  )

  it('somebody else has brought it back: it is there, the rows are read again, and it is nothing they did', async () => {
    const one = await asked()
    one.server.backByOther('r1')
    one.press()
    await pass(0)
    expect([one.stage(), one.told]).toEqual([{ is: 'there' }, ['read again']])
    expect(noticeOf(one)).toBeNull()
    undo(one)
    expect(seenIn(one).question).toBeNull()
    one.press()
    await pass(0)
    expect(one.sent).toHaveLength(1)
  })

  it('without one of its links it says which', async () => {
    const one = await asked()
    const lost = [
      { id: 'r1', path: 'wps' },
      { id: 'r1', path: 'wps' },
      { id: 'other', path: 'no' },
    ]
    const wrote = { operationId: 'op', record: null, warnings: [], notRestored: lost }
    one.answers.push({ ok: true, data: wrote })
    one.press()
    await pass(0)
    expect(one.stage()).toEqual({ is: 'back', key: 'A / r1', lost: ['wps'] })
  })
})

describe('no answer', () => {
  it('it was done all the same: the same request is answered with that', async () => {
    const one = await asked()
    one.answers.push('lost after it was done')
    one.press()
    await pass(PAUSE_MS)
    expect(one.sent.map(({ requestId }) => requestId)).toEqual(['request-0', 'request-0'])
    expect([one.server.moves, one.stage()?.is]).toEqual([['r1 there'], 'back'])
  })

  it('busy: it goes again by itself, as the same request', async () => {
    const one = await asked()
    one.answers.push(failure('service_busy'))
    one.press()
    await pass(3_000)
    expect(new Set(one.sent.map(({ requestId }) => requestId)).size).toBe(1)
    expect([one.sent.length, one.stage()?.is]).toEqual([2, 'back'])
  })

  async function unknown(): Promise<Asked> {
    const one = await asked()
    one.isSilent = true
    one.answers.push('lost after it was done', failure('network_error'))
    one.press()
    await pass(PAUSE_MS)
    expect(one.stage()).toEqual({ is: 'unknown' })
    await pass(HOLD_MS)
    return one
  }

  it('but the record is there: the same request says by what, and "Undo" is about that', async () => {
    const one = await asked()
    one.answers.push('lost after it was done', failure('network_error'))
    one.press()
    await pass(PAUSE_MS)
    expect([one.stage()?.is, one.server.moves, one.sent.length]).toEqual(['back', ['r1 there'], 3])
    undo(one)
    expect(seenIn(one).question).toMatchObject({ record: 'r1' })
  })

  it('it is there, and the request has no answer still: back, and "Undo" goes past nothing', async () => {
    const one = await asked(async (store) => {
      await erase(store, 'r1')
    })
    one.answers.push('lost after it was done', failure('network_error'), failure('network_error'))
    one.press()
    await pass(PAUSE_MS)
    expect(one.stage()).toMatchObject({ is: 'back' })
    expect(noticeOf(one)).toMatchObject({ record: 'r1', moved: 'return', stayed: null })
    // it is drawn as any other row again
    expect(one.store.seen().deleted.has('r1')).toBe(false)
    // that it is there is known also when its name is not to be shown any more
    one.store.forgetRead()
    undo(one)
    expect(noticeOf(one)).toMatchObject({ stayed: { code: 'back_unanswered' } })
    expect(one.undos).toEqual([])
  })

  it('it is there, and somebody has deleted it since: nobody knows of it any more', async () => {
    const one = await asked()
    one.answers.push('lost after it was done', failure('network_error'), failure('network_error'))
    one.press()
    await pass(PAUSE_MS)
    one.server.remove('r1')
    one.store.foundDeleted('r1')
    one.store.forgetRead()
    undo(one)
    expect(noticeOf(one)).toMatchObject({ stayed: { code: 'return_unsure' } })
  })

  it('it is there, but by somebody else: that is said, and it is nothing they did', async () => {
    const one = await asked()
    one.answers.push(failure('network_error'), failure('network_error'))
    one.press()
    one.server.backByOther('r1')
    await pass(PAUSE_MS)
    expect([one.stage(), one.sent.length, noticeOf(one)]).toEqual([{ is: 'there' }, 3, null])
  })

  it('looking at it takes five seconds at most, and a busy server is asked again', async () => {
    const one = await asked()
    one.answers.push(failure('network_error'), failure('network_error'))
    one.reads.push(new Promise(() => undefined))
    one.press()
    await pass(PAUSE_MS + 4_999)
    expect(one.stage()?.is).toBe('sent')
    await pass(1)
    expect(one.stage()).toEqual({ is: 'unknown' })
    one.answers.push('lost after it was done', failure('network_error'))
    one.reads.push(failure('service_busy'))
    await pass(HOLD_MS)
    one.press()
    await pass(PAUSE_MS + 3_000)
    expect([one.stage()?.is, one.reads.length]).toEqual(['back', 0])
  })

  // What the server says before it looks whether it has done it already
  it.each(['forbidden', 'project_archived'] as const)(
    'tried again, and %s now: that says nothing of the one before',
    async (code) => {
      const one = await unknown()
      one.answers.push(failure(code))
      one.press()
      await pass(PAUSE_MS)
      expect(one.stage()).toEqual({ is: 'unknown' })
      one.run.close()
      undo(one)
      expect(noticeOf(one)).toMatchObject({ way: 'undo', stayed: { code: 'return_unsure' } })
    },
  )

  it('and it is still in the bin: that is said, and nothing is told as done; again it is the same request', async () => {
    const one = await asked()
    one.answers.push(failure('network_error'), failure('network_error'))
    one.press()
    await pass(PAUSE_MS)
    expect(one.stage()).toEqual({ is: 'refused', reason: 'unanswered' })
    await pass(HOLD_MS)
    one.press()
    await pass(0)
    expect(new Set(one.sent.map(({ requestId }) => requestId))).toEqual(new Set(['request-0']))
    expect([one.stage()?.is, one.server.moves]).toEqual(['back', ['r1 there']])
  })

  it.each(['close', 'leave'] as const)(
    'in the bin when it was looked at, and it comes late (%s): "Undo" stops there and leaves the older cell',
    async (how) => {
      const one = await asked((store) => saved(store, 'r2', 'day', 'D1'))
      one.answers.push(failure('network_error'), failure('network_error'))
      one.press()
      if (how === 'leave') one.run.leave()
      await pass(PAUSE_MS)
      one.run.close()
      expect(noticeOf(one)).toMatchObject({ record: 'r1', stayed: { code: 'still_in_bin' } })
      expect(one.told).toEqual(
        how === 'leave' ? ['closed', 'read where it stands'] : ['read again', 'closed'],
      )
      // the server comes to it only now
      const { requestId = '' } = one.sent[0] ?? {}
      const late = { requestId, person: PERSON, columns: VIEW.columns }
      await one.server.bringBack('', '', 'r1', late)
      expect(isDeleted(one)).toBe(false)
      undo(one)
      expect(noticeOf(one)).toMatchObject({ way: 'undo', stayed: { code: 'return_unsure' } })
      expect(one.undos).toEqual([])
    },
  )

  it('nobody knows: that is said; asked once more it is the same request', async () => {
    const one = await unknown()
    one.press()
    await pass(0)
    expect(new Set(one.sent.map(({ requestId }) => requestId))).toEqual(new Set(['request-0']))
    expect([one.stage()?.is, one.server.moves]).toEqual(['back', ['r1 there']])
    one.run.close()
    // told once: that it is back
    expect(noticeOf(one)).toMatchObject({ stayed: null, moved: 'return' })
  })

  it.each(['close', 'leave'] as const)(
    'left at that (%s), "Undo" says so and does not go on to what is older',
    async (how) => {
      const one = await unknown()
      one.run[how]()
      expect(one.told).toEqual(['read again', 'closed'])
      expect(noticeOf(one)).toMatchObject({ stayed: { code: 'return_unsure' } })
      undo(one)
      expect(noticeOf(one)).toMatchObject({ way: 'undo', stayed: { code: 'return_unsure' } })
      expect(one.undos).toEqual([])
    },
  )

  it('deleted again before the answer: it is not said to be back', async () => {
    const one = await asked()
    one.answers.push('lost after it was done')
    one.press()
    await pass(0)
    one.server.remove('r1')
    await pass(PAUSE_MS)
    expect(one.stage()).toEqual({ is: 'refused', reason: 'deleted_again' })
    expect(noticeOf(one)).toMatchObject({ stayed: { code: 'return_unsure' } })
  })
})

describe('the window is closed', () => {
  it('at once, with something on its way: the line says so, and then what came of it', async () => {
    const one = await asked()
    one.answers.push('lost after it was done')
    one.press()
    await pass(0)
    one.run.close()
    expect(one.told).toEqual(['closed'])
    expect(noticeOf(one)).toMatchObject({ record: 'r1', stayed: { code: 'returning' } })
    await pass(PAUSE_MS)
    expect(one.told).toEqual(['closed', 'read where it stands'])
    expect(noticeOf(one)).toMatchObject({ record: 'r1', moved: 'return', stayed: null })
    expect(one.store.returnedSince(VIEW.id, 0)).toEqual(['r1'])
    expect(one.store.returnedSince('another table', 0)).toEqual([])
    // closed by the browser as well, it is as if once
    one.run.close()
    one.run.leave()
    expect(one.told).toHaveLength(2)
    // gone again it is not missing in the list
    undo(one)
    answer(one)
    await one.lastUndo().answer()
    expect(one.store.returnedSince(VIEW.id, 0)).toEqual([])
  })

  it('of several what did not come back is said last: only one of them stays in the line', async () => {
    const one = await asked()
    one.answers.push(failure('key_taken'))
    one.press('r1')
    one.press('r3')
    one.run.close()
    await pass(0)
    expect(one.server.moves).toEqual(['r3 there'])
    expect(noticeOf(one)).toMatchObject({ record: 'r1', stayed: { code: 'not_returned' } })
    undo(one)
    expect(seenIn(one).question?.record).toBe('r3')
  })

  it('and somebody else has brought it back: that is said, and is nothing to be undone', async () => {
    const one = await asked((store) => saved(store, 'r2', 'day', 'D1'))
    one.server.backByOther('r1')
    one.press()
    one.run.close()
    await pass(0)
    expect(noticeOf(one)).toMatchObject({ record: 'r1', stayed: { code: 'returned_before' } })
    expect(one.told).toEqual(['closed', 'read where it stands'])
    expect(one.store.returnedSince(VIEW.id, 0)).toEqual(['r1'])
    undo(one)
    expect(one.lastUndo().record?.id).toBe('r2')
  })

  it('several did not come back: how many, and not the last of them alone', async () => {
    const one = await asked((store) => saved(store, 'r2', 'day', 'D1'))
    one.answers.push(failure('key_taken'))
    for (const id of ['r1', 'r2', 'r3']) one.press(id)
    one.run.close()
    one.answers.push(failure('key_taken'))
    await pass(0)
    expect(one.server.moves).toEqual(['r3 there'])
    expect(noticeOf(one)).toMatchObject({ many: 2, stayed: { code: 'not_returned' } })
    // and one of which nobody knows is no refusal
    const other = await asked()
    other.isSilent = true
    other.answers.push(failure('key_taken'), failure('network_error'), failure('network_error'))
    for (const id of ['r1', 'r2']) other.press(id)
    other.run.close()
    await pass(PAUSE_MS)
    expect(noticeOf(other)).toMatchObject({ many: 2, stayed: { code: 'return_unsure' } })
  })

  it('brought back by an older press of theirs: that is said, and not that somebody else has done it', async () => {
    const one = await asked((store) => saved(store, 'r2', 'day', 'D1'))
    let go = (): void => undefined
    one.hold = new Promise((resolve) => {
      go = resolve
    })
    one.press()
    await pass(0)
    one.run.close()
    const second = one.again()
    second.press({ id: 'r1', key: 'A / r1' })
    expect(second.seen().stages.get('r1')).toEqual({ is: 'refused', reason: 'saving' })
    expect(one.sent).toHaveLength(1)
    go()
    await pass(HOLD_MS)
    // the list in the second window still has it
    second.press({ id: 'r1', key: 'A / r1' })
    await pass(0)
    expect(second.seen().stages.get('r1')).toEqual({ is: 'back', key: 'A / r1', lost: [] })
    const third = one.again()
    third.press({ id: 'r1', key: 'A / r1' })
    third.close()
    await pass(0)
    expect(noticeOf(one)).toMatchObject({ record: 'r1', moved: 'return', stayed: null })
    undo(one)
    expect(seenIn(one).question?.record).toBe('r1')
    answer(one)
    await one.lastUndo().answer()
    undo(one)
    expect(one.lastUndo().record?.id).toBe('r2')
  })

  it('taken away with the page, what is on its way is still told, and what waited is done', async () => {
    const one = await asked()
    one.answers.push('lost after it was done')
    one.press('r1')
    one.press('r2')
    await pass(0)
    one.run.leave()
    await pass(PAUSE_MS)
    expect(one.server.moves).toEqual(['r1 there', 'r2 there'])
    expect(noticeOf(one)).toMatchObject({ record: 'r2', moved: 'return' })
    one.press('r3')
    await pass(0)
    expect(one.server.moves).toHaveLength(2)
  })

  it('what was typed since is undone first and done again, and it stays where it stood', async () => {
    const one = await asked((store) => saved(store, 'r2', 'day', 'D1'))
    let go = (): void => undefined
    one.hold = new Promise((resolve) => {
      go = resolve
    })
    one.press('r1')
    one.run.close()
    one.server.backByOther('r3')
    one.refresh()
    await saved(one, 'r3', 'day', 'SINCE')
    undo(one)
    await one.lastUndo().answer()
    undo(one)
    expect(noticeOf(one)).toMatchObject({ record: 'r1', stayed: { code: 'returning' } })
    go()
    await pass(0)
    // the answer is nothing they have done just now: what they undid can still be done again
    redo(one)
    await one.lastUndo().answer()
    expect(stored(one.server, 'r3', 'day')).toBe('SINCE')
    undo(one)
    await one.lastUndo().answer()
    undo(one)
    expect(seenIn(one).question?.record).toBe('r1')
  })

  it('the rights change on the way: it is still on its way, and nothing is named', async () => {
    const one = await asked((store) => saved(store, 'r2', 'day', 'D1'))
    one.hold = new Promise(() => undefined)
    one.press('r1')
    one.run.close()
    one.store.forgetRead()
    undo(one)
    expect(noticeOf(one)).toMatchObject({ stayed: { code: 'returning' } })
    expect([noticeOf(one)?.name, one.undos]).toEqual([undefined, []])
  })

  it('taken away with the page, "Undo" before the answer is about it, and not about what is older', async () => {
    const one = await asked((store) => saved(store, 'r2', 'day', 'D1'))
    let go = (): void => undefined
    one.hold = new Promise((resolve) => {
      go = resolve
    })
    one.press('r1')
    one.press('r3')
    await pass(0)
    one.run.leave()
    expect(one.store.seen().returning).toBe(2)
    for (const press of [undo, undo, redo, undo]) {
      press(one)
      expect(noticeOf(one)).toMatchObject({ record: 'r3', stayed: { code: 'returning' } })
    }
    expect([one.undos, seenIn(one).question]).toEqual([[], null])
    go()
    await pass(0)
    // now it is known, and each of them is one step
    expect(one.server.moves).toEqual(['r1 there', 'r3 there'])
    expect(one.store.seen().returning).toBe(0)
    for (const record of ['r3', 'r1']) {
      undo(one)
      expect(seenIn(one).question?.record).toBe(record)
      answer(one)
      await one.lastUndo().answer()
    }
    undo(one)
    expect(seenIn(one).question).toBeNull()
  })

  it.each([
    ['refused', [failure('key_taken')], false, 'not_returned'],
    [
      'still in the bin',
      [failure('network_error'), failure('network_error')],
      false,
      'still_in_bin',
    ],
    ['unknown', ['lost after it was done', failure('network_error')], true, 'return_unsure'],
  ] as const)(
    'taken away with the page, %s: that is said under the table, and older cells stay as long as it may be back',
    async (_name, answers, isSilent, code) => {
      const one = await asked((store) => saved(store, 'r2', 'day', 'D1'))
      one.answers.push(...answers)
      one.isSilent = isSilent
      one.press()
      one.run.leave()
      await pass(PAUSE_MS)
      expect(noticeOf(one)).toMatchObject({ record: 'r1', name: 'A / r1', stayed: { code } })
      if (code === 'not_returned') return
      undo(one)
      expect([noticeOf(one)?.stayed?.code, one.undos]).toEqual(['return_unsure', []])
    },
  )
})

describe('it is not theirs to do', () => {
  it('nobody is signed in any more: it goes there', async () => {
    const one = await asked()
    one.answers.push(failure('not_authenticated'))
    one.press('r1')
    one.press('r2')
    await pass(0)
    expect([one.told, one.sent.length, noticeOf(one)]).toEqual([
      ['closed', 'session: nobody'],
      1,
      null,
    ])
  })

  it('somebody else is: it is asked who, and where nobody can say, that nothing was done', async () => {
    const one = await asked()
    one.answers.push(failure('person_changed'))
    one.press('r1')
    one.press('r2')
    await pass(0)
    // the next one is not sent, and that is said as well
    expect([one.stage('r1'), one.stage('r2')]).toEqual([
      { is: 'refused', reason: 'person_changed' },
      { is: 'refused', reason: 'person_changed' },
    ])
    expect([one.told, one.sent.length, noticeOf(one)]).toEqual([['session: other'], 1, null])
  })

  it('and what waited to be asked again is still what nobody knows', async () => {
    const one = await asked()
    one.isSilent = true
    one.answers.push('lost after it was done', failure('network_error'))
    one.press('r1')
    await pass(PAUSE_MS)
    await pass(HOLD_MS)
    one.answers.push(failure('person_changed'))
    one.press('r2')
    one.press('r1')
    await pass(0)
    expect([one.stage('r2'), one.stage('r1')]).toEqual([
      { is: 'refused', reason: 'person_changed' },
      { is: 'unknown' },
    ])
    one.run.close()
    undo(one)
    expect(noticeOf(one)).toMatchObject({ record: 'r1', stayed: { code: 'return_unsure' } })
  })

  it('the page is left, and nobody is signed in any more: they are not sent there, and it is said', async () => {
    const one = await asked((store) => saved(store, 'r2', 'day', 'D1'))
    one.answers.push(failure('not_authenticated'))
    one.press('r1')
    one.press('r3')
    one.run.leave()
    await pass(0)
    expect([one.told, one.sent.length]).toEqual([['closed'], 1])
    expect(noticeOf(one)).toMatchObject({ record: 'r3', stayed: { code: 'not_returned' } })
    // neither of them is there to be undone
    undo(one)
    expect(one.lastUndo().record?.id).toBe('r2')
  })

  it('after an answer that was lost nobody knows of the one before', async () => {
    const one = await asked()
    one.answers.push('lost after it was done', failure('person_changed'))
    one.press()
    await pass(PAUSE_MS)
    expect(one.stage()).toEqual({ is: 'unknown' })
  })
})

describe('what it is called', () => {
  it('its number has changed since it was deleted: the new one is said', async () => {
    const one = await asked()
    const { server } = one
    one.answers.push({
      ok: true,
      data: {
        ...{ operationId: 'op', warnings: [] },
        record: { id: 'r1', version: 3, key: 'B / r1', closed: [], values: {} },
      },
    })
    server.backByOther('r1')
    one.press()
    await pass(0)
    expect(one.stage()).toEqual({ is: 'back', key: 'B / r1', lost: [] })
    expect(noticeOf(one)?.name).toBe('B / r1')
  })

  it.each(['not back', 'back'] as const)(
    '%s: by its name when the rights were read anew before the press, and by none after it',
    async (what) => {
      const ask = async (when: 'before' | 'after'): Promise<Asked> => {
        const one = await asked()
        if (what === 'not back') one.answers.push(failure('key_taken'))
        if (when === 'before') one.store.forgetRead()
        one.press()
        if (when === 'after') one.store.forgetRead()
        one.run.leave()
        await pass(0)
        return one
      }
      const isOfR1 = expect.stringContaining('r1') as unknown
      expect(noticeOf(await ask('before'))).toMatchObject({ record: 'r1', name: isOfR1 })
      const { record, name } = noticeOf(await ask('after')) ?? {}
      expect([record, name]).toEqual([null, undefined])
    },
  )
})

it('what they had typed into it before it was deleted is saved then, or said', async () => {
  const one = await asked()
  one.write('r1', 'day', 'D9')
  await one.last().answer()
  expect(one.store.seen().problems).toHaveLength(1)
  one.press()
  await pass(0)
  expect(one.stage()?.is).toBe('back')
  one.store.retry(one.store.seen().problems[0]?.id ?? '')
  await one.last().answer()
  expect(stored(one.server, 'r1', 'day')).toBe('D9')
})
