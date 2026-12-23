/** Operations of a made-up project, written as a test lists them: what each changed, and what it undid. */
import type pg from 'pg'
import type { TestRecord, World } from './world.ts'

export interface TestOperation {
  readonly id: string
  readonly kind: string
  readonly changes: readonly TestRecord[]
  readonly reverts?: string
}

/** Two fields of every type, seen by each role that has no list for the type. */
const FIELDS: Readonly<Record<string, readonly [string, string]>> = {
  job: ['note', 'site_code'],
  call: ['call_no', 'sender'],
  sheet: ['sheet_no', 'kind'],
  person: ['name', 'employer'],
  card: ['card_no', 'valid'],
  doc: ['doc_no', 'title'],
  proof: ['proof_no', 'created_at'],
  spot: ['spot_no', 'place'],
}

const DETAIL = '{"action":"party_added"}'

/**
 * Written as the owner, in one statement each. `created_at` runs against the order of the ids, and every record is
 * changed in two fields: it is counted once. `summary` and `source_ref` name what was changed; no list gives them.
 */
export async function addOperations(
  owner: pg.Client,
  { accountId, projectId, userId, definitionVersionId }: World,
  all: readonly TestOperation[],
): Promise<void> {
  const place = [accountId, projectId, userId]
  const told = all.map(({ changes }) => changes.map(({ id }) => id).join(' '))
  await owner.query(
    `insert into operation (id, account_id, project_id, kind, actor_id, created_by, reverts_operation_id, detail,
                            summary, source_ref, record_count, created_at, started_at, definition_version_id)
     select id, $1, $2, kind, $3, $3, undone, $4, told, told, 0,
            now() - n * interval '1 minute', now() - n * interval '1 minute', $9
       from unnest($5::uuid[], $6::text[], $7::uuid[], $8::text[]) with ordinality u (id, kind, undone, told, n)`,
    [
      ...[...place, DETAIL],
      all.map(({ id }) => id),
      all.map(({ kind }) => kind),
      all.map(({ reverts }) => reverts ?? null),
      told,
      definitionVersionId,
    ],
  )
  const changes = all.flatMap(({ id, changes: records }) =>
    records.flatMap((r) => (FIELDS[r.type] ?? []).map((path) => [id, r.id, r.type, path])),
  )
  await owner.query(
    `insert into record_change (account_id, project_id, created_by, operation_id, record_id, record_type, path, new_value)
     select $1, $2, $3, u.*, to_jsonb(1) from unnest($4::uuid[], $5::uuid[], $6::text[], $7::text[]) u`,
    [...place, ...[0, 1, 2, 3].map((i) => changes.map((change) => change[i]))],
  )
}
