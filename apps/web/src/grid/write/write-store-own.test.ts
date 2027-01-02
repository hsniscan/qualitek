import { describe, expect, it } from 'vitest'
import type { ReadRecord } from '../../api/records-client.ts'
import { spotKey, type CellSpot } from './cell-spot.ts'
import { isOwnThere, ownSince, type OwnChange } from './own-changes.ts'
import {
  answerAll,
  codeOf,
  failFive,
  firstOf,
  held,
  problemsOf,
  redo,
  saved,
  stored,
  undo,
  type Held,
} from './test-held.ts'
import { asCells, asChanges, bringBack, change, erase } from './test-window.ts'
import {
  failure,
  newId,
  OTHER_VIEW,
  PERSON,
  rig,
  settled,
  SPOTS,
  storeOn,
  VIEW,
  type SpotName,
} from './test-writes.ts'
import { cardViewId } from './view-id.ts'
import type { WriteView } from './write-state.ts'
import type { CellAt } from './write-store.ts'
import type { SeenRow } from './writes-seen.ts'

// The definition of the table changes while a write is on its way (decision 0024, section 4): the table is read again as
// it was before that write, and what is typed over it is refused by the server. Whoever has made the new version
// themselves is not asked; whenever somebody else was there too, or nobody can say, they are.

type Rows = readonly SeenRow[]
const FIELDS = { day: 'D0', heat: 'H0', material: 'M0' }

/** The table is read again, with other columns or other rights; `show`: its rows are there. */
function readAgain({ store, server }: Held): { readonly show: () => Rows } {
  store.forgetRead()
  const [rows, turn] = [server.rows(), store.turn()]
  return {
    show: () => {
      store.saw(VIEW, rows, turn)
      return rows
    },
  }
}
/** Typed over the row as the screen has it, which is the one of that list. */
function typeOver({ store }: Held, rows: Rows, spot: SpotName, value: string): void {
  const [first] = rows
  if (first === undefined) throw new Error('no row')
  const at: CellAt = {
    ...{ view: VIEW, record: 'r1', spot: SPOTS[spot] },
    row: store.seen().rowOf(first, VIEW.id),
  }
  store.write(at, { text: value, value })
}

/** This person has written `spot` over the first version, and looks at a row of before. */
async function stale(
  spot: SpotName,
  { before, after }: { readonly [when in 'before' | 'after']?: (one: Held) => unknown } = {},
): Promise<readonly [Held, Rows]> {
  const one = await held(FIELDS)
  one.write('r1', spot, 'MINE')
  const list = readAgain(one)
  await before?.(one)
  await answerAll(one)
  await after?.(one)
  return [one, list.show()]
}

/** A window writes a cell, somebody else comes, and only then the window is answered. */
async function lateWindow({ server }: Held): Promise<Parameters<Held['store']['changed']>[0]> {
  const [request, cells] = [newId(), { day: 'D1' }]
  const frame = { requestId: request, person: PERSON, columns: VIEW.columns, version: 1 }
  const asked = { ...frame, changes: asChanges(cells) }
  await server.update('', '', 'r1', asked)
  server.byOther('r1', { size: 'THEIRS' })
  const result = await server.update('', '', 'r1', asked)
  if (!result.ok) throw new Error(result.error.code)
  const { operationId: operation, record: row } = result.data
  const told = { operation, row, over: 1, cells: asCells(cells, FIELDS), warnings: [] }
  return { view: VIEW, record: 'r1', request, became: { is: 'written', ...told } }
}

describe('the versions that are their own', () => {
  const change = (version: number, no: string): OwnChange => ({
    ...{ record: 'r1', version, plains: new Map([[spotKey(SPOTS.no), no]]) },
  })
  it('what was written last counts, in whatever order it was heard of', () => {
    const own = ownSince([change(3, 'B'), change(2, 'A')], { record: 'r1', from: 1, to: 3 })
    expect([isOwnThere(own, SPOTS.no, 'A'), isOwnThere(own, SPOTS.no, 'B')]).toEqual([false, true])
    expect(isOwnThere(own, SPOTS.day, 'B')).toBe(false)
  })
})

