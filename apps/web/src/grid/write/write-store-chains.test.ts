import { describe, expect, it } from 'vitest'
import {
  codeOf,
  held,
  noticeOf,
  redo,
  saved,
  seenIn,
  stored,
  undo,
  type Held,
} from './test-held.ts'
import { answer, bringBack, erase, goes, isDeleted, seesDeleted } from './test-window.ts'
import { failure, OTHER_VIEW, SPOTS, VIEW } from './test-writes.ts'
import { cardViewId } from './view-id.ts'
import type { WriteView } from './write-state.ts'
import { isDeleting } from './undo-notice.ts'

// The same record is opened, deleted and brought back, one after the other, by this person and by others, and all of it
// is undone and done again (decision 0023, NK-3 §2). The server undoes only what was done with the record last, so an
// undoing hands its operation on to the step that is next in line (`inTurn`). Whatever the order: a record goes into the
// bin only after a question, nobody who says "delete" brings one back by it, and the page says what is so.

const mayDelete = async (): Promise<Held> => {
  const one = await held({ day: 'D0' })
  one.server.rights.canDelete = true
  return one
}

describe('a press that nobody was asked of never deletes', () => {
  it('deleted twice, and somebody else has brought it back between', async () => {
    const one = await mayDelete()
    await erase(one, 'r1')
    one.server.backByOther('r1')
    one.refresh()
    await erase(one, 'r1')
    await goes(one, undo)
    expect([isDeleted(one), noticeOf(one)?.stayed]).toEqual([false, null])
    // The first deletion was undone by them: there is nothing left of it to be undone.
    expect(await goes(one, undo)).toBe(false)
    expect([isDeleted(one), seesDeleted(one), codeOf(one)]).toEqual([false, [], 'changed'])
  })

  it('deleted, brought back by a window that nobody knows the end of, and deleted again', async () => {
    const one = await mayDelete()
    await erase(one, 'r1')
    await bringBack(one, 'r1', { isUnsure: true })
    one.refresh()
    await erase(one, 'r1')
    await goes(one, undo)
    await goes(one, undo)
    expect(codeOf(one)).toBe('return_unsure')
    expect(await goes(one, undo)).toBe(false)
    expect([isDeleted(one), codeOf(one)]).toEqual([false, 'changed'])
  })

  it('done again: deleted twice there as well, and it is asked of each', async () => {
    const one = await mayDelete()
    await erase(one, 'r1')
    one.server.backByOther('r1')
    one.refresh()
    await goes(one, undo)
    expect([codeOf(one), isDeleted(one)]).toEqual(['changed', false])
    await erase(one, 'r1')
    await goes(one, undo)
    expect([await goes(one, redo), isDeleted(one)]).toEqual([true, true])
  })
})

it('whoever says "delete" never brings it back: brought back twice, deleted by somebody else between', async () => {
  const one = await mayDelete()
  for (let i = 0; i < 2; i += 1) {
    one.server.remove('r1')
    one.store.foundDeleted('r1')
    await bringBack(one, 'r1')
  }
  expect([await goes(one, undo), isDeleted(one)]).toEqual([true, true])
  expect([await goes(one, undo), isDeleted(one)]).toEqual([true, true])
  expect(noticeOf(one)).toMatchObject({ stayed: { code: 'record_deleted' } })
})

it('brought back, and somebody else has deleted it since: it is drawn so, and not said to be there', async () => {
  const one = await mayDelete()
  one.server.remove('r1')
  await bringBack(one, 'r1')
  one.server.remove('r1')
  await goes(one, undo)
  expect([codeOf(one), seesDeleted(one)]).toEqual(['record_deleted', ['r1']])
})

