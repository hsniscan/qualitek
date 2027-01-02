import { describe, expect, it } from 'vitest'
import { firstOf, held, problemsOf, stored, type Answer } from './test-held.ts'
import { erase } from './test-window.ts'
import {
  failure,
  OTHER_VIEW,
  PERSON,
  rowOfFields,
  settled,
  SPOTS,
  storeOn,
  VIEW,
} from './test-writes.ts'

// A record that is in two tables, and rights that change (decision 0024, section 4). Every table has its
// own row of the record: it was read at another time and has other columns.

describe('the same record in another table', () => {
  /** Written in the first table; the other one was read before the answer came. */
  const inBoth = async (
    fields: Parameters<typeof held>[0] = {},
  ): Promise<Awaited<ReturnType<typeof held>>> => {
    const all = await held({ size: 'A', ...fields })
    all.write('r1', 'day', 'D2')
    all.store.saw(OTHER_VIEW, all.server.rows(OTHER_VIEW), all.store.turn())
    return all
  }

  it('a cell is emptied there, and what was typed goes without a question', async () => {
    for (const value of [null, 'B']) {
      const { store, server, last } = await inBoth()
      await last().answer()
      const row = rowOfFields('r1', 1, { no: 'r1', size: 'A' }, OTHER_VIEW)
      store.write(
        { view: OTHER_VIEW, record: 'r1', spot: SPOTS.size, row },
        { text: value ?? '', value },
      )
      expect(last()).toMatchObject({ changes: { size: value }, columns: OTHER_VIEW.columns })
      await last().answer()
      expect(problemsOf(store)).toEqual([])
      expect(stored(server, 'r1', 'size')).toBe(value)
    }
  })

  it('what somebody else has done to the cell, or beside it, is asked about there too', async () => {
    const { store, server, write, last, at } = await inBoth({ heat: 'H0' })
    await last().answer()
    const [size, heat] = [at('r1', 'size', OTHER_VIEW), at('r1', 'heat')]
    server.byOther('r1', { size: null })
    store.write(size, { text: 'B', value: 'B' })
    await last().answer()
    expect(problemsOf(store)).toEqual([['r1', 'cell', 'B']])
    expect(stored(server, 'r1', 'size')).toBeNull()
    store.drop(firstOf(store))
    server.byOther('r1', { material: 'M2' })
    store.write(heat, { text: 'H1', value: 'H1' })
    await last().answer()
    expect(problemsOf(store)).toEqual([['r1', 'beside', 'H1']])
    write('r2', 'day', 'D')
    await last().answer()
    expect(stored(server, 'r1', 'heat')).toBe('H0')
  })

  it('a question of the first table is answered while the person is in the other one', async () => {
    const { store, server, last, at } = await held({ size: 'A' })
    const before = at('r1', 'size')
    server.byOther('r1', { size: 'X' })
    store.write(before, { text: 'B', value: 'B' })
    await last().answer()
    store.saw(OTHER_VIEW, server.rows(OTHER_VIEW), store.turn())
    expect(problemsOf(store)).toEqual([['r1', 'cell', 'B']])
    store.insist(firstOf(store))
    await last().answer()
    expect(problemsOf(store)).toEqual([])
    expect(stored(server, 'r1', 'size')).toBe('B')
  })

  it('what was written in one stands in the other, whenever that was read', async () => {
    const old = rowOfFields('r1', 1, { no: 'r1', size: 'A' }, OTHER_VIEW)
    for (const isLate of [false, true]) {
      const { store, server, write, last } = await held({ size: 'A' })
      const [rows, turn] = [server.rows(OTHER_VIEW), store.turn()]
      if (!isLate) {
        write('r1', 'size', 'B')
        store.saw(OTHER_VIEW, rows, turn)
        await last().answer()
      } else {
        write('r1', 'size', 'B')
        await last().answer()
        store.saw(OTHER_VIEW, rows, turn)
      }
      expect(store.seen().rowOf(old, OTHER_VIEW.id).values['size'], String(isLate)).toBe('B')
      // and a field that the table does not have is not told to it
      expect(store.seen().rowOf(old, OTHER_VIEW.id).values).not.toHaveProperty('day')
      // the old value is a new one now: it is not "as it was"
      store.write(
        { view: OTHER_VIEW, record: 'r1', spot: SPOTS.size, row: old },
        { text: 'A', value: 'A' },
      )
      await last().answer()
      if (isLate) await last().answer()
      expect(stored(server, 'r1', 'size')).toBe('A')
      expect(problemsOf(store)).toEqual([])
    }
  })

  it('nobody else was between: the number is not asked about because of the own write', async () => {
    const { store, server, last, at } = await inBoth()
    const row = at('r1', 'no', OTHER_VIEW)
    await last().answer()
    store.write(row, { text: 'N9', value: 'N9' })
    expect(last()).toMatchObject({ version: 2, changes: { no: 'N9' } })
    await last().answer()
    expect(problemsOf(store)).toEqual([])
    expect(stored(server, 'r1', 'no')).toBe('N9')
  })

  it('somebody else was between, in a field this table does not have: the number is asked about', async () => {
    const { store, server, last, at } = await inBoth()
    const row = at('r1', 'no', OTHER_VIEW)
    server.byOther('r1', { material: 'M' })
    await last().answer()
    await last().answer()
    store.write(row, { text: 'N9', value: 'N9' })
    await last().answer()
    expect(problemsOf(store)).toEqual([['r1', 'beside', 'N9']])
    expect(stored(server, 'r1', 'no')).toBe('r1')
  })

  it('an undoing there changes nothing, for somebody else was faster: what they wrote is not written over here', async () => {
    const { store, server, write, last, lastUndo, refresh, at } = await held({ material: 'M0' })
    write('r1', 'size', 'B', OTHER_VIEW)
    await last().answer()
    refresh()
    const asItIsShown = at('r1', 'material')
    // the other table has no column for the second one
    server.byOther('r1', { size: 'C', material: 'theirs' })
    store.undo(OTHER_VIEW)
    await lastUndo().answer()
    store.write(asItIsShown, { text: 'mine', value: 'mine' })
    await last().answer()
    expect(stored(server, 'r1', 'material')).toBe('theirs')
    expect(problemsOf(store)).toEqual([['r1', 'cell', 'mine']])
  })

  const BACK = 'taken out of the bin'
  // The last one: the table it was brought back from has not read it meanwhile.
  it.each(['undone', BACK, `${BACK}, and read only here,`])(
    'a record that is deleted there and %s, told late: what somebody else wrote since is not written over here',
    async (how) => {
      const all = await held({ material: 'M0' })
      const { store, server, lastUndo, at } = all
      const readBoth = (): void => {
        for (const view of [VIEW, OTHER_VIEW]) store.saw(view, server.rows(view), store.turn())
      }
      all.write('r1', 'size', 'B', OTHER_VIEW)
      await all.last().answer()
      readBoth()
      await erase(all, 'r1', { view: OTHER_VIEW })
      const asked = store.turn()
      const request = { requestId: 'q-back', person: PERSON, columns: OTHER_VIEW.columns }
      // the server brings it back, and the answer is on its way
      if (how === 'undone') {
        store.undo(OTHER_VIEW)
        await lastUndo().reach()
      } else await server.bringBack('', '', 'r1', request)
      if (how === 'undone' || how === BACK) readBoth()
      else store.saw(VIEW, server.rows(VIEW), store.turn())
      const asItIsShown = at('r1', 'material')
      server.byOther('r1', { material: 'theirs' })
      if (how === 'undone') await lastUndo().answer()
      else {
        const told = await server.bringBack('', '', 'r1', request)
        if (!told.ok) throw new Error('the same request has the same answer')
        const { record: row } = told.data
        store.restored({ view: OTHER_VIEW, record: 'r1', operation: 'q-back', row }, asked)
      }
      store.write(asItIsShown, { text: 'mine', value: 'mine' })
      await all.last().answer()
      expect(stored(server, 'r1', 'material')).toBe('theirs')
      expect(problemsOf(store)).toEqual([['r1', 'cell', 'mine']])
    },
  )

  it('what waits since the page was loaded again is known in every table that is read', async () => {
    const all = await held({ size: 'A' })
    all.write('r1', 'size', 'B')
    all.locks.releaseAll()
    const store = storeOn(all)
    await settled()
    store.saw(OTHER_VIEW, all.server.rows(OTHER_VIEW), store.turn())
    await all.last().answer()
    const old = rowOfFields('r1', 1, { no: 'r1', size: 'A' }, OTHER_VIEW)
    expect(store.seen().rowOf(old, OTHER_VIEW.id).values['size']).toBe('B')
  })

  it('what is compared is what this table showed, not what is known of another one', async () => {
    const { store, write, last, server } = await held({ size: 'A' })
    write('r1', 'day', 'D1')
    server.byOther('r1', { size: 'X' })
    await last().answer()
    // here the old value was still on the screen
    const row = rowOfFields('r1', 1, { no: 'r1', size: 'A' }, OTHER_VIEW)
    store.write(
      { view: OTHER_VIEW, record: 'r1', spot: SPOTS.size, row },
      { text: 'B', value: 'B' },
    )
    await last().answer()
    await last().answer()
    expect(problemsOf(store)).toEqual([['r1', 'cell', 'B']])
    expect(stored(server, 'r1', 'size')).toBe('X')
  })

  it('a row the table still has from before does not undo what was read later', async () => {
    const { store, write, last, at } = await held()
    write('r1', 'day', 'D1')
    await last().answer()
    const row = (size: string): ReturnType<typeof rowOfFields> =>
      rowOfFields('r1', 2, { no: 'r1', day: 'D1', size })
    store.saw(VIEW, [row('later')], store.turn())
    store.open({ ...at('r1', 'heat'), row: row('from the list') })
    expect(store.seen().rowOf(row('from the list'), VIEW.id).values['size']).toBe('later')
  })
})