describe('only this person has written: they are not asked', () => {
  it('the number once more, and the number after another cell', async () => {
    for (const spot of ['no', 'day', 'heat'] as const) {
      const [one, rows] = await stale(spot)
      typeOver(one, rows, 'no', 'N2')
      expect(one.last().version, spot).toBe(1)
      await answerAll(one)
      expect(problemsOf(one.store), spot).toEqual([])
      expect(stored(one.server, 'r1', 'no'), spot).toBe('N2')
      expect(one.store.seen().unsaved, spot).toBe(0)
    }
  })

  // The answer was lost and the record is gone by the second one: nothing has shown the row since (undo-random, 184319).
  it('what stood there before typed again, while that is undone in a record that is gone', async () => {
    const one = await held(FIELDS)
    const row = one.at('r1', 'no').row as SeenRow
    one.write('r1', 'no', 'MINE')
    await one.last().reach()
    await one.last().answer(failure('network_error'))
    one.server.remove('r1')
    undo(one)
    await one.clock.pass(5000)
    await one.last().answer()
    one.store.write({ view: VIEW, record: 'r1', spot: SPOTS.no, row }, { text: 'r1', value: 'r1' })
    await one.lastUndo().answer()
    await answerAll(one)
    expect(stored(one.server, 'r1', 'no')).toBe('MINE')
    expect(problemsOf(one.store)).toEqual([['r1', 'record_gone', 'r1']])
  })

  it('the list is there before the answer', async () => {
    const one = await held(FIELDS)
    one.write('r1', 'no', 'MINE')
    const rows = readAgain(one).show()
    typeOver(one, rows, 'no', 'N2')
    await answerAll(one)
    expect([problemsOf(one.store), stored(one.server, 'r1', 'no')]).toEqual([[], 'N2'])
  })

  it('several writes, one after the other', async () => {
    const [one, rows] = await stale('no', {
      after: async (all) => {
        await saved(all, 'r1', 'day', 'D1')
        await saved(all, 'r1', 'size', 'L')
        all.store.forgetRead()
      },
    })
    one.write('r2', 'day', 'D1')
    await answerAll(one)
    one.store.write(
      { view: VIEW, record: 'r1', spot: SPOTS.no, row: rows[0] as SeenRow },
      { text: 'N2', value: 'N2' },
    )
    await answerAll(one)
    // The row says the number of before, which is not there any more, and which they have replaced.
    expect([problemsOf(one.store), stored(one.server, 'r1', 'no')]).toEqual([[], 'N2'])
  })

  it('the first answer was lost, and the request was sent again', async () => {
    const [one, rows] = await stale('no', {
      before: async ({ calls, clock }) => {
        await calls[0]?.reach()
        await calls[0]?.answer(failure('network_error'))
        await clock.pass(5000)
      },
    })
    expect(one.calls).toHaveLength(2)
    typeOver(one, rows, 'no', 'N2')
    await answerAll(one)
    expect([problemsOf(one.store), stored(one.server, 'r1', 'no')]).toEqual([[], 'N2'])
  })

  it('a rule has filled in another cell with it', async () => {
    const one = await held(FIELDS)
    one.server.rules.fill = ({ size }) => (size === undefined ? {} : { material: 'RULE' })
    one.write('r1', 'size', 'L')
    const list = readAgain(one)
    await answerAll(one)
    typeOver(one, list.show(), 'no', 'N2')
    await answerAll(one)
    expect([problemsOf(one.store), stored(one.server, 'r1', 'no')]).toEqual([[], 'N2'])
    expect(stored(one.server, 'r1', 'material')).toBe('RULE')
  })

  it('it was undone, or done again, in the meantime', async () => {
    for (const isAgain of [false, true]) {
      const one = await held(FIELDS)
      await saved(one, 'r1', 'day', 'D1')
      if (isAgain) {
        undo(one)
        await one.lastUndo().answer()
      }
      ;(isAgain ? redo : undo)(one)
      const list = readAgain(one)
      await one.lastUndo().answer()
      typeOver(one, list.show(), 'no', 'N2')
      await answerAll(one)
      expect([problemsOf(one.store), stored(one.server, 'r1', 'no')]).toEqual([[], 'N2'])
      expect(stored(one.server, 'r1', 'day')).toBe(isAgain ? 'D1' : 'D0')
    }
  })

  it('it was undone, and the first answer to that was lost', async () => {
    const one = await held(FIELDS)
    await saved(one, 'r1', 'day', 'D1')
    undo(one)
    const list = readAgain(one)
    await one.lastUndo().reach()
    await one.lastUndo().answer(failure('network_error'))
    await one.clock.pass(5000)
    await one.lastUndo().answer()
    typeOver(one, list.show(), 'no', 'N2')
    await answerAll(one)
    expect([problemsOf(one.store), stored(one.server, 'r1', 'no')]).toEqual([[], 'N2'])
  })

  // Found once by undo-random.test.ts (89112): written and undone in the card, and the list of the table is from before.
  it('it was undone in the card, the first answer to that was lost, and the table is not read again', async () => {
    const card = { ...VIEW, id: cardViewId(VIEW.id, VIEW.type) }
    const one = await held(FIELDS)
    const row = one.at('r1', 'no')
    one.write('r1', 'day', 'D1', card)
    await one.last().answer()
    one.store.undo(card)
    await one.lastUndo().reach()
    await one.lastUndo().answer(failure('network_error'))
    await one.clock.pass(5000)
    await one.lastUndo().answer()
    one.store.write(row, { text: 'N2', value: 'N2' })
    await answerAll(one)
    expect([problemsOf(one.store), stored(one.server, 'r1', 'no')]).toEqual([[], 'N2'])
  })

  // Found once by the same (90491): the write has its answer after the rights have changed, and no row is known by then.
  it('it was undone after the rights had changed, and the first answer to that was lost', async () => {
    const one = await held(FIELDS)
    one.write('r1', 'day', 'D1')
    undo(one)
    one.store.forgetRead()
    await one.last().answer()
    const row = one.at('r1', 'no')
    await one.lastUndo().reach()
    await one.lastUndo().answer(failure('network_error'))
    one.store.write(row, { text: 'N2', value: 'N2' })
    await one.clock.pass(5000)
    await one.lastUndo().answer()
    await answerAll(one)
    expect([problemsOf(one.store), stored(one.server, 'r1', 'no')]).toEqual([[], 'N2'])
  })

  it('it was changed in a window', async () => {
    const one = await held(FIELDS)
    const { store, server } = one
    const [request, asked] = [newId(), store.turn()]
    const list = readAgain(one)
    const cells = { no: 'WINDOW', day: 'D1' }
    const frame = { requestId: request, person: PERSON, columns: VIEW.columns, version: 1 }
    const result = await server.update('', '', 'r1', { ...frame, changes: asChanges(cells) })
    if (!result.ok) throw new Error(result.error.code)
    const { operationId: operation, record: row } = result.data
    const written = { operation, row, over: 1, cells: asCells(cells, {}), warnings: [] }
    const became = { is: 'written', ...written } as const
    store.changed({ record: 'r1', view: VIEW, request, became }, asked)
    typeOver(one, list.show(), 'no', 'N2')
    await answerAll(one)
    expect([problemsOf(store), stored(server, 'r1', 'no')]).toEqual([[], 'N2'])
  })

  it('all the rest was left', async () => {
    const [one, rows] = await stale('no', {
      after: ({ store }) => {
        store.dropAll()
      },
    })
    typeOver(one, rows, 'no', 'N2')
    await answerAll(one)
    expect([problemsOf(one.store), stored(one.server, 'r1', 'no')]).toEqual([[], 'N2'])
  })
})

