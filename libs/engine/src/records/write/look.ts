/**
 * What a write locks, and what it reads under the locks (decision 0019 §4, steps 3 to 5): the records it names, what
 * hangs on them, and everything the checks ask of the database. How many statements there are does not hang on how many
 * records there are.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import type { JsonObject } from '@qualitek/definition'
import { isObject } from '@qualitek/definition/json'
import { namedRows } from '../../access/write-rows.ts'
import { singleFields } from '../model/ground.ts'
import type { Question } from '../model/questions.ts'
import type { RecordModel } from '../model/types.ts'
import { dependentIds, readBeside, readKeyed } from './chain.ts'
import type { Beside, Keyed } from './chain.ts'
import { holdParties, readFacts } from './facts.ts'
import type { Facts } from './facts.ts'
import { numberedFields } from './keys.ts'
import { lockForWrite } from './locks.ts'
import type { Counters, LocksAsked } from './locks.ts'
import type { OpenRow } from './open-rows.ts'
import { foresee, Held, keyMove, movesOf, namesKey } from './reach.ts'
import type { Moves } from './reach.ts'
import { ownValue } from './settled-row.ts'
import type { RequestRow } from './settled-row.ts'
import { endedWith, readStanding } from './standing.ts'
import type { EndedLink, Standing, StandingAsked } from './standing.ts'
import type { RecordWriter } from './writer.ts'

/** A row of the request that is not refused whatever the database says. */
export type Named = { readonly row: RequestRow; readonly model: RecordModel }

type Of<K extends Question['of']> = Extract<Question, { readonly of: K }>
const asked = <K extends Question['of']>(rows: readonly OpenRow[], kind: K): readonly Of<K>[] =>
  rows.flatMap((row) =>
    'open' in row ? row.open.questions.filter((q): q is Of<K> => q.of === kind) : [],
  )

const namesField = ({ row, model }: Named, type: 'link' | 'table'): boolean =>
  row.op === 'update' &&
  // a text of a link asks whether one stands there: `wps`, or `welders[1]`
  [
    ...(isObject(row.changes) ? Object.keys(row.changes) : []),
    ...Object.keys(row.texts ?? {}).map((path) => path.split('[')[0] ?? ''),
  ].some((name) => model.fields.get(name)?.type === type)

type Locks = LocksAsked['records']

/**
 * The rows without those of records the person does not see, asked before anything is locked: for such a record nobody
 * is kept waiting, and it is answered as soon as one that is not there. Under the locks the others are asked again.
 */
export async function inSight(
  tx: ScopedDb,
  { access, at }: RecordWriter,
  named: readonly Named[],
): Promise<readonly Named[]> {
  const isThere = ({ row }: Named): boolean => row.op !== undefined && row.op !== 'create'
  const seen = new Set<string>()
  for (const [type, some] of Map.groupBy(named.filter(isThere), ({ row }) => row.type)) {
    const asked = { ids: some.map(({ row }) => row.id), columns: sql`r.id` }
    for (const { row } of await namedRows<{ id: string }>(tx, access, type, asked, at))
      seen.add(row.id)
  }
  return named.filter((one) => !isThere(one) || seen.has(one.row.id))
}

export async function lockAll(
  tx: ScopedDb,
  writer: RecordWriter,
  named: readonly Named[],
  opened: readonly OpenRow[],
): Promise<{ readonly held: Held; readonly counters: Counters }> {
  const seen = await foresee(
    tx,
    writer,
    named.map(({ row }) => row),
  )
  const records: Locks = [
    ...seen,
    ...asked(opened, 'link').map(({ id }): Locks[number] => [id, 'key share']),
  ]
  const counters = await lockForWrite(tx, writer, {
    records,
    counters: opened.flatMap(({ model }) => numberedFields(model).map(({ counter }) => counter)),
  })
  return { held: new Held(records), counters }
}

/** What is read of the records that are there; of their links and rows only what the request needs. */
function standingAsked(all: readonly Named[]): StandingAsked {
  const there = all.filter(({ row }) => row.op !== undefined && row.op !== 'create')
  const idsOf = (some: readonly Named[]): readonly string[] => some.map(({ row }) => row.id)
  const asksLinks = (one: Named): boolean => {
    const { row, model } = one
    return (
      row.op === 'delete' ||
      namesField(one, 'link') ||
      (row.op === 'update' && namesKey(model, row))
    )
  }
  const byType = Map.groupBy(there, ({ row }) => row.type)
  return {
    ids: new Map([...byType].map(([type, some]) => [type, idsOf(some)])),
    links: idsOf(there.filter(asksLinks)),
    rows: idsOf(there.filter((one) => namesField(one, 'table'))),
  }
}

type Ended = ReadonlyMap<string, readonly EndedLink[]>

