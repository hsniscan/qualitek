import { describe, expect, it, vi } from 'vitest'
import type { ApiError } from '../../api/contract.ts'
import type { CellSpot } from './cell-spot.ts'
import { firstOf, held, problemsOf, stored } from './test-held.ts'
import {
  failure,
  PERSON,
  rowOfFields,
  settled,
  SPOTS,
  storeOn,
  VIEW,
  type SpotName,
} from './test-writes.ts'

const SECOND = 1000

describe('one cell', () => {
  it('is sent at once, alone, on behalf of the person, and is saved', async () => {
    const { store, write, last, calls, state, clock } = await held()
    expect(store.seen().unsaved).toBe(0)
    write('r1', 'day', 'D1')
    expect(calls).toHaveLength(1)
    expect(last()).toMatchObject({
      ...{ id: 'r1', version: 1, person: PERSON, changes: { day: 'D1' }, columns: VIEW.columns },
    })
    expect(state('r1', 'day')).toBe('saving')
    expect(store.seen()).toMatchObject({ waiting: 1, unsaved: 1, savedAt: null })
    await last().answer()
    expect(state('r1', 'day')).toBeUndefined()
    expect(store.seen()).toMatchObject({ waiting: 0, unsaved: 0, savedAt: clock.now() })
    expect(store.seen().saved).toMatchObject([
      { operation: last().requestId, record: 'r1', spots: [SPOTS.day] },
    ])
    // the row of the list is older than what was written
    const old = rowOfFields('r1', 1, { no: 'r1', size: 'S' })
    expect(store.seen().rowOf(old, VIEW.id)).toMatchObject({ version: 2, values: { day: 'D1' } })
  })

  it('that has the value already is not sent', async () => {
    const { store, write, calls, at } = await held({ day: 'D0' })
    write('r1', 'day', 'D0')
    store.open(at('r1', 'day'))
    write('r1', 'day', 'D0')
    write('r2', 'heat', null)
    expect(calls).toEqual([])
    expect(store.seen().unsaved).toBe(0)
  })

  it('typed again before it left goes once; on its way it stays as it is, and the next follows it', async () => {
    const { write, last, calls, server } = await held()
    write('r1', 'day', 'D1')
    write('r1', 'size', 'S1')
    write('r1', 'size', 'S2')
    write('r1', 'day', 'D2')
    write('r1', 'day', 'D3')
    expect(calls).toHaveLength(1)
    expect(last().changes).toEqual({ day: 'D1' })
    await last().answer()
    expect(last()).toMatchObject({ version: 2, changes: { size: 'S2' } })
    await last().answer()
    expect(last()).toMatchObject({ version: 3, changes: { day: 'D3' } })
    await last().answer()
    expect(server.commits.map(({ value }) => value)).toEqual(['D1', 'S2', 'D3'])
    expect(new Set(calls.map(({ requestId }) => requestId)).size).toBe(3)
  })
})

describe('the line', () => {
  it('two at once, one of a record', async () => {
    const { write, calls } = await held()
    write('r1', 'day', 'D1')
    write('r1', 'size', 'S1')
    write('r2', 'day', 'D2')
    write('r3', 'day', 'D3')
    expect(calls.map(({ id }) => id)).toEqual(['r1', 'r2'])
    await calls[1]?.answer()
    expect(calls.map(({ id }) => id)).toEqual(['r1', 'r2', 'r3'])
    await calls[2]?.answer()
    expect(calls).toHaveLength(3)
    await calls[0]?.answer()
    expect(calls.map(({ id }) => id)).toEqual(['r1', 'r2', 'r3', 'r1'])
  })

  it('what changes the number goes alone: then the old one can be given to a new record', async () => {
    const { store, write, calls } = await held()
    write('r2', 'day', 'D')
    write('r1', 'no', 'W07A')
    store.create({ view: VIEW, record: 'new' }, [{ spot: SPOTS.no, text: 'W07', value: 'W07' }])
    expect(calls.map(({ id }) => id)).toEqual(['r2'])
    await calls[0]?.answer()
    expect(calls.map(({ id }) => id)).toEqual(['r2', 'r1'])
    await calls[1]?.answer()
    expect(calls.map(({ id }) => id)).toEqual(['r2', 'r1', 'new'])
  })

  it('a listener that writes does not send anything twice', async () => {
    const { store, write, calls } = await held()
    let isFirst = true
    store.subscribe(() => {
      if (!isFirst) return
      isFirst = false
      write('r2', 'day', 'D2')
    })
    write('r1', 'day', 'D1')
    expect(calls.map(({ id }) => id).toSorted()).toEqual(['r1', 'r2'])
  })
})

