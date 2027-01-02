import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiResult } from '../api/contract.ts'
import type { ReadRecord, WroteRecord } from '../api/records-client.ts'
import { valueAt, type SpotValue } from '../grid/write/cell-spot.ts'
import {
  codeOf,
  held,
  noticeOf,
  saved,
  seenIn,
  stored,
  undo,
  type Held,
} from '../grid/write/test-held.ts'
import { readOf, seesDeleted } from '../grid/write/test-window.ts'
import { failure, PERSON, SPOTS, VIEW, type SpotName } from '../grid/write/test-writes.ts'
import { HOLD_MS } from '../ui/hold.ts'
import { createChangeRun, type ChangeRun, type Saved } from './change-run.ts'

// A record that is changed in a window, and what comes of it (decision 0023, NK-3 §4): nothing is written over what the
// person has not seen, never is it said to be saved, or not to be, when nobody knows, and never are they told that
// somebody else has written what they wrote themselves.

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})
const pass = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)
const PAUSE_MS = 1_000
const dataOf = (read: ApiResult<ReadRecord>): ReadRecord => {
  if (!read.ok) throw new Error('not read')
  return read.data
}
const LOST = failure('network_error')

type Cells = Partial<Record<SpotName, string | null>>
interface Changing extends Held {
  readonly run: ChangeRun
  readonly sent: {
    readonly requestId: string
    readonly version: number
    readonly changes: object
  }[]
  /** What the next requests are answered; after them the server does as it does. */
  readonly answers: (ApiResult<WroteRecord> | 'lost after it was done')[]
  /** What reading the record is answered; after that as the server has it. */
  readonly reads: (ApiResult<ReadRecord> | 'never')[]
  readonly told: string[]
  /** They press "Save" with this typed, once a press is taken; as long as it takes. */
  readonly save: (cells: Cells) => Promise<Saved | undefined>
  /** The same without waiting for what comes of it. */
  readonly press: (cells: Cells) => void
}
/** As the window makes it: what is another value than in the record it is given. */
const inside =
  (cells: Cells) =>
  (record: ReadRecord): readonly SpotValue[] =>
    (Object.entries(cells) as [SpotName, string | null][])
      .filter(([spot, value]) => (valueAt(record.values, SPOTS[spot]) ?? null) !== value)
      .map(([spot, value]) => ({ spot: SPOTS[spot], value }))

async function changing(prepare: (one: Held) => void = () => undefined): Promise<Changing> {
  const one = await held({ day: 'D0', material: 'M0' })
  one.refresh()
  prepare(one)
  const { store, server } = one
  const [sent, answers, reads, told]: [
    Changing['sent'],
    Changing['answers'],
    Changing['reads'],
    string[],
  ] = [[], [], [], []]
  const run = createChangeRun({
    ...{ store, view: () => VIEW, record: 'r1', name: 'A / r1' },
    newId: () => `request-${String(sent.length)}`,
    send: async (what) => {
      sent.push(what)
      const next = answers.shift()
      const send = (): Promise<ApiResult<WroteRecord>> =>
        server.update('', '', 'r1', { ...what, person: PERSON, columns: VIEW.columns })
      if (next === undefined) return send()
      if (next !== 'lost after it was done') return next
      await send()
      return LOST
    },
    read: () => {
      const next = reads.shift()
      if (next === 'never') return new Promise(() => undefined)
      return Promise.resolve(next ?? readOf(one, 'r1'))
    },
    onSession: (whose) => {
      told.push(`session: ${whose}`)
      return Promise.resolve()
    },
    onEnd: (rows) => told.push(rows === 'same' ? 'closed' : `closed, rows ${rows}`),
  })
  await pass(0)
  const press = (cells: Cells): void => {
    if (run.take()) void run.save(inside(cells))
  }
  return {
    ...{ ...one, run, sent, answers, reads, told, press },
    save: async (cells) => {
      await pass(HOLD_MS)
      let result: Saved | undefined
      if (run.take()) void run.save(inside(cells)).then((said) => (result = said))
      for (let i = 0; i < 400 && result === undefined; i += 1) await pass(50)
      return result
    },
  }
}
const fieldsOf = ({ server }: Held): unknown => {
  const { day, size, material } = server.records.get('r1')?.fields ?? {}
  return [day, size, material]
}

