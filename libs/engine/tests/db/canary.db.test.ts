// The canary (decision 0014 §11): in random worlds every record carries its own mark in its id, key and values. Whatever
// a narrow person is given of any type is searched for the marks of the records they do not see, and for the fields
// closed on the ones they do. Every record has an operation of its own, whose id is searched for as well. Who sees what
// is worked out by hand (by-hand.ts); what they are given goes through the row filter and the projection together.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { listOperations } from '../../src/index.ts'
import type { Access } from '../../src/index.ts'
import { rulesOf } from './by-hand.ts'
import type { NarrowScope, SmallWorld } from './by-hand.ts'
import { access, TYPES } from './definition.ts'
import type { TypeName } from './definition.ts'
import { addOperations } from './operations.ts'
import { random, randomWorld } from './random-world.ts'
import { askList, readRecords } from './reader.ts'
import { openTestDatabase } from './world.ts'
import type { TestDatabase, TestRecord, World } from './world.ts'

let db: TestDatabase
beforeAll(async () => {
  db = await openTestDatabase()
})
afterAll(() => db.close())

const TEXT_FIELDS = ['title', 'note', 'cost', 'fee', 'scan', 'photo', 'place', 'site_note']
const LINK_PATHS: readonly (readonly [TypeName, string])[] = [
  ['job', 'doc'],
  ['job', 'crew'],
  ['job', 'doc.title'],
  ['sheet', 'jobs'],
  ['sheet', 'jobs.doc.title'],
  ['card', 'person'],
  ['call', 'jobs'],
]

/** The world with a value in every field that names the record: '<field>@<id>'. */
const marked = <W extends SmallWorld>(world: W): W => ({
  ...world,
  records: world.records.map((r) => ({
    ...r,
    data: Object.fromEntries(TEXT_FIELDS.map((name) => [name, `${name}@${r.id}`])),
  })),
  links: world.links.map((l) => ({ ...l, through: { remark: `link@${l.to}` } })),
})

/** More than are asked one by one: with so many newer ones the operations of the records are asked with a set. */
const NEWER = 200
/** The worlds made so far: an id belongs to one operation of the whole database. */
let worlds = 0
const operationOf = (n: number): string =>
  `0190d000-${String(worlds).padStart(4, '0')}-7000-8000-${String(n).padStart(12, '0')}`

/** One for each record; in every other world under newer ones that changed nothing. By record: its operation. */
async function operate(
  world: World,
  { records }: SmallWorld,
): Promise<ReadonlyMap<string, string>> {
  worlds += 1
  const own = records.map((r, i) => ({ id: operationOf(i), kind: 'edit', changes: [r] }))
  const newer = Array.from({ length: worlds % 2 === 0 ? NEWER : 0 }, (_v, i) => ({
    ...{ id: operationOf(records.length + i), kind: 'edit', changes: [] },
  }))
  await addOperations(db.owner, world, [...own, ...newer])
  return new Map(own.map(({ id, changes }) => [changes[0]?.id ?? '', id]))
}

async function everything(world: World, who: Access): Promise<string> {
  return db.inScope(world, async (tx) => {
    const all: unknown[] = [
      await listOperations(
        tx,
        { access: who, people: null, userId: world.userId },
        { limit: 100 },
        world,
      ),
    ]
    for (const type of TYPES) all.push(await readRecords(tx, world, who, type))
    return JSON.stringify(all)
  })
}

type Person = readonly [
  name: string,
  roles: readonly string[],
  scopes: readonly NarrowScope[],
  reads: readonly TypeName[],
]
const PEOPLE: readonly Person[] = [
  ['own scope', ['near'], ['own'], TYPES],
  ['assigned scope', ['far'], ['assigned'], TYPES],
  ['both', ['near', 'far'], ['own', 'assigned'], TYPES],
  ['own scope, two of the types', ['near_jobs'], ['own'], ['job', 'call']],
]

describe('nothing of a record that is not seen is in anything a person is given', () => {
  it.each(PEOPLE)('%s', async (_name, roles, scopes, reads) => {
    let [hidden, given, closed] = [0, 0, 0]
    for (let seed = 101; seed <= 112; seed += 1) {
      const small = marked(randomWorld(random(seed)))
      const world = await db.project(small.parties)
      await db.add(world, small.records, small.links, small.assignments)
      const operations = await operate(world, small)
      const rules = rulesOf(small, small.us)
      const openings = (r: TestRecord): { whole: boolean }[] =>
        scopes.flatMap((scope) =>
          rules[r.type as TypeName][scope](r).filter((way) => way !== false),
        )
      const sees = (r: TestRecord): boolean =>
        reads.includes(r.type as TypeName) && !r.deleted && openings(r).length > 0
      const who = access(roles, { partyId: small.us })
      const text = await everything(world, who)
      // who did it is in no answer as an id, not even of the person themselves: a name is put in its place later
      expect(text.includes(world.userId), `world ${String(seed)}`).toBe(false)
      for (const r of small.records) {
        const label = `world ${String(seed)}, ${r.type} ${r.id}`
        expect(text.includes(operations.get(r.id) ?? 'none'), label).toBe(sees(r))
        if (!sees(r)) {
          hidden += 1
          expect(text.includes(r.id), label).toBe(false)
          expect(text.includes(r.key), label).toBe(false)
          continue
        }
        given += 1
        expect(text.includes(r.id), label).toBe(true)
        const file = { card: 'scan', sheet: 'scan', person: 'photo' }[r.type]
        if (file === undefined || openings(r).some(({ whole }) => whole)) continue
        closed += 1
        expect(text.includes(`${file}@${r.id}`), label).toBe(false)
      }
      // nor is one found by asking for it
      const unseen = small.records.filter((r) => !sees(r))
      await db.inScope(world, async (tx) => {
        for (const path of LINK_PATHS)
          for (const r of unseen.slice(0, 5))
            for (const is of [r.key, `title@${r.id}`])
              expect((await askList(tx, world, who, path, { is })) ?? [], path.join('.')).toEqual(
                [],
              )
      })
    }
    expect(Math.min(hidden, given)).toBeGreaterThan(reads === TYPES ? 100 : 50)
    if (reads === TYPES) expect(closed).toBeGreaterThan(5)
  })
})
