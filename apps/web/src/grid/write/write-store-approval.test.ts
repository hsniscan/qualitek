import { describe, expect, it } from 'vitest'
import type { ApiResult } from '../../api/contract.ts'
import type { DoubtJudgement, WroteRecord } from '../../api/records-client.ts'
import type { Doubt } from '../types.ts'
import { codeOf, held, noticeOf, redo, seenIn, undo, type Held } from './test-held.ts'
import { failure, rowOfFields, settled, SPOTS, storeOn, VIEW } from './test-writes.ts'
import type { SeenRow } from './writes-seen.ts'
import type { WriteStore } from './write-store.ts'

// "Doğru, işareti kaldır" in the queue (decision 0034 §4c): one step of the person, in the line of what they type.

const DAY: Doubt = { path: 'day', rule: 'late', mayApprove: true }
const HEADING = { tr: 'Gün', en: 'Day' }

interface Call extends DoubtJudgement {
  readonly record: string
  /** As the server does, or with what it says instead. */
  readonly answer: (result?: ApiResult<WroteRecord>) => Promise<void>
}
interface Judging extends Held {
  readonly judged: readonly Call[]
  readonly lastJudged: () => Call
  readonly row: (record?: string) => SeenRow
  readonly judge: (isApproved?: boolean, record?: string) => void
  /** The row as the table draws it. */
  readonly drawn: () => SeenRow
}

async function judging(): Promise<Judging> {
  const one = await held({ day: 'D0' })
  const marks = new Map<string, boolean>()
  const row = (record = 'r1'): SeenRow => {
    const stored = one.server.records.get(record)
    if (stored === undefined) throw new Error('no such record')
    const at = marks.get(record) === true ? { approved: [DAY] } : { doubts: [DAY] }
    return { ...rowOfFields(record, stored.version, stored.fields, VIEW), ...at }
  }
  const judged: Call[] = []
  const store: WriteStore = storeOn({
    ...one,
    client: {
      ...one.client,
      judgeDoubt: (_project, _type, record, asked) =>
        new Promise((resolve) => {
          const answer: Call['answer'] = async (result) => {
            resolve(result ?? done(record, asked))
            await settled()
          }
          judged.push({ ...asked, record, answer })
        }),
    },
  })
  const done = (record: string, asked: DoubtJudgement): ApiResult<WroteRecord> => {
    const stored = one.server.records.get(record)
    if (stored === undefined) return failure('not_found')
    if (stored.version !== asked.version)
      return {
        ok: false,
        error: {
          ...{ code: 'version_conflict', fields: [], retryAfterSeconds: null },
          recordRefusal: { now: asRecord(row(record)) },
        },
      }
    marks.set(record, asked.approved)
    one.server.records.set(record, { ...stored, version: stored.version + 1 })
    return {
      ok: true,
      data: { operationId: asked.requestId, record: asRecord(row(record)), warnings: [] },
    }
  }
  await settled()
  return {
    ...{ ...one, store, judged, row },
    write: (record, spot, value, view = VIEW) => {
      store.write({ ...one.at(record, spot, view), row: row(record) }, { text: value ?? '', value })
    },
    lastJudged: () => {
      const call = judged.at(-1)
      if (call === undefined) throw new Error('nothing was said to be right')
      return call
    },
    judge: (isApproved = true, record = 'r1') => {
      const drawn = store.seen().rowOf(row(record), VIEW.id)
      store.judge({
        ...{ view: VIEW, row: drawn, path: 'day', rule: 'late', isApproved },
        ...{ heading: HEADING, name: record },
      })
    },
    drawn: () => store.seen().rowOf(OLD, VIEW.id),
  }
}
/** As the table has read it first: nothing that was done since is in it. */
const OLD: SeenRow = {
  ...rowOfFields('r1', 1, { no: 'r1', size: 'S', day: 'D0' }, VIEW),
  doubts: [DAY],
}
const asRecord = (row: SeenRow): NonNullable<WroteRecord['record']> => row as never
const reverted = (
  one: Judging,
  isApproved: boolean,
  more: object = {},
): Parameters<ReturnType<Held['lastUndo']>['answer']>[0] => {
  const stored = one.server.records.get('r1')
  if (stored === undefined) throw new Error('no such record')
  one.server.records.set('r1', { ...stored, version: stored.version + 1 })
  const marks = isApproved
    ? { approved: [DAY], doubts: undefined }
    : { doubts: [DAY], approved: undefined }
  const record = { ...one.row(), ...marks }
  const data = { operationId: one.lastUndo().requestId, reverted: 1, skipped: [], record, ...more }
  return { ok: true, data: data as never }
}

