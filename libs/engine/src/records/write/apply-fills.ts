/**
 * Puts the rules of a table to the records that stand (decision 0030 §5), as one operation that can be undone. The
 * records are found first and locked then, and worked out again as they are under the lock: somebody may have written
 * them in between. How far the work on a record has come makes no difference: one that is done gets the new rate as
 * well. Were some of them to be left out one day, that is said in `standingOutcomes` alone, for the count too.
 */
import type { ScopedDb } from '@qualitek/db/query'
import { RestartScope } from '@qualitek/db/query'
import { SettledWrite } from '../model/settle.ts'
import type { RecordModel } from '../model/types.ts'
import { breather } from './breath.ts'
import { rewritten } from './fill-records.ts'
import { giving, misfitsOf } from './fill-turns.ts'
import type { Looked, Misfit } from './fill-turns.ts'
import { planLinks } from './link-plan.ts'
import { lockForWrite } from './locks.ts'
import { openOperation } from './operation.ts'
import { preparedToFill } from './prepare.ts'
import { claimRequest } from './request.ts'
import { restarting } from './restart.ts'
import type { UpdatedRow } from './settled-row.ts'
import { readStanding } from './standing.ts'
import type { Standing } from './standing.ts'
import { isChanged, lookThrough, rulesNow, standingOutcomes } from './standing-fills.ts'
import type { FoundOfType, RulesNow } from './standing-fills.ts'
import { planTables } from './table-plan.ts'
import { writeRows } from './write-rows.ts'
import type { RecordWriter } from './writer.ts'

export interface FillsAskedFor {
  /** The rule table. */
  readonly table: string
  /** Made by the client, once for a request and all its repetitions. */
  readonly requestId: string
  /** On whose behalf the client sends it. */
  readonly person: string
  /** Of the count the person was shown. */
  readonly seen: string
}

export interface ChangedOfType {
  readonly type: string
  readonly changed: number
}

export type AppliedFills =
  /** Nothing was written. `forbidden`: also when there is no such table, or nothing to put to the records. */
  | {
      readonly outcome:
        | 'person_changed'
        | 'forbidden'
        /** The id of the request belongs to one that did something else. */
        | 'request_taken'
        /**
         * The rules are no longer those the person has seen. How many they would change now is asked anew (countFills):
         * worked out here it would keep the project locked for as long as it takes.
         */
        | 'rules_changed'
        | 'too_many_records'
    }
  | {
      readonly outcome: 'applied'
      /** Null: every record is as the rules say already, and there is no operation. */
      readonly operationId: string | null
      readonly types: readonly ChangedOfType[]
      /** For the log and never for the answer. */
      readonly misfits: readonly Misfit[]
    }
  /** The request came before. */
  | {
      readonly outcome: 'replayed'
      readonly operationId: string
      readonly types: readonly ChangedOfType[]
    }

interface Locked extends Looked {
  readonly row: UpdatedRow
}

/** A record of which nobody asks for anything. */
function untouched(model: RecordModel, now: Standing): UpdatedRow {
  const [links, tables] = [new Map(), new Map()]
  return {
    ...{ op: 'update', id: now.id, model, now, after: now.data, sees: now.view.shows },
    ...{ links: planLinks(links, []), rows: planTables(tables, []) },
    write: new SettledWrite({
      ...{ data: {}, filled: [], said: [], links, tables, missingFiles: [] },
    }),
  }
}

/** So many records are written over before the others are asked for. */
const PIECE = 200

/** The records found, as they are under the lock and as the rules leave them; those that need nothing any more go. */
async function filledRows(
  tx: ScopedDb,
  writer: RecordWriter,
  { fills, rows }: RulesNow,
  found: readonly FoundOfType[],
): Promise<{ readonly rows: readonly UpdatedRow[]; readonly misfits: readonly Misfit[] }> {
  const ids = new Map(found.map((one) => [one.type, one.ids]))
  const standing = await readStanding(tx, writer, { ids, links: [], rows: [] })
  const changed: UpdatedRow[] = []
  const misfits: Misfit[] = []
  const give = giving(rows)
  const breathe = breather()
  for (const [type, own] of fills) {
    const model = writer.models.types.get(type)
    const records = (ids.get(type) ?? []).flatMap((id): readonly Locked[] => {
      const now = standing.get(id)
      // deleted since it was found
      if (model === undefined || now === undefined || now.inBin) return []
      return [{ id, data: now.data, row: untouched(model, now) }]
    })
    const outcomes = await standingOutcomes(tx, writer, records, { fills: own, give })
    misfits.push(...misfitsOf(outcomes))
    for (const [{ data, row }, all] of Map.groupBy(outcomes.filter(isChanged), ({ at }) => at)) {
      changed.push(rewritten({ row, before: data, data }, all))
      if (changed.length % PIECE === 0) await breathe()
    }
  }
  return { rows: changed, misfits }
}

const countOf = (types: Iterable<string>, written: readonly string[]): readonly ChangedOfType[] =>
  [...types].map((type) => ({ type, changed: written.filter((one) => one === type).length }))

async function apply(
  tx: ScopedDb,
  writer: RecordWriter,
  { table, requestId, seen }: FillsAskedFor,
  rules: RulesNow,
): Promise<AppliedFills> {
  if (rules.seen !== seen) return { outcome: 'rules_changed' }
  const found = await lookThrough(tx, writer, rules)
  if (found === null) return { outcome: 'too_many_records' }
  const ids = found.flatMap((one) => one.ids)
  if (ids.length === 0) {
    const types = countOf(rules.fills.keys(), [])
    return { outcome: 'applied', operationId: null, types, misfits: [] }
  }
  const records = ids.map((id) => [id, 'no key update'] as const)
  await lockForWrite(tx, writer, { records, counters: [] })
  // somebody may have changed a rule and then one of these records, which has its values by now: with the rules read
  // before it would get the old ones back. From here on none of them is written by anybody else
  if ((await rulesNow(tx, writer, table))?.seen !== seen) throw new RestartScope('raced')
  const { rows, misfits } = await filledRows(tx, writer, rules, found)
  const types = countOf(
    rules.fills.keys(),
    rows.map(({ model }) => model.id),
  )
  if (rows.length === 0) return { outcome: 'applied', operationId: null, types, misfits }
  const operation = await openOperation(tx, writer, {
    ...{ kind: 'rule_apply', requestId, sourceRef: table },
  })
  await writeRows(tx, writer, operation, preparedToFill(rows))
  return { outcome: 'applied', operationId: operation.id, types, misfits }
}

export async function applyFills(
  tx: ScopedDb,
  writer: RecordWriter,
  asked: FillsAskedFor,
): Promise<AppliedFills> {
  // before the request is looked for: what it did is told to nobody else
  if (asked.person !== writer.userId) return { outcome: 'person_changed' }
  return restarting(async () => {
    const rules = await rulesNow(tx, writer, asked.table)
    if (rules === null) return { outcome: 'forbidden' }
    const { done } = await claimRequest(tx, writer, asked.requestId)
    if (done === null) return apply(tx, writer, asked, rules)
    if (done.kind !== 'rule_apply' || done.sourceRef !== asked.table)
      return { outcome: 'request_taken' }
    const written = [...done.records.values()].map(([, type]) => type)
    const types = countOf(new Set([...rules.fills.keys(), ...written]), written)
    return { outcome: 'replayed', operationId: done.operationId, types }
  })
}
