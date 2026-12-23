/** Small random worlds; the same seed gives the same world. */
import { randomUUID } from 'node:crypto'
import { TYPES } from './definition.ts'
import type { TypeName } from './definition.ts'
import type { SmallWorld } from './by-hand.ts'
import { assignment, link, record } from './world.ts'

export type Random = () => number

/** mulberry32. */
export function random(seed: number): Random {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const LINKS: readonly (readonly [TypeName, string, TypeName])[] = [
  ['call', 'jobs', 'job'],
  ['sheet', 'jobs', 'job'],
  ['job', 'crew', 'person'],
  ['job', 'doc', 'doc'],
  ['card', 'person', 'person'],
  ['spot', 'person', 'person'],
  ['doc', 'proofs', 'proof'],
  ['job', 'draft', 'doc'],
  ['job', 'origin', 'job'],
]
const RECORDS_OF_A_TYPE = 7

/** The parties are made anew for each world: an id belongs to one project. */
export function randomWorld(next: Random): SmallWorld & { readonly us: string } {
  const [us, them, main] = [randomUUID(), randomUUID(), randomUUID()]
  const pick = <T>(all: readonly T[]): T => all[Math.floor(next() * all.length)] as T
  const party = (): string | null => pick([us, us, them, them, main, null])
  const records = TYPES.flatMap((type) =>
    Array.from({ length: RECORDS_OF_A_TYPE }, () =>
      record(type, {
        ...{ party: party(), second: party(), created: party() },
        deleted: next() < 0.15,
      }),
    ),
  )
  const links = LINKS.flatMap(([from, field, to]) =>
    records
      .filter((r) => r.type === from)
      .flatMap((r) =>
        Array.from({ length: Math.floor(next() * 4) }, (_v, position) => {
          // now and then a link points to a record of another type, as nothing in the tables forbids
          const targets = records.filter((t) => t.type === (next() < 0.04 ? pick(TYPES) : to))
          return link(r, field, pick(targets), { position, deleted: next() < 0.15 })
        }),
      ),
  )
  const parties = [
    { id: us, kind: 'subcontractor' },
    { id: them, kind: 'subcontractor' },
    { id: main, kind: 'main_contractor' },
  ]
  // work is given of every type, as nothing in the tables forbids; an ended one stands alone or beside a live one
  const assignments = records.flatMap((r) =>
    [us, them, main].flatMap((to) => [
      ...(next() < 0.25 ? [assignment(r, to)] : []),
      ...(next() < 0.15 ? [assignment(r, to, { deleted: true })] : []),
    ]),
  )
  return { parties, records, links, assignments, us }
}