describe('what waits for a yes (decision 242)', () => {
  const asked = (
    one: Changing,
    { operation = null, isNew = true }: { operation?: string | null; isNew?: boolean } = {},
  ): ApiResult<WroteRecord> => ({
    ok: true,
    data: {
      ...{ operationId: operation, record: dataOf(readOf(one, 'r1')), warnings: [] },
      proposed: [{ id: 'p1', recordId: 'r1', path: 'size', isNew }],
    },
  })

  it('is told beside what is saved, and the window goes once that is read', async () => {
    const one = await changing()
    one.server.byOther('r1', { day: 'D1' })
    one.answers.push(asked(one, { operation: 'op' }))
    await one.save({ day: 'D1', size: 'REJ' })
    const { stage, told, isHeld } = one.run.seen()
    expect([stage, isHeld]).toEqual(['told', true])
    expect(told).toEqual({
      written: [{ spot: SPOTS.day, value: 'D1' }],
      asked: [{ spot: SPOTS.size, value: 'REJ' }],
      waited: [],
      withdrawn: [],
    })
    expect(one.store.seen().waitsIn('r1').get('size')).toMatchObject([{ value: 'REJ' }])
    // The window of before says that it goes, as after every save; nor do other rights take it away.
    one.run.close()
    one.run.renew(true)
    await pass(HOLD_MS)
    expect(one.run.seen().stage).toBe('told')
    expect(one.told).toEqual([])
    one.run.finish()
    expect(one.told).toEqual(['closed'])
  })

  it('of which the answer was lost is asked for again as it was, and only once', async () => {
    const one = await changing()
    one.answers.push(...Array.from({ length: 30 }, () => LOST))
    expect(await one.save({ size: 'REJ' })).toMatchObject({ ok: false, code: 'network_error' })
    const before = new Set(one.sent.map(({ requestId }) => requestId))
    one.answers.splice(0, one.answers.length, asked(one))
    await one.save({ size: 'REJ' })
    expect(new Set(one.sent.map(({ requestId }) => requestId))).toEqual(before)
    expect(one.run.seen()).toMatchObject({ stage: 'told', told: { asked: [{ value: 'REJ' }] } })
  })

  it('sent with another value after an answer was lost is told by the last word alone', async () => {
    const one = await changing()
    one.answers.push(...Array.from({ length: 30 }, () => LOST))
    await one.save({ size: 'REJ' })
    one.answers.splice(0, one.answers.length, asked(one), asked(one))
    await one.save({ size: 'RPR' })
    expect(one.run.seen().told.asked).toMatchObject([{ value: 'RPR' }])
  })

  it('and waited already is not told as saved where an answer that comes again does not say so', async () => {
    const one = await changing()
    const { data } = asked(one, { operation: 'op' }) as { data: WroteRecord }
    const record = { ...dataOf(readOf(one, 'r1')), version: 2 }
    const values = { ...record.values, day: 'D1' }
    const proposed = [{ id: 'p2', recordId: 'r1', path: 'note', isNew: true }]
    one.answers.push({ ok: true, data: { ...data, proposed, record: { ...record, values } } })
    await one.save({ day: 'D1', size: 'REJ' })
    const { told } = one.run.seen()
    expect(told.written).toMatchObject([{ value: 'D1' }])
    expect(told.waited).toMatchObject([{ value: 'REJ' }])
  })

  it('is not said any more once the next record is saved', async () => {
    const one = await changing()
    one.answers.push(asked(one))
    await one.save({ size: 'REJ' })
    expect(one.store.seen().told).not.toBeNull()
    const next = {
      ...{ view: VIEW, record: 'r2', request: 'next' },
      became: {
        ...{
          is: 'written' as const,
          operation: 'op2',
          row: null,
          over: 1,
          cells: [],
          warnings: [],
        },
      },
    }
    one.store.changed(next, one.store.turn())
    expect(one.store.seen().told).toBeNull()
  })

  it('and waited already is told as that', async () => {
    const one = await changing()
    one.answers.push(asked(one, { isNew: false }))
    await one.save({ size: 'REJ' })
    expect(one.run.seen().told).toMatchObject({ asked: [], waited: [{ value: 'REJ' }] })
  })

  it('what somebody else has written since is not taken for their own', async () => {
    const one = await changing()
    one.server.byOther('r1', { day: 'THEIRS' })
    one.answers.push(asked(one))
    await one.save({ size: 'REJ' })
    expect(one.run.seen().was?.version).toBe(1)
  })

  it('is told to the queue when the page is left, and nobody is asked to read it', async () => {
    const one = await changing()
    await pass(HOLD_MS)
    one.answers.push(asked(one))
    one.press({ size: 'REJ' })
    one.run.leave()
    await pass(0)
    expect(one.told).toEqual(['closed'])
    expect(one.store.seen().told).toMatchObject({ code: 'asked' })
  })

  it('in the record is known while the window is open', async () => {
    const one = await changing()
    expect(one.run.seen().waits.size).toBe(0)
    const waits = { id: 'p', path: 'size', value: 'REJ', isOwn: true, canDecide: false }
    const found = { ...waits, isChanged: false, record: 'r1' }
    one.store.sawWaiting(['r1'], [found], one.store.turn())
    expect(one.run.seen().waits.get('size')).toMatchObject([{ value: 'REJ' }])
  })
})

