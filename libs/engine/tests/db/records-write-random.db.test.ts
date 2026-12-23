// Requests that open, change, delete and bring back records of random worlds, against what the decision says of them,
// worked out in memory (write-by-hand.ts): which are refused and why, what every record is afterwards, and which key each
// of those has that hang on a renamed one. After each world the rules that always hold (write-checks.ts).
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { RequestRow } from '../../src/records/write/index.ts'
import { random } from './random-world.ts'
import type { Random } from './random-world.ts'
import { FIELD_OF_NAME, judge, newId } from './write-by-hand.ts'
import type { HandRecord, HandWorld, HandWriter, Kind } from './write-by-hand.ts'
import { brokenRules } from './write-checks.ts'
import {
  changed,
  erased,
  openWriteDatabase,
  opening,
  restored,
  row,
  writtenOf,
} from './write-world.ts'
import type { WriteDatabase, WriteProject } from './write-world.ts'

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

const NAMES: Readonly<Record<Kind, readonly string[]>> = {
  box: ['B1', 'B2', 'b2', 'B3', 'B4'],
  part: ['P1', 'P2', 'p1'],
  thing: ['M1', 'M2', 'm2', 'M3'],
}

/** A request that means something more often than not. */
function someRequest(
  next: Random,
  world: HandWorld,
  who: HandWriter,
  parties: readonly string[],
): readonly RequestRow[] {
  const pick = <T>(all: readonly T[]): T => all[Math.floor(next() * all.length)] as T
  const chance = (of: number): boolean => next() < of
  const all = [...world.records.values()]
  const people = [...world.people.keys()]
  const target = (kind: Kind, opened: readonly RequestRow[]): object | null => {
    if (chance(0.25)) return null
    const beside = opened.filter(({ type, op }) => type === kind && op === undefined)
    if (beside.length > 0 && chance(0.4)) return { id: pick(beside).id }
    const live = all.filter((r) => r.kind === kind && (!r.deleted || chance(0.1)))
    return live.length === 0 ? null : { id: chance(0.03) ? newId() : pick(live).id }
  }
  const party = (): string | null => pick([...parties, null])
  const friends = (): object => {
    const count = Math.floor(next() * 4)
    const some = [...people].sort(() => next() - 0.5).slice(0, count)
    const seen = some.filter(
      (id) => who.us === null || world.people.get(id) === who.us || chance(0.05),
    )
    return { replace: seen.map((id) => ({ id })) }
  }
  /** The part first, and then its box: things that fit each other are not found by chance alone. */
  const place = (opened: readonly RequestRow[]): Record<string, unknown> => {
    const part = target('part', opened)
    const box = part === null ? null : world.records.get((part as { id: string }).id)?.box
    return {
      part,
      box: box === undefined || box === null || chance(0.2) ? target('box', opened) : { id: box },
    }
  }
  const valuesOf = (kind: Kind, opened: readonly RequestRow[]): Record<string, unknown> => ({
    [FIELD_OF_NAME[kind]]: pick(NAMES[kind]),
    ...(kind === 'part' ? { box: target('box', opened) } : {}),
    ...(kind === 'thing'
      ? { ...place(opened), weight: Math.floor(next() * 5), friends: friends() }
      : {}),
    ...(kind !== 'part' && (who.us === null || chance(0.3))
      ? { [kind === 'box' ? 'holder' : 'maker']: party() }
      : {}),
  })
  const rows: RequestRow[] = []
  const count = chance(0.4) ? 1 : 1 + Math.floor(next() * 7)
  for (let i = 0; i < count; i += 1) {
    const what = next()
    const unnamed = all.filter(({ id }) => !rows.some((r) => r.id === id))
    const there = unnamed.filter(({ deleted }) => deleted === chance(0.1))
    const kind = pick<Kind>(
      who.us === null ? ['box', 'part', 'thing', 'thing'] : ['box', 'thing', 'thing', 'part'],
    )
    const known = pick(there) as HandRecord | undefined
    if (what < 0.3 || known === undefined) {
      const values = valuesOf(kind, rows)
      rows.push(row(kind, Object.fromEntries(Object.entries(values).filter(([, v]) => v !== null))))
      continue
    }
    const version = chance(0.04) ? known.version + 1 : known.version
    if (what < 0.72) {
      const values = Object.entries(valuesOf(known.kind, rows))
      const some = values.filter(() => chance(0.5))
      rows.push(changed(known.kind, known.id, version, Object.fromEntries(some)))
    } else if (what < 0.9) rows.push(erased(known.kind, known.id, version))
    else {
      const bin = unnamed.filter(({ deleted }) => deleted === !chance(0.1))
      const back = bin.length === 0 ? known : pick(bin)
      rows.push(restored(back.kind, back.id))
    }
  }
  return rows
}

interface StoredRecord {
  readonly id: string
  readonly key: string
  readonly version: number
  readonly deleted: boolean
  readonly name: string
  readonly weight: number | null
  readonly party: string | null
  readonly links: readonly (readonly [string, string, number])[]
}

/** As the hand has them; of a deleted one only that it is. */
const asStored = (r: HandRecord): object =>
  r.deleted
    ? { id: r.id, deleted: true, version: r.version, links: [] }
    : {
        ...{ id: r.id, key: r.key, version: r.version, deleted: false, name: r.name },
        ...{ weight: r.weight, party: r.party },
        links: [
          ...(r.box === null ? [] : [['box', r.box, 0]]),
          ...r.friends.map(({ to, position }) => ['friends', to, position]),
          ...(r.part === null ? [] : [['part', r.part, 0]]),
        ],
      }

async function stored({ projectId }: WriteProject): Promise<readonly object[]> {
  const { rows } = await db.owner.query<StoredRecord>(
    `select r.id, r.key, r.version, r.deleted_at is not null as deleted, r.party_id as party,
            coalesce(r.data ->> 'box_no', r.data ->> 'part_no', r.data ->> 'mark') as name,
            (r.data ->> 'weight')::int as weight,
            (select coalesce(jsonb_agg(jsonb_build_array(l.field, l.to_id, l.position)
                                       order by l.field, l.position), '[]')
               from record_link l where l.from_id = r.id and l.deleted_at is null) as links
       from record r where r.project_id = $1 and r.type <> 'person' order by r.id`,
    [projectId],
  )
  return rows.map((r) =>
    r.deleted ? { id: r.id, deleted: true, version: r.version, links: r.links } : r,
  )
}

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
      expect(await stored(at), said).toEqual(wanted.sort(byId))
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
