import { describe, expect, it } from 'vitest'
import { failFive, firstOf, held, problemsOf, stored } from './test-held.ts'
import {
  createClock,
  failure,
  rig,
  rowOfFields,
  settled,
  SPOTS,
  storeOn,
  VIEW,
} from './test-writes.ts'

// Values that are typed again, sent again or left (decision 0024, section 4): nothing is lost because it
// looks as if nothing was changed, and nothing goes past what is on its way.

const SECOND = 1000
const HOUR = 3600 * SECOND

describe('the old value, over a write of which nobody knows whether it was written', () => {
  it('goes to the server, though the table shows that it stands there', async () => {
    for (const isInBox of [false, true]) {
      const all = await held({ day: 'A' })
      const { store, at, write, calls, last, server } = all
      const old = at('r1', 'day')
      write('r1', 'day', 'B')
      await calls[0]?.reach()
      await failFive(all)
      expect(problemsOf(store)).toEqual([['r1', 'server_error', 'B']])
      if (isInBox) store.open(old)
      store.write(old, { text: 'A', value: 'A' })
      // the server has B: it says so, and it is the person's own
      await last().answer()
      await last().answer()
      expect(stored(server, 'r1', 'day')).toBe('A')
      expect(store.seen().unsaved).toBe(0)
    }
  })

  it('typed while that is still being tried: it follows it', async () => {
    const all = await held({ day: 'A' })
    const { store, at, write, calls, last, server } = all
    const old = at('r1', 'day')
    write('r1', 'day', 'B')
    await calls[0]?.reach()
    store.write(old, { text: 'A', value: 'A' })
    await failFive(all)
    await last().answer()
    await last().answer()
    expect(stored(server, 'r1', 'day')).toBe('A')
    expect(problemsOf(store)).toEqual([])
  })

  it('also when a text that is no value was typed between', async () => {
    const all = await held({ day: 'A' })
    const { store, at, write, calls, last, server } = all
    const old = at('r1', 'day')
    write('r1', 'day', 'B')
    await calls[0]?.reach()
    await failFive(all)
    store.refuse(old, '31.02', { code: 'invalid_date' })
    expect(problemsOf(store)).toEqual([['r1', 'invalid_date', '31.02']])
    store.write(old, { text: 'A', value: 'A' })
    await last().answer()
    await last().answer()
    expect(stored(server, 'r1', 'day')).toBe('A')
  })

  it('and somebody else who has emptied the cell since is asked about', async () => {
    const all = await held({ day: 'A' })
    const { store, at, write, calls, last, server } = all
    const old = at('r1', 'day')
    write('r1', 'day', 'B')
    await calls[0]?.reach()
    await failFive(all)
    store.refuse(old, '31.02', { code: 'invalid_date' })
    server.byOther('r1', { day: null })
    store.write(old, { text: 'C', value: 'C' })
    await last().answer()
    expect(problemsOf(store)).toEqual([['r1', 'cell', 'C']])
    expect(stored(server, 'r1', 'day')).toBeNull()
  })

  it('the first answer was lost and then the record was closed: that says nothing of the first', async () => {
    const { store, at, write, calls, last, clock, server } = await held({ day: 'A' })
    const old = at('r1', 'day')
    write('r1', 'day', 'B')
    await calls[0]?.reach()
    await calls[0]?.answer(failure('network_error'))
    await clock.pass(SECOND)
    await calls[1]?.answer(failure('forbidden'))
    expect(problemsOf(store)).toEqual([['r1', 'forbidden', 'B']])
    store.write(old, { text: 'A', value: 'A' })
    await last().answer()
    await last().answer()
    expect(stored(server, 'r1', 'day')).toBe('A')
  })

  it('tried again and then the record was closed: that says nothing of the first either', async () => {
    const all = await held({ day: 'A' })
    const { store, at, write, calls, last, server } = all
    const old = at('r1', 'day')
    write('r1', 'day', 'B')
    await calls[0]?.reach()
    await failFive(all)
    store.retry(firstOf(store))
    await last().answer(failure('forbidden'))
    expect(problemsOf(store)).toEqual([['r1', 'forbidden', 'B']])
    store.write(old, { text: 'A', value: 'A' })
    await last().answer()
    await last().answer()
    expect(stored(server, 'r1', 'day')).toBe('A')
  })

  it('what is read since stands there, and is written over without a question', async () => {
    const all = await held({ day: 'A' })
    const { store, write, last, server, refresh } = all
    write('r1', 'day', 'B')
    await failFive(all)
    server.byOther('r1', { day: 'X' })
    refresh()
    write('r1', 'day', 'C')
    await last().answer()
    expect(problemsOf(store)).toEqual([])
    expect(stored(server, 'r1', 'day')).toBe('C')
  })

  it('what was read before says nothing of what stands there now', async () => {
    const { store, at, write, calls, server, refresh } = await held({ day: 'A' })
    store.open(at('r1', 'day'))
    server.byOther('r1', { day: null })
    refresh()
    server.byOther('r1', { day: 'X' })
    write('r1', 'day', null)
    await calls[0]?.answer()
    expect(problemsOf(store)).toEqual([['r1', 'cell', '']])
  })
})

