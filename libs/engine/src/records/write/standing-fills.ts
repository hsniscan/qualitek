/**
 * How far the records that stand are from what the rules of a table give them (decision 0030 §5): how many would
 * change, and which. Counted and written by the same look at them, so that the number is what is written. Of whoever
 * may not put the rules to them nothing is looked at (access/fill-rights.ts).
 */
import { createHash } from 'node:crypto'
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { standingFills } from '../../access/fill-rights.ts'
import type { StandingFills } from '../../access/fill-rights.ts'
import { MOST_UNDONE } from '../../access/operation-list.ts'
import { ALWAYS, existing } from '../../access/sql-parts.ts'
import type { Fragment } from '../../access/sql-parts.ts'
import { ownerOf, pairValues, rowsByNumber, samePair } from '../model/fills.ts'
import type { Fill, FillPair, RuleRow } from '../model/fills.ts'
import { TEXTS } from '../model/texts.ts'
import { sameValue } from '../model/values.ts'
import { readRuleRows } from './fill-facts.ts'
import type { RuleRows } from './fill-facts.ts'
import { giving, isUnderText, outcomesOf, remembering } from './fill-turns.ts'
import type { Give, Looked, Outcome, Turn, Work } from './fill-turns.ts'
import { inPieces } from './unnest.ts'
import type { RecordWriter } from './writer.ts'

/** Records one operation may write by the rules: as many as can be undone at once. */
export const MOST_FILLED = MOST_UNDONE
/** Records that are looked at with one statement. */
const PAGE = 5_000
/** The database puts at most fifty names with their values into an object at once. */
const FIELDS_AT_ONCE = 50

/** Whoever asks, in the project and by the version of the definition of the scope. */
export type RulesAsker = Pick<RecordWriter, 'access' | 'models' | 'at' | 'definitionVersionId'>

/** The rules as they stand, and which they are for. */
export interface RulesNow {
  readonly fills: StandingFills
  readonly rows: RuleRows
  /** Of the rows and the version of the definition: whoever puts the rules to the records says which they have seen. */
  readonly seen: string
}

/** Null: this person puts no rules of the table to anything, whether there is such a table or not. */
export async function rulesNow(
  tx: ScopedDb,
  { access, models, at, definitionVersionId }: RulesAsker,
  table: string,
): Promise<RulesNow | null> {
  const fills = standingFills(access, models, table)
  if (fills === null) return null
  const rows = await readRuleRows(tx, { at, models }, [table])
  const each = (rows.get(table) ?? []).map(({ id, version }) => `${id} ${String(version)}`)
  const all = JSON.stringify([table, definitionVersionId, each.toSorted()])
  return { fills, rows, seen: createHash('sha256').update(all).digest('hex') }
}

/** What the rules make of records of a type as they stand. */
export function standingOutcomes<T extends Looked>(
  tx: ScopedDb,
  from: Pick<RecordWriter, 'at'>,
  records: readonly T[],
  { fills, give }: { readonly fills: readonly Fill[]; readonly give: Give },
): Promise<readonly Outcome<T>[]> {
  const works = records.flatMap((at): readonly Work<T>[] =>
    fills.map((fill) => ({
      ...{ at, fill },
      turns: fill.pairs.flatMap((pair): readonly Turn<T>[] => {
        if (!pair.active || isUnderText(pair, at.data)) return []
        const now = pairValues(pair, at.data)
        return [{ at, pair, now, owner: ownerOf(pair, now) }]
      }),
    })),
  )
  return outcomesOf(tx, from, works, give)
}

export const isChanged = <T extends Looked>({ now, next }: Outcome<T>): boolean =>
  !samePair(now, next)

/** The rules give another value than the one a person has written there. */
const isKept = <T extends Looked>({ owner, given, now: [value = null] }: Outcome<T>): boolean =>
  owner === 'person' &&
  typeof given === 'object' &&
  !sameValue(value ?? undefined, given.row[0] ?? undefined)

/** Of `data` of `r` the fields the rules read and write, whole, and the texts they leave alone: it has many more. */
function picked(fills: readonly Fill[]): Fragment {
  const names = [
    TEXTS,
    ...fills.flatMap(({ criteria, pairs }) => [
      ...criteria.map(({ of }) => of.place.field),
      ...pairs.flatMap(({ parts }) => parts.map(({ place }) => place.field)),
    ]),
  ]
  const each = [...new Set(names)].map((name) => sql`${name}::text, r.data -> ${name}::text`)
  const objects = inPieces(each, FIELDS_AT_ONCE).map(
    (some) => sql`jsonb_build_object(${sql.join(some)})`,
  )
  return sql.join(objects, sql` || `)
}