describe('a cell that was left open in another table', () => {
  it('is not the cell that is written here: what is typed goes, also when it stood there then', async () => {
    for (const isTyped of [false, true])
      for (const value of ['A', null]) {
        const { store, server, at, write, last } = await held({ size: value })
        store.open(at('r1', 'size'))
        if (isTyped) store.type('hal')
        server.byOther('r1', { size: 'O' })
        // this table was read since: it shows what somebody else has written
        write('r1', 'size', value, OTHER_VIEW)
        expect(last()).toMatchObject({ version: 2, changes: { size: value } })
        await last().answer()
        expect(stored(server, 'r1', 'size')).toBe(value)
        // and the half text is not thrown away for it
        expect(problemsOf(store)).toEqual(isTyped ? [['r1', 'left_open', 'hal']] : [])
        expect(store.seen().unsaved).toBe(isTyped ? 1 : 0)
      }
  })

  it('has its text in the list as soon as something is done here, in whatever cell', async () => {
    const works: readonly ((all: Awaited<ReturnType<typeof held>>) => void)[] = [
      ({ store, at }) => {
        store.open(at('r1', 'size', OTHER_VIEW))
      },
      ({ write }) => {
        write('r2', 'heat', 'H', OTHER_VIEW)
      },
      ({ store, at }) => {
        store.refuse(at('r1', 'size', OTHER_VIEW), '1/', { code: 'invalid_date' })
      },
      ({ store }) => {
        const cell = { spot: SPOTS.size, text: 'S', value: 'S' }
        store.create({ view: OTHER_VIEW, record: 'new' }, [cell])
      },
    ]
    for (const work of works) {
      const all = await held()
      all.store.open(all.at('r1', 'size'))
      all.store.type('hal')
      work(all)
      expect(problemsOf(all.store)).toContainEqual(['r1', 'left_open', 'hal'])
    }
  })

  it('is over when the table says that it is gone: also for who comes back to it', async () => {
    const { store, server, at, write, last } = await held({ size: 'A' })
    store.open(at('r1', 'size'))
    store.type('hal')
    store.leave(VIEW.id)
    expect(problemsOf(store)).toEqual([['r1', 'left_open', 'hal']])
    store.open(at('r1', 'heat'))
    store.leave(VIEW.id)
    expect(store.seen().unsaved).toBe(1)
    server.byOther('r1', { size: 'O' })
    write('r1', 'size', 'A')
    await last().answer()
    expect(stored(server, 'r1', 'size')).toBe('A')
    expect(store.seen().unsaved).toBe(0)
  })

  it('comes to the list also when what is written here belongs to a record that is not opened yet', async () => {
    const { store, calls, at, write } = await held()
    // The two that may be on their way at once: the new record waits.
    write('r2', 'size', '1')
    write('r3', 'size', '1')
    store.create({ view: VIEW, record: 'n1' }, [{ spot: SPOTS.no, text: 'N', value: 'N' }])
    store.open(at('r1', 'size', OTHER_VIEW))
    store.type('half')
    write('n1', 'size', '5')
    expect(problemsOf(store)).toEqual([['r1', 'left_open', 'half']])
    await calls[0]?.answer()
    expect(calls.at(-1)).toMatchObject({ values: { no: 'N', size: '5' } })
  })

  it('and between two values: the first is refused, the second goes without a question', async () => {
    const { store, server, calls, at, write, last } = await held({ size: 'A' })
    write('r1', 'size', 'B')
    store.open(at('r1', 'size', OTHER_VIEW))
    store.type('half')
    write('r1', 'size', 'C')
    await calls[0]?.answer(failure('validation_failed'))
    expect(problemsOf(store)).toEqual([['r1', 'left_open', 'half']])
    await last().answer()
    expect([calls.length, stored(server, 'r1', 'size')]).toEqual([2, 'C'])
  })

  it('the record is gone: the half text and the value are both in the list', async () => {
    const { store, at, write, last } = await held({ size: 'S' })
    store.open(at('r1', 'size'))
    store.type('hal')
    write('r1', 'size', 'B', OTHER_VIEW)
    await last().answer(failure('forbidden'))
    expect(problemsOf(store).map(([, , text]) => text)).toEqual(['hal', 'B'])
  })
})

