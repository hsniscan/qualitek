/**
 * The same request again (decision 0019 §1, §4 step 2): the client makes `requestId`, so an answer that was lost on the
 * way is asked for once more and nothing is written twice.
 */
import { RestartScope, sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { inProject } from '../../access/sql-parts.ts'
import { writeChange } from '../model/change-path.ts'
import type { RequestRow } from './settled-row.ts'
import type { OperationKind } from './operation.ts'
import type { RecordWriter } from './writer.ts'

type Op = NonNullable<RequestRow['op']>

export interface DoneBefore {
  readonly operationId: string
  readonly kind: OperationKind
  /** What it was opened with. */
  readonly sourceRef: string | null
  /** The operation it undid, if that is what it did. */
  readonly reverts: string | null
  /** What it did with each record it changed, and of which type, whether the person sees them now or not. */
  readonly records: ReadonlyMap<string, readonly [Op, string]>
}

export interface ClaimedRequest {
  /** `project.timezone`, for what a condition calls today. */
  readonly timeZone: string
  /** What the request did when it came before; null: it is new. */
  readonly done: DoneBefore | null
}

/** The keys of the turns of projects are made with another seed (0023); a hash they share costs one restart. */
const REQUEST_SEED = 19

/**
 * Takes the request until the transaction ends. Whoever finds it taken begins again: the first is still being answered.
 * Only then it is asked whether it was answered, in a statement of its own that sees what the first one wrote.
 */
export async function claimRequest(
  tx: ScopedDb,
  { at, userId }: RecordWriter,
  requestId: string,
): Promise<ClaimedRequest> {
  const name = [at.projectId, userId, requestId].join(' ')
  const claimed = await sql<{ taken: boolean; time_zone: string }>`
    select pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(${name}, ${REQUEST_SEED})) as taken,
           p.timezone as time_zone
      from project p where p.id = ${at.projectId}::uuid`.execute(tx)
  const [project] = claimed.rows
  if (project === undefined) throw new Error('records: no project')
  if (!project.taken) throw new RestartScope('same_request')
  const [created, deleted] = [writeChange({ at: 'created' }), writeChange({ at: 'deleted' })]
  const { rows } = await sql<{
    id: string
    kind: OperationKind
    source: string | null
    reverts: string | null
    records: readonly (readonly [string, Op, string])[]
  }>`
    select o.id, o.kind, o.source_ref as source, o.reverts_operation_id as reverts, array(select jsonb_build_array(c.record_id,
                                case when bool_or(c.path = ${created.path}) then 'create'
                                     when bool_or(c.path = ${deleted.path} and c.new_value = 'true') then 'delete'
                                     when bool_or(c.path = ${deleted.path}) then 'restore'
                                     else 'update' end, c.record_type)
                         from record_change c
                        where c.operation_id = o.id and ${inProject('c', at)}
                        group by c.record_id, c.record_type order by min(c.seq)) as records
      from operation o
     where ${inProject('o', at)} and o.actor_id = ${userId}::uuid and o.request_id = ${requestId}::uuid`.execute(
    tx,
  )
  const [done] = rows
  return {
    timeZone: project.time_zone,
    done:
      done === undefined
        ? null
        : {
            ...{ operationId: done.id, kind: done.kind, sourceRef: done.source },
            reverts: done.reverts,
            records: new Map(done.records.map(([id, op, type]) => [id, [op, type]])),
          },
  }
}
