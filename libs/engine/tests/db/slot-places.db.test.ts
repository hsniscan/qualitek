// The places of a link in the records (decision 0031, 6b-5): the number of a link never becomes another one, whatever is
// written, deleted, brought back and undone, so what was once written into a place is known for good; and how many records
// fill each. What is counted by hand here is what the test itself wrote, never what the SQL finds.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { placeCounts, placesWritten } from '../../src/index.ts'
import { randomFrom } from '../records/random.ts'
import {
  changed,
  erased,
  openWriteDatabase,
  opening,
  refusalsOf,
  restored,
  row,
  undoing,
  writtenOf,
} from './write-world.ts'
import type { WriteDatabase, WriteProject, Writer } from './write-world.ts'
import type { RequestRow } from '../../src/records/write/index.ts'

const PLACES = { type: 'thing', field: 'places' }
const ALL = [0, 1, 2, 3]
const ROUNDS = 12
const STEPS = 25

let db: WriteDatabase
let at: WriteProject
let boss: Writer
beforeAll(async () => {
  db = await openWriteDatabase()
})
afterAll(() => db.close())
beforeEach(async () => {
  at = await db.project()
  boss = await db.person(at, ['opener'])
})

const write = async (...rows: readonly RequestRow[]): Promise<string> => {
  const wrote = await db.write(at, boss, opening(rows))
  expect(refusalsOf(wrote)).toEqual([])
  return writtenOf(wrote).operationId ?? ''
}
const asked = <T>(
  ask: (tx: Parameters<Parameters<typeof db.write>[2]>[0]) => Promise<T>,
): Promise<T> => db.write(at, boss, (tx) => ask(tx))
const counts = (): Promise<readonly number[]> =>
  asked((tx) => placeCounts(tx, at.projectId, PLACES, ALL.length))
const written = (places: readonly number[] = ALL): Promise<readonly number[]> =>
  asked((tx) => placesWritten(tx, at.projectId, PLACES, places))

interface Link {
  readonly id: string
  readonly place: number
  readonly to: string
  readonly from: string
}
/** Every link of the places there ever was. */
const links = async (): Promise<readonly Link[]> => {
  const { rows } = await db.owner.query<Link>(
    `select id, position as place, to_id as "to", from_id as "from" from record_link
      where project_id = $1 and field = $2`,
    [at.projectId, PLACES.field],
  )
  return rows
}

describe('what stands in the places of a link', () => {
  it('is counted by record, without those in the bin', async () => {
    const [a, b] = [
      row('person', { name: 'A', employer: at.us }),
      row('person', { name: 'B', employer: at.us }),
    ]
    const put = (...places: readonly (readonly [number, string])[]): object => ({
      places: { set: places.map(([slot, id]) => ({ slot, id })) },
    })
    const [one, two, three] = [
      row('thing', { mark: 'M1', ...put([0, a.id], [2, a.id]) }),
      row('thing', { mark: 'M2', ...put([0, b.id]) }),
      row('thing', { mark: 'M3', ...put([1, b.id], [2, b.id]) }),
    ]
    await write(a, b)
    await write(one, two, three)
    expect(await counts()).toEqual([2, 1, 2, 0])
    expect(await written()).toEqual([0, 1, 2])
    expect(await written([3])).toEqual([])
    expect(await written([])).toEqual([])
    // in the bin
    await write(erased('thing', three.id, 1))
    expect(await counts()).toEqual([2, 0, 1, 0])
    expect(await written()).toEqual([0, 1, 2])
    // emptied again
    await write(changed('thing', one.id, 1, { places: { set: [{ slot: 2, id: null }] } }))
    expect(await counts()).toEqual([2, 0, 0, 0])
    expect(await written([2, 3])).toEqual([2])
    // of other records, and of another field of these
    const other = { ...PLACES, field: 'friends' }
    expect(await asked((tx) => placesWritten(tx, at.projectId, other, ALL))).toEqual([])
    const elsewhere = { ...PLACES, type: 'person' }
    expect(await asked((tx) => placesWritten(tx, at.projectId, elsewhere, ALL))).toEqual([])
    expect(await asked((tx) => placeCounts(tx, at.projectId, elsewhere, 2))).toEqual([0, 0])
    // of another project
    const [mine, theirs] = [at, await db.project()]
    at = theirs
    boss = await db.person(theirs, ['opener'])
    expect(await asked((tx) => placesWritten(tx, mine.projectId, PLACES, ALL))).toEqual([])
    expect(await asked((tx) => placeCounts(tx, mine.projectId, PLACES, 1))).toEqual([0])
  })

  it('keeps its number through everything that is written and undone at random', async () => {
    const next = randomFrom(65)
    const pick = <T>(all: readonly T[]): T => all[Math.floor(next() * all.length)] as T
    const did = { set: 0, 'taken out': 0, deleted: 0, restored: 0, undone: 0 }
    for (let round = 0; round < ROUNDS; round += 1) {
      at = await db.project()
      boss = await db.person(at, ['opener'])
      const people = ['A', 'B', 'C'].map((name) => row('person', { name, employer: at.us }))
      const things = ['M1', 'M2'].map((mark) => row('thing', { mark }))
      await write(...people)
      await write(...things)
      const operations: string[] = []
      const known = new Map<string, Link>()
      const wroteInto = new Set<number>()
      for (let step = 0; step < STEPS; step += 1) {
        const { id } = pick(things)
        const { rows } = await db.owner.query<{ version: number; gone: boolean }>(
          'select version, deleted_at is not null as gone from record where id = $1',
          [id],
        )
        const { version = 0, gone = false } = rows[0] ?? {}
        const chance = next()
        if (chance < 0.35 && operations.length > 0) {
          const undid = await db.write(at, boss, undoing(pick(operations)))
          if (undid.outcome === 'reverted' && undid.operationId !== null) {
            did.undone += 1
            operations.push(undid.operationId)
          }
        } else if (gone) {
          operations.push(await write(restored('thing', id)))
          did.restored += 1
        } else if (chance < 0.45) {
          operations.push(await write(erased('thing', id, version)))
          did.deleted += 1
        } else {
          const slots = ALL.filter(() => next() < 0.5)
          const set = slots.map((slot) => ({ slot, id: next() < 0.3 ? null : pick(people).id }))
          if (set.length === 0) continue
          for (const one of set) {
            if (one.id !== null) wroteInto.add(one.slot)
            did[one.id === null ? 'taken out' : 'set'] += 1
          }
          const operation = await write(changed('thing', id, version, { places: { set } }))
          if (operation !== '') operations.push(operation)
        }
        for (const link of await links()) {
          const before = known.get(link.id)
          if (before === undefined) known.set(link.id, link)
          else expect(link, `round ${String(round)}, step ${String(step)}`).toEqual(before)
        }
      }
      // whatever became of it, each place something was written into is known, and no other
      expect(await written(), `round ${String(round)}`).toEqual([...wroteInto].toSorted())
    }
    for (const [what, times] of Object.entries(did)) expect(times, what).toBeGreaterThan(10)
  }, 240_000)
})
