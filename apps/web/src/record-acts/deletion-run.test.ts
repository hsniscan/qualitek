import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiResult } from '../api/contract.ts'
import type { WroteRecord } from '../api/records-client.ts'
import type { GridRow } from '../grid/types.ts'
import { held, noticeOf, stored, undo, type Held } from '../grid/write/test-held.ts'
import { erase, isDeleted, seesDeleted } from '../grid/write/test-window.ts'
import { failure, PERSON, rowOfFields, VIEW } from '../grid/write/test-writes.ts'
import { HOLD_MS } from '../ui/hold.ts'
import { createDeletionRun, type DeletionRun, type Stage } from './deletion-run.ts'

// Whether a record is to be deleted, and what comes of it (decision 0023, NK-3 §2): never without a press on what stands
// there, never twice, and never is it said to be done, or not to be, when nobody knows.

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})
const pass = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)
const PAUSE_MS = 1_000

interface Sent {
  readonly requestId: string
  readonly version: number
}
interface Asked extends Held {
  readonly run: DeletionRun
  readonly sent: readonly Sent[]
  /** What the next requests are answered; after them the server does as it does. */
  readonly answers: (ApiResult<WroteRecord> | 'lost after it was done')[]
  readonly told: string[]
  /** The held press is over, and they press. */
  readonly press: () => Promise<void>
  readonly stage: () => Stage['is']
}
/** With `fields`, r1 and the others have a day. */
async function asked(prepare: (one: Held) => void = () => undefined): Promise<Asked> {
  const one = await held({ day: 'D0' })
  one.server.rights.canDelete = true
  one.refresh()
  prepare(one)
  const { store, server } = one
  const rowNow = (): GridRow => {
    const { version = 1, fields = {} } = server.records.get('r1') ?? {}
    return store.seen().rowOf({ ...rowOfFields('r1', version, fields), key: 'A / r1' }, VIEW.id)
  }
  const sent: Sent[] = []
  const answers: Asked['answers'] = []
  const told: string[] = []
  const run = createDeletionRun({
    ...{ store, view: VIEW, row: rowNow(), rowNow },
    newId: () => `request-${String(sent.length)}`,
    send: async (what) => {
      sent.push(what)
      const next = answers.shift()
      const send = (): Promise<ApiResult<WroteRecord>> =>
        server.erase('', '', 'r1', { ...what, person: PERSON, columns: VIEW.columns })
      if (next === undefined) return send()
      if (next !== 'lost after it was done') return next
      await send()
      return failure('network_error')
    },
    onSession: (whose) => told.push(`session: ${whose}`),
    onEnd: (isOutdated) => told.push(isOutdated ? 'closed, and read again' : 'closed'),
  })
  return {
    ...{ ...one, run, sent, answers, told },
    press: async () => {
      await pass(HOLD_MS)
      run.confirm()
      await pass(0)
    },
    stage: () => run.seen().stage.is,
  }
}

describe('the press', () => {
  it('is not taken before the button has been there for a while, and each one makes that longer', async () => {
    const { run, sent } = await asked()
    run.confirm()
    await pass(HOLD_MS - 1)
    run.confirm()
    await pass(HOLD_MS - 1)
    run.confirm()
    expect(sent).toEqual([])
    await pass(HOLD_MS)
    expect(run.seen().isHeld).toBe(false)
    run.confirm()
    await pass(0)
    expect(sent).toHaveLength(1)
  })

  it('deletes once however often they press, with the version they have read', async () => {
    const one = await asked()
    await one.press()
    one.run.confirm()
    await pass(60_000)
    expect(one.sent).toEqual([{ requestId: 'request-0', version: 1 }])
    expect([isDeleted(one), seesDeleted(one), one.told]).toEqual([true, ['r1'], ['closed']])
    expect(noticeOf(one)).toMatchObject({ record: 'r1', name: 'A / r1', moved: 'deletion' })
  })

  it('closed it is over: nothing was sent, nothing changes, and no press is taken any more', async () => {
    const one = await asked()
    one.run.close()
    await one.press()
    expect([one.sent, one.told, isDeleted(one), noticeOf(one)]).toEqual([
      [],
      ['closed'],
      false,
      null,
    ])
  })

  it('it is what they have done last: undone, it is back', async () => {
    const one = await asked()
    await one.press()
    undo(one)
    await one.lastUndo().answer()
    expect(isDeleted(one)).toBe(false)
  })
})