describe('no answer', () => {
  it('the same request goes after 1, 2, 4 and then every 15 seconds', async () => {
    const { store, write, calls, clock, state } = await held()
    write('r1', 'day', 'D1')
    write('r2', 'day', 'D2')
    const start = clock.now()
    await calls[1]?.answer()
    for (let i = 0; i < 6; i += 1) {
      await calls.at(-1 - (i === 0 ? 1 : 0))?.answer(failure('network_error'))
      expect(store.seen().isOffline).toBe(true)
      expect(state('r1', 'day')).toBe('waiting')
      await clock.pass(([1, 2, 4][i] ?? 15) * SECOND)
    }
    const mine = calls.filter(({ id }) => id === 'r1')
    expect(mine.map(({ at }) => (at - start) / SECOND)).toEqual([0, 1, 3, 7, 22, 37, 52])
    expect(new Set(mine.map(({ requestId }) => requestId)).size).toBe(1)
    expect(store.seen().problems).toEqual([])
    await calls.at(-1)?.answer()
    expect(store.seen()).toMatchObject({ isOffline: false, unsaved: 0 })
  })

  it('within 20 seconds is none; the browser says that it is connected: it goes at once', async () => {
    const { store, write, calls, clock, server } = await held()
    write('r1', 'day', 'D1')
    await clock.pass(20 * SECOND - 1)
    expect(store.seen().isOffline).toBe(false)
    await clock.pass(1)
    expect(store.seen().isOffline).toBe(true)
    store.wake()
    expect(calls).toHaveLength(2)
    // the first was done all the same, and its answer comes now
    await calls[0]?.answer()
    expect(store.seen().waiting).toBe(1)
    await calls[1]?.answer()
    expect(store.seen().unsaved).toBe(0)
    expect(server.commits).toHaveLength(1)
  })

  it('while there is no connection one request asks for all', async () => {
    const { write, calls, clock } = await held()
    write('r1', 'day', 'D1')
    await calls[0]?.answer(failure('network_error'))
    write('r2', 'day', 'D2')
    write('r3', 'day', 'D3')
    await clock.pass(SECOND)
    expect(calls.map(({ id }) => id)).toEqual(['r1', 'r1'])
    await calls[1]?.answer()
    expect(calls.map(({ id }) => id)).toEqual(['r1', 'r1', 'r2', 'r3'])
  })

  it('one that is never answered does not hold up the others', async () => {
    const { store, write, calls, clock } = await held()
    write('r1', 'day', 'D1')
    await clock.pass(20 * SECOND)
    expect(store.seen().isOffline).toBe(true)
    write('r2', 'day', 'D2')
    write('r3', 'day', 'D3')
    for (let i = 0; i < 30; i += 1) {
      for (const call of calls) if (call.id !== 'r1') await call.answer()
      await clock.pass(10 * SECOND)
    }
    expect(store.seen().waiting).toBe(1)
    expect(new Set(calls.filter(({ id }) => id === 'r1').map((c) => c.requestId)).size).toBe(1)
  })

  it('the server is busy: after the time it says, without an end', async () => {
    const { store, write, calls, clock } = await held()
    write('r1', 'day', 'D1')
    for (let i = 1; i <= 20; i += 1) {
      await calls.at(-1)?.answer(failure('service_busy', { retryAfterSeconds: 3 }))
      await clock.pass(2999)
      expect(calls).toHaveLength(i)
      await clock.pass(1)
      expect(calls).toHaveLength(i + 1)
    }
    expect(new Set(calls.map(({ requestId }) => requestId)).size).toBe(1)
    expect(store.seen()).toMatchObject({ isOffline: false, problems: [] })
  })

  it.each(['internal_error', 'unknown_error'] as const)(
    '%s five times: listed, and tried again as the same request',
    async (code) => {
      const { store, write, calls, clock, server } = await held()
      write('r1', 'day', 'D1')
      // it was written, and nobody was told
      const [first] = calls
      await first?.reach()
      for (let i = 0; i < 5; i += 1) {
        await calls.at(-1)?.answer(failure(code))
        await clock.pass(15 * SECOND)
      }
      expect(calls).toHaveLength(5)
      expect(problemsOf(store)).toEqual([['r1', 'server_error', 'D1']])
      store.retry(firstOf(store))
      expect(calls.at(-1)?.requestId).toBe(first?.requestId)
      await calls.at(-1)?.answer()
      expect(store.seen().unsaved).toBe(0)
      expect(server.commits).toHaveLength(1)
    },
  )

  it('typed over one of which nobody knows whether it was written: no question about their own value', async () => {
    for (const isWritten of [true, false]) {
      const { store, write, calls, clock, server } = await held()
      write('r1', 'day', 'D1')
      if (isWritten) await calls[0]?.reach()
      for (let i = 0; i < 5; i += 1) {
        await calls.at(-1)?.answer(failure('internal_error'))
        await clock.pass(15 * SECOND)
      }
      store.write({ view: VIEW, record: 'r1', spot: SPOTS.day }, { text: 'D2', value: 'D2' })
      await calls.at(-1)?.answer()
      if (isWritten) await calls.at(-1)?.answer()
      expect(problemsOf(store)).toEqual([])
      expect(stored(server, 'r1', 'day')).toBe('D2')
    }
  })
})

