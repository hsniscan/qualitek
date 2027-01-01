import { describe, expect, it, vi } from 'vitest'
import type { ReadRecord } from '../../api/records-client.ts'
import { columnUse } from '../cell-use.ts'
import type { CellContext } from '../cell-value.ts'
import type { GridColumn, GridRow } from '../types.ts'
import type { EditStart } from '../writing.ts'
import { createCellWrites, type CellWrites } from './cell-writes.ts'
import { knownIn, withRow, type KnownRow, type KnownRows } from './known-rows.ts'
import { NOTHING_SAID, type ListDraft } from './link-change.ts'
import { put } from './pending.ts'
import { linesOf, headingOf, answersOf, reasonOf, remedyOf } from './problem-lines.ts'
import { NAMED, NAMED_VIEW, namedRig, rowOfThings, type NamedRig } from './test-names.ts'
import { answerAll, firstOf, held, problemsOf, stored, type Held } from './test-held.ts'
import {
  failure,
  OTHER_VIEW,
  rowOfFields,
  settled,
  SPOTS,
  storeOn,
  VIEW,
  type SpotName,
} from './test-writes.ts'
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

  it('and what an upload had left there is gone in the table as well', async () => {
    const one = await held({ size: 'A', day: 'D1' })
    // Of a column that the card does not write it has nothing to say.
    const doubts = [{ path: 'note', rule: 'r' }]
    const read = { ...rowIn(one, 'r2'), texts: { size: 'left', note: 'other' }, doubts }
    const table = cellsOn(one, VIEW, [column('no'), column('size')])
    one.write('r2', 'size', 'B', CARD)
    await one.last().answer()
    const shown = table.over(read)?.row
    expect(shown?.values['size']).toBe('B')
    expect([shown?.texts, shown?.doubts]).toEqual([{ note: 'other' }, doubts])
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

describe('the card is arranged anew, and does not show a value any more (7c, D9)', () => {
  const LESS: WriteView = {
    ...CARD,
    columns: CARD.columns.filter((path) => path !== 'day'),
    spots: CARD.spots.filter(({ field }) => field !== SPOTS.day.field),
  }
  const [WITHOUT, TABLE] = [
    [column('no'), column('size')],
    [column('no'), column('size')],
  ]

  it('what waits for it is still sent with it, and undone with it, and so is what a page had kept', async () => {
    const one = await held({ day: 'D1' })
    cellsOn(one, CARD)
    one.write('r1', 'size', 'B', CARD)
    one.write('r1', 'day', 'D2', CARD)
    cellsOn(one, LESS, WITHOUT)
    await one.last().answer()
    expect(one.last().changes).toEqual({ day: 'D2' })
    expect(one.last().columns).toContain('day')
    // The page is loaded again before the answer, and the card is there before what was kept is read.
    one.store.stop()
    const next = storeOn(one)
    cellsOn({ store: next }, LESS, WITHOUT)
    await settled()
    await one.last().answer()
    expect(one.last().columns).toContain('day')
    expect(stored(one.server, 'r1', 'day')).toBe('D2')
    expect(next.seen().problems).toEqual([])
  })

  it('a question about it has what stands there, where the table has no column for it', async () => {
    const one = await held({ day: 'D1' })
    const table = cellsOn(one, VIEW, TABLE)
    cellsOn(one, CARD)
    one.write('r1', 'day', 'mine', CARD)
    cellsOn(one, LESS, WITHOUT)
    one.server.byOther('r1', { day: 'theirs' })
    await one.last().answer()
    const [line] = linesOf(table)
    if (line === undefined) throw new Error('nothing is listed')
    expect([line.isElsewhere, remedyOf(line.by, line)]).toEqual([true, 'asked'])
    expect(reasonOf(line.by, context, line).text).toContain('theirs')
    const { theirs, mine } = answersOf(line.by, context, line)
    expect(theirs).toContain('theirs')
    expect(mine).toContain('mine')
    one.store.insist(line.problem.id)
    await answerAll(one)
    expect(stored(one.server, 'r1', 'day')).toBe('mine')
  })

  it('and where only the table knows the record, what it has no column for is not said to be empty', async () => {
    const one = await held({ day: 'D1' })
    const small: WriteView = {
      ...VIEW,
      columns: VIEW.columns.filter((path) => path !== 'day'),
      spots: VIEW.spots.filter(({ field }) => field !== SPOTS.day.field),
    }
    one.write('r1', 'size', 'B', small)
    await one.last().answer()
    // The card is there for another record.
    one.write('r2', 'size', 'C', CARD)
    const card = cellsOn(one, CARD)
    expect(card.standsIn('r1', column('size'))).toBe('B')
    expect(card.standsIn('r1', column('day'))).toBeUndefined()
    // An empty one is told as such.
    const other = await held()
    other.write('r1', 'size', 'B', VIEW)
    await other.last().answer()
    other.write('r2', 'size', 'C', CARD)
    expect(cellsOn(other, CARD).standsIn('r1', column('day'))).toBeNull()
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
    expect(table.columnAt(line.cell.spot, line.problem.view)).toBeUndefined()
    expect([line.isElsewhere, line.by]).toEqual([true, card])
    expect(headingOf(line, context)).toBe('Linked size')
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

describe('a change of a list with more links than a box takes', () => {
  const TAGS: GridColumn = {
    ...{ path: 'tags', label: label('Tags'), name: label('Tags'), type: 'link' },
    write: { ...NAMED.tags, required: false },
  }
  const tags = (n: number): string[] =>
    Array.from({ length: n }, (_, at) => `t${String(at + 1).padStart(2, '0')}`)
  const without = (n: number, ...out: readonly string[]): string[] =>
    tags(n).filter((id) => !out.includes(id))
  interface Linked {
    page: NamedRig
    readonly cells: () => CellWrites
    readonly row: () => GridRow
    /** What is done in the list, and saved. */
    readonly change: (out: readonly string[], add?: readonly string[]) => void
    readonly there: () => readonly string[]
    readonly sent: () => unknown
  }
  async function linked(n: number): Promise<Linked> {
    let made: { readonly of: NamedRig; readonly cells: CellWrites } | null = null
    const one: Linked = {
      page: await namedRig({ tags: tags(n) }),
      cells: () => {
        if (made?.of !== one.page)
          made = { of: one.page, cells: cellsOn(one.page, NAMED_VIEW, [TAGS]) }
        return made.cells
      },
      row: () => {
        const stored = one.page.records.get('r1') ?? { version: 0, fields: {} }
        const can = { delete: true, assign: true, writable: ['tags'] }
        return { ...rowOfThings('r1', stored), key: 'r1', can }
      },
      change: (out, add = []) => {
        const change = saidOf(out, add)
        one.cells().commit(one.row(), TAGS, { text: '', change, isByKey: true })
      },
      there: () => (one.page.records.get('r1')?.fields.tags ?? []).toSorted(),
      sent: () => (one.page.writes.at(-1)?.asked.changes as { tags: unknown }).tags,
    }
    one.page.refresh()
    return one
  }
  const saidOf = (out: readonly string[], add: readonly string[] = []): ListDraft => ({
    ...NOTHING_SAID,
    said: [
      ...add.map((id) => ({ id, name: id, isThere: true })),
      ...out.map((id) => ({ id, name: id, isThere: false })),
    ],
  })
  /** Five times an error of the server: it is given up, and may have been written. */
  const giveUp = async ({ page }: Linked): Promise<void> => {
    for (let n = 0; n < 5; n += 1) {
      await page.writes.at(-1)?.answer(failure('internal_error'))
      await page.clock.pass(60_000)
    }
  }
  const openedAs = (one: Linked): string =>
    columnUse(one.cells().over(one.row())?.row ?? one.row(), TAGS)
  const LOST = failure('network_error')
  const REFUSED = failure('validation_failed', {
    recordRefusal: { fields: [{ path: 'tags', code: 'link_not_found' }] },
  })

  it('is no text of a box while it waits or was refused, though the links fit one by now', async () => {
    const one = await linked(21)
    one.change(['t07'])
    expect(openedAs(one)).toBe('in_record')
    one.change(['t08'])
    await one.page.writes[0]?.answer()
    expect(one.there()).toHaveLength(20)
    expect(openedAs(one)).toBe('in_record')
    expect(one.cells().textOf(one.row(), TAGS)).not.toMatch(/[+−]/u)
    expect(one.cells().linkedIn(one.row(), TAGS)).toHaveLength(19)
    await one.page.writes[1]?.answer(REFUSED)
    expect(one.page.state('r1', 'tags')).toBe('refused')
    expect(openedAs(one)).toBe('in_record')
    expect(one.cells().textOf(one.row(), TAGS)).not.toMatch(/[+−]/u)
    expect(one.cells().changeOf(one.row(), TAGS).removed).toEqual([{ id: 't08', name: 't08' }])
    one.cells().forget(one.row(), TAGS)
    expect(openedAs(one)).toBe('open')
  })

  it('what is put right on the way is sent, whatever becomes of the first answer', async () => {
    const answers: Readonly<Record<string, (one: Linked) => Promise<void>>> = {
      saved: async ({ page }) => page.writes[0]?.answer(),
      'saved, and somebody else was there since': async ({ page }) => {
        page.writes[0]?.reach()
        page.byOther('r1', { tags: [...without(25, 't03', 't07'), 't31', 't50'] })
        await page.writes[0]?.answer(LOST)
      },
      'lost, and sent again': async ({ page }) => {
        page.writes[0]?.reach()
        await page.writes[0]?.answer(LOST)
      },
      'never there, and sent again': async ({ page }) => page.writes[0]?.answer(LOST),
      refused: async ({ page }) => page.writes[0]?.answer(REFUSED),
      'given up, though it was written': async (one) => {
        one.page.writes[0]?.reach()
        await giveUp(one)
      },
      'lost with the page': async (one) => {
        one.page.writes[0]?.reach()
        one.page = await one.page.again()
      },
    }
    for (const [name, answer] of Object.entries(answers)) {
      const one = await linked(25)
      one.change(['t07'], ['t31'])
      one.change(['t31'], ['t07'])
      await answer(one)
      for (let n = 0; n < 4; n += 1) {
        await one.page.answerAll()
        await one.page.clock.pass(60_000)
        for (const { id, trouble } of one.page.store.seen().problems) {
          expect(trouble?.asks, name).toBe('cell')
          one.page.store.insist(id)
        }
      }
      const isOther = name.includes('somebody')
      expect(one.there(), name).toEqual(isOther ? [...without(25, 't03'), 't50'] : tags(25))
      expect(one.page.store.seen().unsaved, name).toBe(0)
    }
  })

  it('given up without an answer and taken back in the list, it is taken back also where it was written', async () => {
    for (const isWritten of [true, false]) {
      const one = await linked(25)
      one.change(['t07'], ['t31'])
      if (isWritten) one.page.writes[0]?.reach()
      await giveUp(one)
      expect(one.page.store.seen().problems).toHaveLength(1)
      one.change(['t31'], ['t07'])
      await one.page.answerAll()
      expect(one.there()).toEqual(tags(25))
      expect(one.page.store.seen()).toMatchObject({ unsaved: 0, problems: [] })
    }
  })

  it('a list that was still open when the page was loaded again takes nothing from the change before it', async () => {
    const one = await linked(25)
    one.change(['t07'], ['t31'])
    const start = edit()
    one.cells().open(start, one.row(), TAGS, { ...draft(''), isTouched: false })
    one.cells().drafted(start, { text: '− t08', isTouched: true, change: saidOf(['t08']) })
    one.page = await one.page.again()
    await one.page.writes[0]?.answer(REFUSED)
    expect(one.page.store.seen().problems).toHaveLength(2)
    const now = one.cells().changeOf(one.row(), TAGS)
    expect(now.removed.map(({ id }) => id)).toEqual(['t07', 't08'])
    expect(now.added).toEqual([{ id: 't31', name: 't31' }])
    one.change([])
    await one.page.answerAll()
    expect(one.there()).toEqual([...without(25, 't07', 't08'), 't31'])
    expect(one.page.store.seen()).toMatchObject({ unsaved: 0, problems: [] })
  })

  it('refused behind one that is refused too, both are one, and trying again loses nothing', async () => {
    const one = await linked(25)
    one.change(['t07', 't06'], ['t26'])
    one.page.added.set('tags', [{ id: 't26', name: 't26' }])
    const change = { ...saidOf(['t26', 't08'], ['t07']), typed: 'zz' }
    one.cells().commit(one.row(), TAGS, { text: '', change, isByKey: true })
    await one.page.names[0]?.answer()
    await one.page.writes[0]?.answer(REFUSED)
    const { problems } = one.page.store.seen()
    expect(problems.map(({ cells }) => cells[0]?.text)).toEqual([
      '+ t07; + zz; − t08; − t26; − t06',
    ])
    for (const { id } of problems) one.page.store.retry(id)
    await one.page.answerAll()
    const said = [{ name: 'zz', isThere: false }]
    const without_ = { text: '', change: { said, typed: '' }, isByKey: true }
    one.cells().commit(one.row(), TAGS, without_)
    await one.page.answerAll()
    expect(one.there()).toEqual(without(25, 't06', 't08'))
  })

  it('one that was put back is there in the end, also where somebody else had taken it out unseen', async () => {
    const one = await linked(25)
    one.change(['t07'])
    const change = { ...saidOf(['t08'], ['t07']), typed: 'zz' }
    one.cells().commit(one.row(), TAGS, { text: '', change, isByKey: true })
    await one.page.writes[0]?.answer(REFUSED)
    await one.page.names[0]?.answer()
    // The card shows what it has read: it stands there still.
    const row = one.row()
    one.page.byOther('r1', { tags: without(25, 't07') })
    one.cells().commit(row, TAGS, {
      ...{ text: '', isByKey: true },
      change: { said: [{ name: 'zz', isThere: false }], typed: '' },
    })
    for (let n = 0; n < 3; n += 1) {
      await one.page.answerAll()
      for (const { id } of one.page.store.seen().problems) one.page.store.insist(id)
    }
    expect(one.there()).toEqual(without(25, 't08'))
  })

  it('all that was typed into a box is no change of a list after a new page, though more stood there than a box takes', async () => {
    const one = await linked(20)
    const type = (): void => {
      const text = without(20, 't07').join('; ')
      one.cells().commit(one.row(), TAGS, { text, isByKey: true })
    }
    type()
    one.page.byOther('r1', { tags: tags(21) })
    one.page.refresh()
    type()
    one.page = await one.page.again()
    expect(one.page.store.seen().cellAt('r1', NAMED.tags)?.isChange).toBeUndefined()
    await one.page.answerAll()
    expect(one.there()).toEqual(tags(21))
    const [asked] = one.page.store.seen().problems
    expect([asked?.trouble?.asks, asked?.cells[0]?.isChange]).toEqual(['cell', undefined])
  })

  it('goes on from what was undone, or done again, while it waited', async () => {
    const one = await linked(25)
    one.change(['t07'], ['t31'])
    await one.page.writes[0]?.answer()
    one.page.store.undo(NAMED_VIEW)
    one.change(['t08'])
    await one.page.answerAll()
    expect(one.there()).toEqual(without(25, 't08'))
    const other = await linked(25)
    other.change(['t07'])
    await other.page.writes[0]?.answer()
    other.change([], ['t07'])
    other.page.store.undo(NAMED_VIEW)
    other.page.store.redo(NAMED_VIEW)
    await other.page.answerAll()
    expect(other.there()).toEqual(tags(25))
  })

  it('stays one when the page is loaded again, and one that was kept before it was told is known by its links', async () => {
    for (const isOld of [false, true]) {
      const one = await linked(21)
      one.change(['t07'])
      await one.page.writes[0]?.answer(REFUSED)
      one.page.byOther('r1', { tags: tags(20) })
      const { page } = one
      page.store.flush()
      if (isOld)
        for (let n = 0; n < page.storage.length; n += 1) {
          const key = page.storage.key(n) ?? ''
          const text = page.storage.getItem(key) ?? ''
          page.storage.setItem(key, text.replaceAll(/,"isChange":(?:true|false)/gu, ''))
        }
      page.locks.releaseAll()
      one.page = await namedRig({}, page)
      expect(one.page.state('r1', 'tags')).toBe('refused')
      expect(openedAs(one)).toBe('in_record')
      expect(one.cells().changeOf(one.row(), TAGS).removed).toEqual([{ id: 't07', name: 't07' }])
    }
  })

  it('all that was typed into a box is asked about when there is one more by then, also after a new page', async () => {
    for (const isNew of [false, true]) {
      const one = await linked(20)
      const text = without(20, 't07').join('; ')
      one.cells().commit(one.row(), TAGS, { text, isByKey: true })
      one.page.byOther('r1', { tags: tags(21) })
      if (isNew) one.page = await one.page.again()
      await one.page.answerAll()
      await one.page.clock.pass(60_000)
      await one.page.answerAll()
      expect(one.there()).toEqual(tags(21))
      const [asked] = one.page.store.seen().problems
      expect(asked?.trouble?.asks).toBe('cell')
      expect(asked?.cells[0]?.isChange).toBeUndefined()
    }
  })

  it('typed once more over a newer row it is asked about too, though a new page has read no row', async () => {
    const one = await linked(20)
    const type = (...more: readonly string[]): void => {
      one
        .cells()
        .commit(one.row(), TAGS, { text: [...tags(20), ...more].join('; '), isByKey: true })
    }
    type('t23')
    one.page.byOther('r1', { tags: without(20, 't17') })
    one.page.refresh()
    type('t23', 't24')
    one.page = await one.page.again()
    one.page.added.set(
      'tags',
      ['t23', 't24'].map((id) => ({ id, name: id })),
    )
    await one.page.answerAll()
    expect(one.there()).toEqual(without(20, 't17'))
    expect(one.page.store.seen().problems[0]?.trouble?.asks).toBe('cell')
  })
})