describe('a refusal while the cell is open', () => {
  it.each(['forbidden', 'not_found', 'record_deleted', 'validation_failed'] as const)(
    '%s: the same value typed once more is not passed over',
    async (code) => {
      const { store, at, write, calls } = await held({ day: 'A' })
      const old = at('r1', 'day')
      write('r1', 'day', 'B')
      store.open(old)
      store.type('B')
      await calls[0]?.answer(failure(code))
      expect(problemsOf(store).map(([, , text]) => text)).toEqual(['B'])
      // the box is still open, and is no problem of the list
      expect(store.seen().unsaved).toBe(2)
      store.write(old, { text: 'B', value: 'B' })
      expect(calls).toHaveLength(2)
      expect(store.seen().unsaved).toBe(1)
    },
  )

  it('also when a half text of the same cell is in the list between them', async () => {
    const { store, at, write, calls } = await held({ day: 'A' })
    const old = at('r1', 'day')
    write('r1', 'day', 'B')
    store.open(old)
    store.type('hal')
    store.open(at('r2', 'day'))
    store.open(old)
    await calls[0]?.answer(failure('validation_failed'))
    store.write(old, { text: 'B', value: 'B' })
    expect(calls).toHaveLength(2)
  })

  it('and when it was not: as it was before is nothing', async () => {
    const { store, at, write, calls } = await held({ day: 'A' })
    const old = at('r1', 'day')
    write('r1', 'day', 'B')
    await calls[0]?.answer(failure('forbidden'))
    store.write(old, { text: 'A', value: 'A' })
    expect([calls.length, store.seen().unsaved]).toEqual([1, 0])
  })

  it('after two values: the open cell is compared with what was there before both', async () => {
    const { store, at, write, calls } = await held({ day: 'A' })
    const old = at('r1', 'day')
    write('r1', 'day', 'B')
    write('r1', 'day', 'C')
    store.open(old)
    await calls[0]?.answer(failure('forbidden'))
    expect(problemsOf(store)).toEqual([['r1', 'forbidden', 'C']])
    store.write(old, { text: 'D', value: 'D' })
    await calls[1]?.answer()
    expect(problemsOf(store)).toEqual([])
  })
})

