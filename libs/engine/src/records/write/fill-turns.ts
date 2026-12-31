/**
 * What the rules make of records, pair by pair (decision 0030 §2 to §4): asked for a record that is written, and for
 * those that stand when the rules are put to them. The history is read only of the pairs it makes a difference for.
 */
import type { JsonObject } from '@qualitek/definition'
import type { ScopedDb } from '@qualitek/db/query'
import { writerOfDefault } from '../model/fill-history.ts'
import { TEXTS, textsOf } from '../model/texts.ts'
import { filledPair, giver, valueAt } from '../model/fills.ts'
import type { Fill, FillPair, Given, Owner, PairValues } from '../model/fills.ts'
import { breather } from './breath.ts'
import { readPasts } from './fill-facts.ts'
import type { PlaceOf, RuleRows } from './fill-facts.ts'
import type { RecordWriter } from './writer.ts'

/** A record as the rules find it. */
export interface Looked {
  readonly id: string
  readonly data: JsonObject
}

/** A pair the rules may write. */
export interface Turn<T extends Looked> {
  readonly at: T
  readonly pair: FillPair
  readonly now: PairValues
  /** Null: the history has to be asked. */
  readonly owner: Owner | null
}

/** One rule on one record. */
export interface Work<T extends Looked> {
  readonly at: T
  readonly fill: Fill
  readonly turns: readonly Turn<T>[]
}

/** What becomes of a pair. */
export interface Outcome<T extends Looked> extends Turn<T> {
  readonly rule: string
  readonly given: Given
  readonly owner: Owner
  readonly next: PairValues
}

/** Values of a rule that the fields of the record do not take: names of the definition, for the log. */
export interface Misfit {
  readonly rule: string
  readonly path: string
}

/** What these rows of its table give the pairs of a rule on a record. */
export type Give = (fill: Fill, data: JsonObject) => readonly Given[]

/** The rows of each rule are read once. */
export function giving(rows: RuleRows): Give {
  const byFill = new Map<Fill, ReturnType<typeof giver>>()
  return (fill, data) => {
    const own = byFill.get(fill) ?? giver(fill, rows.get(fill.table) ?? [])
    byFill.set(fill, own)
    return own(data)
  }
}

/** So many answers are kept at most: of a hundred thousand records nearly every one may have criteria of its own. */
const MOST_KEPT = 10_000

/** The same for many records: for the same criteria the same answer. */
export function remembering(give: Give): Give {
  const kept = new Map<Fill, Map<string, readonly Given[]>>()
  return (fill, data) => {
    const own = kept.get(fill) ?? new Map<string, readonly Given[]>()
    kept.set(fill, own)
    const asked = JSON.stringify(fill.criteria.map(({ of }) => valueAt(data, of.place)))
    const known = own.get(asked)
    if (known !== undefined) return known
    const gives = give(fill, data)
    if (own.size >= MOST_KEPT) own.clear()
    own.set(asked, gives)
    return gives
  }
}

const placeOf = <T extends Looked>({ at, pair }: Turn<T>): PlaceOf => ({
  ...{ record: at.id, place: pair.parts[0].place },
})

/** So many records are looked at before the others are asked for. */
const PIECE = 200

export async function outcomesOf<T extends Looked>(
  tx: ScopedDb,
  { at }: Pick<RecordWriter, 'at'>,
  works: readonly Work<T>[],
  give: Give,
): Promise<readonly Outcome<T>[]> {
  const breathe = breather()
  const all: { readonly turn: Turn<T>; readonly rule: string; readonly given: Given }[] = []
  for (const [i, { at: record, fill, turns }] of works.entries()) {
    const gives = give(fill, record.data)
    for (const turn of turns)
      all.push({ turn, rule: fill.rule, given: gives[fill.pairs.indexOf(turn.pair)] ?? 'none' })
    if ((i + 1) % PIECE === 0) await breathe()
  }
  // where no rule gives anything, whose default it is makes no difference
  const unsure = all.filter(({ turn, given }) => turn.owner === null && typeof given === 'object')
  const pastOf = await readPasts(
    tx,
    { at },
    unsure.map(({ turn }) => placeOf(turn)),
  )
  const ownerFor = (turn: Turn<T>, given: Given): Owner => {
    const [value = null] = turn.now
    if (turn.owner !== null) return turn.owner
    return typeof given !== 'object' || value === null
      ? 'default'
      : writerOfDefault(pastOf(placeOf(turn)), value)
  }
  return all.map(({ turn, rule, given }) => {
    const owner = ownerFor(turn, given)
    return { ...turn, rule, given, owner, next: filledPair(turn.pair, turn.now, owner, given) }
  })
}

/** Whether a text stands where the rule would write: it is not written over (decision 0034 §4a). */
export function isUnderText({ parts }: FillPair, data: JsonObject): boolean {
  if (!Object.hasOwn(data, TEXTS)) return false
  const texts = textsOf(data)
  return parts.some(({ place }) =>
    Object.hasOwn(texts, place.at === 'group' ? `${place.groupItem}.${place.part}` : place.field),
  )
}

/** Each of them once: it is the rule that is wrong, not the record. */
export function misfitsOf<T extends Looked>(outcomes: readonly Outcome<T>[]): readonly Misfit[] {
  const wrong = outcomes.filter(({ given }) => given === 'misfit')
  const found = wrong.map(({ rule, pair }) => ({ rule, path: pair.parts[0].field.path }))
  return [...new Map(found.map((one) => [`${one.rule} ${one.path}`, one])).values()]
}
