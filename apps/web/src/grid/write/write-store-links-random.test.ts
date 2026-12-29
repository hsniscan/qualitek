import { describe, expect, it } from 'vitest'
import { columnUse } from '../cell-use.ts'
import type { CellContext } from '../cell-value.ts'
import type { GridColumn, GridRow } from '../types.ts'
import type { EditStart } from '../writing.ts'
import { createCellWrites, type CellWrites } from './cell-writes.ts'
import {
  changeText,
  linkedAt,
  NOTHING_SAID,
  turned,
  type LinkChange,
  type LinkWord,
  type ListDraft,
} from './link-change.ts'
import { NAMED, NAMED_VIEW, namedRig, rowOfThings, type NamedRig } from './test-names.ts'
import { failure } from './test-writes.ts'

// The list of a cell with about as many links as a box takes, changed again and again while the answers are late or
// lost, and somebody else changes the same list (decision 0032, "Parça T"). The list may stay open meanwhile: then what
// was typed before it may be refused, given up or asked about while the person goes on in it. Two things always hold:
// what the person has not touched is changed by nobody but the other one, and what they said of a link last is what
// stands there in the end, unless the other one has said something of it since.

const RECORD = 'r1'
/** A number nobody has. */
const WRONG = 'zz'
const ALL = Array.from({ length: 26 }, (_, n) => `t${String(n + 1).padStart(2, '0')}`)
const COLUMN: GridColumn = {
  ...{ path: 'tags', label: { en: 'Tags' }, name: { en: 'Tags' }, type: 'link' },
  write: { ...NAMED.tags, required: false },
}
const CONTEXT = {
  ...{ locale: 'en', lists: {}, t: (key: string) => key },
} as unknown as CellContext
const LOST = failure('network_error')
const FAULT = failure('internal_error')
const REFUSED = failure('validation_failed', {
  recordRefusal: { fields: [{ path: 'tags', code: 'link_not_found' }] },
})

const cellsOf = ({ store }: NamedRig): CellWrites =>
  createCellWrites({
    ...{ store, view: NAMED_VIEW, columns: [COLUMN], context: CONTEXT, today: () => '2026-01-01' },
    ask: () => Promise.resolve(null),
    parts: {} as Parameters<typeof createCellWrites>[0]['parts'],
  })
const rowOf = ({ records }: NamedRig): GridRow => {
  const row = rowOfThings(RECORD, records.get(RECORD) ?? { version: 0, fields: {} })
  return { ...row, key: RECORD, can: { delete: true, assign: true, writable: ['tags'] } }
}

/** The same numbers for the same seed. */
function dice(seed: number): (sides: number) => number {
  let state = seed + 1
  return (sides) => {
    state = Math.imul(state ^ (state >>> 15), 0x2c1b3c6d) + 0x9e3779b9
    const mixed = Math.imul(state ^ (state >>> 13), 0x297a2d39)
    return ((mixed ^ (mixed >>> 16)) >>> 0) % sides
  }
}
const pick = <T>(all: readonly T[], roll: (sides: number) => number): T | undefined =>
  all.length === 0 ? undefined : all[roll(all.length)]