describe('the step that is next in line', () => {
  it('is the last one before it, and not the first: opened, deleted, brought back, deleted', async () => {
    const one = await mayDelete()
    one.store.create({ view: VIEW, record: 'new' }, [{ spot: SPOTS.no, text: 'W1', value: 'W1' }])
    await one.last().answer()
    await erase(one, 'new')
    await bringBack(one, 'new')
    await erase(one, 'new')
    for (let round = 0; round < 2; round += 1) {
      const seen: boolean[] = []
      for (const press of [undo, undo, undo, undo, redo, redo, redo, redo]) {
        await goes(one, press)
        expect(noticeOf(one)?.stayed, `round ${String(round)}`).toBeNull()
        seen.push(isDeleted(one, 'new'))
      }
      expect(seen).toEqual([false, true, false, true, false, true, false, true])
    }
  })

  it('may be of another table', async () => {
    const one = await mayDelete()
    one.store.saw(OTHER_VIEW, one.server.rows(OTHER_VIEW), one.store.turn())
    await erase(one, 'r1', { view: OTHER_VIEW })
    await bringBack(one, 'r1')
    await goes(one, undo)
    expect(isDeleted(one)).toBe(true)
    one.store.undo(OTHER_VIEW)
    await one.lastUndo().answer()
    expect([isDeleted(one), seenIn(one, OTHER_VIEW).notice?.stayed]).toEqual([false, null])
  })

  it('goes on being so when the rights change meanwhile', async () => {
    const one = await mayDelete()
    one.store.create({ view: VIEW, record: 'new' }, [{ spot: SPOTS.no, text: 'W1', value: 'W1' }])
    await one.last().answer()
    await erase(one, 'new')
    // The opening goes by the operation of an undoing from here on.
    for (const press of [undo, undo, redo, redo]) await goes(one, press)
    one.store.forgetRead()
    one.refresh()
    for (const press of [undo, undo]) {
      await goes(one, press)
      expect(noticeOf(one)?.stayed).toBeNull()
    }
    expect(isDeleted(one, 'new')).toBe(true)
  })

  it('also of a record that came back without one of its links', async () => {
    const one = await mayDelete()
    await erase(one, 'r1')
    await bringBack(one, 'r1')
    await erase(one, 'r1')
    undo(one)
    const told = await one.lastUndo().reach()
    if (!told.ok) throw new Error('refused')
    const skip = { type: 'thing', id: 'r1', key: null, code: 'target_deleted', whole: false }
    const skipped = [{ ...skip, fields: [{ path: 'day' }] }]
    await one.lastUndo().answer({ ok: true, data: { ...told.data, skipped } })
    expect([codeOf(one), isDeleted(one)]).toEqual(['target_deleted', false])
    expect([await goes(one, undo), isDeleted(one), noticeOf(one)?.stayed]).toEqual([
      ...[true, true, null],
    ])
  })
})

describe('the answer shows the opposite of what the press was for', () => {
  /** The first answer is lost, and `meanwhile` happens before it is asked for again. */
  async function late(one: Held, meanwhile: () => void): Promise<void> {
    await one.lastUndo().reach()
    await one.lastUndo().answer(failure('network_error'))
    meanwhile()
    await one.clock.pass(2000)
    await one.lastUndo().answer()
  }

  it('brought back, and somebody else has deleted it again: nobody says that it is back', async () => {
    const one = await mayDelete()
    await erase(one, 'r1')
    undo(one)
    await late(one, () => {
      one.server.remove('r1')
    })
    expect(noticeOf(one)).toMatchObject({
      ...{ opening: { isDone: false }, stayed: { code: 'undo_unknown' } },
    })
    // Whoever types there then finds out; and once a list has the record again it can be typed into.
    expect([...one.store.seen().closed]).toEqual(['r1'])
    one.server.backByOther('r1')
    one.refresh()
    expect([...one.store.seen().closed]).toEqual([])
    await saved(one, 'r1', 'day', 'D1')
    expect(stored(one.server, 'r1', 'day')).toBe('D1')
  })

  it('deleted, and somebody else has brought it back: nobody says that it is deleted', async () => {
    const one = await mayDelete()
    await erase(one, 'r1')
    await goes(one, undo)
    redo(one)
    answer(one)
    await late(one, () => {
      one.server.backByOther('r1')
    })
    expect([codeOf(one), seesDeleted(one)]).toEqual(['undo_unknown', []])
    // It was undone all the same: the next press is for the other way.
    expect(seenIn(one)).toMatchObject({ canUndo: true, canRedo: false })
  })
})

it('a list from before it was closed to them does not open it again', async () => {
  const one = await mayDelete()
  const rows = one.server.rows()
  const asked = one.store.turn()
  await erase(one, 'r1')
  one.server.records.delete('r1')
  const from = { view: VIEW, record: 'r1', operation: 'op', row: null }
  one.store.restored(from, one.store.turn())
  one.store.saw(VIEW, rows, asked)
  expect([...one.store.seen().closed]).toEqual(['r1'])
})

it('closed by what they wrote, it is open again once a list has it, whatever else is forgotten', async () => {
  const one = await mayDelete()
  one.write('r1', 'day', 'D1')
  const told = await one.last().reach()
  if (!told.ok) throw new Error('refused')
  await one.last().answer({ ok: true, data: { ...told.data, record: null } })
  expect([...one.store.seen().closed]).toEqual(['r1'])
  undo(one)
  await one.lastUndo().answer(failure('forbidden'))
  one.store.forgetRead()
  one.refresh()
  expect([...one.store.seen().closed]).toEqual([])
})

// --- whatever the order

const OWN = [
  'delete',
  'back',
  'undo',
  'redo',
  'undo',
  'redo',
  'write',
  'undo lost',
  'redo lost',
] as const
const OTHERS = [...OWN, 'their delete', 'their back', 'their back', 'their write'] as const
const UNSURE = [...OTHERS, 'delete unsure', 'back unsure', 'back unsure'] as const
type Doing = (typeof UNSURE)[number]

function randomOf(seed: number): (n: number) => number {
  let state = (seed * 2654435761) | 0
  return (n) => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n)
  }
}