describe('a refusal', () => {
  const fields = [{ path: 'day', code: 'required' }]
  const cases: readonly (readonly [ApiError['code'], Partial<ApiError>, string])[] = [
    ['validation_failed', { recordRefusal: { fields } }, 'required'],
    [
      'validation_failed',
      { recordRefusal: { fields: [{ path: 'day', code: 'link_mismatch' }] } },
      'link_mismatch',
    ],
    ['field_read_only', {}, 'field_read_only'],
    ['party_not_allowed', {}, 'party_not_allowed'],
    ['key_taken', { recordRefusal: { fields: [{ path: 'no', code: 'duplicate' }] } }, 'key_taken'],
    ['forbidden', {}, 'forbidden'],
    ['not_found', {}, 'record_gone'],
    ['record_deleted', {}, 'record_gone'],
    ['payload_too_large', {}, 'program_error'],
    ['invalid_request', {}, 'program_error'],
    ['request_taken', {}, 'program_error'],
    ['version_conflict', {}, 'program_error'],
    [
      'validation_failed',
      { recordRefusal: { fields: [{ path: 'day', code: 'no_such' }] } },
      'program_error',
    ],
  ]
  it.each(cases)('%s: listed with its text, and not sent again', async (code, more, said) => {
    const { store, write, calls, clock, state } = await held()
    write('r1', 'day', 'D1')
    write('r2', 'day', 'D2')
    await calls[0]?.answer(failure(code, more))
    await calls[1]?.answer()
    await clock.pass(60 * SECOND)
    expect(calls).toHaveLength(2)
    expect(problemsOf(store)).toEqual([['r1', said, 'D1']])
    expect(state('r1', 'day')).toBe('refused')
    expect(store.seen()).toMatchObject({ unsaved: 1, waiting: 0 })
    // the list does not go with the rows
    store.saw(VIEW, [], store.turn())
    store.forgetRead()
    expect(problemsOf(store)).toHaveLength(1)
  })

  it('does not hold up the record, and is gone when the cell is typed again', async () => {
    const { store, write, last, server } = await held()
    write('r1', 'day', 'bad')
    write('r1', 'size', 'S1')
    await last().answer()
    expect(last().changes).toEqual({ size: 'S1' })
    await last().answer()
    expect(problemsOf(store)).toEqual([['r1', 'pattern', 'bad']])
    write('r1', 'day', 'D1')
    expect(problemsOf(store)).toEqual([])
    await last().answer()
    expect(stored(server, 'r1', 'day')).toBe('D1')
  })

  it('of a value that something was typed after: only the later one is left, and it is not asked about', async () => {
    const { store, write, last, server } = await held({ day: 'D0' })
    write('r1', 'day', 'bad')
    write('r1', 'day', 'D2')
    await last().answer()
    expect(problemsOf(store)).toEqual([])
    await last().answer()
    expect(stored(server, 'r1', 'day')).toBe('D2')
  })

  it('that the record is gone lists all that waits for it', async () => {
    const { store, write, last, calls, server } = await held()
    write('r1', 'day', 'D1')
    write('r1', 'size', 'S1')
    write('r1', 'day', 'D2')
    server.remove('r1')
    await last().answer()
    expect(calls).toHaveLength(1)
    expect(problemsOf(store)).toEqual([
      ['r1', 'record_gone', 'S1'],
      ['r1', 'record_gone', 'D2'],
    ])
  })

  it('a record that is closed to the person by what they wrote is told so', async () => {
    const { store, write, last } = await held()
    write('r1', 'day', 'D1')
    write('r1', 'size', 'S1')
    await last().answer({ ok: true, data: { operationId: 'o', record: null, warnings: [] } })
    expect(store.seen().closed).toEqual(new Set(['r1']))
    expect(problemsOf(store)).toEqual([['r1', 'record_gone', 'S1']])
    expect(store.seen().saved).toHaveLength(1)
  })

  it('a text that is no value is listed and never sent, not by "try again" either', async () => {
    const { store, at, calls } = await held({ day: 'D0' })
    store.refuse(at('r1', 'day'), '31.02', { code: 'invalid_date' })
    expect(problemsOf(store)).toEqual([['r1', 'invalid_date', '31.02']])
    store.retry(firstOf(store))
    expect(calls).toEqual([])
    store.drop(firstOf(store))
    expect(store.seen().unsaved).toBe(0)
  })
})

