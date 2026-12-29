import { describe, expect, it, vi } from 'vitest'
import type { ReadRecord } from '../../api/records-client.ts'
import type { CellContext } from '../cell-value.ts'
import type { GridColumn, GridRow } from '../types.ts'
import type { EditStart } from '../writing.ts'
import { createCellWrites, type CellWrites } from './cell-writes.ts'
import { knownIn, withRow, type KnownRow, type KnownRows } from './known-rows.ts'
import { put } from './pending.ts'
import { linesOf, headingOf, answersOf } from './problem-lines.ts'
import { answerAll, firstOf, held, problemsOf, stored, type Held } from './test-held.ts'
import { failure, OTHER_VIEW, rowOfFields, SPOTS, VIEW, type SpotName } from './test-writes.ts'
import { noticeText } from './undo-text.ts'
import { cardViewId, pageOf } from './view-id.ts'
import { answered, NOTHING, type WriteState, type WriteView } from './write-state.ts'

// The card of a record before its table (decision 0032, "7b'nin tarifi"): it writes into the same queue as a view of its
// own. What is done in the two is undone in one order, and both show the same of a record.

const CARD: WriteView = { ...VIEW, id: cardViewId(VIEW.id, VIEW.type) }
const LINKED: WriteView = { ...VIEW, id: cardViewId(VIEW.id, 'linked'), type: 'linked' }

const label = (name: string): GridColumn['name'] => ({ en: name })
const columnOf = (path: SpotName, name: string): GridColumn => ({
  ...{ path, label: label(name), name: label(name), type: 'text' },
  write: { ...SPOTS[path], required: false },
})
const COLUMNS = [columnOf('no', 'No'), columnOf('day', 'Day'), columnOf('size', 'Size')]
const context = {
  ...{ locale: 'en', lists: {}, t: (key: string) => (key === 'list_separator' ? ', ' : key) },
} as unknown as CellContext
const cellsOn = ({ store }: Pick<Held, 'store'>, view: WriteView, columns = COLUMNS): CellWrites =>
  createCellWrites({
    ...{ store, view, columns, context, today: () => '2026-01-01' },
    ask: () => Promise.resolve(null),
    parts: {} as Parameters<typeof createCellWrites>[0]['parts'],
  })
const edit = (): EditStart => ({ typed: null, onward: null, mode: 'type', run: null }) as never
const draft = (text: string): Parameters<CellWrites['open']>[3] => ({
  ...{ text, isTouched: true, mode: 'type', caret: null },
})
const rowIn = ({ server }: Held, id = 'r1'): GridRow =>
  ({ ...server.rows().find((row) => row.id === id), key: `A / ${id}` }) as GridRow
const column = (path: SpotName): GridColumn =>
  COLUMNS.find((one) => one.path === path) ?? columnOf(path, path)

describe('the id of a view', () => {
  it('says the page, and is another one for each type', () => {
    expect([VIEW, CARD, LINKED].map(({ id }) => pageOf(id))).toEqual(['log', 'log', 'log'])
    expect(new Set([VIEW.id, CARD.id, LINKED.id]).size).toBe(3)
  })
})

describe('what was written in the card is seen in the table (Y2)', () => {
  it('though the table has never told the queue of that row, and until the list is read again', async () => {
    const one = await held({ size: 'A', day: 'D1' })
    const read = rowIn(one, 'r2')
    const table = cellsOn(one, VIEW, [column('no'), column('size')])
    const inTable = (): unknown => table.over(read)?.row.values['size'] ?? read.values['size']
    one.write('r2', 'size', 'B', CARD)
    expect(inTable()).toBe('B')
    const seen: unknown[] = []
    one.store.subscribe(() => seen.push(inTable()))
    await one.last().answer()
    expect(inTable()).toBe('B')
    one.store.undo(VIEW)
    await one.lastUndo().answer()
    expect(inTable()).toBe(read.values['size'])
    one.store.redo(CARD)
    await one.lastUndo().answer()
    expect(inTable()).toBe('B')
    expect(seen.slice(0, 2)).not.toContain(read.values['size'])
  })

  it('not a cell that is closed there, nor one that the table does not have', async () => {
    const one = await held({ size: 'A' })
    const { no, sides } = rowIn(one, 'r2').values
    const row = { ...rowIn(one, 'r2'), closed: ['size'], values: { no, sides } }
    one.store.saw(OTHER_VIEW, [], one.store.turn())
    one.write('r2', 'size', 'SECRET', CARD)
    one.write('r2', 'day', 'HIDDEN', CARD)
    await one.last().answer()
    await one.last().answer()
    const shown = JSON.stringify(one.store.seen().rowOf(row, OTHER_VIEW.id))
    expect(shown).not.toContain('SECRET')
    expect(shown).not.toContain('HIDDEN')
  })
})