describe('what they typed into the row', () => {
  it('is saved first: a press until then is not remembered, and then it is asked of the row as it is', async () => {
    const one = await asked((store) => {
      store.write('r1', 'day', 'D1')
    })
    expect(one.run.seen().held).toBe('saving')
    await one.press()
    expect(one.sent).toEqual([])
    await one.last().answer()
    await pass(0)
    expect(one.run.seen()).toMatchObject({ held: null, isHeld: true, row: { version: 2 } })
    await pass(60_000)
    expect(one.sent).toEqual([])
    await one.press()
    expect(one.sent).toMatchObject([{ version: 2 }])
    expect(isDeleted(one)).toBe(true)
  })

  it('the press that comes as it is saved was for the button that was closed', async () => {
    const one = await asked((store) => {
      store.write('r1', 'day', 'D1')
    })
    await pass(HOLD_MS)
    await one.last().answer()
    one.run.confirm()
    await pass(HOLD_MS - 1)
    one.run.confirm()
    expect(one.sent).toEqual([])
  })

  it('and is not saved: nothing is deleted before they have settled that', async () => {
    const one = await asked((store) => {
      store.write('r1', 'day', 'bad day')
    })
    await one.last().answer()
    expect(one.run.seen().held).toBe('unsaved')
    await one.press()
    expect([one.sent, one.store.seen().problems.length]).toEqual([[], 1])
  })
})

describe('somebody else was there', () => {
  it('and has changed it: it stays, what it says now is shown, and another press deletes that', async () => {
    const one = await asked()
    one.server.byOther('r1', { day: 'THEIRS' })
    await one.press()
    expect([isDeleted(one), one.sent.length]).toEqual([false, 1])
    const { stage, row, isHeld } = one.run.seen()
    expect(stage).toMatchObject({ is: 'asked', was: { version: 1 } })
    expect([row.version, isHeld]).toEqual([2, true])
    // by itself it does not go again, nor by the press that was meant for the row of before
    one.run.confirm()
    await pass(HOLD_MS - 1)
    one.run.confirm()
    await pass(60_000)
    expect(one.sent).toHaveLength(1)
    await one.press()
    expect(one.sent.at(-1)).toEqual({ requestId: 'request-1', version: 2 })
    expect([isDeleted(one), one.told]).toEqual([true, ['closed, and read again']])
  })

  it('and they leave it at that: it stays, and the rows are read again', async () => {
    const one = await asked()
    one.server.byOther('r1', { day: 'THEIRS' })
    await one.press()
    one.run.close()
    expect([one.told, stored(one.server, 'r1', 'day')]).toEqual([
      ['closed, and read again'],
      'THEIRS',
    ])
    expect(noticeOf(one)).toBeNull()
  })

  it('and it is not theirs to delete any more, or nobody says what it is now: no button is left', async () => {
    const one = await asked()
    one.server.byOther('r1', { day: 'THEIRS' })
    one.server.rights.canDelete = false
    await one.press()
    expect(one.run.seen().stage).toEqual({ is: 'refused', code: 'forbidden' })
    const other = await asked()
    other.answers.push(failure('version_conflict'))
    await other.press()
    expect(other.run.seen().stage).toEqual({ is: 'refused', code: 'version_conflict' })
    await other.press()
    expect(other.sent).toHaveLength(1)
  })

  it.each(['record_deleted', 'not_found'] as const)(
    '%s: it closes, that is said, and it is nothing they have done',
    async (code) => {
      const one = await asked()
      one.answers.push(failure(code))
      await one.press()
      expect([one.told, seesDeleted(one)]).toEqual([['closed, and read again'], ['r1']])
      expect(noticeOf(one)).toMatchObject({ name: 'A / r1', stayed: { code: 'gone_before' } })
      undo(one)
      expect(noticeOf(one)?.stayed?.code).toBe('none')
    },
  )

  it('and has linked something to it: that is what is shown, with nothing to press but "close"', async () => {
    const one = await asked()
    const linkers = [{ type: 'lift', label: { tr: 'Asansör' }, id: 'l', key: 'A1' }]
    one.answers.push(failure('record_linked', { recordRefusal: { linkers, hasHidden: true } }))
    await one.press()
    expect(one.run.seen().stage).toEqual({ is: 'linked', linkers, hasHidden: true })
    await one.press()
    expect([one.sent.length, isDeleted(one)]).toEqual([1, false])
    one.run.close()
    expect(noticeOf(one)).toBeNull()
  })
})