/** A row of the table, and how many records have a value of it. */
export interface UsedRow {
  readonly id: string
  readonly records: number
}

/** Counts them while the records are looked at anyway: whoever deletes a row is told what hangs on it. */
function tallyOf(
  fills: readonly Fill[],
  rows: readonly RuleRow[],
): {
  readonly add: (outcomes: readonly Outcome<Looked>[]) => void
  readonly used: () => readonly UsedRow[]
} {
  const numbered = new Map<FillPair, ReturnType<typeof rowsByNumber>>(
    fills.flatMap(({ pairs }) => pairs.map((pair) => [pair, rowsByNumber(pair, rows)] as const)),
  )
  // the outcomes of a record come one after the other: with several values of a row it counts once
  const counts = new Map<string, { records: number; last: string }>()
  return {
    add: (outcomes) => {
      for (const { at, pair, now } of outcomes)
        for (const id of numbered.get(pair)?.get(now[1] ?? null) ?? []) {
          const count = counts.get(id)
          if (count === undefined) counts.set(id, { records: 1, last: at.id })
          else if (count.last !== at.id) {
            count.records += 1
            count.last = at.id
          }
        }
    },
    used: () =>
      rows.flatMap(({ id }) => {
        const count = counts.get(id)
        return count === undefined ? [] : [{ id, records: count.records }]
      }),
  }
}

export interface FoundOfType {
  readonly type: string
  /** Those the rules change. */
  readonly ids: readonly string[]
  /** How many have a value a person has written and the rules say something else of. */
  readonly kept: number
  /** In the order of the rows; without those nothing comes from. */
  readonly used: readonly UsedRow[]
}

/**
 * Every live record of these types, a page after the other in the order of their keys, for which there is an index
 * (record_key_order_live): by their ids a small project beside a large one would be sorted anew for each page. Null: more
 * would change than may be written at once.
 */
export async function lookThrough(
  tx: ScopedDb,
  { at }: Pick<RecordWriter, 'at'>,
  { fills, rows }: RulesNow,
): Promise<readonly FoundOfType[] | null> {
  const give = remembering(giving(rows))
  const all = [...rows.values()].flat()
  const found: FoundOfType[] = []
  let changed = 0
  for (const [type, own] of fills) {
    // when somebody else writes meanwhile a record may get a later key and be found again
    const ids = new Set<string>()
    let kept = 0
    const tally = tallyOf(own, all)
    for (let after = ALWAYS; ;) {
      // joined with nothing `data` is unpacked once, and not anew for every field: half the time
      const { rows: page } = await sql<Looked & { readonly key: string }>`
        select r.id, r.key, ${picked(own)} as data
          from (select r.id, r.key, r.data || '{}'::jsonb as data from record r
                 where ${existing('r', type, at)} and ${after} order by r.key limit ${PAGE}) r
         order by r.key`.execute(tx)
      const outcomes = await standingOutcomes(tx, { at }, page, { fills: own, give })
      for (const one of outcomes.filter(isChanged)) ids.add(one.at.id)
      tally.add(outcomes)
      kept += new Set(outcomes.filter(isKept).map((one) => one.at.id)).size
      if (changed + ids.size > MOST_FILLED) return null
      const last = page.at(-1)
      if (last === undefined || page.length < PAGE) break
      after = sql<boolean>`r.key > ${last.key}`
    }
    changed += ids.size
    // in the order in which the history of the records is indexed: written in another one it takes longer
    found.push({ type, ids: [...ids].toSorted(), kept, used: tally.used() })
  }
  return found
}

export type FillsCount = { readonly seen: string } & (
  | {
      readonly types: readonly {
        readonly type: string
        readonly changes: number
        readonly kept: number
        readonly used: readonly UsedRow[]
      }[]
    }
  | { readonly tooMany: true }
)

/** Null: as rulesNow. In a scope that reads everything is of one moment. */
export async function countFills(
  tx: ScopedDb,
  asker: RulesAsker,
  table: string,
): Promise<FillsCount | null> {
  const rules = await rulesNow(tx, asker, table)
  if (rules === null) return null
  const { seen } = rules
  const found = await lookThrough(tx, asker, rules)
  if (found === null) return { tooMany: true, seen }
  const types = found.map(({ ids, ...told }) => ({ ...told, changes: ids.length }))
  return { types, seen }
}
