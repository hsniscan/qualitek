import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiResult, ErrorCode } from '../api/contract.ts'
import {
  createStandingRun,
  LONG_WORK_MS,
  OPEN_MS,
  PATIENCE_MS,
  WAIT_MS,
  type RunSeen,
  type StandingRun,
} from './standing-run.ts'
import { HOLD_MS } from '../ui/hold.ts'

// Counting what the rules of a table would change, putting them to it, and undoing that (decision 0030, section 5):
// what is sent and when, whatever the server answers. The words are in strip-text.test.ts.

type Answer = ApiResult<unknown>
const ok = (data: unknown): Answer => ({ ok: true, data })
const no = (code: ErrorCode, retryAfterSeconds: number | null = null): Answer => ({
  ok: false,
  error: { code, fields: [], retryAfterSeconds },
})
const counts = (changes: number, kept = 0, seen = 'rules-1'): Answer =>
  ok({ types: [{ type: 'lift', changes, kept, used: [] }], seen })
/** Of each rule the records that have a value of it. */
const uses = (...types: readonly Readonly<Record<string, number>>[]): Answer =>
  ok({
    types: types.map((used) => ({
      ...{ type: 'lift', changes: 2, kept: 0 },
      used: Object.entries(used).map(([id, records]) => ({ id, records })),
    })),
    seen: 'rules-1',
  })
const did = (changed: number, operationId: string | null = 'op-1'): Answer =>
  ok({ operationId, types: [{ type: 'lift', changed }] })

interface Server {
  readonly run: StandingRun
  /** What was asked, in order: 'count', 'apply <seen> <n of the request>', 'undo <operation> <n>'. */
  readonly asked: string[]
  /** Answers in turn, the last one for good; a promise is one that is on its way. */
  readonly says: { count: (Answer | Promise<Answer>)[]; write: (Answer | Promise<Answer>)[] }
  readonly signals: AbortSignal[]
  written: number
  others: number
  leave: () => void
  enter: () => void
}
let all: Server

function server(): Server {
  const asked: string[] = []
  const ids: string[] = []
  const says: Server['says'] = { count: [counts(0)], write: [did(1)] }
  const next = (from: (Answer | Promise<Answer>)[]): Promise<never> => {
    const answer = from.length > 1 ? from.shift() : from[0]
    return Promise.resolve(answer) as Promise<never>
  }
  const nth = (id: string): number => {
    if (!ids.includes(id)) ids.push(id)
    return ids.indexOf(id) + 1
  }
  const made: Server = {
    ...{ asked, says, signals: [], written: 0, others: 0, leave: () => undefined },
    enter: () => {
      made.leave = made.run.enter(() => (made.others += 1))
    },
    run: createStandingRun({
      ...{ person: 'ann', project: 'tower', table: 'lift_rule' },
      onWritten: () => (made.written += 1),
      client: {
        countFills: (_project, _table, signal) => {
          asked.push('count')
          if (signal !== undefined) made.signals.push(signal)
          return next(says.count)
        },
        applyFills: (_project, _table, { requestId, person, seen }) => {
          asked.push(`apply ${seen} ${String(nth(requestId))}${person === 'ann' ? '' : ' !'}`)
          return next(says.write)
        },
        revertOperation: (_project, operation, { requestId }) => {
          asked.push(`undo ${operation} ${String(nth(requestId))}`)
          return next(says.write)
        },
      },
    }),
  }
  return made
}

