/** What waits for the yes or no of a person, by the company and the upload it comes from: the heads of the list. */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import type { RecordGrant } from '../../access/grant.ts'
import { stillAsked } from './open.ts'
import { among, conditionsOf, fileNames, partyTeller, waitingFields } from './read.ts'
import type { ProposalGroup, ProposalReader } from './types.ts'

interface Found extends Omit<ProposalGroup, 'party' | 'upload'> {
  readonly partyId: string | null
  readonly runId: string | null
}

/** The oldest first. */
export async function groupProposals(
  tx: ScopedDb,
  reader: ProposalReader,
  grant: RecordGrant<'read'>,
): Promise<readonly ProposalGroup[]> {
  const { type } = grant
  const fields = waitingFields(reader, type)
  if (fields.length === 0) return []
  const { rows } = await sql<Found>`
    select min(v.id::text) as like, v.party_id as "partyId", v.run_id as "runId", count(*)::int as values,
           count(distinct v.record_id)::int as records, array_agg(distinct v.path) as paths,
           min(v.created_at) as "from", max(v.created_at) as until
      from ${among(reader, type)} and v.status = 'open' and ${stillAsked(reader.at)}
       and ${conditionsOf(reader, grant, fields).decide}
     group by v.party_id, v.run_id order by min(v.created_at), min(v.id::text)`.execute(tx)
  const partyOf = await partyTeller(
    ...([tx, reader, type] as const),
    rows.map(({ partyId }) => partyId),
  )
  const files = await fileNames(
    tx,
    reader,
    rows.flatMap(({ runId }) => runId ?? []),
  )
  return rows.map(({ partyId, runId, ...group }) => ({
    ...group,
    party: partyOf(partyId),
    upload: runId === null ? null : { runId, fileName: files.get(runId) ?? null },
  }))
}