describe('a doubtful value is said to be right', () => {
  it('asks over the version they have seen, and takes the mark away in its row', async () => {
    const one = await judging()
    one.judge()
    expect(one.lastJudged()).toMatchObject({
      ...{ record: 'r1', version: 1, rule: 'late', path: 'day', approved: true },
      ...{ person: 'person-1', columns: VIEW.columns },
    })
    // Until it is known nothing else is asked of the row.
    expect(one.store.seen().heldFrom('r1')).toBe('saving')
    expect(codeOf(one)).toBe('approving')
    one.judge()
    expect(one.judged).toHaveLength(1)
    await one.lastJudged().answer()
    expect(one.drawn()).toMatchObject({ version: 2, approved: [DAY] })
    expect(one.drawn().doubts).toBeUndefined()
    expect(one.store.seen().heldFrom('r1')).toBeNull()
    expect(noticeOf(one)).toMatchObject({
      ...{ moved: 'approval', record: 'r1', name: 'r1', stayed: null },
      judged: { isApproved: true, heading: HEADING },
    })
  })

  it('is heard by the count over the table, and not as a write on a card: that reads the list again', async () => {
    const one = await judging()
    const turn = one.store.turn()
    one.judge()
    await one.lastJudged().answer()
    expect([...one.store.seen().saved.map(({ record, view }) => [record, view])]).toEqual([
      ['r1', undefined],
    ])
    expect([...one.store.changedSince(turn)]).toEqual(['r1'])
  })

  it('goes back with Ctrl+Z before what was typed earlier, and comes again', async () => {
    const one = await judging()
    one.write('r1', 'size', 'L')
    await one.last().answer()
    one.judge()
    expect(one.lastJudged().version).toBe(2)
    await one.lastJudged().answer()
    const operation = one.lastJudged().requestId
    undo(one)
    expect(one.lastUndo()).toMatchObject({ operation, record: { id: 'r1' } })
    await one.lastUndo().answer(reverted(one, false))
    expect(one.drawn().doubts).toEqual([DAY])
    expect(noticeOf(one)).toMatchObject({
      ...{ way: 'undo', stayed: null, name: 'r1' },
      judged: { isApproved: false, heading: HEADING },
    })
    const undoing = one.lastUndo().requestId
    redo(one)
    expect(one.lastUndo().operation).toBe(undoing)
    await one.lastUndo().answer(reverted(one, true))
    expect(one.drawn().approved).toEqual([DAY])
    undo(one)
    await one.lastUndo().answer(reverted(one, false))
    undo(one)
    // Only now what was typed before it.
    expect(one.lastUndo().operation).toBe(one.calls[0]?.requestId)
  })

  it('that was said anew since is not taken back, and the next press is for what is older', async () => {
    const one = await judging()
    one.judge()
    await one.lastJudged().answer()
    undo(one)
    const skipped = [{ id: 'r1', whole: false, code: 'changed', fields: [{ path: 'day' }] }]
    await one.lastUndo().answer(reverted(one, true, { operationId: null, skipped }))
    expect(noticeOf(one)).toMatchObject({
      stayed: { code: 'changed' },
      judged: { heading: HEADING },
    })
    expect(seenIn(one).canUndo).toBe(false)
  })
})