describe('the rights changed', () => {
  // the day is closed now, and the size
  const open = { columns: ['no', 'one.heat', 'one.material'] }
  const rowNow = rowOfFields('r1', 1, { no: 'r1' }, open)

  it('names that were read before are gone; the text that was typed stays', async () => {
    const recordRefusal = { holder: { id: 'r9', key: 'Number of a record' } }
    for (const isLate of [false, true]) {
      const { store, at, calls } = await held()
      store.write(at('r1', 'size'), { text: 'k', value: 'id-1', shown: 'Name of a record' })
      if (isLate) store.forgetRead()
      await calls[0]?.answer(failure('key_taken', { recordRefusal }))
      if (!isLate) store.forgetRead()
      const [problem] = store.seen().problems
      expect(problem).toMatchObject({ trouble: { code: 'key_taken' }, cells: [{ text: 'k' }] })
      expect(JSON.stringify(problem)).not.toMatch(/Name|Number/)
    }
  })

  it('all is left then: a list that was asked for before still brings nothing back', async () => {
    const { store, server, at } = await held({ size: 'secret' })
    const [rows, turn] = [server.rows(), store.turn()]
    store.forgetRead()
    store.dropAll()
    store.open({ ...at('r1', 'heat'), row: rowNow })
    store.saw(VIEW, rows, turn)
    expect(JSON.stringify(store.seen().rowOf(rowNow, VIEW.id))).not.toContain('secret')
  })

  it('warnings and what others did are gone too', async () => {
    const { store, write, last, server, calls } = await held()
    const warnings = [{ id: 'r', code: 'odd', path: 'day' }]
    const wrote = (id: string): Answer => ({
      ok: true,
      data: { operationId: 'o', record: rowOfFields(id, 2, { no: id }) as never, warnings },
    })
    write('r1', 'day', 'D1')
    server.byOther('r1', { size: 'X' })
    await last().answer()
    await last().answer()
    write('r2', 'day', 'D2')
    await last().answer(wrote('r2'))
    expect([store.seen().meanwhile.size, store.seen().warnings.size]).toEqual([1, 2])
    write('r3', 'day', 'D3')
    store.forgetRead()
    await calls.at(-1)?.answer(wrote('r3'))
    expect([store.seen().meanwhile.size, store.seen().warnings.size]).toEqual([0, 0])
  })

  it('an answer and a list that were asked for before bring nothing back', async () => {
    const { store, write, last, server, at } = await held({ size: 'secret' })
    write('r1', 'day', 'secret too')
    const [rows, turn] = [server.rows(), store.turn()]
    store.forgetRead()
    // the table was read again, and something is typed into it
    store.open({ ...at('r1', 'heat'), row: rowNow })
    store.saw(VIEW, rows, turn)
    await last().answer()
    expect(store.seen().unsaved).toBe(0)
    expect(JSON.stringify(store.seen().rowOf(rowNow, VIEW.id))).not.toContain('secret')
    expect(store.seen().saved).toHaveLength(1)
  })

  it('but what the person wrote themselves does not look lost in a list from before it was written', async () => {
    const { store, write, last, server } = await held({ size: 'secret' })
    write('r1', 'heat', 'H1')
    store.forgetRead()
    server.closed.add('size')
    const [rows, turn] = [server.rows(), store.turn()]
    await last().answer()
    store.saw(OTHER_VIEW, server.rows(OTHER_VIEW), store.turn())
    store.saw(VIEW, rows, turn)
    for (const view of [VIEW, OTHER_VIEW]) {
      const { values } = store.seen().rowOf(rowOfFields('r1', 1, {}, { columns: [] }), view.id)
      expect(values, view.id).toMatchObject({ sides: { one: { heat: 'H1' } } })
      expect(values).not.toHaveProperty('size')
    }
  })

  it('nor does a conflict; the server is asked once more, and it counts for nothing', async () => {
    const { store, write, last, server, calls } = await held({ size: 'secret' })
    write('r1', 'day', 'D1')
    server.byOther('r1', { size: 'secret 2' })
    store.forgetRead()
    await last().answer()
    expect(JSON.stringify(store.seen().rowOf(rowNow, VIEW.id))).not.toContain('secret')
    expect(calls).toHaveLength(2)
    await last().answer()
    server.byOther('r1', { size: 'secret 3' })
    expect(problemsOf(store)).toEqual([])
    await last().answer()
    expect(problemsOf(store)).toEqual([['r1', 'again', 'D1']])
  })

  it('what waits is still compared with what the person saw, and goes when that is there', async () => {
    const { store, write, calls, server } = await held({ day: 'D0' })
    write('r1', 'day', 'D1')
    write('r2', 'day', 'D2')
    write('r3', 'day', 'D3')
    store.forgetRead()
    await calls[0]?.answer()
    await calls[2]?.answer()
    expect(problemsOf(store)).toEqual([])
    expect(stored(server, 'r3', 'day')).toBe('D3')
  })
})