/** The list that is open; `then`: what they had said before. */
interface Open {
  readonly edit: EditStart
  readonly draft: ListDraft
  readonly then: Map<string, boolean>
}
interface Play {
  readonly said: readonly string[]
  readonly lists: number
  readonly boxes: number
  readonly undone: number
  /** So often what was typed before was not saved while the list was open. */
  readonly fell: number
}
async function play(seed: number, withUndo: boolean): Promise<Play> {
  const roll = dice(seed)
  const start = ALL.slice(0, 19 + roll(4))
  let page = await namedRig({ tags: [] })
  page.added.set(
    'tags',
    ALL.map((id) => ({ id, name: id })),
  )
  page.byOther(RECORD, { tags: start })
  let writes = cellsOf(page)
  let row = rowOf(page)
  page.refresh()
  /** What the person has said of a link last; without those the other one has changed since. */
  const words = new Map<string, boolean>()
  const touched = new Set<string>()
  /** What the other one has changed last. */
  const others = new Set<string>()
  const said: string[] = []
  const reached = new Set<string>()
  let [lists, boxes, undone, fell, seen] = [0, 0, 0, 0, page.commits.length]
  let stands: readonly string[] = start
  const now = (): readonly string[] => page.records.get(RECORD)?.fields.tags ?? []

  /** Whatever the page has written since: only what the person has touched. */
  const look = (): void => {
    if (page.commits.length === seen && !withUndo) return
    seen = page.commits.length
    const [before, after] = [new Set(stands), new Set(now())]
    const changed = ALL.filter((id) => before.has(id) !== after.has(id))
    stands = now()
    for (const id of changed) others.delete(id)
    const wrong = changed.filter((id) => !touched.has(id))
    if (wrong.length > 0)
      throw new Error(`seed ${String(seed)}: ${wrong.join()} untouched\n${said.join('\n')}`)
  }
  /** `isTyped`: it is shown as what they have typed, and not by what was read. */
  const say = (id: string, isThere: boolean, isTyped = false): void => {
    touched.add(id)
    // Of one that the other one has linked or taken out too, and that they have not seen, only their own is taken back.
    const { values } = page.store.seen().rowOf(row, NAMED_VIEW.id)
    const isKnown = !isTyped && linkedAt(values, NAMED.tags).some((one) => one.id === id)
    const isOtherwise = now().includes(id) !== isThere
    if (others.has(id) && isOtherwise && isKnown === isThere) words.delete(id)
    else words.set(id, isThere)
  }

  const hand: { open: Open | null } = { open: null }
  const changeIn = (draft: ListDraft): LinkChange => writes.changeOf(row, COLUMN, draft)
  const inList = (): void => {
    if (hand.open === null) {
      lists += 1
      hand.open = { edit: {} as EditStart, draft: NOTHING_SAID, then: new Map(words) }
      writes.open(hand.open.edit, row, COLUMN, {
        ...{ text: '', isTouched: false, mode: 'fix', caret: null },
      })
    }
    const { edit, then } = hand.open
    let { draft } = hand.open
    for (let n = roll(3); n >= 0; n -= 1) {
      const stands = writes.linkedIn(row, COLUMN)
      const change = changeIn(draft)
      const isOut = (id: string): boolean => change.removed.some((one) => one.id === id)
      const kind = roll(5)
      if (kind < 2 || kind === 4) {
        const one = pick(
          [
            ...stands.map(({ id, name }) => ({ id, name: name ?? '', isThere: isOut(id) })),
            ...change.added.map(({ id = '', name }) => ({ id, name, isThere: false })),
          ].filter(({ name, isThere }) => {
            // The second time over mostly one of which something was said before.
            if (kind === 4) return words.has(name) || name === WRONG
            return !isThere
          }),
          roll,
        )
        if (one === undefined) continue
        const { id, name, isThere } = one
        const word: LinkWord = { ...(id === '' ? {} : { id }), name, isThere }
        const said_ = turned(draft.said, word, stands, changeIn)
        draft = { said: said_, typed: '' }
        const before = then.get(name)
        if (name === WRONG) continue
        if (said_.includes(word)) say(name, isThere, id === '')
        // As if nothing had been said of it in this list.
        else if (before === undefined) words.delete(name)
        else words.set(name, before)
      } else {
        // Mostly one that was taken out before: that is where it goes wrong.
        const names = new Set([...stands, ...change.added].map(({ name }) => name))
        const free = ALL.filter((id) => !names.has(id))
        const again = free.filter((id) => touched.has(id))
        const id = pick(again.length > 0 && roll(3) > 0 ? again : free, roll)
        if (id === undefined) continue
        draft = { said: [{ id, name: id, isThere: true }, ...draft.said], typed: '' }
        say(id, true)
      }
    }
    // Typed in full, and nothing is pressed: it says so once the list is left.
    if (roll(2) === 0) draft = { ...draft, typed: roll(5) === 0 ? WRONG : (pick(ALL, roll) ?? '') }
    hand.open = { edit, draft, then }
    const text = changeText(changeIn(draft))
    said.push(`list: ${text}`)
    writes.drafted(edit, { text, isTouched: true, change: draft })
    if (roll(3) > 0) leaveList()
  }
  /** Whatever is done elsewhere: what is in the open list is written first. */
  const leaveList = (): void => {
    if (hand.open === null) return
    const { draft, edit } = hand.open
    hand.open = null
    const { typed } = draft
    const [stands, change] = [writes.linkedIn(row, COLUMN), changeIn(draft)]
    const own = new Set(draft.said.map(({ name }) => name))
    // Of all that is in a box only what differs from what was read is a word, once a change of the list is made of it.
    const [box] = page.store.seen().typedInto(RECORD, NAMED.tags).slice(-1)
    const read = new Set(writes.linkedIn({ ...row, id: 'nobody' }, COLUMN).map(({ id }) => id))
    if (box !== undefined && box.isChange !== true)
      for (const [id, isThere] of words)
        if (read.has(id) === isThere && !own.has(id)) words.delete(id)
    // What differs from all that was in a box stands in the list now, for them to see.
    if (writes.problemAt(row, COLUMN)?.isChange !== true)
      for (const { name } of [...change.added, ...change.removed]) touched.add(name)
    // Of one that is there already nothing is said, nor of one that was taken out in this list.
    const isThere = [...stands, ...change.added].some(({ name }) => name === typed)
    if (typed !== '' && typed !== WRONG && (!isThere || (words.has(typed) && !own.has(typed))))
      say(typed, true)
    said.push(`left: ${changeText(change)}`)
    writes.commit(row, COLUMN, { text: changeText(change), change: draft, isByKey: true })
    writes.leave(edit)
  }
  const decide = (): void => {
    leaveList()
    for (const { id, trouble, cells } of page.store.seen().problems) {
      if (cells[0]?.text.includes(WRONG) === true && cells[0].isChange === true) {
        said.push('without the wrong one')
        const draft = { said: [{ name: WRONG, isThere: false }], typed: '' }
        writes.commit(row, COLUMN, { text: '', change: draft, isByKey: true })
      } else if (trouble?.asks === undefined) {
        said.push('retry')
        page.store.retry(id)
      } else if (cells[0]?.isChange === true) {
        said.push('mine')
        page.store.insist(id)
      } else {
        // With all of a box written what the other one has done goes too, and the person was told.
        said.push('theirs')
        page.store.drop(id)
        words.clear()
      }
    }
  }
  const inBox = (): void => {
    // The text of one that is not saved is what the person says of all of them: that is not looked at here.
    if (writes.problemAt(row, COLUMN) !== null) {
      decide()
      return
    }
    boxes += 1
    const text = writes.textOf(row, COLUMN)
    expect(text).not.toMatch(/[+−]/u)
    const names = text.split('; ').filter((name) => name !== '')
    const isOut = roll(2) === 0
    const id = pick(isOut ? names : ALL.filter((one) => !names.includes(one)), roll)
    if (id === undefined) return
    say(id, !isOut)
    const next = isOut ? names.filter((name) => name !== id) : [...names, id]
    said.push(`box: ${isOut ? '−' : '+'} ${id} of ${String(names.length)}`)
    writes.commit(row, COLUMN, { text: next.join('; '), isByKey: true })
  }
  const answerOne = async (): Promise<void> => {
    const calls = [...page.writes, ...page.names, ...page.undos]
    const call = pick(calls.slice(-3), roll)
    if (call === undefined) return
    const [kind, problems] = [roll(12), page.store.seen().problems.length]
    const asReached = (): void => {
      for (const one of page.writes) if (one === call) reached.add(one.asked.requestId)
    }
    // The page may have given it up by now, and sent it again: it is written all the same.
    if (kind < 7) {
      asReached()
      await call.answer()
    } else if (kind === 7) await call.answer(LOST)
    else if (kind === 8) await call.answer(FAULT)
    // One that was written already is answered as it was then, and never refused.
    else if (
      kind === 9 &&
      page.writes.some((one) => one === call && !reached.has(one.asked.requestId))
    )
      await call.answer(REFUSED)
    else {
      call.reach()
      asReached()
      look()
      await call.answer(kind === 10 ? LOST : FAULT)
    }
    if (hand.open !== null && page.store.seen().problems.length > problems) fell += 1
    said.push(`answer ${String(kind)}`)
    look()
  }

  for (let step = 0; step < 14; step += 1) {
    // Mostly while the list is open: that is what it is open for.
    const kind = hand.open !== null && roll(3) === 0 ? 8 : roll(20)
    if (kind < 8) {
      if (roll(3) === 0) leaveList()
      const over = writes.over(row)?.row ?? row
      if (hand.open === null && columnUse(over, COLUMN) === 'open' && roll(3) > 0) inBox()
      else inList()
      if (roll(2) === 0) await page.clock.pass(0)
    } else if (kind < 13) await answerOne()
    else if (kind < 15) {
      const id = pick(ALL, roll) ?? ''
      const isOut = now().includes(id)
      page.byOther(RECORD, {
        tags: isOut ? now().filter((one) => one !== id) : [...now(), id],
      })
      stands = now()
      words.delete(id)
      hand.open?.then.delete(id)
      others.add(id)
      said.push(`other: ${isOut ? '−' : '+'} ${id}`)
    } else if (kind === 15) {
      row = rowOf(page)
      page.refresh()
      said.push('read')
    } else if (kind === 16) decide()
    else if (kind === 17) await page.clock.pass(roll(2) === 0 ? 3000 : 60_000)
    else if (kind === 18 && !withUndo) {
      leaveList()
      page = await page.again()
      writes = cellsOf(page)
      row = rowOf(page)
      if (roll(2) === 0) page.refresh()
      said.push('loaded again')
    } else if (withUndo) {
      leaveList()
      undone += 1
      said.push(roll(3) > 0 ? 'undo' : 'redo')
      page.store[said.at(-1) === 'undo' ? 'undo' : 'redo'](NAMED_VIEW)
    }
    look()
  }

  for (let round = 0; round < 40; round += 1) {
    await page.answerAll()
    await page.clock.pass(60_000)
    look()
    decide()
  }
  await page.answerAll()
  look()
  const { problems, unsaved } = page.store.seen()
  const wrong = [...words].filter(([id, isThere]) => now().includes(id) !== isThere)
  if (problems.length + unsaved > 0 || (!withUndo && wrong.length > 0))
    throw new Error(
      `seed ${String(seed)}: ${JSON.stringify(wrong)}, ${JSON.stringify(problems)}\n${said.join('\n')}`,
    )
  return { said, lists, boxes, undone, fell }
}

/** More of them, from another number on: LINK_RUNS=20000 LINK_FROM=1000 */
const RUNS = Number(process.env['LINK_RUNS'] ?? 300)
const FROM = Number(process.env['LINK_FROM'] ?? 1)

describe('about as many links as a box takes, in any order', () => {
  it.each([false, true])(
    'nothing is changed that the person has not touched, and their last word stands (undoing: %s)',
    async (withUndo) => {
      let [lists, boxes, undone, fell] = [0, 0, 0, 0]
      for (let seed = FROM; seed < FROM + RUNS; seed += 1) {
        const one = await play(seed, withUndo)
        lists += one.lists
        boxes += one.boxes
        undone += one.undone
        fell += one.fell
      }
      expect(Math.min(lists, boxes)).toBeGreaterThan(RUNS / 2)
      expect(fell).toBeGreaterThan(RUNS / 20)
      if (withUndo) expect(undone).toBeGreaterThan(RUNS / 4)
    },
    60_000 + RUNS * 60,
  )
})