const pass = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)
const seen = (): RunSeen => all.run.seen()
/** Open, counted, and pressed if somebody likes. */
const opened = async (...count: Answer[]): Promise<void> => {
  if (count.length > 0) all.says.count = count
  all.enter()
  await pass(OPEN_MS)
  if (seen().counted.is !== 'counting') await pass(HOLD_MS)
}
/** Pressed: a request goes unless it is held or not there. */
const sent = (press: () => void): number => {
  const before = all.asked.length
  press()
  return all.asked.length - before
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(Math, 'random').mockReturnValue(0)
  all = server()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('a press on what is not there', () => {
  it('does nothing: not twice while it is written, and nothing is counted that has not failed', async () => {
    let end: (answer: Answer) => void = () => undefined
    all.says.write = [new Promise((resolve) => (end = resolve))]
    await opened(counts(4))
    expect([sent(all.run.retry), seen().counted.is]).toEqual([0, 'will'])
    await pass(HOLD_MS)
    expect(sent(all.run.apply)).toBe(1)
    await pass(HOLD_MS)
    expect(sent(all.run.apply)).toBe(0)
    end(did(4))
    await pass(HOLD_MS)
    expect(all.asked).toEqual(['count', 'apply rules-1 1'])
  })
})

describe('the number', () => {
  it('is asked for when the page is opened, and says who would change', async () => {
    all.says.count = [counts(340, 12)]
    all.enter()
    expect(seen().counted).toEqual({ is: 'counting' })
    await pass(OPEN_MS)
    expect(seen().counted).toMatchObject({ is: 'will', seen: 'rules-1' })
    expect(all.asked).toEqual(['count'])
  })

  it.each<[string, Answer, string]>([
    ['nothing would change, whatever was typed by hand', counts(0, 12), 'none'],
    ['too many would', ok({ tooMany: true, seen: 'x' }), 'too_many'],
    ['the rights are others now', no('forbidden'), 'none'],
    ['there is no such table any more', no('not_found'), 'none'],
    ['the server fails', no('internal_error'), 'failed'],
    ['no answer came', no('network_error'), 'failed'],
  ])('%s', async (_name, answer, is) => {
    await opened(answer)
    expect(seen().counted.is).toBe(is)
  })

  it('that could not be counted is asked for again when somebody wants it', async () => {
    await opened(no('internal_error'), counts(3))
    all.run.retry()
    await pass(0)
    expect(seen().counted.is).toBe('will')
  })

  it('waits while the server is busy, longer each time, and then says so', async () => {
    await opened(no('service_busy'))
    expect(seen().counted.is).toBe('counting')
    await pass(1_999)
    expect(all.asked).toHaveLength(1)
    await pass(1)
    expect(all.asked).toHaveLength(2)
    await pass(3_999)
    expect(all.asked).toHaveLength(2)
    await pass(120_000)
    expect(all.asked).toHaveLength(6)
    expect(seen().counted.is).toBe('failed')
  })

  it('is not there any more the moment a rule is written, and is counted once for five of them', async () => {
    await opened(counts(3), counts(8, 0, 'rules-2'))
    for (let rule = 0; rule < 5; rule += 1) {
      all.run.touch()
      expect(seen().counted.is).toBe('counting')
      await pass(WAIT_MS.quiet - 100)
    }
    expect(all.asked).toEqual(['count'])
    await pass(100)
    expect(all.asked).toEqual(['count', 'count'])
    expect(seen().counted).toMatchObject({ is: 'will', seen: 'rules-2' })
  })

  it('waits while somebody is in a cell, and for as long as a window is open', async () => {
    await opened(counts(3))
    all.run.touch()
    all.run.stir('cells')
    await pass(WAIT_MS.quiet * 2)
    all.run.stir('window')
    await pass(600_000)
    expect(all.asked).toHaveLength(1)
    all.run.stir('quiet')
    await pass(WAIT_MS.quiet)
    expect(all.asked).toHaveLength(2)
  })

  it('does not wait for ever: a cell may be left open', async () => {
    await opened(counts(3))
    all.run.touch()
    all.run.stir('cells')
    await pass(WAIT_MS.cells)
    expect(all.asked).toHaveLength(2)
  })

  it('is not asked for while nobody looks at the tab', async () => {
    const tab = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    all.enter()
    await pass(60_000)
    expect(all.asked).toEqual([])
    tab.mockReturnValue('visible')
    document.dispatchEvent(new Event('visibilitychange'))
    await pass(0)
    expect(all.asked).toEqual(['count'])
  })

  it('of the rules of before is not taken, and only one is counted at a time', async () => {
    let answer: (one: Answer) => void = () => undefined
    const slow = new Promise<Answer>((resolve) => (answer = resolve))
    let last: (one: Answer) => void = () => undefined
    all.says.count = [slow, new Promise<Answer>((resolve) => (last = resolve))]
    all.enter()
    await pass(OPEN_MS)
    all.run.touch()
    await pass(WAIT_MS.quiet * 3)
    expect(all.asked).toHaveLength(1)
    answer(counts(3))
    await pass(1)
    expect(all.asked).toHaveLength(2)
    expect(seen().counted.is).toBe('counting')
    last(counts(8, 0, 'rules-2'))
    await pass(0)
    expect(seen().counted).toMatchObject({ seen: 'rules-2' })
  })

  it('is given up when the person leaves, and asked for by nobody afterwards', async () => {
    all.says.count = [new Promise<Answer>(() => undefined)]
    all.enter()
    await pass(OPEN_MS)
    all.leave()
    expect(all.signals.map(({ aborted }) => aborted)).toEqual([true])
    all.enter()
    all.leave()
    await pass(600_000)
    expect(all.asked).toHaveLength(1)
  })
})

describe('putting the rules to them', () => {
  it('is one request however often it is pressed, for the rules that were seen', async () => {
    await opened(counts(3))
    all.run.apply()
    all.run.apply()
    await pass(0)
    // the second press of a double click, on the button that has come in the place of the first
    expect(seen()).toMatchObject({ work: null, isHeld: true })
    all.run.undo()
    all.run.apply()
    await pass(HOLD_MS)
    expect(all.asked).toEqual(['count', 'apply rules-1 1'])
    expect(seen()).toMatchObject({
      ...{ work: null, counted: { is: 'none' }, applied: { operationId: 'op-1', changed: 1 } },
    })
    expect(all.written).toBe(1)
  })

  it('is not pressed before the number is there', async () => {
    all.enter()
    all.run.apply()
    await pass(OPEN_MS)
    all.run.apply()
    await pass(HOLD_MS)
    expect(all.asked).toEqual(['count'])
  })

  it('takes no press for the button of before: held from when it comes, however long the work was', async () => {
    let answer: (one: Answer) => void = () => undefined
    all.says.write = [new Promise<Answer>((resolve) => (answer = resolve))]
    await opened(counts(3))
    all.run.apply()
    await pass(HOLD_MS * 5)
    answer(did(3))
    await pass(0)
    expect(seen()).toMatchObject({ applied: { changed: 3 }, isHeld: true })
    await pass(HOLD_MS - 1)
    expect(sent(all.run.undo)).toBe(0)
    // whoever goes on pressing never gets to it
    for (let press = 0; press < 12; press += 1) {
      await pass(300)
      expect(sent(all.run.undo)).toBe(0)
    }
    await pass(HOLD_MS - 1)
    expect(seen().isHeld).toBe(true)
    await pass(1)
    expect(seen().isHeld).toBe(false)
    expect(sent(all.run.undo)).toBe(1)
  })

  it('is sent again by itself with the same request, and says why', async () => {
    all.says.write = [no('service_busy'), no('network_error'), no('service_busy', 4), did(3)]
    await opened(counts(3))
    all.run.apply()
    await pass(0)
    expect(seen().work?.again).toBe('busy')
    await pass(1_000)
    expect(seen().work).toMatchObject({ again: 'silent' })
    await pass(LONG_WORK_MS)
    expect(seen().work).toMatchObject({ again: 'busy', isLong: true })
    await pass(3_999)
    expect(all.asked).toHaveLength(4)
    await pass(1)
    expect(new Set(all.asked.slice(1))).toEqual(new Set(['apply rules-1 1']))
    expect(seen().applied?.changed).toBe(3)
  })

  it.each<[string, Answer[], string, number]>([
    ['only ever busy: nothing was written', [no('service_busy')], 'busy', 0],
    [
      'once without an answer: it may have been done',
      [no('network_error'), no('service_busy')],
      'unknown',
      1,
    ],
  ])('%s, and one press goes on with the same request', async (_name, answers, why, written) => {
    all.says.write = answers
    await opened(counts(3))
    all.run.apply()
    await pass(PATIENCE_MS + 10_000)
    expect(seen().isHeld).toBe(false)
    expect(seen()).toMatchObject({ work: null, stuck: { why } })
    expect(all.written).toBe(written)
    const before = all.asked.length
    await pass(600_000)
    expect(all.asked).toHaveLength(before)
    all.says.write = [did(3)]
    all.run.retry()
    all.run.retry()
    await pass(HOLD_MS)
    expect(all.asked.slice(before)).toEqual(['apply rules-1 1'])
    expect(seen()).toMatchObject({ stuck: null, applied: { changed: 3 } })
  })

  it('counts anew when the rules are others by then, and says it', async () => {
    all.says.write = [no('rules_changed')]
    await opened(counts(3), counts(8, 0, 'rules-2'))
    all.run.apply()
    await pass(HOLD_MS)
    await pass(1)
    expect(seen()).toMatchObject({
      ...{ told: { is: 'rules_changed' }, counted: { is: 'will', seen: 'rules-2' }, stuck: null },
    })
    all.says.write = [did(8)]
    all.run.apply()
    await pass(HOLD_MS)
    expect(all.asked.at(-1)).toBe('apply rules-2 2')
    expect(seen().told).toBeNull()
  })

  it.each<[ErrorCode, object]>([
    ['too_many_records', { counted: { is: 'too_many' }, stuck: null }],
    ['forbidden', { counted: { is: 'none' }, told: { is: 'refused' }, stuck: null }],
    ['project_archived', { counted: { is: 'none' }, told: { is: 'refused' }, stuck: null }],
    ['rate_limited', { stuck: { why: 'refused' } }],
  ])('refused with %s', async (code, then) => {
    all.says.write = [no(code)]
    await opened(counts(3))
    all.run.apply()
    await pass(HOLD_MS)
    expect(seen()).toMatchObject({ work: null, applied: null, ...then })
    expect(all.written).toBe(0)
  })

  it.each<ErrorCode>(['unknown_error', 'internal_error'])(
    'may have been done after %s: it is asked with the same request, and the records are read again',
    async (code) => {
      all.says.write = [no(code), did(3)]
      await opened(counts(3))
      all.run.apply()
      await pass(HOLD_MS)
      expect(seen()).toMatchObject({ stuck: { why: 'unknown' }, work: null })
      expect(all.written).toBe(1)
      all.run.retry()
      await pass(0)
      expect(all.asked).toEqual(['count', 'apply rules-1 1', 'apply rules-1 1'])
      expect(seen()).toMatchObject({ stuck: null, applied: { changed: 3 } })
    },
  )

  it.each<ErrorCode>(['forbidden', 'project_archived'])(
    'without an answer and then %s: that does not say what became of the first one',
    async (code) => {
      all.says.write = [no('network_error'), no(code)]
      await opened(counts(3))
      all.run.apply()
      await pass(5_000)
      expect(seen()).toMatchObject({ stuck: { why: 'unknown' }, told: null })
    },
  )

  it.each<[string, Answer, string]>([
    ['the rules are others', no('rules_changed'), 'rules_changed'],
    ['the rights are gone', no('forbidden'), 'refused'],
    ['nothing was left to change', did(0, null), 'nothing_left'],
  ])(
    'a second time says what became of it when %s, and the first can be undone',
    async (...one) => {
      const [, answer, is] = one
      await opened(counts(340), counts(5), counts(0))
      all.says.write = [did(340), answer]
      all.run.apply()
      await pass(HOLD_MS)
      all.leave()
      all.enter()
      await pass(OPEN_MS + HOLD_MS)
      expect(seen().counted.is).toBe('will')
      all.run.apply()
      await pass(HOLD_MS)
      await pass(HOLD_MS)
      expect(seen()).toMatchObject({ told: { is }, applied: { operationId: 'op-1', changed: 340 } })
      expect(seen().counted.is).toBe('none')
      expect(sent(all.run.undo)).toBe(1)
    },
  )

  it('a second time changes records: that is the one that is undone', async () => {
    all.says.write = [did(340), did(5, 'op-2')]
    await opened(counts(340), counts(5))
    all.run.apply()
    await pass(HOLD_MS)
    all.leave()
    all.enter()
    await pass(OPEN_MS + HOLD_MS)
    all.run.apply()
    await pass(HOLD_MS)
    expect(seen().applied).toEqual({ operationId: 'op-2', changed: 5 })
    all.run.undo()
    expect(all.asked.at(-1)).toBe('undo op-2 3')
  })

  it('takes no press for "Uygula" when it comes beside "Geri al"', async () => {
    let answer: (one: Answer) => void = () => undefined
    await opened(counts(3))
    all.run.apply()
    await pass(HOLD_MS)
    all.says.count = [new Promise<Answer>((resolve) => (answer = resolve))]
    all.leave()
    all.enter()
    await pass(OPEN_MS + HOLD_MS)
    expect(seen().isHeld).toBe(false)
    answer(counts(5))
    await pass(0)
    expect(seen()).toMatchObject({ counted: { is: 'will' }, isHeld: true })
    expect(sent(all.run.apply)).toBe(0)
  })

  it('without an answer when it was sent again by itself: that is not forgotten', async () => {
    all.says.write = [no('service_busy'), no('network_error'), no('forbidden')]
    await opened(counts(3))
    all.run.apply()
    await pass(5_000)
    expect(seen()).toMatchObject({ stuck: { why: 'unknown' }, told: null })
  })

  it('without an answer and then sent again by the person: that is not forgotten either', async () => {
    all.says.write = [no('internal_error'), no('forbidden')]
    await opened(counts(3))
    all.run.apply()
    await pass(HOLD_MS)
    all.run.retry()
    await pass(HOLD_MS)
    expect(seen()).toMatchObject({ stuck: { why: 'unknown' }, told: null })
  })

  it('for somebody who is not the one of the page asks who is there', async () => {
    all.says.write = [no('person_changed')]
    await opened(counts(3))
    all.run.apply()
    await pass(HOLD_MS)
    expect(all.others).toBe(1)
  })

  it('counts again when a rule was written meanwhile', async () => {
    let answer: (one: Answer) => void = () => undefined
    all.says.write = [new Promise<Answer>((resolve) => (answer = resolve))]
    await opened(counts(3), counts(2, 0, 'rules-2'))
    all.run.apply()
    all.run.touch()
    await pass(WAIT_MS.quiet * 2)
    expect(all.asked).toHaveLength(2)
    answer(did(3))
    await pass(0)
    await pass(1)
    expect(seen()).toMatchObject({ applied: { changed: 3 }, counted: { seen: 'rules-2' } })
  })
})

describe('whoever goes to another page', () => {
  it('while it is written finds what became of it, and nothing is counted for that', async () => {
    let answer: (one: Answer) => void = () => undefined
    all.says.write = [no('service_busy'), new Promise<Answer>((resolve) => (answer = resolve))]
    await opened(counts(3))
    all.run.apply()
    await pass(500)
    all.leave()
    await pass(5_000)
    all.enter()
    expect(seen().work?.what).toBe('apply')
    all.leave()
    answer(did(3))
    await pass(0)
    expect(all.written).toBe(1)
    all.enter()
    await pass(OPEN_MS * 10)
    expect(seen()).toMatchObject({ work: null, applied: { operationId: 'op-1' } })
    expect(all.asked.filter((one) => one === 'count')).toHaveLength(1)
  })

  it('after it was said can still undo it, beside the number of now', async () => {
    await opened(counts(3), counts(0), counts(5))
    all.run.apply()
    await pass(HOLD_MS)
    const applied = { operationId: 'op-1', changed: 1 }
    for (const is of ['none', 'will']) {
      all.leave()
      await pass(60_000)
      all.enter()
      expect(seen()).toMatchObject({ applied, counted: { is: 'counting' } })
      await pass(OPEN_MS + HOLD_MS)
      expect(seen()).toMatchObject({ applied, counted: { is } })
    }
    expect(sent(all.run.undo)).toBe(1)
    await pass(0)
    expect(all.asked.at(-1)).toBe('undo op-1 2')
  })

  it('while nobody knows what became of it finds that, and the same request to find out', async () => {
    all.says.write = [no('internal_error'), did(3)]
    await opened(counts(3))
    all.run.apply()
    await pass(HOLD_MS)
    all.leave()
    all.enter()
    await pass(OPEN_MS + HOLD_MS)
    expect(seen().stuck?.why).toBe('unknown')
    all.run.retry()
    await pass(0)
    expect(all.asked.at(-1)).toBe('apply rules-1 1')
    expect(seen().applied?.changed).toBe(3)
  })

  it('and only drops by before it has counted finds it counted the next time', async () => {
    let answer: (one: Answer) => void = () => undefined
    all.says.write = [new Promise<Answer>((resolve) => (answer = resolve))]
    all.says.count = [counts(3), new Promise<Answer>(() => undefined), counts(5)]
    all.enter()
    await pass(OPEN_MS + HOLD_MS)
    all.run.apply()
    all.leave()
    answer(no('rules_changed'))
    await pass(0)
    all.enter()
    await pass(100)
    all.leave()
    all.enter()
    await pass(OPEN_MS)
    expect(seen()).toMatchObject({ told: { is: 'rules_changed' }, counted: { is: 'will' } })
  })

  it('and signs out sends nothing any more', async () => {
    all.says.write = [no('service_busy')]
    await opened(counts(3))
    all.run.apply()
    await pass(0)
    all.run.stop()
    await pass(600_000)
    expect(all.asked).toHaveLength(2)
  })
})

describe('undoing it', () => {
  const applied = async (): Promise<void> => {
    await opened(counts(3), counts(3, 0, 'rules-1'))
    all.run.apply()
    await pass(HOLD_MS)
  }
  const row = { type: 'lift', key: null, code: 'changed', whole: false, fields: [] }

  it('is one request, and then it is counted what would change now', async () => {
    await applied()
    all.says.write = [
      no('service_busy'),
      ok({
        ...{ operationId: 'op-2', reverted: 338 },
        skipped: [
          { ...row, id: 'a' },
          { ...row, id: 'a', code: 'invalid' },
          { ...row, id: 'b' },
        ],
      }),
    ]
    all.run.undo()
    all.run.undo()
    await pass(1_000)
    await pass(1)
    expect(all.asked.slice(2)).toEqual(['undo op-1 2', 'undo op-1 2', 'count'])
    expect(seen()).toMatchObject({
      told: { is: 'undone', reverted: 338, skipped: 2 },
      ...{ applied: null, counted: { is: 'will' } },
    })
    expect(all.written).toBe(2)
  })

  it.each<[ErrorCode, string]>([
    ['already_reverted', 'undone_before'],
    ['forbidden', 'undo_refused'],
    ['not_revertible', 'undo_refused'],
  ])('refused with %s is said, and is not offered again', async (code, is) => {
    await applied()
    all.says.write = [no(code)]
    all.run.undo()
    await pass(HOLD_MS)
    await pass(1)
    expect(seen()).toMatchObject({ told: { is }, applied: null, stuck: null })
  })

  it('is not there any more when a rule was written: the number of now comes in its place', async () => {
    await applied()
    all.run.touch()
    expect(seen()).toMatchObject({ applied: null, counted: { is: 'counting' } })
    await pass(HOLD_MS)
    expect(sent(all.run.undo)).toBe(0)
  })

  it('that did not come through is not kept once a rule is written', async () => {
    all.says.write = [no('rate_limited')]
    await opened(counts(3), counts(8, 0, 'rules-2'))
    all.run.apply()
    await pass(HOLD_MS)
    expect(seen().stuck?.why).toBe('refused')
    all.run.touch()
    await pass(WAIT_MS.quiet)
    expect(seen()).toMatchObject({ stuck: null, counted: { seen: 'rules-2' } })
  })

  it('is not there where nothing was changed', async () => {
    all.says.write = [did(0, null)]
    await applied()
    all.run.undo()
    await pass(HOLD_MS)
    expect(all.asked).toHaveLength(2)
  })
})

describe('what the queue of the table is told, for Ctrl+Z', () => {
  let told: string[] = []
  const said = (): string[] => {
    const now = told
    told = []
    return now
  }
  const followed = (): void => {
    told = []
    const ids: string[] = []
    all.run.follow(({ id, ...news }) => {
      if (!ids.includes(id)) ids.push(id)
      const more = Object.entries(news).flatMap(([name, value]) =>
        name === 'is' ? [] : [`${name} ${String(value)}`],
      )
      told.push([String(ids.indexOf(id) + 1), news.is, ...more].join(' '))
      last = id
    })
  }
  let last = ''
  const applied = async (...answers: Answer[]): Promise<void> => {
    followed()
    if (answers.length > 0) all.says.write = answers
    await opened(counts(3))
    all.run.apply()
    await pass(HOLD_MS)
  }
  const UNDONE = ok({ operationId: 'op-2', reverted: 3, skipped: [] })

  it('is each step of it, by one id from the first to the last', async () => {
    await applied()
    expect(said()).toEqual(['1 applying', '1 applied operation op-1'])
    all.says.write = [UNDONE]
    all.run.undo()
    expect(said()).toEqual(['1 undoing'])
    await pass(0)
    expect(said()).toEqual(['1 undone reverted 3 skipped 0'])
  })

  it.each([
    ['nothing was left to change', did(0, null)],
    ['the rules were others by then', no('rules_changed')],
    ['there were too many', no('too_many_records')],
    ['it was refused', no('forbidden')],
    ['the server had no time for it', no('rate_limited')],
  ])('that nothing was written where %s', async (_name, answer) => {
    await applied(answer)
    expect(said()).toEqual(['1 applying', '1 not_applied'])
  })

  it('that nobody knows it, and nobody will once a rule is written', async () => {
    await applied(no('unknown_error'))
    expect(said()).toEqual(['1 applying', '1 unsure canRetry true'])
    all.run.touch()
    expect(said()).toEqual(['1 unsure canRetry false'])
  })

  it('and that it was after all, by the button that asks again', async () => {
    await applied(no('unknown_error'))
    said()
    all.says.write = [did(3)]
    all.run.retry()
    await pass(0)
    expect(said()).toEqual(['1 applying', '1 applied operation op-1'])
  })

  it.each<[ErrorCode, string]>([
    ['already_reverted', '1 undone_before'],
    ['forbidden', '1 undo_refused'],
    ['rate_limited', '1 not_undone'],
    ['unknown_error', '1 undo_unsure canRetry true'],
  ])('what came of undoing it: %s', async (code, then) => {
    await applied()
    said()
    all.says.write = [no(code)]
    expect(all.run.undoOf(last)).toBe(true)
    await pass(0)
    expect(said()).toEqual(['1 undoing', then])
  })

  it('undoes it with the same request as the button, once, also when the button has gone', async () => {
    await applied()
    all.run.touch()
    expect(seen().applied).toBeNull()
    all.says.write = [UNDONE]
    expect([all.run.undoOf(last), all.run.undoOf(last)]).toEqual([true, false])
    await pass(0)
    expect(all.asked.filter((one) => one.startsWith('undo'))).toEqual(['undo op-1 2'])
    expect(seen().told).toMatchObject({ is: 'undone', reverted: 3 })
  })

  it('asks the same request again where nothing was undone, and none where nobody knows', async () => {
    await applied()
    all.says.write = [no('rate_limited'), no('unknown_error')]
    all.run.undoOf(last)
    await pass(0)
    all.run.undoOf(last)
    await pass(0)
    expect(all.asked.slice(2)).toEqual(['undo op-1 2', 'undo op-1 2'])
    expect(all.run.undoOf(last)).toBe(false)
    // the button does, and says so
    said()
    all.says.write = [UNDONE]
    await pass(HOLD_MS)
    all.run.retry()
    await pass(0)
    expect(all.asked.at(4)).toBe('undo op-1 2')
    expect(said()).toEqual(['1 undoing', '1 undone reverted 3 skipped 0'])
  })

  it('takes a rule that is written then for one that ends the question: it can be undone anew', async () => {
    await applied()
    all.says.write = [no('unknown_error')]
    all.run.undoOf(last)
    await pass(0)
    said()
    all.run.touch()
    expect(said()).toEqual(['1 not_undone'])
    expect(all.run.undoOf(last)).toBe(true)
  })

  it('that nobody will know it once the strip goes with the right, and that it is there again with it', async () => {
    await applied(no('unknown_error'))
    said()
    all.leave()
    all.run.withdraw()
    expect([said(), seen().stuck]).toEqual([['1 unsure canRetry false'], null])
    all.run.withdraw()
    expect(said()).toEqual([])
    // somebody has given it back
    all.enter()
    await pass(OPEN_MS + HOLD_MS)
    all.says.write = [no('unknown_error')]
    all.run.apply()
    await pass(0)
    expect(said()).toEqual(['2 applying', '2 unsure canRetry true'])
  })

  it('the same of putting them to the records that ends after the strip has gone', async () => {
    let answer: (result: Answer) => void = () => undefined
    followed()
    all.says.write = [new Promise((resolve) => (answer = resolve))]
    await opened(counts(3))
    all.run.apply()
    all.run.withdraw()
    answer(no('unknown_error'))
    await pass(0)
    expect([said(), seen().stuck]).toEqual([['1 applying', '1 unsure canRetry false'], null])
  })

  it('and of undoing it, which is asked for anew then: the server knows whether it was', async () => {
    let answer: (result: Answer) => void = () => undefined
    await applied()
    all.says.write = [new Promise((resolve) => (answer = resolve))]
    expect(all.run.undoOf(last)).toBe(true)
    all.run.withdraw()
    said()
    answer(no('unknown_error'))
    await pass(0)
    expect([said(), seen().stuck]).toEqual([['1 undo_unsure canRetry false'], null])
    all.says.write = [no('already_reverted')]
    expect(all.run.undoOf(last)).toBe(true)
    await pass(0)
    expect(said()).toEqual(['1 undoing', '1 undone_before'])
  })

  it('leaves the button of another time alone', async () => {
    await applied()
    const first = last
    all.says.count = [counts(3)]
    all.says.write = [did(9, 'op-9'), UNDONE]
    all.leave()
    all.enter()
    await pass(OPEN_MS + HOLD_MS)
    all.run.apply()
    await pass(HOLD_MS)
    expect(all.run.undoOf(first)).toBe(true)
    await pass(0)
    expect(seen().applied).toEqual({ operationId: 'op-9', changed: 9 })
  })

  it('goes on being told while the page is away, and not once they have signed out', async () => {
    let answer: (result: Answer) => void = () => undefined
    followed()
    all.says.write = [new Promise((resolve) => (answer = resolve))]
    await opened(counts(3))
    all.run.apply()
    all.leave()
    answer(did(3))
    await pass(0)
    expect(said()).toEqual(['1 applying', '1 applied operation op-1'])
    all.run.stop()
    expect([all.run.undoOf(last), said()]).toEqual([false, []])
  })
})

describe('how many records have a value of a rule', () => {
  const used = (id = 'one'): number | null => {
    const known = seen().used
    return known === null ? null : (known.get(id) ?? 0)
  }

  it('is known with the count, of all types together; none only of a rule that has given none', async () => {
    all.says.count = [uses({ one: 120, two: 1 }, { one: 3 })]
    all.enter()
    expect(used()).toBeNull()
    await pass(OPEN_MS)
    expect([used('one'), used('two'), used('three')]).toEqual([123, 1, 0])
  })

  it.each([
    ['too many would change', ok({ tooMany: true, seen: 'x' })],
    ['the server fails', no('internal_error')],
    ['the rights are others now', no('forbidden')],
  ])('is not known where %s', async (_name, answer) => {
    await opened(answer)
    expect(used()).toBeNull()
  })

  it('is not known from when a rule is written until it is counted anew', async () => {
    await opened(uses({ one: 5 }), uses({ one: 7 }))
    all.run.touch()
    expect(used()).toBeNull()
    await pass(WAIT_MS.quiet - 1)
    expect(used()).toBeNull()
    await pass(1)
    expect(used()).toBe(7)
  })

  // the number of before says none of a rule that all of them have a value of by now
  it('is not known once the rules were put to the records, for they are not counted after that', async () => {
    await opened(uses({}))
    all.says.write = [did(120)]
    expect(used()).toBe(0)
    all.run.apply()
    expect(used()).toBeNull()
    await pass(0)
    expect(seen().applied).toMatchObject({ changed: 120 })
    await pass(60_000)
    expect(used()).toBeNull()
    all.leave()
    all.says.count = [uses({ one: 120 })]
    all.enter()
    expect(used()).toBeNull()
    await pass(OPEN_MS)
    expect(used()).toBe(120)
  })

  it.each([
    ['refused', no('forbidden')],
    ['nobody knows whether they were', no('unknown_error')],
  ])('nor where that was %s', async (_name, answer) => {
    await opened(uses({ one: 5 }))
    all.says.write = [answer]
    all.run.apply()
    await pass(0)
    expect([seen().work, used()]).toEqual([null, null])
  })

  it('is known again after an undoing, by the count that comes after it', async () => {
    await opened(uses({}))
    all.run.apply()
    await pass(HOLD_MS)
    all.says.count = [uses({ one: 2 })]
    all.says.write = [ok({ operationId: 'op-2', reverted: 1, skipped: [] })]
    all.run.undo()
    expect(used()).toBeNull()
    await pass(OPEN_MS)
    expect(used()).toBe(2)
  })

  it('is not taken from a count that was on its way while something was undone', async () => {
    await opened(uses({}))
    all.run.apply()
    await pass(HOLD_MS)
    const { promise, resolve: answer } = Promise.withResolvers<Answer>()
    all.says.count = [promise, uses({ one: 9 })]
    // the page is opened again: it is counted, and what was put to them can be undone meanwhile
    all.leave()
    all.enter()
    await pass(OPEN_MS)
    all.says.write = [no('unknown_error')]
    await pass(HOLD_MS)
    expect(sent(all.run.undo)).toBe(1)
    await pass(0)
    answer(uses({ one: 1 }))
    await pass(0)
    expect(used()).toBeNull()
  })

  // the server was busy with another count, and is asked again while the undoing is on its way
  it('nor from one that the server had put off until then', async () => {
    await opened(uses({}))
    all.run.apply()
    await pass(HOLD_MS)
    all.says.count = [no('service_busy', 2), uses({ one: 1 })]
    all.leave()
    all.enter()
    await pass(OPEN_MS)
    await pass(HOLD_MS)
    const { promise, resolve: answer } = Promise.withResolvers<Answer>()
    all.says.write = [promise]
    expect(sent(all.run.undo)).toBe(1)
    await pass(2_000)
    expect(all.asked.at(-1)).toBe('count')
    expect([seen().work?.what, used()]).toEqual(['undo', null])
    answer(no('unknown_error'))
    await pass(0)
    expect([seen().work, used()]).toEqual([null, null])
  })
})