describe('reading it', () => {
  it('is what the server has, and not the row on screen', async () => {
    const { run } = await changing(({ server }) => {
      server.byOther('r1', { day: 'THEIRS' })
    })
    expect(run.seen()).toMatchObject({ stage: 'open', record: { version: 2 }, was: null })
  })

  it('waits until what was typed into the row is saved', async () => {
    const one = await changing((before) => {
      before.write('r1', 'day', 'MINE')
    })
    expect(one.run.seen()).toMatchObject({ stage: 'reading', held: 'saving', record: null })
    await one.last().answer()
    await pass(0)
    expect(one.run.seen()).toMatchObject({ stage: 'open', held: null, was: null })
    expect(valueAt(one.run.seen().record?.values ?? {}, SPOTS.day)).toBe('MINE')
  })

  it('with something in the row that was refused it is shown, and nothing is saved from here', async () => {
    const one = await changing((before) => {
      before.write('r1', 'day', 'bad')
    })
    await one.last().answer()
    await pass(0)
    expect(one.run.seen()).toMatchObject({ stage: 'open', held: 'unsaved' })
    await one.save({ size: 'L' })
    expect(one.sent).toEqual([])
  })

  it('fails, and is asked again only by a press that was meant for that', async () => {
    const failing = await held({ day: 'D0' })
    const reads = [failure('internal_error'), readOf(failing, 'r1')]
    const run = createChangeRun({
      ...{ store: failing.store, view: () => VIEW, record: 'r1', name: '' },
      send: () => Promise.resolve(LOST),
      read: () => Promise.resolve(reads.shift() ?? LOST),
      onSession: () => Promise.resolve(),
      onEnd: () => undefined,
    })
    await pass(0)
    expect(run.seen()).toMatchObject({ stage: 'unread', isHeld: true })
    run.readAgain()
    await pass(HOLD_MS - 1)
    expect(run.seen().stage).toBe('unread')
    await pass(1)
    run.readAgain()
    await pass(0)
    expect(run.seen().stage).toBe('open')
  })

  it('it is deleted by now: the row says so as well', async () => {
    const one = await changing(({ server }) => {
      server.remove('r1')
    })
    expect(one.run.seen().stage).toBe('gone')
    expect(seesDeleted(one)).toEqual(['r1'])
    one.run.close()
    expect(one.told).toEqual(['closed, rows older'])
  })
})