/** The records the request names, and of those that come back the links that ended with them. */
export async function readNamed(
  tx: ScopedDb,
  writer: RecordWriter,
  named: readonly Named[],
  held: Held,
): Promise<{ readonly standing: ReadonlyMap<string, Standing>; readonly ended: Ended }> {
  const standing = await readStanding(tx, writer, standingAsked(named))
  const back = named.filter(({ row }) => row.op === 'restore').map(({ row }) => row.id)
  const ended = await endedWith(tx, writer, back)
  const targets = [...ended.values()].flat().map(({ target }) => target)
  held.need(targets, 'key share', 'update')
  return { standing, ended }
}

/** What hangs on the records of the request that are renamed or moved, and is held. */
interface Hanging {
  readonly moves: Moves
  readonly chain: readonly Keyed[]
  readonly beside: ReadonlyMap<string, readonly Beside[]>
  /** Too many hang on them to be written at once. */
  readonly tooMany: ReadonlySet<string>
}

const idsOf = (rows: readonly { readonly id: string }[]): readonly string[] =>
  rows.map(({ id }) => id)

/** Read again under the locks: whoever came since the first look is not held, and then the write begins again. */
export async function readHanging(
  tx: ScopedDb,
  writer: RecordWriter,
  opened: readonly OpenRow[],
  held: Held,
): Promise<Hanging> {
  const moves = movesOf(
    opened.flatMap((row) =>
      row.op === 'update' && row.now.links !== null
        ? [keyMove(row.model, row.row, { data: row.now.data, links: row.now.links })]
        : [],
    ),
  )
  held.need(idsOf(moves.renamed), 'update')
  const ids = await dependentIds(tx, writer, moves.renamed)
  held.need(ids ?? [], 'update')
  const beside = await readBeside(tx, writer, moves.moved)
  held.need(idsOf(beside ?? []), 'no key update', 'update')
  return {
    ...{ moves, chain: await readKeyed(tx, writer, ids ?? []) },
    beside: Map.groupBy(beside ?? [], ({ target }) => target),
    tooMany: new Set([
      ...(ids === null ? idsOf(moves.renamed) : []),
      ...(beside === null ? idsOf(moves.moved) : []),
    ]),
  }
}

/** The parties the keys of these records name. */
const partiesInKey = (model: RecordModel | undefined, data: JsonObject): readonly string[] =>
  (model?.key ?? []).flatMap(({ field, as }) => {
    const value = as === 'party' ? ownValue(data, field) : null
    return typeof value === 'string' ? [value] : []
  })

/** Everything the questions and the rules ask of the database, for all records together. */
export async function factsFor(
  tx: ScopedDb,
  writer: RecordWriter,
  opened: readonly OpenRow[],
  { chain, ended, newIds }: { chain: readonly Keyed[]; ended: Ended; newIds: readonly string[] },
): Promise<Facts> {
  const there = opened.flatMap((row) => (row.op === 'create' ? [] : [row]))
  // where the records stand that a single link points to, for links that have to say the same
  const single = there.flatMap(({ id, model, now, op }) => {
    const links = op === 'restore' ? ended.get(id) : op === 'update' ? now.links : null
    const names = new Set(singleFields(model).map(({ field }) => field))
    return (links ?? []).filter(({ field }) => names.has(field)).map(({ target }) => target)
  })
  const owners = opened.flatMap((row) => (row.op === 'create' ? (row.rights.owner ?? []) : []))
  const named = asked(opened, 'party').map(({ id }) => id)
  await holdParties(tx, named)
  return readFacts(tx, writer, {
    records: [
      ...asked(opened, 'link').map(({ id }) => id),
      ...single,
      ...chain.flatMap(({ links }) => links.map(({ target }) => target)),
      ...newIds,
    ],
    parties: [
      ...named,
      ...owners,
      ...there.flatMap(({ model, now, op }) =>
        op === 'delete' ? [] : partiesInKey(model, now.data),
      ),
      ...chain.flatMap(({ type, data }) => partiesInKey(writer.models.types.get(type), data)),
    ],
    people: asked(opened, 'user').map(({ id }) => id),
  })
}

/** The key every record has that the write knows of; what is read later in the write says the same. */
export function keysNow(
  standing: ReadonlyMap<string, Standing>,
  chain: readonly Keyed[],
  ended: Ended,
): ReadonlyMap<string, string> {
  const links = [
    ...[...standing.values()].flatMap((one) => one.links ?? []),
    ...[...ended.values()].flat(),
  ]
  return new Map([
    ...links.map(({ target, targetKey }) => [target, targetKey] as const),
    ...chain.map(({ id, key }) => [id, key] as const),
    ...[...standing.values()].map(({ id, key }) => [id, key] as const),
  ])
}