describe('somebody else was there too: they are asked, and nothing is written over', () => {
  const theirs = (fields: Parameters<Held['server']['byOther']>[1]) => (one: Held) => {
    one.server.byOther('r1', fields)
  }

  /** The cell was open before all of it: what they type is compared with what stood there then. */
  async function opened(): Promise<Held> {
    const one = await held(FIELDS)
    one.store.open(one.at('r1', 'no'))
    return one
  }
  const asksOver = async (one: Held, name = ''): Promise<void> => {
    one.write('r1', 'no', 'N2')
    await answerAll(one)
    expect(problemsOf(one.store), name).toEqual([['r1', 'beside', 'N2']])
    expect(stored(one.server, 'r1', 'no'), name).toBe('r1')
    expect(stored(one.server, 'r1', 'size'), name).toBe('THEIRS')
  }

  it('before the own write, after it, and between two of them', async () => {
    const their = theirs({ size: 'THEIRS' })
    for (const order of ['their mine', 'mine their', 'mine their mine', 'their mine mine']) {
      const one = await opened()
      for (const [i, who] of order.split(' ').entries())
        if (who === 'their') their(one)
        else await saved(one, 'r1', 'day', `D${String(i + 1)}`)
      one.store.forgetRead()
      await asksOver(one, order)
    }
  })

  it('in the very cell: also when their value is the one of this person', async () => {
    for (const value of ['THEIRS', 'MINE']) {
      const [one, rows] = await stale('no', { after: theirs({ no: value }) })
      typeOver(one, rows, 'no', 'N2')
      await answerAll(one)
      expect(problemsOf(one.store), value).toHaveLength(1)
      expect(stored(one.server, 'r1', 'no'), value).toBe(value)
    }
  })

  it('in a cell beside it', async () => {
    const [one, rows] = await stale('day', { after: theirs({ material: 'THEIRS' }) })
    typeOver(one, rows, 'heat', 'H1')
    await answerAll(one)
    expect(problemsOf(one.store)).toEqual([['r1', 'beside', 'H1']])
    expect(stored(one.server, 'r1', 'heat')).toBe('H0')
  })

  it('and the answer to the own write was lost: it comes with what they have written since', async () => {
    const one = await opened()
    one.write('r1', 'day', 'D1')
    await one.last().reach()
    one.server.byOther('r1', { size: 'THEIRS' })
    await one.last().answer(failure('network_error'))
    one.store.forgetRead()
    await one.clock.pass(5000)
    await answerAll(one)
    await asksOver(one)
  })

  it('a rule has written for them, and another one for this person', async () => {
    const one = await held(FIELDS)
    one.server.rules.fill = ({ size }) =>
      size === undefined ? {} : { material: `of ${size ?? ''}` }
    one.write('r1', 'size', 'L')
    const list = readAgain(one)
    await answerAll(one)
    one.server.byOther('r1', { size: 'XL' })
    const rows = list.show()
    typeOver(one, rows, 'material', 'M1')
    await answerAll(one)
    expect(problemsOf(one.store)).toEqual([['r1', 'cell', 'M1']])
    expect(stored(one.server, 'r1', 'material')).toBe('of XL')
  })

  it('it was undone after they had written', async () => {
    const one = await held(FIELDS)
    await saved(one, 'r1', 'day', 'D1')
    one.store.open(one.at('r1', 'no'))
    one.server.byOther('r1', { size: 'THEIRS' })
    undo(one)
    await one.lastUndo().answer()
    await asksOver(one)
  })

  it('it was undone in the card, and they have written before the answer came the second time', async () => {
    const card = { ...VIEW, id: cardViewId(VIEW.id, VIEW.type) }
    const one = await held(FIELDS)
    const row = one.at('r1', 'no')
    one.write('r1', 'day', 'D1', card)
    await one.last().answer()
    one.store.undo(card)
    await one.lastUndo().reach()
    await one.lastUndo().answer(failure('network_error'))
    one.server.byOther('r1', { size: 'THEIRS' })
    await one.clock.pass(5000)
    await one.lastUndo().answer()
    one.store.write(row, { text: 'N2', value: 'N2' })
    await answerAll(one)
    expect(problemsOf(one.store)).toEqual([['r1', 'beside', 'N2']])
    expect(stored(one.server, 'r1', 'no')).toBe('r1')
  })

  /** The day was undone at the server, which has failed each time: nobody knows, and the list shows what came of it. */
  async function givenUp(): Promise<Held> {
    const one = await held(FIELDS)
    await saved(one, 'r1', 'day', 'D1')
    undo(one)
    await one.lastUndo().reach()
    for (let i = 0; i < 5; i += 1) {
      await one.lastUndo().answer(failure('internal_error'))
      await one.clock.pass(15_000)
    }
    expect(codeOf(one)).toBe('undo_unknown')
    one.refresh()
    return one
  }

  it('it was undone without an answer, they have written, and it is asked for once more', async () => {
    const one = await givenUp()
    const { store, server } = one
    const row = one.at('r1', 'no', OTHER_VIEW)
    server.byOther('r1', { size: 'THEIRS' })
    undo(one)
    await one.lastUndo().answer()
    expect(server.records.get('r1')?.version).toBe(4)
    store.write(row, { text: 'N2', value: 'N2' })
    await answerAll(one)
    expect(problemsOf(store)).toEqual([['r1', 'beside', 'N2']])
    expect(stored(server, 'r1', 'no')).toBe('r1')
  })

  it('the same, and the number is typed before that has its answer', async () => {
    const one = await givenUp()
    const row = one.at('r1', 'no')
    one.server.byOther('r1', { no: 'THEIRS' })
    undo(one)
    one.store.write(row, { text: 'N2', value: 'N2' })
    await answerAll(one)
    expect(problemsOf(one.store)).toEqual([['r1', 'cell', 'N2']])
    expect(stored(one.server, 'r1', 'no')).toBe('THEIRS')
  })

  it('the answer to a window has come late, with what they have written since', async () => {
    const one = await opened()
    one.store.changed(await lateWindow(one), one.store.turn())
    await asksOver(one)
  })

  it('nothing was changed by the own write: the version is theirs', async () => {
    for (const isWindow of [false, true]) {
      const one = await held(FIELDS)
      const row = one.at('r1', 'no')
      const record = one.server.rows().find(({ id }) => id === 'r1') as ReadRecord
      const none = { operationId: null, record, warnings: [] }
      if (isWindow) {
        const became = { is: 'written', operation: null, row: record, over: 1 } as const
        const told = { ...became, cells: asCells({ day: 'D0' }, FIELDS), warnings: [] }
        one.store.changed({ view: VIEW, record: 'r1', became: told }, one.store.turn())
      } else {
        one.write('r1', 'day', 'D1')
        await one.last().answer({ ok: true, data: none })
      }
      one.server.byOther('r1', { size: 'THEIRS' })
      one.store.write(row, { text: 'N2', value: 'N2' })
      await answerAll(one)
      expect(problemsOf(one.store), String(isWindow)).toEqual([['r1', 'beside', 'N2']])
    }
  })

  it('they have seen their number elsewhere than in the row, and have written over it since', async () => {
    const one = await held(FIELDS)
    const row = one.at('r1', 'no')
    one.server.byOther('r1', { no: 'THEIRS', size: 'THEIRS' })
    await saved(one, 'r1', 'day', 'D1')
    one.store.forgetRead()
    one.store.write({ ...row, stood: '"THEIRS"' }, { text: 'r1', value: 'r1' })
    await answerAll(one)
    // What else there was in that version nobody has shown them.
    expect(problemsOf(one.store)).toEqual([['r1', 'beside', 'r1']])
    expect(stored(one.server, 'r1', 'no')).toBe('THEIRS')
  })

  it('it was changed in a window over what they had written', async () => {
    const one = await opened()
    one.server.byOther('r1', { size: 'THEIRS' })
    await change(one, 'r1', { day: 'D1' })
    await asksOver(one)
  })
})