describe('saving', () => {
  it('sends what is another value and nothing else, in one step', async () => {
    const one = await changing()
    await saved(one, 'r2', 'day', 'OLDER')
    expect(await one.save({ day: 'D1', size: null, material: 'M0' })).toEqual({ ok: true })
    expect(one.sent).toMatchObject([{ version: 1, changes: { day: 'D1', size: null } }])
    expect(one.sent[0]?.changes).not.toHaveProperty('sides')
    expect(one.told).toEqual(['closed'])
    undo(one)
    await one.lastUndo().answer()
    expect(fieldsOf(one)).toEqual(['D0', 'S', 'M0'])
    expect(noticeOf(one)?.done).toHaveLength(2)
    expect(stored(one.server, 'r2', 'day')).toBe('OLDER')
  })

  it('undone, and the answer to that was lost: asked again it is known by what stood there before', async () => {
    const one = await changing()
    await one.save({ day: 'D1', size: 'L' })
    undo(one)
    await one.lastUndo().reach()
    await one.lastUndo().answer(LOST)
    await one.clock.pass(2 * PAUSE_MS)
    expect(one.undos).toHaveLength(2)
    await one.lastUndo().answer()
    expect(fieldsOf(one)).toEqual(['D0', 'S', 'M0'])
    expect(noticeOf(one)?.done).toHaveLength(2)
    expect(noticeOf(one)?.stayed).toBeNull()
  })

  it('is asked for once, however often they press', async () => {
    const one = await changing()
    one.press({ day: 'D1' })
    one.press({ day: 'D1' })
    await pass(PAUSE_MS)
    expect(one.sent).toHaveLength(1)
  })

  it('busy, it is sent again by itself as it was', async () => {
    const one = await changing()
    one.answers.push(failure('service_busy'), failure('service_busy'))
    expect(await one.save({ day: 'D1' })).toEqual({ ok: true })
    expect(new Set(one.sent.map(({ requestId }) => requestId)).size).toBe(1)
    expect(one.sent).toHaveLength(3)
  })

  it.each(['forbidden', 'project_archived', 'validation_failed'] as const)(
    '%s: it is told, and the window stays with what was typed',
    async (code) => {
      const one = await changing()
      const fields = [{ path: 'day', code: 'pattern' }]
      one.answers.push(failure(code, { recordRefusal: { fields } }))
      expect(await one.save({ day: 'D1' })).toEqual({ ok: false, code, fields })
      expect(one.run.seen()).toMatchObject({ stage: 'open', isUnsettled: false })
      expect([one.told, seenIn(one).canUndo]).toEqual([[], false])
      expect(await one.save({ day: 'D1' })).toEqual({ ok: true })
      expect(one.sent[0]?.requestId).not.toBe(one.sent[1]?.requestId)
    },
  )

  it('somebody else is signed in, or nobody could say: nothing was saved', async () => {
    const one = await changing()
    one.answers.push(failure('person_changed'))
    expect(await one.save({ day: 'D1' })).toEqual({ ok: false, code: 'person_changed' })
    expect([one.told, one.run.seen().stage]).toEqual([['session: other'], 'open'])
  })

  it('nobody is signed in any more: the window goes, and it is told that nothing was saved', async () => {
    const one = await changing()
    one.answers.push(failure('not_authenticated'))
    await one.save({ day: 'D1' })
    expect(one.told).toEqual(['closed, rows older', 'session: nobody'])
    expect(codeOf(one)).toBe('not_changed')
    expect(seenIn(one).canUndo).toBe(false)
  })
})

describe('the session is over, or somebody else’s, after an answer was lost', () => {
  it('nobody is signed in: that it was not saved nobody knows', async () => {
    const one = await changing()
    one.answers.push(LOST, failure('not_authenticated'))
    await one.save({ day: 'D1' })
    expect(one.told).toEqual(['closed, rows older', 'session: nobody'])
    expect(codeOf(one)).toBe('change_unsure')
    undo(one)
    expect(one.undos).toHaveLength(0)
  })

  it('nobody is, and they have typed on: that this was not saved is known, and told', async () => {
    const one = await changing()
    one.answers.push(LOST, LOST, LOST, LOST)
    await one.save({ day: 'D1' })
    expect(one.run.seen().isUnsettled).toBe(true)
    one.run.typed(true, inside({ day: 'D2' }))
    one.answers.splice(0)
    one.answers.push(failure('not_authenticated'))
    await one.save({ day: 'D2' })
    expect(one.told).toEqual(['closed, rows older', 'session: nobody'])
    expect(codeOf(one)).toBe('change_unsure_more')
  })

  it('somebody else is: the window stays, and says that nobody knows', async () => {
    const one = await changing()
    one.answers.push(LOST, failure('person_changed'))
    expect(await one.save({ day: 'D1' })).toEqual({ ok: false, code: 'network_error' })
    expect(one.run.seen()).toMatchObject({ stage: 'open', isUnsettled: true })
  })
})