describe('beside what the person types themselves', () => {
  it('waits for a write in the row, whatever cell it is in', async () => {
    const one = await judging()
    one.write('r1', 'size', 'L')
    one.judge()
    expect(one.judged).toEqual([])
    await one.last().answer()
    one.judge()
    expect(one.lastJudged().version).toBe(2)
    await one.lastJudged().answer()
    expect(codeOf(one)).toBeUndefined()
  })

  it('a write that is typed while it is asked goes after it, over its version, and asks nothing', async () => {
    const one = await judging()
    one.judge()
    one.write('r1', 'no', 'N1')
    expect(one.calls).toEqual([])
    await one.lastJudged().answer()
    expect(one.last()).toMatchObject({ id: 'r1', version: 2 })
    await one.last().answer()
    expect(one.store.seen().problems).toEqual([])
    expect(one.server.records.get('r1')?.fields.no).toBe('N1')
  })

  it('only its own row waits for it', async () => {
    const one = await judging()
    one.judge()
    one.write('r1', 'size', 'L')
    one.write('r2', 'size', 'L')
    expect(one.calls.map(({ id }) => id)).toEqual(['r2'])
  })

  it('a write over the row as the list still has it is not taken for over somebody else’s', async () => {
    const one = await judging()
    const before = one.row()
    one.judge()
    await one.lastJudged().answer()
    // The rights were read anew: of the row nothing is known but that this version is their own.
    one.store.forgetRead()
    one.store.write({ ...one.at('r1', 'no'), row: before }, { text: 'N1', value: 'N1' })
    await one.last().answer()
    await one.last().answer()
    expect(one.store.seen().problems).toEqual([])
    expect(one.server.records.get('r1')?.fields.no).toBe('N1')
  })
})

describe('where it is not done', () => {
  it('the record was changed: what stands there now is shown, and nothing is a step', async () => {
    const one = await judging()
    one.server.byOther('r1', { day: 'D9' })
    one.judge()
    // It was drawn before that.
    await one.lastJudged().answer({
      ok: false,
      error: {
        ...{ code: 'version_conflict', fields: [], retryAfterSeconds: null },
        recordRefusal: { now: asRecord({ ...one.row(), version: 9 }) },
      },
    })
    expect(codeOf(one)).toBe('approval_changed')
    expect(one.drawn()).toMatchObject({ version: 9, values: { day: 'D9' } })
    expect(seenIn(one).canUndo).toBe(false)
  })

  it('it is doubtful no more: the mark goes from the row', async () => {
    const one = await judging()
    one.judge()
    await one.lastJudged().answer(failure('doubt_gone'))
    expect(codeOf(one)).toBe('doubt_gone')
    expect(one.drawn().doubts).toBeUndefined()
  })

  it.each([
    ['forbidden', 'approval_forbidden'],
    ['not_found', 'approval_gone'],
    ['record_deleted', 'approval_gone'],
    ['request_taken', 'approval_failed'],
    ['service_busy', 'approval_busy'],
  ] as const)('%s is told', async (code, told) => {
    const one = await judging()
    one.judge()
    await one.lastJudged().answer(failure(code))
    expect(codeOf(one)).toBe(told)
    expect(seenIn(one).canUndo).toBe(false)
    expect(one.store.seen().heldFrom('r1')).toBeNull()
  })

  it('without an answer the same request goes at the next press, and a press on undo says that nobody knows', async () => {
    const one = await judging()
    one.judge()
    await one.lastJudged().answer(failure('network_error'))
    expect(codeOf(one)).toBe('approval_unsure')
    one.judge()
    const [first, second] = one.judged
    expect(second?.requestId).toBe(first?.requestId)
    await one.lastJudged().answer(failure('network_error'))
    undo(one)
    expect(codeOf(one)).toBe('approval_unsure')
    expect(one.undos).toEqual([])
    one.judge()
    expect(one.lastJudged().requestId).toBe(first?.requestId)
    await one.lastJudged().answer()
    undo(one)
    expect(one.lastUndo().operation).toBe(first?.requestId)
  })

  it('once the rights are others the record and the column are not named any more', async () => {
    const one = await judging()
    one.judge()
    one.store.forgetRead()
    await one.lastJudged().answer()
    expect(noticeOf(one)).toMatchObject({ record: null, judged: { isApproved: true } })
    expect(noticeOf(one)?.judged?.heading).toBeUndefined()
    expect(noticeOf(one)?.name).toBeUndefined()
    expect(one.store.seen().cellAt('r1', SPOTS.day)).toBeUndefined()
  })
})
