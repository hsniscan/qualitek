// Which key every record of a write gets and who has to go for it (rekey.ts, rules.ts): thousands of small made-up
// writes, against the same worked out from the beginning each time somebody goes (keys-from-scratch.ts).
import { expect, it } from 'vitest'
import { withKeys } from '../../src/records/write/rekey.ts'
import type { Keyed } from '../../src/records/write/rekey.ts'
import { fromScratch } from './keys-from-scratch.ts'
import { randomWorld } from './keys-world.ts'
import { randomFrom } from './random.ts'

const WORLDS = 4_000

const byId = <T extends { readonly id: string }>(all: readonly T[]): readonly T[] =>
  all.toSorted((a, b) => (a.id < b.id ? -1 : 1))

/** Everything the writer goes on with; who was refused first is not said to anybody. */
const told = ({ rows, refused, created, counters, rekeyed, restored, parked }: Keyed): object => ({
  rows: rows.map(({ id }) => id),
  refused: byId(refused).map(({ id, code, fields, takenBy }) => ({ id, code, fields, takenBy })),
  created: created.map(({ id, key, numbers }) => ({ id, key, numbers })),
  ...{ counters, rekeyed, restored, parked },
})

it('is what comes out when everything is worked out again each time', async () => {
  const met = { several: 0, asBefore: 0, hasty: 0, spared: 0, mixed: 0 }
  for (let seed = 1; seed <= WORLDS; seed += 1) {
    const world = randomWorld(randomFrom(seed), seed % 2 === 0 ? 8 : 25)
    const own = await withKeys(world.rows, world.asked)
    expect(new Set(world.looked.keys).size, `a key twice, world ${String(seed)}`).toBe(
      world.looked.keys.length,
    )
    const careful = await fromScratch(world.rows, world.asked, true)
    expect(told(own), `world ${String(seed)}`).toEqual(told(careful))
    // where nobody gave way to one of the same write, it is what it always was
    const before = await fromScratch(world.rows, world.asked, false)
    if (before.hasty === 0)
      expect(told(own), `world ${String(seed)}, as before`).toEqual(told(before))
    if (before.hasty === 0 && before.refused.length > 0) met.asBefore += 1
    if (before.hasty > 0) met.hasty += 1
    if (own.refused.length < before.refused.length) met.spared += 1
    if (careful.rounds > 3) met.several += 1
    for (const [field, counter] of [
      ['slip_no', 'slip.slip_no'],
      ['tick_no', 'tick.tick_no'],
    ] as const) {
      const all = own.created.flatMap((row) => {
        const text = row.numbers[field] ?? row.write.data[field]
        return typeof text === 'string'
          ? [{ text, isBrought: row.numbers[field] === undefined }]
          : []
      })
      // the next number of the program is behind every one that is written, and behind where it was
      const next = own.counters.get(counter) ?? world.asked.counters.get(counter) ?? 0
      const counted = all.flatMap(({ text }) => /^[a-z]0*(\d+)$/iu.exec(text)?.[1] ?? [])
      expect(next, `world ${String(seed)}`).toBeGreaterThan(Math.max(4, ...counted.map(Number)))
      const given = all.flatMap(({ text, isBrought }) => (isBrought ? [] : [text]))
      expect(new Set(given).size, `world ${String(seed)}`).toBe(given.length)
      if (given.length > 0 && given.length < all.length) met.mixed += 1
    }
  }
  // the worlds had something of each to find
  for (const [what, count] of Object.entries(met)) expect(count, what).toBeGreaterThan(5)
})