describe('what the open cell showed', () => {
  it('was an own value that is refused: also what was there before it is a change now', async () => {
    const { store, at, write, calls, server } = await held({ day: 'A' })
    write('r1', 'day', 'bad')
    store.open(at('r1', 'day'))
    server.byOther('r1', { day: 'X' })
    await calls[0]?.answer(failure('validation_failed'))
    write('r1', 'day', 'A')
    await calls[1]?.answer()
    expect(problemsOf(store)).toEqual([['r1', 'cell', 'A']])
    expect(stored(server, 'r1', 'day')).toBe('X')
  })

  it('is of a record of which nobody knows whether it was opened: the same value is not passed over', async () => {
    const all = await held()
    const { store, calls, last, server } = all
    const at = { view: VIEW, record: 'new', spot: SPOTS.day }
    store.create({ view: VIEW, record: 'new' }, [{ spot: SPOTS.day, text: 'D', value: 'D' }])
    await calls[0]?.reach()
    await failFive(all)
    server.byOther('new', { day: 'X' })
    const row = rowOfFields('new', 2, { day: 'X' })
    store.write({ ...at, row }, { text: 'D', value: 'D' })
    store.retry(firstOf(store))
    await last().answer()
    expect(problemsOf(store)).toEqual([['new', 'cell', 'D']])
  })
})

describe('"try again"', () => {
  it('goes behind what is on its way: one of a record at a time', async () => {
    const { store, write, calls } = await held()
    write('r1', 'day', 'D1')
    await calls[0]?.answer(failure('forbidden'))
    write('r1', 'size', 'S1')
    store.retry(firstOf(store))
    expect(calls.map(({ changes }) => changes)).toEqual([{ day: 'D1' }, { size: 'S1' }])
    await calls[1]?.answer()
    expect(calls[2]?.changes).toEqual({ day: 'D1' })
  })

  it('goes behind a change of a number: a new record gets the one that is free by then', async () => {
    const { store, write, calls } = await held()
    const cell = { spot: SPOTS.no, text: 'r1', value: 'r1' }
    store.create({ view: VIEW, record: 'new' }, [cell])
    await calls[0]?.answer(failure('key_taken'))
    write('r2', 'day', 'D2')
    write('r1', 'no', 'r1 A')
    store.retry(firstOf(store))
    await calls[1]?.answer()
    expect(calls.map(({ id }) => id)).toEqual(['new', 'r2', 'r1'])
    await calls[2]?.answer()
    expect(calls.map(({ id }) => id)).toEqual(['new', 'r2', 'r1', 'new'])
  })

  it('does nothing to a question: that is answered with mine or theirs', async () => {
    const { store, at, write, server, refresh, calls } = await held({ day: 'D0' })
    store.open(at('r1', 'day'))
    server.byOther('r1', { day: 'X' })
    refresh()
    write('r1', 'day', 'D1')
    store.forgetRead()
    store.retry(firstOf(store))
    expect(calls).toEqual([])
    expect(problemsOf(store)).toEqual([['r1', 'cell', 'D1']])
  })

  it('and "mine", said the next day, is of that day: nobody is asked about yesterday', async () => {
    const { store, at, server, last, clock } = await held({ day: 'D0' })
    const [day, size] = [at('r1', 'day'), at('r2', 'size')]
    server.byOther('r1', { day: 'X' })
    store.write(day, { text: 'D1', value: 'D1' })
    await last().answer()
    store.write(size, { text: 'S1', value: 'S1' })
    await last().answer(failure('forbidden'))
    await clock.pass(13 * HOUR)
    const [question, refused] = store.seen().problems.map(({ id }) => id)
    store.insist(question ?? '')
    await last().answer()
    store.retry(refused ?? '')
    await last().answer()
    expect(store.seen()).toMatchObject({ halted: null, unsaved: 0 })
    expect(stored(server, 'r1', 'day')).toBe('D1')
  })

  it('"mine", also of a number, is compared with what is shown now: it is not asked about again', async () => {
    const { store, at, server, last } = await held()
    const number = at('r1', 'no')
    server.byOther('r1', { no: 'X' })
    store.write(number, { text: 'N1', value: 'N1' })
    await last().answer()
    store.insist(firstOf(store))
    expect(problemsOf(store)).toEqual([])
    expect(last()).toMatchObject({ version: 2, changes: { no: 'N1' } })
  })

  it('"mine", though something beside it was changed, is asked about once', async () => {
    const { store, write, last, server, clock } = await held({ heat: 'H0' })
    write('r1', 'heat', 'H1')
    server.byOther('r1', { material: 'M' })
    await last().answer()
    expect(problemsOf(store)).toEqual([['r1', 'beside', 'H1']])
    store.insist(firstOf(store))
    await last().answer()
    await clock.pass(SECOND)
    expect(problemsOf(store)).toEqual([])
    expect(stored(server, 'r1', 'heat')).toBe('H1')
  })

  it('and says nothing of what somebody else has written into the cell itself since', async () => {
    const { store, write, last, server } = await held({ heat: 'H0' })
    write('r1', 'heat', 'H1')
    server.byOther('r1', { material: 'M' })
    await last().answer()
    server.byOther('r1', { heat: 'X' })
    store.saw(VIEW, server.rows(), store.turn())
    store.insist(firstOf(store))
    expect(problemsOf(store)).toEqual([['r1', 'cell', 'H1']])
    expect(stored(server, 'r1', 'heat')).toBe('X')
  })
})