describe('Ctrl+Z is of the page (Y3)', () => {
  it('goes back through the table and two cards in one order, and leaves another page alone', async () => {
    const one = await held({ size: 'A', day: 'D' })
    const { store, server } = one
    const steps = [
      ['r1', 'size', 'B', VIEW],
      ['r2', 'day', 'E', LINKED],
      ['r1', 'day', 'F', CARD],
      ['r1', 'heat', 'H', OTHER_VIEW],
      ['r1', 'size', 'C', VIEW],
    ] as const
    for (const [record, spot, value, view] of steps) {
      one.write(record, spot, value, view)
      await one.last().answer()
    }
    const now = (): unknown[] => [
      ...[stored(server, 'r1', 'size'), stored(server, 'r1', 'day')],
      ...[stored(server, 'r2', 'day'), stored(server, 'r1', 'heat')],
    ]
    const before = stored(server, 'r2', 'day')
    const undone: unknown[][] = []
    for (const view of [CARD, VIEW, VIEW, LINKED]) {
      store.undo(view)
      await one.lastUndo().answer()
      undone.push(now())
    }
    expect(before).toBe('E')
    expect(undone.map(([size, day, other]) => [size, day, other])).toEqual([
      ['B', 'F', 'E'],
      ['B', 'D', 'E'],
      ['B', 'D', undone[2]?.[2]],
      ['A', 'D', undone[2]?.[2]],
    ])
    expect(undone[2]?.[2]).not.toBe('E')
    // Of the other page nothing was undone; and there that is what was done last.
    expect(now()[3]).toBe('H')
    expect(store.seen().undoIn(VIEW.id).canUndo).toBe(false)
    expect(store.seen().undoIn(OTHER_VIEW.id).canUndo).toBe(true)
    for (const view of [VIEW, CARD, VIEW, VIEW]) {
      store.redo(view)
      await one.lastUndo().answer()
    }
    expect(now()).toEqual(['C', 'F', 'E', 'H'])
  })

  it('what is typed in the table takes away what was undone in the card, and what fell takes it along', async () => {
    const one = await held({ size: 'A' })
    one.write('r1', 'size', 'B', CARD)
    await one.last().answer()
    one.store.undo(CARD)
    await one.lastUndo().answer()
    expect(one.store.seen().undoIn(VIEW.id).canRedo).toBe(true)
    one.write('r2', 'day', 'E', VIEW)
    expect(one.store.seen().undoIn(CARD.id).canRedo).toBe(false)
  })

  it('asks for the record of a card by its own type, wherever the key was pressed', async () => {
    const one = await held({ size: 'A' })
    one.write('r2', 'size', 'B', LINKED)
    await one.last().answer()
    one.store.undo(VIEW)
    const asked = vi.spyOn(one.server, 'revert')
    await one.lastUndo().answer()
    expect(asked.mock.lastCall?.[2].record?.type).toBe('linked')
  })

  it('does not go past one that was tried again', async () => {
    const one = await held({ size: 'A' })
    const { store } = one
    one.write('r2', 'size', 'B', LINKED)
    await one.last().answer(failure('forbidden'))
    one.write('r1', 'day', 'E', VIEW)
    await one.last().answer()
    store.retry(firstOf(store))
    await one.last().answer()
    expect(stored(one.server, 'r2', 'size')).toBe('B')
    store.undo(VIEW)
    await one.lastUndo().answer()
    expect(stored(one.server, 'r1', 'day')).toBe('E')
    expect(stored(one.server, 'r2', 'size')).not.toBe('B')
  })

  it('nor past a name that is still looked for', async () => {
    const one = await held({ size: 'A' })
    const { store } = one
    one.write('r1', 'day', 'E', VIEW)
    await one.last().answer()
    const look = { path: 'size', of: 'link', parts: [{ text: 'N' }] } as const
    store.lookUp(one.at('r2', 'size', LINKED), { text: 'N', look })
    expect(store.seen().unsettled.has('r2')).toBe(true)
    store.undo(VIEW)
    expect([store.seen().unsettled.has('r2'), one.undos.length]).toEqual([false, 0])
    store.undo(LINKED)
    await one.lastUndo().answer()
    expect(stored(one.server, 'r1', 'day')).not.toBe('E')
  })
})

