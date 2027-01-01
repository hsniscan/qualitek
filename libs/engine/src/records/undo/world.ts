/**
 * What undoing an operation locks, and what it reads under the locks (decision 0019 §6 step 2, §4 steps 3 to 5). As in
 * an ordinary write the locks are foreseen first, and when more hangs on the records by the time they are there, it
 * begins again.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { rowsToUndo } from '../../access/write-rows.ts'
import type { UndoRow } from '../../access/write-rows.ts'
import { both, inProject, isLive } from '../../access/sql-parts.ts'
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { baseOf, singleFields } from '../model/ground.ts'
import { dependentIds, readBeside, readKeyed } from '../write/chain.ts'
import type { Beside, Keyed, TypedId } from '../write/chain.ts'
import { readFacts } from '../write/facts.ts'
import type { Facts } from '../write/facts.ts'
import { lockForWrite } from '../write/locks.ts'
import type { LocksAsked, Strength } from '../write/locks.ts'
import { Held } from '../write/reach.ts'
import { ownValue } from '../write/settled-row.ts'
import { endedWith, liveLinks, liveRows } from '../write/standing.ts'
import type { EndedLink, Standing } from '../write/standing.ts'
import { isTextChange } from '../model/change-path.ts'
import type { RecordWriter } from '../write/writer.ts'
import type { Undone } from './changes.ts'
import { readMembers, readTargets } from './members.ts'
import type { Members, Target } from './members.ts'

type Locks = LocksAsked['records']

/** The columns of a record its undoing needs. */
export interface StoredRecord {
  readonly id: string
  readonly type: string
  readonly key: string
  readonly version: number
  readonly data: JsonObject
}
export type Rows = ReadonlyMap<string, UndoRow<StoredRecord>>

const idsOf = (rows: readonly { readonly id: string }[]): readonly string[] =>
  rows.map(({ id }) => id)
const ofKind = (
  records: readonly Undone[],
  ...kinds: readonly Undone['kind'][]
): readonly Undone[] => records.filter(({ kind }) => kinds.includes(kind))

/** By their ids; one that is outside of what the person sees is not among them. */
export async function readRows(
  tx: ScopedDb,
  { access, at }: RecordWriter,
  records: readonly Undone[],
): Promise<Rows> {
  const columns = sql`r.id, r.type, r.key, r.version, r.data`
  const found = new Map<string, UndoRow<StoredRecord>>()
  for (const [type, some] of Map.groupBy(records, (one) => one.type))
    for (const row of await rowsToUndo<StoredRecord>(
      ...([tx, access, type, { ids: idsOf(some), columns }, at] as const),
    ))
      found.set(row.row.id, row)
  return found
}

/** Those whose key may become another one, and those that may stand on another record. */
export interface Roots {
  readonly renamed: readonly TypedId[]
  readonly moved: readonly TypedId[]
}

export function rootsOf({ models }: RecordWriter, records: readonly Undone[]): Roots {
  const changed = ofKind(records, 'changed')
  const touches = ({ type, changes }: Undone, isKey: (field: string) => boolean): boolean =>
    models.types.has(type) && changes.some(({ place }) => 'field' in place && isKey(place.field))
  return {
    renamed: changed.filter((one) =>
      touches(
        one,
        (field) => models.types.get(one.type)?.key.some((k) => k.field === field) === true,
      ),
    ),
    moved: changed.filter((one) =>
      touches(one, (field) => baseOf(models.types.get(one.type))?.field === field),
    ),
  }
}

const lock = (ids: Iterable<string>, strength: Strength): Locks =>
  [...ids].map((id) => [id, strength])

/** Asked without a lock, so it may be too little. */
async function foresee(
  tx: ScopedDb,
  writer: RecordWriter,
  records: readonly Undone[],
  members: Members,
): Promise<Locks> {
  const { renamed, moved } = rootsOf(writer, records)
  const chain = (await dependentIds(tx, writer, renamed)) ?? []
  const beside = (await readBeside(tx, writer, moved)) ?? []
  const ended = await endedWith(tx, writer, idsOf(ofKind(records, 'deleted')))
  const back = [...members.links.values()].filter(({ isLive: is }) => !is)
  return [
    ...lock(idsOf(ofKind(records, 'opened', 'deleted', 'restored', 'both')), 'update'),
    ...lock([...idsOf(renamed), ...chain], 'update'),
    ...lock([...idsOf(records), ...idsOf(beside)], 'no key update'),
    ...lock(
      [...[...ended.values()].flat(), ...back].map(({ target }) => target),
      'key share',
    ),
  ]
}

export interface World {
  readonly rows: Rows
  readonly members: Members
  /** With their links and rows, where undoing needs them. */
  readonly standing: ReadonlyMap<string, Standing>
  /** Of the deleted records: the links that ended with them. */
  readonly ended: ReadonlyMap<string, readonly EndedLink[]>
  /** What those links and the links of the operation point to. */
  readonly targets: ReadonlyMap<string, Target>
  readonly roots: Roots
  readonly chain: readonly Keyed[]
  readonly beside: ReadonlyMap<string, readonly Beside[]>
  readonly tooMany: ReadonlySet<string>
  readonly facts: Facts
  /** Row of record_assignment -> whether the work is still given. */
  readonly work: ReadonlyMap<string, boolean>
  /** 'record party' of every work that is given now. */
  readonly given: ReadonlySet<string>
}