describe('no answer', () => {
  it('it was done all the same: the same request is answered with that, and it is done once', async () => {
    const one = await asked()
    one.answers.push('lost after it was done')
    await one.press()
    expect(one.stage()).toBe('sent')
    // it cannot be left while it is on its way
    one.run.close()
    expect(one.told).toEqual([])
    await pass(PAUSE_MS)
    expect(one.sent).toEqual([
      { requestId: 'request-0', version: 1 },
      { requestId: 'request-0', version: 1 },
    ])
    expect([one.server.moves, seesDeleted(one), one.told]).toEqual([
      ['r1 deleted'],
      ['r1'],
      ['closed'],
    ])
  })

  async function unknown(): Promise<Asked> {
    const one = await asked()
    one.answers.push('lost after it was done', failure('network_error'))
    await one.press()
    await pass(PAUSE_MS)
    expect(one.stage()).toBe('unknown')
    return one
  }

  it('nobody knows: that is said; asked once more it is the same request', async () => {
    const one = await unknown()
    one.run.confirm()
    expect(one.sent).toHaveLength(2)
    await one.press()
    expect(new Set(one.sent.map(({ requestId }) => requestId))).toEqual(new Set(['request-0']))
    expect([seesDeleted(one), one.server.moves]).toEqual([['r1'], ['r1 deleted']])
  })

  it('left at that, "Undo" says so and does not go on to what is older', async () => {
    const one = await unknown()
    one.run.close()
    expect([seesDeleted(one), one.told]).toEqual([[], ['closed, and read again']])
    expect(noticeOf(one)).toMatchObject({ stayed: { code: 'deletion_unsure' }, moved: 'deletion' })
    undo(one)
    expect(noticeOf(one)).toMatchObject({ way: 'undo', stayed: { code: 'deletion_unsure' } })
    expect(one.undos).toEqual([])
  })

  it('also when the table is taken away under it', async () => {
    const one = await unknown()
    one.run.leave()
    expect(noticeOf(one)).toMatchObject({ stayed: { code: 'deletion_unsure' } })
    // and what is on its way then is still told
    const other = await asked()
    other.answers.push('lost after it was done')
    await other.press()
    other.run.leave()
    await pass(PAUSE_MS)
    expect(seesDeleted(other)).toEqual(['r1'])
  })

  it('somebody has brought it back before the answer: it is not said to be deleted', async () => {
    const one = await asked()
    one.answers.push('lost after it was done')
    await one.press()
    one.server.backByOther('r1')
    await pass(PAUSE_MS)
    expect([seesDeleted(one), noticeOf(one)?.stayed?.code]).toEqual([[], 'deletion_unsure'])
  })
})

describe('it is not theirs to do', () => {
  it('somebody else is signed in, or nobody: it goes there, and nothing is said to be deleted', async () => {
    for (const [code, whose] of [
      ['person_changed', 'other'],
      ['not_authenticated', 'nobody'],
    ] as const) {
      const one = await asked()
      one.answers.push(failure(code))
      await one.press()
      expect([one.told, seesDeleted(one), noticeOf(one)]).toEqual([
        ['closed', `session: ${whose}`],
        [],
        null,
      ])
    }
  })

  it('after an answer that was lost nobody knows of the one before', async () => {
    const one = await asked()
    one.answers.push(failure('network_error'), failure('person_changed'))
    await one.press()
    await pass(PAUSE_MS)
    expect(one.told).toEqual(['closed, and read again', 'session: other'])
    expect(noticeOf(one)).toMatchObject({ stayed: { code: 'deletion_unsure' } })
  })

  it('refused, it says why, and what is read is read again', async () => {
    const one = await asked()
    one.answers.push(failure('project_archived'))
    await one.press()
    expect(one.run.seen().stage).toEqual({ is: 'refused', code: 'project_archived' })
    one.run.close()
    expect([one.told, isDeleted(one)]).toEqual([['closed, and read again'], false])
  })
})

it('deleted meanwhile from another window, nothing is deleted twice', async () => {
  const one = await asked()
  await erase(one, 'r1')
  await one.press()
  expect(one.server.moves).toEqual(['r1 deleted'])
})