describe('the rights or the definition have changed under it (decision 0031, section 6)', () => {
  it('it is read anew, and is over what stands there now, under the number it has now', async () => {
    const one = await changing()
    one.server.byOther('r1', { size: 'T' })
    one.reads.push({ ok: true, data: { ...dataOf(readOf(one, 'r1')), key: 'A / r1 rev' } })
    one.run.renew(false)
    // they type on meanwhile
    expect(one.run.seen().stage).toBe('open')
    await pass(0)
    const { record, was, name, isRenewed } = one.run.seen()
    expect([record?.version, was?.version, name, isRenewed]).toEqual([2, 1, 'A / r1 rev', true])
    expect(await one.save({ day: 'MINE' })).toEqual({ ok: true })
    expect(one.sent).toMatchObject([{ version: 2 }])
  })

  it('unchanged it is taken all the same: they may see less of it, or write less in it', async () => {
    const one = await changing()
    const closed = { ...dataOf(readOf(one, 'r1')), closed: ['material'] }
    one.reads.push({ ok: true, data: closed })
    one.run.renew(false)
    await pass(0)
    expect(one.run.seen()).toMatchObject({ record: closed, was: null, isHeld: false })
  })

  it('locked, it is called nothing until the server has said what it is called', async () => {
    const one = await changing()
    one.reads.push('never')
    one.run.renew(true)
    await pass(0)
    expect(one.run.seen().name).toBe('')
    one.run.renew(true)
    await pass(0)
    expect(one.run.seen().name).toBe(dataOf(readOf(one, 'r1')).key)
  })

  it('on its way: it is read once the answer is there, and not over it', async () => {
    const one = await changing()
    let answer = (said: ApiResult<WroteRecord>): void => {
      throw new Error(JSON.stringify(said))
    }
    one.answers.push(
      new Promise<ApiResult<WroteRecord>>((resolve) => {
        answer = resolve
      }) as never,
    )
    await pass(HOLD_MS)
    one.press({ day: 'MINE' })
    await pass(0)
    one.reads.push(readOf(one, 'r1'))
    one.run.renew(false)
    await pass(0)
    expect([one.run.seen().stage, one.reads.length]).toEqual(['sent', 1])
    answer(failure('validation_failed'))
    await pass(0)
    expect([one.run.seen().stage, one.reads.length]).toEqual(['open', 0])
  })

  it('read while it was sent, what is read does not open the boxes', async () => {
    const one = await changing()
    let answer = (): void => undefined
    one.server.byOther('r1', { size: 'T' })
    const real = readOf(one, 'r1')
    one.reads.push(
      new Promise<ApiResult<ReadRecord>>((resolve) => {
        answer = () => {
          resolve(real)
        }
      }) as never,
    )
    one.run.renew(false)
    one.answers.push(new Promise(() => undefined) as never)
    await pass(HOLD_MS)
    one.press({ day: 'MINE' })
    answer()
    await pass(0)
    expect(one.run.seen().stage).toBe('sent')
  })

  // Found once by change-random.test.ts (163005): the window before was closed on its way, and had its answer just when
  // they pressed here.
  it.each([
    ['while it is sent', 'sent'],
    ['once nobody knows what became of it', 'open'],
  ] as const)(
    'read before they pressed and there only %s, their own value is not told as somebody else’s',
    async (_when, stage) => {
      const one = await changing()
      const from = { view: VIEW, record: 'r1', request: 'before' }
      one.store.changed({ ...from, became: { is: 'under_way' } }, one.store.turn())
      expect(one.run.seen().held).toBe('saving')
      let come = (): void => undefined
      one.reads.push(
        new Promise<ApiResult<ReadRecord>>((resolve) => {
          come = () => {
            resolve(readOf(one, 'r1'))
          }
        }) as never,
      )
      one.store.changed({ ...from, became: { is: 'not_changed' } }, one.store.turn())
      expect(one.run.seen().held).toBeNull()
      const isSent = stage === 'sent'
      one.answers.push(
        'lost after it was done',
        isSent ? (new Promise(() => undefined) as never) : LOST,
      )
      if (!isSent) one.answers.push(LOST, LOST, LOST)
      await pass(HOLD_MS)
      one.reads.push(LOST, LOST, LOST)
      one.press({ day: 'MINE' })
      await pass(isSent ? 0 : 60_000)
      expect([stored(one.server, 'r1', 'day'), one.run.seen().stage]).toEqual(['MINE', stage])
      come()
      await pass(0)
      expect(one.run.seen()).toMatchObject({ stage, was: null, record: { version: 1 } })
    },
  )

  it('what was sent without an answer is not told as somebody else’s', async () => {
    const one = await changing()
    one.answers.push('lost after it was done', LOST, LOST, LOST)
    one.reads.push(LOST, LOST, LOST)
    await one.save({ day: 'MINE' })
    expect(one.run.seen().isUnsettled).toBe(true)
    one.answers.splice(0)
    one.reads.splice(0)
    one.run.renew(false)
    await pass(PAUSE_MS)
    expect(one.run.seen()).toMatchObject({ isUnsettled: true, was: null })
  })
})