describe('nothing goes', () => {
  it.each([
    ['not_authenticated', 'signed_out'],
    ['person_changed', 'person_changed'],
    ['project_archived', 'project_archived'],
    ['type_not_ready', 'type_not_ready'],
    ['setup_pending', 'setup_pending'],
  ] as const)('after %s, until it is said that it may', async (code, halted) => {
    const { store, write, calls, clock } = await held()
    write('r1', 'day', 'D1')
    write('r2', 'day', 'D2')
    write('r3', 'day', 'D3')
    await calls[0]?.answer(failure(code))
    await calls[1]?.answer()
    store.wake()
    await clock.pass(60 * SECOND)
    expect(calls).toHaveLength(2)
    expect(store.seen()).toMatchObject({ halted, waiting: 2, unsaved: 2 })
    store.resume()
    expect(calls).toHaveLength(4)
    expect(calls[2]?.requestId).toBe(calls[0]?.requestId)
  })

  it('and nothing is shown while somebody else is signed in', async () => {
    const { store, write, calls, at } = await held()
    write('r1', 'day', 'D1')
    write('r2', 'day', 'bad')
    await calls[1]?.answer()
    await calls[0]?.answer(failure('person_changed'))
    expect(store.seen()).toMatchObject({ problems: [], unsaved: 2 })
    expect(store.seen().cellAt('r1', SPOTS.day)).toBeUndefined()
    expect(at('r1', 'day').row).toBeDefined()
    store.resume()
    expect(store.seen().cellAt('r1', SPOTS.day)?.text).toBe('D1')
    expect(store.seen().problems).toHaveLength(1)
  })

  it('that was typed more than half a day ago, before the person says so', async () => {
    const { store, write, calls, clock } = await held()
    write('r1', 'day', 'D1')
    await calls[0]?.answer(failure('service_busy', { retryAfterSeconds: 13 * 3600 }))
    await clock.pass(13 * 3600 * SECOND)
    expect(calls).toHaveLength(1)
    expect(store.seen()).toMatchObject({ halted: 'left_over', waiting: 1 })
    store.resume()
    await calls[1]?.answer()
    expect(store.seen()).toMatchObject({ halted: null, unsaved: 0 })
  })
})

