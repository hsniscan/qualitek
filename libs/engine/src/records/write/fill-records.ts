/**
 * The rules of a record, worked out in the write that changes it (decision 0030 §3): once every record is checked and
 * has its number, and before anything is written. No rights are asked: the engine writes, not the person. What a rule
 * writes is never part of a key, of whose the record is or of what it needs, so nothing before this has to be asked
 * again, and one pass is enough (compile-fills.ts).
 *
 * The rows of the rules are not locked. Whoever changes a rule at the same time comes after this write: a record that
 * stands does not follow a rule by itself.
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import type { ScopedDb } from '@qualitek/db/query'
import { writerOfDefault } from '../model/fill-history.ts'
import {
  filledPair,
  givenBy,
  ownerOf,
  pairValues,
  samePair,
  valueAt,
  withValues,
} from '../model/fills.ts'
import type { Fill, FillPair, Given, Owner, PairValues, ValuePlace } from '../model/fills.ts'
import type { SettledWrite } from '../model/settle.ts'
import { sameValue } from '../model/values.ts'
import { readPasts, readRuleRows } from './fill-facts.ts'
import type { PlaceOf } from './fill-facts.ts'
import type { Keyed } from './rekey.ts'
import { changesNothing } from './settled-row.ts'
import type { NewRecord, UpdatedRow } from './settled-row.ts'
import type { RecordWriter } from './writer.ts'

/** Values of a rule that the fields of the record do not take: names of the definition, for the log. */
export interface Misfit {
  readonly rule: string
  readonly path: string
}

export interface Filled {
  readonly keyed: Keyed
  readonly misfits: readonly Misfit[]
}

type Row = NewRecord | UpdatedRow

/** A record with rules, before and after what the person writes. */
interface Asked {
  readonly row: Row
  readonly before: JsonObject
  readonly after: JsonObject
}

/** A pair the rules may write. */
interface Turn {
  readonly at: Asked
  readonly pair: FillPair
  readonly now: PairValues
  /** Null: the history has to be asked. */
  readonly owner: Owner | null
}

/** One rule on one record. */
interface Work {
  readonly at: Asked
  readonly fill: Fill
  /** Pairs whose value the person says in this request. */
  readonly said: readonly FillPair[]
  readonly turns: readonly Turn[]
}

const isPlaceOf =
  (place: ValuePlace) =>
  ({ path, item }: { readonly path: string; readonly item?: string }): boolean =>
    place.at === 'group'
      ? path === `${place.field}.${place.part}` && item === place.groupItem
      : path === place.field && item === undefined

const same = (a: JsonValue | null, b: JsonValue | null): boolean =>
  sameValue(a ?? undefined, b ?? undefined)

const isNew = (row: Row): row is NewRecord => row.op === 'create'

const isFull = (entry: [string, JsonValue | null]): entry is [string, JsonValue] =>
  entry[1] !== null

const askedOf = (row: Row): Asked =>
  isNew(row)
    ? { row, before: {}, after: Object.fromEntries(Object.entries(row.write.data).filter(isFull)) }
    : { row, before: row.now.data, after: row.after }

/** A rule may run on a change of any field, though it looks up by no link and no table. */
function isTouched({ row, before, after }: Asked, place: ValuePlace): boolean {
  const type = row.model.fields.get(place.field)?.type
  if (type !== 'link' && type !== 'table')
    return !same(valueAt(before, place), valueAt(after, place))
  if (isNew(row)) return false
  const { links, rows } = row
  const touched = [
    ...[...links.ended, ...links.added, ...links.back, ...links.edited.map(({ link }) => link)],
    ...[...rows.ended, ...rows.added, ...rows.back, ...rows.edited.map((one) => one.row)],
  ]
  return touched.some(({ field }) => field === place.field)
}

function runsOn({ onCreate, onUpdate }: Fill, asked: Asked): boolean {
  const { row } = asked
  if (isNew(row)) return onCreate
  if (onUpdate !== null) return onUpdate.some((place) => isTouched(asked, place))
  return !changesNothing(row)
}

/** Whether the value is what the person says in this very request, also that there is none. */
function isSaid({ row, before, after }: Asked, { parts: [{ place }] }: FillPair): boolean {
  if (isNew(row)) return row.write.said.some(isPlaceOf(place))
  return !same(valueAt(before, place), valueAt(after, place))
}

const NOBODYS = (values: PairValues): PairValues =>
  values.map((value, i) => (i === 0 ? value : null))

/** A default that the same write puts there needs no history. */
function ownerNow({ row }: Asked, pair: FillPair, now: PairValues): Owner | null {
  const { place } = pair.parts[0]
  return (
    ownerOf(pair, now) ?? (isNew(row) && row.write.filled.some(isPlaceOf(place)) ? 'default' : null)
  )
}