describe('somebody else has changed it since', () => {
  it('nothing is written, both are there, and the next press is over what they see now', async () => {
    const one = await changing()
    one.server.byOther('r1', { day: 'THEIRS', size: 'T' })
    expect(await one.save({ day: 'MINE' })).toEqual({ ok: false, code: 'version_conflict' })
    expect(one.sent).toHaveLength(1)
    expect(fieldsOf(one)).toEqual(['THEIRS', 'T', 'M0'])
    const { record, was, isHeld } = one.run.seen()
    expect([record?.version, was?.version, isHeld]).toEqual([2, 1, true])
    // a press that was meant for the button of before, and each makes it longer
    one.press({ day: 'MINE' })
    await pass(HOLD_MS - 1)
    one.press({ day: 'MINE' })
    await pass(HOLD_MS - 1)
    expect(one.sent).toHaveLength(1)
    await one.save({ day: 'MINE' })
    expect(one.sent[1]).toMatchObject({ version: 2, changes: { day: 'MINE' } })
    expect(fieldsOf(one)).toEqual(['MINE', 'T', 'M0'])
  })

  it('twice: what it was is what they have seen first', async () => {
    const one = await changing()
    one.server.byOther('r1', { size: 'T' })
    await one.save({ day: 'MINE' })
    one.server.byOther('r1', { size: 'U' })
    await one.save({ day: 'MINE' })
    expect(one.run.seen()).toMatchObject({ record: { version: 3 }, was: { version: 1 } })
  })

  it('and has deleted it: what they typed stays, and nothing is sent any more', async () => {
    const one = await changing()
    one.server.remove('r1')
    expect(await one.save({ day: 'MINE' })).toEqual({ ok: false, code: 'record_deleted' })
    expect([one.run.seen().stage, seesDeleted(one), one.told]).toEqual(['gone', ['r1'], []])
    await one.save({ day: 'MINE' })
    expect(one.sent).toHaveLength(1)
  })
})