describe('nobody can say who it was, or they have not seen it: they are asked', () => {
  it('the own write has never had an answer', async () => {
    const one = await held(FIELDS)
    one.write('r1', 'day', 'MINE')
    const list = readAgain(one)
    await one.calls[0]?.reach()
    await failFive(one)
    typeOver(one, list.show(), 'no', 'N2')
    await answerAll(one)
    expect(problemsOf(one.store).map(([, asks]) => asks)).toEqual(['server_error', 'beside'])
    expect(stored(one.server, 'r1', 'no')).toBe('r1')
  })

  it('a rule has put something there with the own write, and the row does not show it yet', async () => {
    const one = await held(FIELDS)
    one.server.rules.fill = ({ size }) => (size === undefined ? {} : { material: 'RULE' })
    one.write('r1', 'size', 'L')
    const list = readAgain(one)
    await answerAll(one)
    typeOver(one, list.show(), 'material', 'M1')
    await answerAll(one)
    expect(problemsOf(one.store)).toEqual([['r1', 'cell', 'M1']])
    expect(stored(one.server, 'r1', 'material')).toBe('RULE')
  })

  it('the record was in the bin, whoever has brought it back', async () => {
    const one = await held(FIELDS)
    const list = readAgain(one)
    await erase(one, 'r1')
    await bringBack(one, 'r1')
    one.store.forgetRead()
    const rows = list.show()
    one.store.write(
      { view: VIEW, record: 'r1', spot: SPOTS.no, row: rows[0] as SeenRow },
      { text: 'N2', value: 'N2' },
    )
    await answerAll(one)
    expect(problemsOf(one.store)).toEqual([['r1', 'beside', 'N2']])
  })

  it('and they say that theirs is to be written: it is', async () => {
    const [one, rows] = await stale('no', {
      after: ({ server }) => {
        server.byOther('r1', { size: 'THEIRS' })
      },
    })
    typeOver(one, rows, 'no', 'N2')
    await answerAll(one)
    one.store.insist(firstOf(one.store))
    await answerAll(one)
    expect([problemsOf(one.store), stored(one.server, 'r1', 'no')]).toEqual([[], 'N2'])
  })
})