describe('one after the other', () => {
  it('the own material is no change beside the heat number', async () => {
    const { store, write, last, server } = await held()
    write('r1', 'material', 'M')
    write('r1', 'heat', 'H')
    await last().answer()
    await last().answer()
    expect(problemsOf(store)).toEqual([])
    expect(server.records.get('r1')?.fields).toMatchObject({ material: 'M', heat: 'H' })
  })

  it('what the server has filled in in a new record is not written over unseen', async () => {
    const { store, calls, last } = await held()
    store.create({ view: VIEW, record: 'new' }, [{ spot: SPOTS.no, text: 'N', value: 'N' }])
    const [size, day] = [SPOTS.size, SPOTS.day]
    store.write({ view: VIEW, record: 'new', spot: day }, { text: 'D', value: 'D' })
    store.open({ view: VIEW, record: 'new', spot: size })
    const record = rowOfFields('new', 1, { no: 'N', size: 'filled in' }) as never
    await calls[0]?.answer({ ok: true, data: { operationId: 'o', record, warnings: [] } })
    // the cell was filled in under the hands of the person: as it is now is as it was. The day may still change it.
    store.write({ view: VIEW, record: 'new', spot: size }, { text: 'f', value: 'filled in' })
    expect(store.seen().waiting).toBe(2)
    const filled = rowOfFields('new', 2, { no: 'N', size: 'filled in', day: 'D' }) as never
    await last().answer({ ok: true, data: { operationId: 'o', record: filled, warnings: [] } })
    expect([store.seen().waiting, store.seen().problems]).toEqual([0, []])
    expect(calls).toHaveLength(2)
  })

  it('a record that is left takes with it what was waiting for it', async () => {
    const all = await held()
    const { store, write, calls, clock } = all
    store.create({ view: VIEW, record: 'new' }, [{ spot: SPOTS.no, text: 'N', value: 'N' }])
    write('new', 'size', 'S')
    await failFive(all)
    store.drop(firstOf(store))
    await clock.pass(60 * SECOND)
    expect(calls).toHaveLength(5)
    expect(store.seen().unsaved).toBe(0)
  })

  it('all is left while two are on their way: what is typed then goes when they have come', async () => {
    const { store, write, calls } = await held()
    write('r1', 'no', 'N1')
    store.dropAll()
    write('r1', 'day', 'D')
    write('r2', 'day', 'D')
    expect(calls).toHaveLength(1)
    await calls[0]?.answer()
    expect(calls.map(({ id }) => id)).toEqual(['r1', 'r1', 'r2'])
  })

  it('one that was left is still on its way: nothing else goes into its record', async () => {
    const { store, write, calls, server } = await held()
    write('r1', 'day', 'D')
    store.dropAll()
    write('r1', 'size', 'S1')
    write('r2', 'size', 'S2')
    expect(calls.map(({ id }) => id)).toEqual(['r1', 'r2'])
    await calls[0]?.answer()
    expect(calls.map(({ id }) => id)).toEqual(['r1', 'r2', 'r1'])
    await calls[2]?.answer()
    await calls[3]?.answer()
    expect(stored(server, 'r1', 'size')).toBe('S1')
  })
})