/** Whether the links of the record are needed: they change, its key goes through them, or they end with it. */
const asksLinks = (one: Undone, renamed: ReadonlySet<string>): boolean =>
  one.kind !== 'changed' ||
  renamed.has(one.id) ||
  // a text may be that of a link, which only the definition says
  one.changes.some(({ place }) => 'linkId' in place || isTextChange(place))

async function readStanding(
  tx: ScopedDb,
  writer: RecordWriter,
  {
    records,
    rows,
    renamed,
  }: { records: readonly Undone[]; rows: Rows; renamed: readonly TypedId[] },
): Promise<World['standing']> {
  const roots = new Set(idsOf(renamed))
  const withLinks = records.filter((one) => asksLinks(one, roots))
  const withRows = records.filter(({ changes }) => changes.some(({ place }) => 'rowId' in place))
  const links = await liveLinks(tx, writer, new Map(withLinks.map(({ id, type }) => [id, type])))
  const cells = await liveRows(tx, writer, idsOf(withRows))
  const [hasLinks, hasRows] = [new Set(idsOf(withLinks)), new Set(idsOf(withRows))]
  return new Map(
    [...rows].map(([id, { row, deleted, view, targets }]) => [
      id,
      {
        ...{ ...row, inBin: deleted, view, targets },
        links: hasLinks.has(id) ? (links.get(id) ?? []) : null,
        rows: hasRows.has(id) ? (cells.get(id) ?? []) : null,
      },
    ]),
  )
}

async function readWork(
  tx: ScopedDb,
  { at }: RecordWriter,
  records: readonly Undone[],
): Promise<Pick<World, 'work' | 'given'>> {
  const ids = idsOf(records.filter(({ work }) => work.length > 0))
  if (ids.length === 0) return { work: new Map(), given: new Set() }
  const { rows } = await sql<{ id: string; record: string; party: string }>`
    select a.id, a.record_id as record, a.party_id as party from record_assignment a
     where a.record_id = any (${ids}::uuid[]) and ${both(inProject('a', at), isLive('a'))}`.execute(
    tx,
  )
  return {
    work: new Map(rows.map(({ id }) => [id, true])),
    given: new Set(rows.map(({ record, party }) => `${record} ${party}`)),
  }
}

/** The parties the keys may name when it is done: those of today and those of before. */
function partiesOf(
  { models }: RecordWriter,
  records: readonly Undone[],
  { rows, chain }: { rows: Rows; chain: readonly Keyed[] },
): readonly string[] {
  const namedIn = (type: string, data: JsonObject, changes: Undone['changes']): readonly string[] =>
    (models.types.get(type)?.key ?? []).flatMap(({ field, as }) => {
      if (as !== 'party') return []
      const old = changes.filter(({ place }) => place.at === 'field' && place.field === field)
      const values: readonly (JsonValue | null)[] = [
        ownValue(data, field),
        ...old.map((c) => c.old),
      ]
      return values.filter((value) => typeof value === 'string')
    })
  return [
    ...records.flatMap(({ id, type, changes }) =>
      namedIn(type, rows.get(id)?.row.data ?? {}, changes),
    ),
    ...chain.flatMap(({ type, data }) => namedIn(type, data, [])),
  ]
}

const isId = (value: string): boolean => /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/u.test(value)

export async function lockAndRead(
  tx: ScopedDb,
  writer: RecordWriter,
  records: readonly Undone[],
  before: Members,
): Promise<World> {
  const locks = await foresee(tx, writer, records, before)
  await lockForWrite(tx, writer, { records: locks, counters: [] })
  const held = new Held(locks)
  const roots = rootsOf(writer, records)
  // everything again, in statements that begin when the locks are there
  const rows = await readRows(tx, writer, records)
  const members = await readMembers(tx, writer, records)
  const ids = await dependentIds(tx, writer, roots.renamed)
  held.need(ids ?? [], 'update')
  const beside = await readBeside(tx, writer, roots.moved)
  held.need(idsOf(beside ?? []), 'no key update', 'update')
  const ended = await endedWith(tx, writer, idsOf(ofKind(records, 'deleted')))
  const endedTargets = [...ended.values()].flat().map(({ target }) => target)
  held.need(endedTargets, 'key share', 'no key update', 'update')
  const chain = await readKeyed(tx, writer, ids ?? [])
  const standing = await readStanding(tx, writer, { records, rows, renamed: roots.renamed })
  const single = records.flatMap(({ id, type }) => {
    const model = writer.models.types.get(type)
    const names = new Set(model === undefined ? [] : singleFields(model).map(({ field }) => field))
    const links = standing.get(id)?.links ?? []
    return links.filter(({ field }) => names.has(field)).map(({ target }) => target)
  })
  return {
    ...{ rows, members, standing, ended, roots, chain },
    targets: new Map([...members.targets, ...(await readTargets(tx, writer, endedTargets))]),
    beside: Map.groupBy(beside ?? [], ({ target }) => target),
    tooMany: new Set([
      ...(ids === null ? idsOf(roots.renamed) : []),
      ...(beside === null ? idsOf(roots.moved) : []),
    ]),
    facts: await readFacts(tx, writer, {
      records: [
        ...single,
        ...[...members.links.values()].map(({ target }) => target),
        ...endedTargets,
        ...chain.flatMap(({ links }) => links.map(({ target }) => target)),
      ],
      parties: partiesOf(writer, records, { rows, chain }).filter(isId),
      people: [],
    }),
    ...(await readWork(tx, writer, records)),
  }
}