describe('no answer comes', () => {
  it('saved all the same: the same request says so, and nobody is told of somebody else', async () => {
    const one = await changing()
    one.answers.push('lost after it was done', LOST)
    expect(await one.save({ day: 'D1' })).toEqual({ ok: true })
    expect(new Set(one.sent.map(({ requestId }) => requestId)).size).toBe(1)
    undo(one)
    await one.lastUndo().answer()
    expect(fieldsOf(one)).toEqual(['D0', 'S', 'M0'])
  })

  it('and the record is as it was: nobody knows, for it may still come', async () => {
    const one = await changing()
    one.answers.push(LOST, LOST)
    expect(await one.save({ day: 'D1' })).toEqual({ ok: false, code: 'network_error' })
    expect(one.run.seen()).toMatchObject({ stage: 'open', isUnsettled: true })
    one.run.close()
    expect(one.told).toEqual(['closed, rows older'])
    expect(codeOf(one)).toBe('change_unsure')
    undo(one)
    expect(one.undos).toHaveLength(0)
  })

  it('typed on, the first is asked for again before the new values go: theirs is not told as somebody else’s', async () => {
    const one = await changing()
    one.answers.push(LOST, 'lost after it was done')
    one.reads.push(LOST)
    await one.save({ day: 'D1' })
    expect(one.run.seen().isUnsettled).toBe(true)
    // the third is the first once more, and only then comes what they have typed since
    expect(await one.save({ day: 'D2', size: 'L' })).toEqual({ ok: true })
    expect(one.sent.map(({ requestId }) => requestId)).toEqual([
      ...['request-0', 'request-0', 'request-0', 'request-3'],
    ])
    expect(one.sent[3]).toMatchObject({ version: 2, changes: { day: 'D2', size: 'L' } })
    expect(one.run.seen().was).toBeNull()
    expect(fieldsOf(one)).toEqual(['D2', 'L', 'M0'])
    // both are theirs to undo, the last one first
    undo(one)
    await one.lastUndo().answer()
    expect(fieldsOf(one)).toEqual(['D1', 'S', 'M0'])
    undo(one)
    await one.lastUndo().answer()
    expect(fieldsOf(one)).toEqual(['D0', 'S', 'M0'])
  })

  it('typed back to what it was: that is sent as well, since the first was saved', async () => {
    const one = await changing()
    one.answers.push(LOST, 'lost after it was done')
    one.reads.push(LOST)
    await one.save({ day: 'D1' })
    expect(await one.save({ day: 'D0' })).toEqual({ ok: true })
    expect(fieldsOf(one)).toEqual(['D0', 'S', 'M0'])
  })

  it('and somebody else was there after it: what is left to be saved is not written over theirs', async () => {
    const one = await changing()
    one.answers.push(LOST, 'lost after it was done')
    one.reads.push(LOST)
    await one.save({ day: 'D1' })
    one.server.byOther('r1', { size: 'THEIRS' })
    expect(await one.save({ day: 'D1', size: 'MINE' })).toEqual({
      ...{ ok: false, code: 'version_conflict' },
    })
    expect(fieldsOf(one)).toEqual(['D1', 'THEIRS', 'M0'])
    // of the first nothing is told as news
    const { was, record } = one.run.seen()
    expect(valueAt(was?.values ?? {}, SPOTS.day)).toBe('D1')
    expect(valueAt(was?.values ?? {}, SPOTS.size)).toBe('S')
    expect(valueAt(record?.values ?? {}, SPOTS.size)).toBe('THEIRS')
    await one.save({ day: 'D1', size: 'MINE' })
    expect(fieldsOf(one)).toEqual(['D1', 'MINE', 'M0'])
  })

  it('it was not saved, and somebody else was there: that is a plain clash', async () => {
    const one = await changing()
    one.answers.push(LOST, LOST)
    one.reads.push(LOST)
    await one.save({ day: 'D1' })
    one.server.byOther('r1', { size: 'THEIRS' })
    expect(await one.save({ day: 'D2' })).toEqual({ ok: false, code: 'version_conflict' })
    expect(one.run.seen().isUnsettled).toBe(false)
    expect(fieldsOf(one)).toEqual(['D0', 'THEIRS', 'M0'])
  })

  it('and it is deleted by now: nobody knows, and "Undo" does not go past it', async () => {
    const one = await changing()
    await saved(one, 'r2', 'day', 'OLDER')
    one.answers.push(LOST, LOST, LOST, LOST)
    one.server.remove('r1')
    expect(await one.save({ day: 'D1' })).toEqual({ ok: false, code: 'record_deleted' })
    expect(one.run.seen()).toMatchObject({ stage: 'gone', isUnsettled: true })
    one.run.close()
    undo(one)
    expect(one.undos).toHaveLength(0)
    expect(stored(one.server, 'r2', 'day')).toBe('OLDER')
  })

  it('looking for the record does not take for ever', async () => {
    const one = await changing()
    one.answers.push(LOST, LOST)
    one.reads.push('never')
    expect(await one.save({ day: 'D1' })).toEqual({ ok: false, code: 'network_error' })
  })
})