describe('somebody else was there', () => {
  it('the same cell: asked, though the table was read again meanwhile and has the new version', async () => {
    const { store, write, calls, clock, server, refresh, state } = await held({ day: 'D0' })
    write('r1', 'day', 'D1')
    await calls[0]?.answer(failure('network_error'))
    write('r2', 'day', 'D2')
    server.byOther('r2', { day: 'X' })
    refresh()
    await clock.pass(SECOND)
    await calls[1]?.answer()
    expect(calls).toHaveLength(2)
    expect(state('r2', 'day')).toBe('asked')
    expect(problemsOf(store)).toEqual([['r2', 'cell', 'D2']])
    expect(stored(server, 'r2', 'day')).toBe('X')
  })

  it('what the server has made of a value is what the next one is compared with', async () => {
    const { store, write, last } = await held()
    write('r1', 'day', 'D 1')
    write('r1', 'day', 'D2')
    const { version, ...record } = rowOfFields('r1', 2, { no: 'r1', day: 'D1', size: 'S' })
    const answered = { ...record, version } as never
    await last().answer({ ok: true, data: { operationId: 'o', record: answered, warnings: [] } })
    expect(last()).toMatchObject({ version: 2, changes: { day: 'D2' } })
    expect(problemsOf(store)).toEqual([])
  })

  it('into a record that was not read: the server says what stands there, and it is asked', async () => {
    const { store, last, server } = await held({ day: 'X' })
    store.write({ ...VIEW_AT }, { text: 'D1', value: 'D1' })
    await last().answer()
    expect(problemsOf(store)).toEqual([['r1', 'cell', 'D1']])
    expect(stored(server, 'r1', 'day')).toBe('X')
  })

  it('since the cell was opened: asked', async () => {
    const { store, at, write, server, refresh, calls } = await held({ day: 'D0' })
    store.open(at('r1', 'day'))
    server.byOther('r1', { day: 'X' })
    refresh()
    write('r1', 'day', 'D1')
    expect(calls).toEqual([])
    expect(problemsOf(store)).toEqual([['r1', 'cell', 'D1']])
  })

  it('mine is written over what is shown, and asked about when that is no more what stands there', async () => {
    const { store, write, last, server, refresh } = await held({ day: 'D0' })
    server.byOther('r1', { day: 'X' })
    store.write(
      { ...VIEW_AT, row: rowOfFields('r1', 1, { no: 'r1', day: 'D0', size: 'S' }) },
      { text: 'D1', value: 'D1' },
    )
    await last().answer()
    expect(problemsOf(store)).toEqual([['r1', 'cell', 'D1']])
    server.byOther('r1', { day: 'Y' })
    store.insist(firstOf(store))
    await last().answer()
    expect(problemsOf(store)).toEqual([['r1', 'cell', 'D1']])
    expect(stored(server, 'r1', 'day')).toBe('Y')
    refresh()
    store.insist(firstOf(store))
    await last().answer()
    expect(stored(server, 'r1', 'day')).toBe('D1')
    write('r1', 'size', 'S2')
    await last().answer()
    expect(problemsOf(store)).toEqual([])
  })

  it('theirs stays: nothing is sent', async () => {
    const { store, at, write, server, refresh, calls } = await held({ day: 'D0' })
    store.open(at('r1', 'day'))
    server.byOther('r1', { day: 'X' })
    refresh()
    write('r1', 'day', 'D1')
    store.drop(firstOf(store))
    expect([calls.length, store.seen().unsaved]).toEqual([0, 0])
  })

  it('another cell: it goes once more by itself, as another request, and what they did is told', async () => {
    const { store, write, last, calls, server } = await held()
    write('r1', 'day', 'D1')
    server.byOther('r1', { size: 'X' })
    await last().answer()
    expect(calls).toHaveLength(2)
    expect(last()).toMatchObject({ version: 2, changes: { day: 'D1' } })
    expect(calls[1]?.requestId).not.toBe(calls[0]?.requestId)
    await last().answer()
    expect(server.records.get('r1')?.fields).toMatchObject({ day: 'D1', size: 'X' })
    const told = store.seen().meanwhile.get('r1')
    expect(told).toMatchObject({
      ...{
        before: { version: 1, values: { size: 'S' } },
        now: { version: 2, values: { size: 'X' } },
      },
      mine: [SPOTS.day],
    })
    store.dismiss('r1')
    expect(store.seen().meanwhile.size).toBe(0)
  })

  it('what the person wrote themselves is no news', async () => {
    const { store, write, last } = await held()
    write('r1', 'day', 'D1')
    write('r1', 'size', 'S1')
    await last().answer()
    await last().answer()
    expect(store.seen().meanwhile.size).toBe(0)
  })

  it('twice: asked', async () => {
    const { store, write, last, server, calls } = await held()
    write('r1', 'day', 'D1')
    server.byOther('r1', { size: 'X' })
    const first = last()
    await first.answer()
    server.byOther('r1', { size: 'Y' })
    await last().answer()
    expect(calls).toHaveLength(2)
    expect(problemsOf(store)).toEqual([['r1', 'again', 'D1']])
  })

  const beside: readonly (readonly [string, SpotName, SpotName])[] = [
    ['the number of the record', 'day', 'no'],
    ['something, and mine is the number', 'no', 'size'],
    ['the material the heat number is of', 'heat', 'material'],
  ]
  it.each(beside)(
    'they changed %s: asked, by the answer and by a list',
    async (_what, mine, theirs) => {
      for (const isListed of [true, false]) {
        const { store, write, calls, server, refresh, clock } = await held()
        write('r1', mine, 'M')
        await calls[0]?.answer(failure('network_error'))
        // of one that is on its way only the server can say it
        if (isListed) write('r2', mine, 'M')
        const record = isListed ? 'r2' : 'r1'
        server.byOther(record, { [theirs]: 'X' })
        if (isListed) refresh()
        await clock.pass(SECOND)
        await calls[1]?.answer()
        expect(problemsOf(store)).toEqual([[record, 'beside', 'M']])
      }
    },
  )

  it('of two answers with one version the later question is right, and an older version never is', async () => {
    const { store, write, last } = await held()
    write('r1', 'day', 'D1')
    const early = store.turn()
    await last().answer()
    const row = (version: number, size: string): ReturnType<typeof rowOfFields> =>
      rowOfFields('r1', version, { no: 'r1', day: 'D1', size })
    const shown = (): unknown => store.seen().rowOf(row(1, 'list'), VIEW.id).values['size']
    store.saw(VIEW, [row(1, 'older')], store.turn())
    expect(shown()).toBe('S')
    const [one, two] = [store.turn(), store.turn()]
    store.saw(VIEW, [row(2, 'two')], two)
    store.saw(VIEW, [row(2, 'one')], one)
    store.saw(VIEW, [row(2, 'early')], early)
    expect(shown()).toBe('two')
  })

  it('what is known of a record in one table says nothing of the columns of another', async () => {
    const { store, write, last, clock, server } = await held({ day: 'D0' })
    write('r2', 'size', 'S1')
    await last().answer(failure('network_error'))
    write('r1', 'day', 'D1')
    // there the day is no column
    const other = { ...VIEW, id: 'other', columns: ['no'] }
    store.saw(other, [rowOfFields('r1', 1, { no: 'r1' })], store.turn())
    await clock.pass(SECOND)
    await last().answer()
    expect(last()).toMatchObject({ id: 'r1', version: 1, changes: { day: 'D1' } })
    await last().answer()
    expect(problemsOf(store)).toEqual([])
    expect(stored(server, 'r1', 'day')).toBe('D1')
  })

  it('a cell of which nothing is told any more is not written over', async () => {
    const { store, write, last, calls, server } = await held({ day: 'D0' })
    write('r1', 'day', 'D1')
    server.byOther('r1', { day: 'X' })
    const { day, ...values } = rowOfFields('r1', 2, { no: 'r1' }).values
    expect(day).toBeNull()
    const now = { ...rowOfFields('r1', 2, {}), values } as never
    await last().answer(failure('version_conflict', { recordRefusal: { now } }))
    expect(calls).toHaveLength(1)
    expect(problemsOf(store)).toEqual([['r1', 'unknown_field', 'D1']])
  })

  it('a server that was set back to a backup is not asked for ever, and nothing is lost', async () => {
    const all = await held()
    const { write, last, calls, server, clock } = all
    const before = { version: 1, fields: { no: 'r1', day: 'D0' } }
    server.records.set('r1', { ...before, version: 3 })
    write('r1', 'day', 'D1')
    await last().answer(failure('network_error'))
    server.records.set('r1', before)
    // The page is loaded again: no other row of the record is known than the older one.
    all.store.stop()
    const store = storeOn(all)
    await settled()
    await clock.pass(SECOND)
    for (const sent of [2, 3]) {
      expect(calls).toHaveLength(sent)
      await last().answer()
    }
    expect(calls).toHaveLength(3)
    expect(problemsOf(store)).toEqual([['r1', 'again', 'D1']])
    // Theirs is to be written, over what stands there now.
    store.insist(firstOf(store))
    await last().answer()
    expect(stored(server, 'r1', 'day')).toBe('D1')
    expect(store.seen().unsaved).toBe(0)
  })

  it('new rights: what was read is shown no more, and what waits is still compared', async () => {
    const { store, write, calls, server, clock } = await held({ day: 'D0' })
    write('r1', 'day', 'D1')
    await calls[0]?.answer(failure('network_error'))
    write('r2', 'day', 'D2')
    server.byOther('r2', { day: 'X' })
    store.forgetRead()
    expect(store.seen().rowOf(rowOfFields('r2', 1, { day: 'list' }), VIEW.id).values['day']).toBe(
      'list',
    )
    await clock.pass(SECOND)
    await calls[1]?.answer()
    await calls[2]?.answer()
    expect(problemsOf(store)).toEqual([['r2', 'cell', 'D2']])
    expect(stored(server, 'r2', 'day')).toBe('X')
  })
})
const VIEW_AT = { view: VIEW, record: 'r1', spot: SPOTS.day as CellSpot }

