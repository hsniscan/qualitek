import { describe, expect, it } from 'vitest'
import { held, saved, seenIn, undo, redo, type Held } from './test-held.ts'
import { failure, SPOTS, VIEW } from './test-writes.ts'

// Whatever was pressed and whenever the answers come: in the end nothing waits, and what is typed next is saved.

/** Everything is answered, over and over, until nothing is asked any more. */
async function allAnswered(one: Held): Promise<void> {
  const answered = new Set<unknown>()
  for (let round = 0; round < 40; round += 1) {
    for (const call of [...one.undos, ...one.calls]) {
      if (answered.has(call)) continue
      answered.add(call)
      await call.answer()
    }
    one.store.wake()
    await one.clock.pass(15_000)
  }
}
async function isSavedAfterAll(one: Held): Promise<void> {
  await allAnswered(one)
  one.write('r2', 'day', 'LATER')
  await allAnswered(one)
  expect(one.server.records.get('r2')?.fields['day']).toBe('LATER')
  expect(one.store.seen().waiting).toBe(0)
}
const opened = (one: Held, id: string, no: string): void => {
  one.store.create({ view: VIEW, record: id }, [{ spot: SPOTS.no, text: no, value: no }])
}
const agreed = (one: Held): void => {
  const { question } = seenIn(one)
  if (question !== null) one.store.answer(question.id, true)
}

describe('the line after some presses', () => {
  it.each(['busy', 'slow'])('a cell, a cell of a new row, and that row (%s)', async (why) => {
    const one = await held({ day: 'D0' })
    await saved(one, 'r1', 'day', 'D1')
    undo(one)
    const first = one.lastUndo()
    if (why === 'busy') await first.answer(failure('service_busy', { retryAfterSeconds: 5 }))
    opened(one, 'new', 'W22')
    const create = one.last()
    // typed while the row is on its way
    one.write('new', 'heat', 'H1')
    undo(one)
    undo(one)
    expect(seenIn(one).question?.record).toBe('new')
    agreed(one)
    await create.answer()
    await one.last().answer()
    await isSavedAfterAll(one)
    expect(one.server.moves).toEqual(['new deleted'])
  })

  it('in any order, the answers too: nothing waits for good', async () => {
    for (let seed = 1; seed <= 400; seed += 1) {
      let state = seed * 7919 + 17
      const roll = (sides: number): number => {
        state = (state * 1_103_515_245 + 12_345) % 2_147_483_648
        return Math.floor((state / 2_147_483_648) * sides)
      }
      const one = await held({ day: 'D0' })
      const answered = new Set<unknown>()
      let serial = 0
      const rows = ['r1', 'r2']
      for (let step = 0; step < 16; step += 1) {
        serial += 1
        const what = roll(9)
        if (what === 0 && rows.length < 4) {
          rows.push(`n${String(serial)}`)
          opened(one, `n${String(serial)}`, `N${String(serial)}`)
        } else if (what < 4) {
          // The last one opened more often than the others.
          const row = roll(2) === 0 ? rows.at(-1) : rows[roll(rows.length)]
          if (!one.store.seen().deleted.has(row ?? ''))
            one.write(row ?? 'r1', roll(2) === 0 ? 'day' : 'heat', `v${String(serial)}`)
        } else if (what < 7) {
          undo(one)
          agreed(one)
        } else if (what === 7 && roll(3) === 0) redo(one)
        else {
          const open = [...one.undos, ...one.calls].filter((call) => !answered.has(call))
          const call = open[roll(open.length)]
          if (call === undefined) continue
          answered.add(call)
          await call.answer(
            ...(roll(5) === 0 ? [failure('service_busy', { retryAfterSeconds: 5 })] : []),
          )
        }
      }
      await allAnswered(one)
      one.write('r2', 'day', 'LATER')
      await allAnswered(one)
      expect(one.server.records.get('r2')?.fields['day'], `seed ${String(seed)}`).toBe('LATER')
    }
  })
})