describe('the pause', () => {
  it('the server asked for is not over because another write was answered', async () => {
    const { write, calls, clock } = await held()
    write('r1', 'day', 'D1')
    write('r2', 'day', 'D2')
    await calls[0]?.answer(failure('service_busy', { retryAfterSeconds: 30 }))
    await calls[1]?.answer()
    await clock.pass(30 * SECOND - 1)
    expect(calls).toHaveLength(2)
    await clock.pass(1)
    expect(calls).toHaveLength(3)
  })

  it('nor because another one had no answer; and with the connection the own pause is over', async () => {
    const { write, calls, clock } = await held()
    write('r1', 'day', 'D1')
    write('r2', 'day', 'D2')
    await calls[0]?.answer(failure('service_busy', { retryAfterSeconds: 30 }))
    await calls[1]?.answer(failure('network_error'))
    await clock.pass(30 * SECOND - 1)
    expect(calls).toHaveLength(2)
    await clock.pass(1)
    expect(calls).toHaveLength(3)
    await calls[2]?.answer()
    expect(calls).toHaveLength(4)
  })

  it('is a second at least', async () => {
    const { write, calls, clock } = await held()
    write('r1', 'day', 'D1')
    await calls[0]?.answer(failure('service_busy', { retryAfterSeconds: 0 }))
    await clock.pass(SECOND - 1)
    expect(calls).toHaveLength(1)
    await clock.pass(1)
    expect(calls).toHaveLength(2)
  })
})

describe('the clock of the computer is set back', () => {
  const withClock = async (): Promise<{
    readonly store: ReturnType<typeof storeOn>
    readonly answers: ReturnType<typeof failure>[]
    readonly setBack: (ms: number) => void
    readonly pass: (ms: number) => Promise<void>
    readonly sent: () => number
  }> => {
    const clock = createClock()
    let back = 0
    let count = 0
    const answers: ReturnType<typeof failure>[] = []
    const all = rig()
    const { server } = all
    server.records.set('r1', { version: 1, fields: { no: 'r1' } })
    const store = storeOn({
      ...all,
      clock: { ...clock, now: () => clock.now() - back },
      client: {
        ...all.client,
        updateRecord: (...asked) => {
          count += 1
          const answer = answers.shift()
          return answer === undefined ? server.update(...asked) : Promise.resolve(answer)
        },
      },
    })
    await settled()
    return {
      ...{ store, answers, pass: clock.pass, sent: () => count },
      setBack: (ms) => {
        back = ms
      },
    }
  }
  const row = rowOfFields('r1', 1, { no: 'r1' })
  const at = { view: VIEW, record: 'r1', spot: SPOTS.day, row }

  it('by an hour: what waits a second does not wait an hour', async () => {
    for (const code of ['service_busy', 'internal_error'] as const) {
      const { store, answers, setBack, pass, sent } = await withClock()
      answers.push(failure(code))
      store.write(at, { text: 'D', value: 'D' })
      await settled()
      setBack(HOUR)
      await pass(SECOND)
      expect(sent(), code).toBe(2)
      expect(store.seen().unsaved).toBe(0)
    }
  })

  it('by a day: it is not known how old it is, and it is asked about', async () => {
    const { store, answers, setBack, pass, sent } = await withClock()
    answers.push(failure('service_busy'))
    store.write(at, { text: 'D', value: 'D' })
    await settled()
    setBack(24 * HOUR)
    await pass(SECOND)
    expect(sent()).toBe(1)
    expect(store.seen()).toMatchObject({ halted: 'left_over', waiting: 1 })
  })
})