// decision 0030 §8: the size says what the material is, by a rule of the server
describe('a rule writes the cell beside', () => {
  const ruled = async (fields = {}): ReturnType<typeof held> => {
    const one = await held(fields)
    one.server.rules.fill = ({ size }) => (size === undefined ? {} : { material: `M${size ?? ''}` })
    return one
  }
  const material = (value: string): object => ({ sides: { one: { material: value } } })

  it('what the person has typed there goes after it, and is not asked about', async () => {
    const { store, write, calls, last, server, state } = await ruled()
    write('r1', 'size', '4')
    write('r1', 'material', 'mine')
    expect(calls).toHaveLength(1)
    await last().answer()
    expect(last()).toMatchObject({ version: 2, changes: material('mine') })
    await last().answer()
    expect([problemsOf(store), state('r1', 'material')]).toEqual([[], undefined])
    expect(stored(server, 'r1', 'material')).toBe('mine')
  })

  it('also what is typed into a cell that was open when the answer came', async () => {
    const { store, at, write, last, server } = await ruled()
    write('r1', 'size', '4')
    store.open(at('r1', 'material'))
    store.type('mi')
    await last().answer()
    write('r1', 'material', 'mine')
    await last().answer()
    expect(problemsOf(store)).toEqual([])
    expect(stored(server, 'r1', 'material')).toBe('mine')
  })

  it('what the rule has written already is not written again', async () => {
    const { store, write, calls, last } = await ruled()
    write('r1', 'size', '4')
    write('r1', 'material', 'M4')
    await last().answer()
    expect([calls.length, store.seen().waiting, problemsOf(store)]).toEqual([1, 0, []])
  })

  it('a cell that has a meaning together with it goes as well', async () => {
    const { store, write, last, server } = await ruled({ material: 'M1' })
    write('r1', 'size', '4')
    write('r1', 'heat', 'H1')
    await last().answer()
    await last().answer()
    expect(problemsOf(store)).toEqual([])
    expect(stored(server, 'r1', 'heat')).toBe('H1')
  })

  it('and is asked about when somebody else was there in between', async () => {
    const { store, write, last, server } = await ruled()
    write('r1', 'size', '4')
    write('r1', 'material', 'mine')
    server.byOther('r1', { day: 'X' })
    // refused, sent again by itself, and written over the version of the other person
    await last().answer()
    await last().answer()
    expect(problemsOf(store)).toEqual([['r1', 'cell', 'mine']])
    expect(stored(server, 'r1', 'material')).toBe('M4')
  })

  it('and when somebody else has written the size the rule goes by', async () => {
    const { store, write, last, server } = await ruled({ material: 'M1' })
    write('r1', 'day', 'D1')
    write('r1', 'material', 'mine')
    server.byOther('r1', { size: '9' })
    await last().answer()
    await last().answer()
    expect(problemsOf(store)).toEqual([['r1', 'cell', 'mine']])
    expect(stored(server, 'r1', 'material')).toBe('M9')
  })
})

