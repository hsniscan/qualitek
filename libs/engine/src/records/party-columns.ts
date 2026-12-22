/**
 * The party columns of a record (decision 0014 §8, rule 4): the row filter reads whose a record is from them and never
 * from `data`. party_id and second_party_id are copies of the first and second party field; what is written in `data`
 * is the source.
 *
 * writePartyColumns is the only code that writes the two. Every path that writes `data` calls it in the same
 * transaction, after the write: opening, changing, importing, undoing, bringing back from the bin and loading a backup.
 * It reads the stored data again, so what the caller believes the parties to be cannot get in.
 *
 * created_party_id is not one of them: it is a source, given once with the INSERT (creatingParty), never worked out
 * from today's membership.
 */
import { sql } from '@qualitek/db/query'
import type { ProjectScope, RawBuilder, ScopedDb } from '@qualitek/db/query'
import type { CompiledAccess } from '../access/types.ts'

interface InProject {
  readonly projectId: string
}

/** (type, first, second): the ids of the party fields of every record type, null where it has none. */
function fieldsByType({ types }: CompiledAccess): RawBuilder<unknown> {
  const rows = [...types].map(
    ([type, { partyField, secondField }]) =>
      sql`(${type}::text, ${partyField ?? null}::text, ${secondField ?? null}::text)`,
  )
  const none = sql`(select null::text, null::text, null::text where false)`
  return sql`${rows.length === 0 ? none : sql`(values ${sql.join(rows)})`} f (type, first, second)`
}

/** What is not the id of a party of the project ends the transaction: no uuid (22P02), or no such party (23503). */
export async function writePartyColumns(
  tx: ScopedDb,
  { projectId }: InProject,
  compiled: CompiledAccess,
  recordIds: readonly string[],
): Promise<void> {
  if (recordIds.length === 0) return
  await sql`
    update record r
       set party_id = (r.data ->> f.first)::uuid, second_party_id = (r.data ->> f.second)::uuid
      from ${fieldsByType(compiled)}
     where r.project_id = ${projectId}::uuid and r.id = any (${recordIds}::uuid[]) and f.type = r.type
       and (r.party_id, r.second_party_id)
           is distinct from ((r.data ->> f.first)::uuid, (r.data ->> f.second)::uuid)`.execute(tx)
}

export interface PartyMismatch {
  readonly id: string
  readonly type: string
}

/** Whether a column is not what writePartyColumns makes of the data; data that is no id is found, not an error. */
const differs = (column: RawBuilder<unknown>, value: RawBuilder<unknown>): RawBuilder<boolean> =>
  sql<boolean>`case when ${value} is null then ${column} is not null
                    when pg_input_is_valid(${value}, 'uuid') then ${column} is distinct from (${value})::uuid
                    else true end`

/**
 * The records whose columns do not say what their data does, deleted ones too: none, unless something wrote past
 * writePartyColumns or the party field of a type changed under its records. Run by the tests and after a backup is
 * loaded.
 */
export async function findPartyMismatches(
  tx: ScopedDb,
  { projectId }: InProject,
  compiled: CompiledAccess,
  limit = 100,
): Promise<readonly PartyMismatch[]> {
  const { rows } = await sql<PartyMismatch>`
    select r.id, r.type from record r left join ${fieldsByType(compiled)} on f.type = r.type
     where r.project_id = ${projectId}::uuid
       and (${differs(sql`r.party_id`, sql`r.data ->> f.first`)}
            or ${differs(sql`r.second_party_id`, sql`r.data ->> f.second`)})
     order by r.id limit ${limit}`.execute(tx)
  return rows
}

/**
 * The party a record is opened for, as it stands now: record.created_party_id of the INSERT. Null for whoever is no
 * member (the account owner) and, given by the caller itself, for a record an automatic rule opens.
 */
export const creatingParty = ({
  isMember,
  partyId,
}: Pick<ProjectScope, 'isMember' | 'partyId'>): string | null => (isMember ? partyId : null)