describe('a number that hangs on another record', () => {
  const ISO: CellSpot = { field: 'iso', key: true, link: true }
  const table: WriteView = {
    ...{ id: 'log', type: 'thing', columns: ['no', 'iso'] },
    spots: [SPOTS.no, ISO],
  }
  const rowOf = (version: number, iso: string, no: string): SeenRow => ({
    ...{ id: 'r1', version, key: no, closed: [] },
    values: { no, iso: { items: [{ link: `link-${iso}`, id: iso, key: iso }] } },
  })
  /** They have linked it to K2 themselves, and the list of before says K1. `theirs`: somebody has linked it again. */
  async function linked(theirs?: string): Promise<{
    readonly write: (spot: CellSpot, value: string) => Promise<readonly unknown[]>
    readonly now: () => SeenRow
  }> {
    let row = rowOf(1, 'K1', 'N1')
    const all = rig()
    const client = {
      ...all.client,
      updateRecord: (...[, , , asked]: Parameters<typeof all.client.updateRecord>) => {
        if (asked.version !== row.version)
          return Promise.resolve(
            failure('version_conflict', { recordRefusal: { now: row as ReadRecord } }),
          )
        const { iso, no } = asked.changes as { iso?: { id: string }; no?: string }
        const before = row.values as { iso: { items: [{ id: string }] }; no: string }
        row = rowOf(row.version + 1, iso?.id ?? before.iso.items[0].id, no ?? before.no)
        const data = { operationId: asked.requestId, record: row as ReadRecord, warnings: [] }
        return Promise.resolve({ ok: true as const, data })
      },
    }
    const store = storeOn({ ...all, client })
    await settled()
    const old = row
    store.write({ view: table, record: 'r1', spot: ISO, row: old }, { text: 'K2', value: 'K2' })
    store.forgetRead()
    const turn = store.turn()
    await settled()
    if (theirs !== undefined) row = rowOf(row.version + 1, theirs, 'N1')
    store.saw(table, [old], turn)
    return {
      write: async (spot, value) => {
        const at = { view: table, record: 'r1', spot, row: store.seen().rowOf(old, table.id) }
        store.write(at, { text: value, value })
        await settled()
        return problemsOf(store).map(([, asks]) => asks)
      },
      now: () => row,
    }
  }

  it('they have changed that themselves: neither it nor the number is asked about', async () => {
    const one = await linked()
    expect(await one.write(SPOTS.no, 'N2')).toEqual([])
    expect(one.now()).toMatchObject({ version: 3, key: 'N2' })
    const other = await linked()
    expect(await other.write(ISO, 'K3')).toEqual([])
    expect(other.now().values).toMatchObject({ iso: { items: [{ id: 'K3' }] } })
  })

  it('somebody else has changed it since: both are', async () => {
    for (const theirs of ['K1', 'K2', 'K9']) {
      expect(await (await linked(theirs)).write(SPOTS.no, 'N2'), theirs).toHaveLength(1)
      const other = await linked(theirs)
      const asks = await other.write(ISO, 'K3')
      expect(asks, theirs).toHaveLength(1)
      expect(other.now().version, theirs).toBe(3)
    }
  })
})