describe('a record that is opened', () => {
  const draft = { view: VIEW, record: 'new' }
  const cell = (
    spot: SpotName,
    value: string,
  ): { spot: CellSpot; text: string; value: string } => ({
    ...{ spot: SPOTS[spot], text: value, value },
  })

  it('once, though the answer was lost, and gets the number that was typed after it', async () => {
    const { store, write, calls, clock, server } = await held()
    store.create(draft, [cell('no', 'W07'), cell('size', 'S')])
    await calls[0]?.reach()
    write('new', 'no', 'W08')
    await calls[0]?.answer(failure('network_error'))
    await clock.pass(SECOND)
    expect(calls[1]?.requestId).toBe(calls[0]?.requestId)
    await calls[1]?.answer()
    expect(calls[2]).toMatchObject({ id: 'new', version: 1, changes: { no: 'W08' } })
    await calls[2]?.answer()
    expect(server.records.get('new')).toMatchObject({ version: 2, fields: { no: 'W08' } })
    expect(store.seen().unsaved).toBe(0)
  })

  it('before it is on its way what is typed belongs to it', async () => {
    const { store, write, calls } = await held()
    write('r1', 'no', 'W07A')
    store.create(draft, [cell('no', 'W07')])
    write('new', 'size', 'S')
    write('new', 'no', 'W09')
    await calls[0]?.answer()
    expect(calls).toHaveLength(2)
    expect(calls[1]).toMatchObject({ values: { no: 'W09', size: 'S' } })
  })

  it('refused: all of it is the draft again, with what was typed since; it goes when it is said to', async () => {
    const { store, write, last, calls, server } = await held()
    store.create(draft, [cell('no', 'bad'), cell('size', 'S')])
    write('new', 'size', 'S2')
    write('new', 'day', 'D')
    await last().answer()
    expect(calls).toHaveLength(1)
    const [problem] = store.seen().problems
    expect(problem).toMatchObject({ kind: 'create', trouble: { code: 'pattern' } })
    expect(problem?.cells.map(({ text }) => text).toSorted()).toEqual(['D', 'S2', 'bad'])
    write('new', 'no', 'W07')
    expect(calls).toHaveLength(1)
    store.retry(firstOf(store))
    expect(calls[1]).toMatchObject({ values: { no: 'W07', size: 'S2', day: 'D' } })
    expect(calls[1]?.requestId).not.toBe(calls[0]?.requestId)
    await last().answer()
    expect(server.records.get('new')?.version).toBe(1)
  })

  it('of which nobody knows whether it is there keeps back nothing else', async () => {
    const { store, write, calls, clock } = await held()
    store.create(draft, [cell('no', 'W07')])
    for (let i = 0; i < 5; i += 1) {
      await calls.at(-1)?.answer(failure('internal_error'))
      await clock.pass(15 * SECOND)
    }
    write('new', 'size', 'S')
    write('r1', 'no', 'W1')
    write('r2', 'day', 'D')
    expect(calls.at(-1)?.id).toBe('r1')
    await calls.at(-1)?.answer()
    expect(calls.at(-1)?.id).toBe('r2')
  })

  it('of which nobody knows whether it is there keeps back what follows', async () => {
    const { store, write, calls, clock, server } = await held()
    store.create(draft, [cell('no', 'W07')])
    await calls[0]?.reach()
    write('new', 'size', 'S')
    for (let i = 0; i < 5; i += 1) {
      await calls.at(-1)?.answer(failure('internal_error'))
      await clock.pass(15 * SECOND)
    }
    write('new', 'day', 'D')
    expect(calls).toHaveLength(5)
    expect(store.seen()).toMatchObject({ waiting: 2, unsaved: 3 })
    store.retry(firstOf(store))
    for (let i = 0; i < 3; i += 1) await calls.at(-1)?.answer()
    expect(server.records.get('new')?.fields).toMatchObject({ no: 'W07', size: 'S', day: 'D' })
  })

  it('left: with everything that was typed into it', async () => {
    const { store, write, last } = await held()
    store.create(draft, [cell('no', 'bad')])
    write('new', 'size', 'S')
    await last().answer()
    store.drop(firstOf(store))
    expect(store.seen().unsaved).toBe(0)
  })
})

