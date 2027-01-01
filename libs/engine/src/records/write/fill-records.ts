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
import { OKS } from '../model/approvals.ts'
import { ownerOf, pairValues, samePair, valueAt, withValues } from '../model/fills.ts'
import type { Fill, FillPair, Owner, PairValues, ValuePlace } from '../model/fills.ts'
import type { SettledWrite } from '../model/settle.ts'
import { TEXTS } from '../model/texts.ts'
import { sameValue } from '../model/values.ts'
import { readRuleRows } from './fill-facts.ts'
import { giving, isUnderText, misfitsOf, outcomesOf } from './fill-turns.ts'
import type { Looked, Misfit, Turn, Work } from './fill-turns.ts'
import type { Keyed } from './rekey.ts'
import type { NewRecord, UpdatedRow } from './settled-row.ts'
import type { RecordWriter } from './writer.ts'

export interface Filled {
  readonly keyed: Keyed
  readonly misfits: readonly Misfit[]
}

type Row = NewRecord | UpdatedRow

/** A record with rules, before the write and, in `data`, after it. */
interface Asked<R extends Row = Row> extends Looked {
  readonly row: R
  readonly before: JsonObject
}

interface Written extends Work<Asked> {
  /** Pairs whose value the person says in this request. */
  readonly said: readonly FillPair[]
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
    ? {
        ...{ id: row.id, row, before: {} },
        data: Object.fromEntries(Object.entries(row.write.data).filter(isFull)),
      }
    : { id: row.id, row, before: row.now.data, data: row.after }

/** A rule may run on a change of any field, though it looks up by no link and no table. */
function isTouched({ row, before, data }: Asked, place: ValuePlace): boolean {
  const type = row.model.fields.get(place.field)?.type
  if (type !== 'link' && type !== 'table')
    return !same(valueAt(before, place), valueAt(data, place))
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
  // that a text was left somewhere, or a value approved, is no change of a value (decision 0034 §4a, §4c)
  if (onUpdate !== null) return onUpdate.some((place) => isTouched(asked, place))
  const isNoValue = Object.keys(row.write.data).every((name) => name === TEXTS || name === OKS)
  return !(isNoValue && row.links.changesNothing && row.rows.changesNothing)
}

/** Whether the value is what the person says in this very request, also that there is none. */
function isSaid({ row, before, data }: Asked, { parts: [{ place }] }: FillPair): boolean {
  if (isNew(row)) return row.write.said.some(isPlaceOf(place))
  return !same(valueAt(before, place), valueAt(data, place))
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

function workOf(at: Asked, fill: Fill): Written {
  const runs = runsOn(fill, at)
  const said = fill.pairs.filter((pair) => isSaid(at, pair))
  const turns = fill.pairs.flatMap((pair): readonly Turn<Asked>[] => {
    if (!runs || !pair.active || said.includes(pair)) return []
    if (isUnderText(pair, at.data)) return []
    const now = pairValues(pair, at.data)
    const owner = ownerNow(at, pair, now)
    return owner === 'person' ? [] : [{ at, pair, now, owner }]
  })
  return { at, fill, said, turns }
}

/** A pair as it will be. */
export interface PairChange {
  readonly pair: FillPair
  readonly next: PairValues
}

/** The record with these pairs written into it, by the engine. */
export function rewritten<R extends Row>(
  { row, before, data: after }: Pick<Asked<R>, 'row' | 'before' | 'data'>,
  changes: readonly PairChange[],
): R {
  const values = changes.flatMap(({ pair: { parts }, next }) =>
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
  const asking = works.filter(({ turns }) => turns.length > 0)
  const rows = await readRuleRows(
    tx,
    writer,
    asking.map(({ fill }) => fill.table),
  )
  const outcomes = await outcomesOf(tx, writer, asking, giving(rows))
  const misfits = misfitsOf(outcomes)
  // whoever writes the value writes it instead of the rule: its number goes
  const typed = works.flatMap(({ at, said }) =>
    said.map((pair) => ({ at, pair, next: NOBODYS(pairValues(pair, at.data)) })),
  )
  const all = [...typed, ...outcomes].filter(
    ({ at, pair, next }) => !samePair(pairValues(pair, at.data), next),
  )
  if (all.length === 0) return { keyed, misfits }
  const byRecord = Map.groupBy(all, ({ at }) => at)
  const next = new Map([...byRecord].map(([at, own]) => [at.id, rewritten(at, own)]))
  const nextOf = <T extends { readonly id: string }>(row: T): T =>
    (next.get(row.id) as T | undefined) ?? row
  return {
    misfits,
    keyed: { ...keyed, created: keyed.created.map(nextOf), rows: keyed.rows.map(nextOf) },
  }
}
