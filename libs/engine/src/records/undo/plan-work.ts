/** Work an operation gave to a party or took back, undone (decision 0019 §6, "Atama"). */
import { randomUUID } from 'node:crypto'
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { inProject } from '../../access/sql-parts.ts'
import type { Assignment, AssignmentPlan } from '../write/assign-records.ts'
import { holdParties } from '../write/facts.ts'
import type { RecordWriter } from '../write/writer.ts'
import type { Undone } from './changes.ts'
import type { Skip } from './skipped.ts'
import type { World } from './world.ts'

export interface WorkPlan extends AssignmentPlan {
  readonly skipped: readonly (readonly [record: string, Skip])[]
}

/** Of those that are not closed: to a closed one no work is given again. */
async function kindsOf(
  tx: ScopedDb,
  { at }: RecordWriter,
  ids: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  if (ids.length === 0) return new Map()
  await holdParties(tx, ids)
  const { rows } = await sql<{ id: string; kind: string }>`
    select p.id, p.kind from party p
     where p.id = any (${ids}::uuid[]) and ${inProject('p', at)} and p.closed_at is null`.execute(
    tx,
  )
  return new Map(rows.map(({ id, kind }) => [id, kind]))
}

/**
 * The row the operation wrote ends, and no other: that somebody gave the same work again stays. What it ended is given
 * with a row of its own, unless the party has the work by now. `records`: those that are there.
 */
export async function planWork(
  tx: ScopedDb,
  writer: RecordWriter,
  records: readonly Undone[],
  { work: live, given: now }: Pick<World, 'work' | 'given'>,
): Promise<WorkPlan> {
  const all = records.flatMap(({ id: recordId, type, work }) =>
    work.map((one) => ({ ...one, recordId, type })),
  )
  const back = all.filter(({ isGiven }) => !isGiven)
  const kinds = await kindsOf(
    tx,
    writer,
    back.map(({ partyId }) => partyId),
  )
  const ended: Assignment[] = []
  const given: Assignment[] = []
  const skipped: (readonly [string, Skip])[] = []
  for (const { id, recordId, type, partyId, isGiven } of all) {
    const no = (code: Skip['code']): number => skipped.push([recordId, { code, place: null }])
    if (isGiven) {
      if (live.has(id)) ended.push({ id, recordId, type, partyId })
      else no('changed')
      continue
    }
    const assignable = writer.access.compiled.types.get(type)?.assignable ?? []
    if (now.has(`${recordId} ${partyId}`)) no('changed')
    else if (!assignable.includes(kinds.get(partyId) ?? '')) no('invalid')
    else given.push({ id: randomUUID(), recordId, type, partyId })
  }
  return { ended, given, skipped }
}
