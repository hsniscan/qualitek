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
import { existing } from '../../access/sql-parts.ts'
import type { Fragment } from '../../access/sql-parts.ts'
import { ownerOf, pairValues, samePair } from '../model/fills.ts'
import type { Fill } from '../model/fills.ts'
import { sameValue } from '../model/values.ts'
import { readRuleRows } from './fill-facts.ts'
import type { RuleRows } from './fill-facts.ts'
import { giving, outcomesOf, remembering } from './fill-turns.ts'
import type { Give, Looked, Outcome, Turn, Work } from './fill-turns.ts'
import type { RecordWriter } from './writer.ts'

/** Records one operation may write by the rules: as many as can be undone at once. */
export const MOST_FILLED = MOST_UNDONE
/** Records that are looked at with one statement. */
const PAGE = 5_000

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
        if (!pair.active) return []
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

/** Of `data` of `r` the fields the rules read and write, whole: a record has many more. */
function picked(fills: readonly Fill[]): Fragment {
  const names = fills.flatMap(({ criteria, pairs }) => [
    ...criteria.map(({ of }) => of.place.field),
    ...pairs.flatMap(({ parts }) => parts.map(({ place }) => place.field)),
  ])
  const each = [...new Set(names)].map((name) => sql`${name}::text, r.data -> ${name}::text`)
  return sql`jsonb_build_object(${sql.join(each)})`
}

export interface FoundOfType {
  readonly type: string
  /** Those the rules change. */
  readonly ids: readonly string[]
  /** How many have a value a person has written and the rules say something else of. */
  readonly kept: number
}

/** Every live record of these types, a page after the other; null: more would change than may be written at once. */
export async function lookThrough(
  tx: ScopedDb,
  { at }: Pick<RecordWriter, 'at'>,
  { fills, rows }: RulesNow,
): Promise<readonly FoundOfType[] | null> {
  const give = remembering(giving(rows))
  const found: FoundOfType[] = []
  let changed = 0
  for (const [type, own] of fills) {
    const ids: string[] = []
    let kept = 0
    for (let after = '00000000-0000-0000-0000-000000000000'; ;) {
      // joined with nothing `data` is unpacked once, and not anew for every field: half the time
      const { rows: page } = await sql<Looked>`
        select r.id, ${picked(own)} as data
          from (select r.id, r.data || '{}'::jsonb as data from record r
                 where ${existing('r', type, at)} and r.id > ${after}::uuid order by r.id limit ${PAGE}) r
         order by r.id`.execute(tx)
      const outcomes = await standingOutcomes(tx, { at }, page, { fills: own, give })
      const changing = new Set(outcomes.filter(isChanged).map((one) => one.at.id))
      kept += new Set(outcomes.filter(isKept).map((one) => one.at.id)).size
      changed += changing.size
      if (changed > MOST_FILLED) return null
      ids.push(...changing)
      const last = page.at(-1)
      if (last === undefined || page.length < PAGE) break
      after = last.id
    }
    found.push({ type, ids, kept })
  }
  return found
}

export type FillsCount = { readonly seen: string } & (
  | {
      readonly types: readonly {
        readonly type: string
        readonly changes: number
        readonly kept: number
      }[]
    }
  | { readonly tooMany: true }
)

export async function countBy(
  tx: ScopedDb,
  from: Pick<RecordWriter, 'at'>,
  rules: RulesNow,
): Promise<FillsCount> {
  const found = await lookThrough(tx, from, rules)
  const { seen } = rules
  if (found === null) return { tooMany: true, seen }
  return { types: found.map(({ type, ids, kept }) => ({ type, changes: ids.length, kept })), seen }
}

/** Null: as rulesNow. In a scope that reads everything is of one moment. */
export async function countFills(
  tx: ScopedDb,
  asker: RulesAsker,
  table: string,
): Promise<FillsCount | null> {
  const rules = await rulesNow(tx, asker, table)
  return rules === null ? null : countBy(tx, asker, rules)
}