const CARD: WriteView = { ...VIEW, id: cardViewId(VIEW.id, VIEW.type) }

/** One record through nine of them. Every other one was opened by this person. */
async function chain(seed: number, doings: readonly Doing[]): Promise<void> {
  const below = randomOf(seed)
  const one = await mayDelete()
  const { store, server } = one
  const id = seed % 2 === 0 ? 'new' : 'r1'
  if (id === 'new') {
    store.create({ view: VIEW, record: id }, [{ spot: SPOTS.no, text: 'W1', value: 'W1' }])
    await one.last().answer()
  }
  one.refresh()
  const isOwn = doings === OWN
  /** By hand: what the record was before each step, whether it was there and what stood in it. */
  const now = (): string =>
    `${String(isDeleted(one, id))} ${String(stored(server, id, 'day') ?? null)}`
  let done: readonly string[] = id === 'new' ? ['true null'] : []
  let undone: readonly string[] = []
  const did = (before: string): void => {
    ;[done, undone] = [[...done, before], []]
  }

  async function press(way: 'undo' | 'redo', isLost: boolean): Promise<void> {
    const [moves, undos, before] = [server.moves.length, one.undos.length, now()]
    ;(way === 'undo' ? undo : redo)(one)
    const isAsked = seenIn(one).question !== null
    expect(server.moves, 'before anybody was asked').toHaveLength(moves)
    if (isAsked) answer(one)
    if (one.undos.length > undos) {
      if (isLost) {
        await one.lastUndo().reach()
        await one.lastUndo().answer(failure('network_error'))
        await one.clock.pass(3000)
      }
      await one.lastUndo().answer()
    }
    const notice = noticeOf(one)
    const moved = server.moves.slice(moves)
    if (moved.length > 0)
      expect(moved, 'only what was asked').toEqual([`${id} ${isAsked ? 'deleted' : 'there'}`])
    if (moved.length > 0) expect(seesDeleted(one).includes(id), 'drawn').toBe(isDeleted(one, id))
    if (notice?.opening?.isDone === true)
      expect(isDeleting(notice), 'what is said').toBe(isDeleted(one, id))
    if (!isOwn) return
    const pile = way === 'undo' ? done : undone
    const expected = pile.at(-1)
    if (expected === undefined) {
      expect(notice?.stayed?.code).toBe('none')
      return
    }
    expect([notice?.stayed ?? null, stood(now())]).toEqual([null, stood(expected)])
    if (way === 'undo') [done, undone] = [done.slice(0, -1), [...undone, before]]
    else [done, undone] = [[...done, before], undone.slice(0, -1)]
  }
  /** What stands in one that is deleted does not matter. */
  const stood = (text: string): string => (text.startsWith('true') ? 'deleted' : text)

  for (let i = 0; i < 9; i += 1) {
    const doing = doings[below(doings.length)] ?? 'undo'
    const [isGone, before] = [isDeleted(one, id), now()]
    const isShown = !isGone && !store.seen().deleted.has(id) && !store.seen().closed.has(id)
    const isUnsure = doing.endsWith('unsure') ? { isUnsure: true as const } : {}
    if (doing.startsWith('undo') || doing.startsWith('redo'))
      await press(doing.startsWith('undo') ? 'undo' : 'redo', doing.endsWith('lost'))
    else if (doing.startsWith('delete') && isShown) {
      await erase(one, id, isUnsure)
      did(before)
    } else if (doing.startsWith('back') && isGone) {
      await bringBack(one, id, isUnsure)
      did(before)
    } else if (doing === 'write' && isShown) {
      // In the card before the table as often as in it: the order of the two is one (decision 0032).
      one.write(id, 'day', `v${String(i)}`, (seed + i) % 2 === 0 ? VIEW : CARD)
      await one.last().answer()
      did(before)
    } else if (doing === 'their delete' && !isGone) {
      server.remove(id)
      if (below(2) === 0) store.foundDeleted(id)
    } else if (doing === 'their back' && isGone) server.backByOther(id)
    else if (doing === 'their write' && !isGone) server.byOther(id, { heat: `t${String(i)}` })
    if (!doing.startsWith('undo') && !doing.startsWith('redo')) one.refresh()
  }
}

/** More of them, from another number on: CHAIN_RUNS=20000 CHAIN_FROM=5000 */
const RUNS = Number(process.env['CHAIN_RUNS'] ?? 1500)
const FROM = Number(process.env['CHAIN_FROM'] ?? 1)

it.each([
  ['this person alone', OWN],
  ['others as well', OTHERS],
  ['others, and windows that nobody knows the end of', UNSURE],
] as const)(
  'nothing is deleted unasked and nothing is said that is not so: %s',
  async (_who, doings) => {
    for (let seed = FROM; seed < FROM + RUNS; seed += 1)
      try {
        await chain(seed, doings)
      } catch (error) {
        throw new Error(`seed ${String(seed)}`, { cause: error })
      }
  },
  600_000,
)
