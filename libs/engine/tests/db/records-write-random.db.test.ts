// Requests that open, change, delete and bring back records of random worlds, against what the decision says of them,
// worked out in memory (write-by-hand.ts): which are refused and why, what every record is afterwards, and which key each
// of those has that hang on a renamed one. After each world the rules that always hold (write-checks.ts).
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { random } from './random-world.ts'
import { asStored, someRequest, stored } from './random-requests.ts'
import { judge } from './write-by-hand.ts'
import type { HandRecord, HandWorld, HandWriter } from './write-by-hand.ts'
import { brokenRules } from './write-checks.ts'
import { openWriteDatabase, opening, row, writtenOf } from './write-world.ts'
import type { WriteDatabase } from './write-world.ts'

const REQUESTS = 80
/** The last three found something the others did not. */
const SEEDS = [
  ...Array.from({ length: 15 }, (_v, i) => (i + 1) * 7_919),
  ...[30, 40, 54].map((n) => n * 104_729),
]

let db: WriteDatabase
beforeAll(async () => {
  db = await openWriteDatabase()
})
afterAll(() => db.close())

const codeOf = ({ code, fields }: { code: string; fields: readonly { path: string }[] }): string =>
  code === 'key_taken' || fields.length === 0
    ? code
    : `${code} ${[...new Set(fields.map(({ path }) => path))].sort().join(',')}`

describe('what is written is what the decision says', () => {
  it.each(SEEDS)('world %i', async (seed) => {
    const next = random(seed)
    const at = await db.project()
    const boss = await db.person(at, ['opener'])
    const near = await db.person(at, ['near_opener'])
    const staff = [at.us, at.us, at.them, at.them].map((employer, i) =>
      row('person', { name: `N${String(i)}`, employer }),
    )
    writtenOf(await db.write(at, boss, opening(staff)))
    let world: HandWorld = {
      records: new Map(),
      people: new Map(staff.map(({ id }, i) => [id, i < 2 ? at.us : at.them])),
    }
    const met = new Map<string, number>()
    for (let n = 0; n < REQUESTS; n += 1) {
      const isBoss = next() < 0.7
      const who: HandWriter = { us: isBoss ? null : at.us }
      const rows = someRequest(next, world, who, [at.us, at.them])
      const judged = judge(world, who, rows)
      const wrote = writtenOf(await db.write(at, isBoss ? boss : near, opening(rows)))
      const said = JSON.stringify(rows, null, 1)
      expect(Object.fromEntries(wrote.refused.map((r) => [r.id, codeOf(r)])), said).toEqual(
        Object.fromEntries(judged.refused),
      )
      expect([...wrote.unchanged].sort(), said).toEqual([...judged.unchanged].sort())
      world = judged.world
      const wanted = [...world.records.values()].map(asStored)
      const byId = (a: object, b: object): number =>
        (a as HandRecord).id < (b as HandRecord).id ? -1 : 1
      expect(await stored(db.owner, at), said).toEqual(wanted.sort(byId))
      for (const r of wrote.refused) met.set(r.code, (met.get(r.code) ?? 0) + 1)
      for (const { op = 'create', id } of rows)
        if (wrote.written.includes(id)) met.set(op, (met.get(op) ?? 0) + 1)
    }
    expect(await brokenRules(db.owner, at)).toEqual([])
    totals.push(met)
  })

  it('and the worlds had something of each to find', () => {
    const sum = (what: string): number => totals.reduce((n, met) => n + (met.get(what) ?? 0), 0)
    const all = [
      ...['create', 'update', 'delete', 'restore', 'validation_failed', 'key_taken', 'not_found'],
      ...['version_conflict', 'record_deleted', 'not_deleted', 'record_linked', 'target_deleted'],
      ...['field_read_only', 'party_not_allowed'],
    ]
    expect(Object.fromEntries(all.map((what) => [what, sum(what)]))).toEqual(
      Object.fromEntries(all.map((what) => [what, expect.any(Number)])),
    )
    for (const what of all) expect(sum(what), what).toBeGreaterThan(4)
  })
})
const totals: ReadonlyMap<string, number>[] = []
