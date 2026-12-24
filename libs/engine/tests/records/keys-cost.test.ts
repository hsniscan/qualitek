// What it costs to find out who goes (rekey.ts, rules.ts): one thread serves every customer, and in one request a
// thousand records may go one after the other. Not measured by a clock: what is read of the records is counted.
import { setImmediate } from 'node:timers/promises'
import { afterEach, expect, it, vi } from 'vitest'
import { withKeys } from '../../src/records/write/rekey.ts'
import { fromScratch } from './keys-from-scratch.ts'
import { standing, worldOf } from './keys-world.ts'
import type { Name, Said, Stood, World } from './keys-world.ts'
import { id } from './made-up.ts'

afterEach(() => {
  vi.restoreAllMocks()
})

const stood = (
  n: number,
  type: Name,
  [key, data, links]: readonly [string, object, object],
): Stood => ({ id: id(n), type, key, data, links, inBin: false }) as Stood

/**
 * Each new record wants the number of a record before it, which would have another one, but is linked to that new one:
 * the first number is taken, and so one after the other goes. On each hang `hanging` more.
 */
function oneByOne(pairs: number, hanging: number): World {
  const old = (i: number): number => 10 + i
  const fresh = (i: number): string => id(10 + pairs + i)
  const all = [stood(1, 'asset', ['T', { no: 'T' }, {}])]
  const said: Said[] = []
  for (let i = 0; i < pairs; i += 1) {
    const no = `z${String(i)}`
    all.push(stood(old(i), 'asset', [no, { no }, {}]))
    for (let k = 0; k < hanging; k += 1) {
      const name = `n${String(k)}`
      const node = 10 + 2 * pairs + i * hanging + k
      all.push(stood(node, 'node', [`${no}|${name}`, { name }, { asset: id(old(i)) }]))
    }
    const wanted = i === 0 ? 'T' : `z${String(i - 1)}`
    said.push(
      { op: 'create', id: fresh(i), type: 'asset', data: { no: wanted } },
      {
        ...{ op: 'update', id: id(old(i)), type: 'asset' },
        ...{ data: { no: `y${String(i)}` }, links: { buddy: fresh(i) } },
      },
    )
  }
  return worldOf(new Map(all.map((r) => [r.id, r])), said)
}

/** Each gets the number of the next; the last one is taken. */
function column(count: number, hanging: number): World {
  const all = [stood(1, 'asset', ['T', { no: 'T' }, {}])]
  const said: Said[] = []
  for (let i = 0; i < count; i += 1) {
    const no = `z${String(i)}`
    all.push(stood(10 + i, 'asset', [no, { no }, {}]))
    for (let k = 0; k < hanging; k += 1) {
      const name = `n${String(k)}`
      const node = 10 + count + i * hanging + k
      all.push(stood(node, 'node', [`${no}|${name}`, { name }, { asset: id(10 + i) }]))
    }
    const next = i === count - 1 ? 'T' : `z${String(i + 1)}`
    said.push({ op: 'update', id: id(10 + i), type: 'asset', data: { no: next } })
  }
  return worldOf(new Map(all.map((r) => [r.id, r])), said)
}

/** The world with every look at one of its records counted. */
function counted({ rows, asked }: World): { readonly world: World; readonly reads: () => number } {
  let reads = 0
  const watched = <T extends object>(one: T): T =>
    new Proxy(one, {
      get: (target, name, receiver): unknown => {
        reads += 1
        return Reflect.get(target, name, receiver)
      },
    })
  const chain = asked.chain.map(watched)
  return {
    world: { rows: rows.map(watched), asked: { ...asked, chain }, looked: { keys: [], times: 0 } },
    reads: () => reads,
  }
}

type Work = (world: World) => Promise<{ readonly refused: readonly unknown[] }>
async function readsOf(work: Work, one: World): Promise<number> {
  const { world, reads } = counted(one)
  const { refused } = await work(world)
  expect(refused.length).toBe(world.rows.length)
  return reads()
}
const own: Work = ({ rows, asked }) => withKeys(rows, asked)
const scratch: Work = ({ rows, asked }) => fromScratch(rows, asked, true)

it.each([
  ['new ones that take a number and the ones that give it', oneByOne],
  ['a column of numbers', column],
])('twice as many that go one after the other cost twice as much: %s', async (_name, make) => {
  const [some, twice] = [await readsOf(own, make(250, 19)), await readsOf(own, make(500, 19))]
  expect(twice / some).toBeLessThan(2.2)
  // a few looks at each record of the request and at each that hangs on one: all of them were read in every round
  expect(twice).toBeLessThan(40 * 500 * 20)
  // that this is no matter of course: worked out from the beginning it is four times as much
  const [few, more] = [await readsOf(scratch, make(20, 2)), await readsOf(scratch, make(40, 2))]
  expect(more / few).toBeGreaterThan(3)
})

it('and whatever takes long lets the others go first now and then', async () => {
  // a number that is taken: each new record gets the one the last was refused for
  const taken = standing(new Map(), {
    ...{ id: id(1), type: 'tick', data: { tick_no: 'T5' }, links: {}, inBin: false },
  })
  if (taken === null) throw new Error('no record')
  const said = Array.from({ length: 50 }, (_v, i): Said => ({
    ...{ op: 'create', id: id(10 + i), type: 'tick' },
  }))
  const { rows, asked } = worldOf(new Map([[taken.id, taken]]), said)
  // each look at the clock is 10 ms later than the last one
  let now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => (now += 10))
  let [turns, isOver] = [0, false]
  const others = async (): Promise<void> => {
    while (!isOver) {
      await setImmediate()
      turns += 1
    }
  }
  const waiting = others()
  const { refused } = await withKeys(rows, asked)
  isOver = true
  await waiting
  expect(refused).toHaveLength(50)
  expect(turns).toBeGreaterThan(10)
})