describe('the store', () => {
  it('does not lose the text of an open cell when another is opened', async () => {
    const { store, at } = await held()
    store.open(at('r1', 'day'))
    store.open(at('r1', 'size'))
    store.type('ha')
    expect(problemsOf(store)).toEqual([])
    store.open(at('r2', 'day'))
    expect(problemsOf(store)).toEqual([['r1', 'left_open', 'ha']])
    store.close(VIEW.id)
    expect(store.seen().unsaved).toBe(1)
    // the same cell once more, without having been closed
    store.open(at('r2', 'day'))
    store.type('hal')
    store.open(at('r2', 'day'))
    expect(problemsOf(store).map(([, , text]) => text)).toEqual(['ha', 'hal'])
  })

  it('says which rows of the list were written since it was asked for', async () => {
    const { store, write, calls } = await held()
    const before = store.turn()
    write('r1', 'day', 'D1')
    write('r2', 'day', 'D2')
    const meanwhile = store.turn()
    await calls[0]?.answer()
    // a list that was asked for while it was on its way may have been read before it was written
    expect(store.changedSince(meanwhile)).toEqual(new Set(['r1', 'r2']))
    expect(store.changedSince(before)).toEqual(new Set(['r1', 'r2']))
    const after = store.turn()
    expect(store.changedSince(after)).toEqual(new Set(['r2']))
  })

  it('left for good forgets all of it, and an answer that still comes brings nothing back', async () => {
    const { store, write, calls, storage } = await held()
    write('r1', 'day', 'D1')
    write('r1', 'size', 'S1')
    store.dropAll()
    expect(storage.length).toBe(0)
    await calls[0]?.answer()
    expect(calls).toHaveLength(1)
    expect(store.seen().unsaved).toBe(0)
  })

  it('tells its listeners, and gives the same picture until something changes', async () => {
    const { store, write } = await held()
    const listener = vi.fn()
    const leave = store.subscribe(listener)
    expect(store.seen()).toBe(store.seen())
    write('r1', 'day', 'D1')
    expect(listener).toHaveBeenCalled()
    leave()
    listener.mockClear()
    write('r2', 'day', 'D1')
    expect(listener).not.toHaveBeenCalled()
  })
})