describe('a question is of one row, whichever view asks it (Y5)', () => {
  it.each([
    ['asked in the table, answered in the card', VIEW, CARD],
    ['asked in the card, answered in the table', CARD, VIEW],
  ] as const)('%s', async (_name, asking, answering) => {
    const one = await held({ size: 'A' })
    const { store, server } = one
    store.saw(answering, server.rows(), store.turn())
    one.write('r1', 'day', 'D', answering)
    await one.last().answer()
    const at = one.at('r1', 'size', asking)
    server.byOther('r1', { size: 'X' })
    store.write(at, { text: 'B', value: 'B' })
    await one.last().answer()
    expect(problemsOf(store)).toEqual([['r1', 'cell', 'B']])
    const other = cellsOn(one, answering)
    const shown = (): string | undefined => {
      const [line] = linesOf(other)
      return line === undefined ? undefined : answersOf(other, context, line).theirs
    }
    expect(shown()).toContain('X')
    // It is in the row the other one holds, and not only in what it draws.
    const row = store.seen().rowOf(rowIn(one), answering.id)
    expect(row.values['size']).toBe('X')
    // Somebody else once more, and only the view that answers has read it.
    server.byOther('r1', { size: 'Y' })
    store.saw(answering, server.rows(), store.turn())
    expect(shown()).toContain('Y')
    store.insist(firstOf(store))
    const { length } = one.calls
    await one.last().answer()
    if (one.calls.length > length) await one.last().answer()
    expect(problemsOf(store)).toEqual([])
    expect(stored(server, 'r1', 'size')).toBe('B')
  })
})

describe('what is typed over is what is drawn there', () => {
  // They see in one of the two that somebody else has changed it, and put it right in the other.
  it.each([
    ['the table', CARD, VIEW],
    ['the card', VIEW, CARD],
  ])('the value that stood there before is written in %s', async (_name, reading, typing) => {
    const one = await held({ size: 'S' })
    const { store, server } = one
    const cells = cellsOn(one, typing)
    cellsOn(one, reading)
    const old = rowIn(one)
    // With something of their own written, that view keeps the row as it was then.
    cells.commit(old, column('day'), { text: 'D2', isByKey: true })
    await one.last().answer()
    server.byOther('r1', { size: 'X' })
    store.saw(reading, server.rows(), store.turn())
    expect(cells.over(old)?.row.values['size']).toBe('X')
    cells.commit(old, column('size'), { text: 'S', isByKey: true })
    // The server says that it was changed meanwhile; what they saw is what stands there, and it goes once more.
    await answerAll(one)
    expect(stored(server, 'r1', 'size')).toBe('S')
    expect(problemsOf(store)).toEqual([])
  })

  it('a new value over what the other one has shown is written, and nobody is asked', async () => {
    const one = await held({ size: 'S' })
    const { store, server } = one
    const cells = cellsOn(one, VIEW)
    cellsOn(one, CARD)
    const old = rowIn(one)
    cells.commit(old, column('day'), { text: 'D2', isByKey: true })
    await one.last().answer()
    server.byOther('r1', { size: 'X' })
    store.saw(CARD, server.rows(), store.turn())
    cells.commit(old, column('size'), { text: 'Q', isByKey: true })
    await answerAll(one)
    expect(problemsOf(store)).toEqual([])
    expect(stored(server, 'r1', 'size')).toBe('Q')
  })

  it('a value of somebody else that nobody was shown is still asked about', async () => {
    const one = await held({ size: 'S' })
    const { store, server } = one
    const cells = cellsOn(one, VIEW)
    cellsOn(one, CARD)
    const old = rowIn(one)
    cells.commit(old, column('day'), { text: 'D2', isByKey: true })
    await one.last().answer()
    server.byOther('r1', { size: 'X' })
    cells.commit(old, column('size'), { text: 'B', isByKey: true })
    await one.last().answer()
    expect(problemsOf(store)).toEqual([['r1', 'cell', 'B']])
    expect(stored(server, 'r1', 'size')).toBe('X')
  })
})

describe('after "Bırak" the writes of a card are undone like those of a table', () => {
  it.each([
    ['the table', VIEW],
    ['the card', CARD],
  ])('of %s', async (_name, view) => {
    const one = await held({ size: 'A' })
    one.write('r1', 'size', 'B', view)
    await one.last().answer()
    one.store.dropAll()
    one.store.undo(VIEW)
    await one.lastUndo().answer()
    expect(stored(one.server, 'r1', 'size')).toBe('A')
    one.write('r1', 'day', 'D9', VIEW)
    await one.last().answer()
    expect(stored(one.server, 'r1', 'day')).toBe('D9')
  })
})