const placeOf = ({ at, pair }: Turn): PlaceOf => ({
  ...{ record: at.row.id, place: pair.parts[0].place },
})

function workOf(at: Asked, fill: Fill): Work {
  const runs = runsOn(fill, at)
  const said = fill.pairs.filter((pair) => isSaid(at, pair))
  const turns = fill.pairs.flatMap((pair): readonly Turn[] => {
    if (!runs || !pair.active || said.includes(pair)) return []
    const now = pairValues(pair, at.after)
    const owner = ownerNow(at, pair, now)
    return owner === 'person' ? [] : [{ at, pair, now, owner }]
  })
  return { at, fill, said, turns }
}

type Change = readonly [Asked, FillPair, PairValues]

/** What the rules make of these pairs. The history is read only of those it makes a difference for. */
async function byRules(
  tx: ScopedDb,
  writer: RecordWriter,
  works: readonly Work[],
): Promise<{ readonly changes: readonly Change[]; readonly misfits: readonly Misfit[] }> {
  const rows = await readRuleRows(
    tx,
    writer,
    works.map(({ fill }) => fill.table),
  )
  const all = works.flatMap(({ at, fill, turns }) => {
    const gives = givenBy(fill, at.after, rows.get(fill.table) ?? [])
    return turns.map((turn) => ({
      ...{ turn, rule: fill.rule, given: gives[fill.pairs.indexOf(turn.pair)] ?? 'none' },
    }))
  })
  // where no rule gives anything, whose default it is makes no difference
  const unsure = all.filter(({ turn, given }) => turn.owner === null && typeof given === 'object')
  const pastOf = await readPasts(
    tx,
    writer,
    unsure.map(({ turn }) => placeOf(turn)),
  )
  const ownerFor = (turn: Turn, given: Given): Owner => {
    const [value = null] = turn.now
    if (turn.owner !== null) return turn.owner
    return typeof given !== 'object' || value === null
      ? 'default'
      : writerOfDefault(pastOf(placeOf(turn)), value)
  }
  return {
    changes: all.map(({ turn, given }) => {
      const { at, pair, now } = turn
      return [at, pair, filledPair(pair, now, ownerFor(turn, given), given)] as const
    }),
    misfits: all.flatMap(({ turn, rule, given }) =>
      given === 'misfit' ? [{ rule, path: turn.pair.parts[0].field.path }] : [],
    ),
  }
}

/** The record with these pairs written into it, by the engine. */
function rewritten({ row, before, after }: Asked, changes: readonly Change[]): Row {
  const values = changes.flatMap(([, { parts }, next]) =>
    parts.flatMap(({ place, field }, i) => {
      const value = next[i] ?? null
      return same(valueAt(after, place), value) ? [] : [{ place, field, value }]
    }),
  )
  if (values.length === 0) return row
  const data = withValues(
    after,
    values.map(({ place, value }) => [place, value] as const),
  )
  const filled = values.map(({ place, field }) => ({
    path: field.path,
    ...(place.at === 'group' ? { item: place.groupItem } : {}),
  }))
  const write: SettledWrite = row.write.alsoFilled(before, data, filled)
  return isNew(row) ? { ...row, write } : { ...row, write, after: data }
}

/** The records of a write as their rules leave them. */
export async function withFills(tx: ScopedDb, writer: RecordWriter, keyed: Keyed): Promise<Filled> {
  const { fills } = writer.models
  const updated = keyed.rows.filter((row): row is UpdatedRow => row.op === 'update')
  const asked = [...keyed.created, ...updated]
    .filter(({ model }) => fills.has(model.id))
    .map(askedOf)
  if (asked.length === 0) return { keyed, misfits: [] }
  const works = asked.flatMap((at) =>
    (fills.get(at.row.model.id) ?? []).map((fill) => workOf(at, fill)),
  )
  const { changes, misfits } = await byRules(
    tx,
    writer,
    works.filter(({ turns }) => turns.length > 0),
  )
  // whoever writes the value writes it instead of the rule: its number goes
  const typed = works.flatMap(({ at, said }) =>
    said.map((pair): Change => [at, pair, NOBODYS(pairValues(pair, at.after))]),
  )
  const all = [...typed, ...changes].filter(
    ([at, pair, next]) => !samePair(pairValues(pair, at.after), next),
  )
  if (all.length === 0) return { keyed, misfits }
  const byRecord = Map.groupBy(all, ([at]) => at)
  const next = new Map([...byRecord].map(([at, own]) => [at.row.id, rewritten(at, own)]))
  const nextOf = <T extends { readonly id: string }>(row: T): T =>
    (next.get(row.id) as T | undefined) ?? row
  return {
    misfits,
    keyed: { ...keyed, created: keyed.created.map(nextOf), rows: keyed.rows.map(nextOf) },
  }
}