describe('the page is left', () => {
  /** It is on its way, and the person has gone to another page. */
  async function left(...answers: Changing['answers']): Promise<Changing> {
    const one = await changing()
    await saved(one, 'r2', 'day', 'OLDER')
    one.answers.push(...answers)
    one.press({ day: 'D1' })
    one.run.leave()
    return one
  }

  it('it is said at once that it is on its way, and no press goes past it', async () => {
    const one = await left()
    expect(codeOf(one)).toBe('changing')
    undo(one)
    undo(one)
    expect(one.undos).toHaveLength(0)
    await pass(PAUSE_MS)
    expect(noticeOf(one)).toMatchObject({ moved: 'change', stayed: null })
    undo(one)
    await one.lastUndo().answer()
    expect(fieldsOf(one)).toEqual(['D0', 'S', 'M0'])
    expect(stored(one.server, 'r2', 'day')).toBe('OLDER')
  })

  it.each([
    ['refused', failure('forbidden')],
    ['somebody else was faster', failure('version_conflict')],
    ['busy to the end', failure('service_busy')],
  ])('%s: it is said that it was not saved', async (_name, answer) => {
    const one = await left(answer, answer, answer, answer)
    await pass(20 * PAUSE_MS)
    expect(codeOf(one)).toBe('not_changed')
    undo(one)
    expect(one.lastUndo().record?.id).toBe('r2')
  })

  it('no answer: that nobody knows it', async () => {
    const one = await left(LOST, LOST)
    await pass(20 * PAUSE_MS)
    expect(codeOf(one)).toBe('change_unsure')
    undo(one)
    expect(one.undos).toHaveLength(0)
  })

  it('and it is deleted by now: the row says so', async () => {
    const one = await left(failure('record_deleted'))
    await pass(PAUSE_MS)
    expect([codeOf(one), seesDeleted(one)]).toEqual(['gone_before', ['r1']])
  })

  it('with something typed and nothing sent: it is said that it was not saved', async () => {
    const one = await changing()
    one.run.typed(true, inside({ day: 'D1' }))
    one.run.leave()
    expect(codeOf(one)).toBe('not_changed')
    const other = await changing()
    other.run.leave()
    expect(noticeOf(other)).toBeNull()
    // the rights have changed, and that is why the page went: the record may be closed to them
    const closed = await changing()
    closed.run.typed(true, inside({ day: 'D1' }))
    closed.store.forgetRead()
    closed.run.leave()
    expect([codeOf(closed), noticeOf(closed)?.record]).toEqual(['not_changed', null])
  })

  /** The first was sent and nobody knows what became of it; `now` is in the window since. */
  async function typedOn(now: Cells | null): Promise<Changing> {
    const one = await changing()
    one.answers.push(LOST, LOST, LOST, LOST)
    one.reads.push(LOST)
    await one.save({ day: 'D1' })
    one.run.typed(true, now === null ? null : inside(now))
    return one
  }

  it.each([
    ['what was sent is still what stands there', { day: 'D1' }, 'change_unsure'],
    ['another value', { day: 'D2' }, 'change_unsure_more'],
    ['the value of before', { day: 'D0' }, 'change_unsure_more'],
    ['one more', { day: 'D1', size: 'L' }, 'change_unsure_more'],
    ['something that cannot be read', null, 'change_unsure_more'],
  ])(
    'with one that nobody knows the end of, and %s: each is told as it is',
    async (_n, now, code) => {
      const left = await typedOn(now)
      left.run.leave()
      expect(codeOf(left)).toBe(code)
      const closed = await typedOn(now)
      closed.run.close()
      expect(codeOf(closed)).toBe(code)
    },
  )

  it('the same when the first was being asked for again, and nobody has answered that either', async () => {
    const one = await typedOn({ day: 'D2' })
    await pass(HOLD_MS)
    one.press({ day: 'D2' })
    one.run.leave()
    expect(codeOf(one)).toBe('changing')
    await pass(20 * PAUSE_MS)
    expect(codeOf(one)).toBe('change_unsure_more')
  })

  it('while the one without an answer is asked for again: what they typed since goes too', async () => {
    const one = await changing()
    one.answers.push(LOST, LOST)
    one.reads.push(LOST)
    await one.save({ day: 'D1' })
    await pass(HOLD_MS)
    one.press({ day: 'D2' })
    one.run.leave()
    await pass(20 * PAUSE_MS)
    expect(fieldsOf(one)).toEqual(['D2', 'S', 'M0'])
    undo(one)
    await one.lastUndo().answer()
    undo(one)
    await one.lastUndo().answer()
    expect(fieldsOf(one)).toEqual(['D0', 'S', 'M0'])
  })
})