describe('the row of a conflict', () => {
  it('is told to every view that knows the record, and not to what was asked before the rights changed', () => {
    const read = (view: WriteView): KnownRow => ({
      ...{ ...rowOfFields('r1', 1, { size: 'A' }), key: 'A / r1' },
      ...{ view: view.id, asked: 1 },
    })
    const views = [VIEW, CARD]
    const queue = put(
      [],
      { record: 'r1', spot: SPOTS.size, view: CARD.id, spots: CARD.spots },
      { text: 'B', value: 'B' },
      read(CARD),
      { id: 'w', now: 0 },
    )
    const state: WriteState = {
      ...{ ...NOTHING, queue, views: new Map(views.map((view) => [view.id, view])) },
      rows: views.reduce<KnownRows>((all, view) => withRow(all, read(view)), new Map()),
    }
    const [one] = queue
    if (one === undefined) throw new Error('nothing waits')
    const now = rowOfFields('r1', 2, { size: 'X' }) as ReadRecord
    const sizes = (from: WriteState): unknown[] => {
      const after = answered(from, one, { is: 'clash', now }, { now: 0, turn: 2, end: 3 })
      return views.map(({ id }) => knownIn(after.rows, 'r1', id)?.values['size'])
    }
    expect(sizes(state)).toEqual(['X', 'X'])
    expect(sizes({ ...state, forgottenAt: 3 })).toEqual(['A', 'A'])
  })
})

describe('two views with cells of their own in one store', () => {
  it('leaving or closing one leaves the box of the other', async () => {
    const one = await held({ size: 'A' })
    const [table, card] = [cellsOn(one, VIEW), cellsOn(one, CARD)]
    const start = edit()
    card.open(start, rowIn(one), column('size'), draft('hal'))
    table.leave()
    table.cancel(rowIn(one), column('day'))
    expect(problemsOf(one.store)).toEqual([])
    expect([card.isOpen(), one.store.seen().unsaved]).toEqual([true, 1])
    card.leave()
    expect(problemsOf(one.store)).toEqual([['r1', 'left_open', 'hal']])
  })

  it('opening one shuts the other, and its text is listed', async () => {
    const one = await held({ size: 'A' })
    const [table, card] = [cellsOn(one, VIEW), cellsOn(one, CARD)]
    const [first, second] = [edit(), edit()]
    let isShut = false
    table.open(first, rowIn(one), column('size'), draft('hal'))
    table.onShut(first, () => {
      isShut = true
    })
    card.open(second, rowIn(one, 'r2'), column('day'), draft('E'))
    expect([table.isOpen(), card.isOpen(), isShut]).toEqual([false, true, true])
    table.drafted(first, { text: 'WRONG' })
    card.leave()
    expect(problemsOf(one.store).map(([, , text]) => text)).toEqual(['hal', 'E'])
  })

  it('"Undo" asks the open box first, wherever it was pressed', async () => {
    const one = await held({ size: 'A' })
    const [table, card] = [cellsOn(one, VIEW), cellsOn(one, CARD)]
    one.write('r1', 'size', 'B', VIEW)
    await one.last().answer()
    card.open(edit(), rowIn(one, 'r2'), column('day'), draft('hal'))
    expect(table.step('redo')).toBe('box_open')
    expect([table.step('undo'), card.isOpen()]).toEqual(['done', false])
    expect([one.undos.length, one.store.seen().unsaved]).toEqual([0, 0])
    table.step('undo')
    expect(one.undos).toHaveLength(1)
  })

  it('a field of the same name of another type is another column; the number goes with it', async () => {
    const one = await held({ size: 'A' })
    const table = cellsOn(one, VIEW)
    const card = cellsOn(one, LINKED, [columnOf('size', 'Linked size')])
    const row = { ...rowIn(one, 'r2'), key: 'ISO-7' }
    card.commit(row, columnOf('size', 'Linked size'), { text: 'B', isByKey: true })
    await one.last().answer()
    table.step('undo')
    await one.lastUndo().answer()
    const { notice } = one.store.seen().undoIn(VIEW.id)
    if (notice === null) throw new Error('nothing is told')
    expect([table.marked(), card.marked()?.path]).toEqual([null, 'size'])
    expect(noticeText(table, context, notice, { record: undefined }).done).toMatch(
      /ISO-7, Linked size/u,
    )
    one.store.refuse(
      { view: LINKED, record: 'r2', spot: SPOTS.size, heading: { en: 'Linked size' }, row },
      ...(['x', { code: 'program_error' }] as const),
    )
    const [line] = linesOf(table)
    if (line === undefined) throw new Error('nothing is listed')
    expect([line.column, headingOf(line, context)]).toEqual([undefined, 'Linked size'])
    expect([line.problem.number, line.problem.type]).toEqual(['r2', 'linked'])
  })

  it('what was undone in the own card is marked in the table', async () => {
    const one = await held({ size: 'A' })
    const [table, card] = [cellsOn(one, VIEW), cellsOn(one, CARD)]
    card.commit(rowIn(one), column('size'), { text: 'B', isByKey: true })
    await one.last().answer()
    card.step('undo')
    await one.lastUndo().answer()
    expect(table.marked()).toMatchObject({ record: 'r1', path: 'size' })
    expect(table.over(rowIn(one))?.cells.get('size')).toMatchObject({ look: 'undone' })
  })
})
