/**
 * Requests at random on boxes, parts and things, and how their records stand in the database: for the tests that hold
 * the writer against what was worked out by hand (write-by-hand.ts).
 */
import type pg from 'pg'
import type { RequestRow } from '../../src/records/write/index.ts'
import type { Random } from './random-world.ts'
import { FIELD_OF_NAME, newId } from './write-by-hand.ts'
import type { Friend, HandRecord, HandWorld, HandWriter, Kind } from './write-by-hand.ts'
import { changed, erased, restored, row } from './write-world.ts'
import type { WriteProject } from './write-world.ts'

const NAMES: Readonly<Record<Kind, readonly string[]>> = {
  box: ['B1', 'B2', 'b2', 'B3', 'B4'],
  part: ['P1', 'P2', 'p1'],
  thing: ['M1', 'M2', 'm2', 'M3'],
}

/** A request that means something more often than not. */
export function someRequest(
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

/** Two have the same place when one came back to it that somebody had taken since. */
const byPlace = (a: Friend, b: Friend): number => a.position - b.position || (a.to < b.to ? -1 : 1)

/** As the hand has them; of a deleted one only that it is. */
export const asStored = (r: HandRecord): object =>
  r.deleted
    ? { id: r.id, deleted: true, version: r.version, links: [] }
    : {
        ...{ id: r.id, key: r.key, version: r.version, deleted: false, name: r.name },
        ...{ weight: r.weight, party: r.party },
        links: [
          ...(r.box === null ? [] : [['box', r.box, 0]]),
          ...r.friends.toSorted(byPlace).map(({ to, position }) => ['friends', to, position]),
          ...(r.part === null ? [] : [['part', r.part, 0]]),
        ],
      }

export async function stored(
  owner: pg.Client,
  { projectId }: WriteProject,
): Promise<readonly object[]> {
  const { rows } = await owner.query<StoredRecord>(
    `select r.id, r.key, r.version, r.deleted_at is not null as deleted, r.party_id as party,
            coalesce(r.data ->> 'box_no', r.data ->> 'part_no', r.data ->> 'mark') as name,
            (r.data ->> 'weight')::int as weight,
            (select coalesce(jsonb_agg(jsonb_build_array(l.field, l.to_id, l.position)
                                       order by l.field, l.position, l.to_id), '[]')
               from record_link l where l.from_id = r.id and l.deleted_at is null) as links
       from record r where r.project_id = $1 and r.type <> 'person' order by r.id`,
    [projectId],
  )
  return rows.map((r) =>
    r.deleted ? { id: r.id, deleted: true, version: r.version, links: r.links } : r,
  )
}
