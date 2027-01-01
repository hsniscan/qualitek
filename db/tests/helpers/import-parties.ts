// The companies an upload opens (0046, decision 0034 §4). Every value is made up (rule 9).
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import type { PartyArgs } from './people.ts'
import { insertRow } from './seed.ts'

/** What the application may run of 0046 and 0047, with the identity arguments. */
export const IMPORT_PARTY_FUNCTIONS: Readonly<Record<string, string>> = {
  app_import_party_open:
    'p_token_hash bytea, p_project_id uuid, p_run_id uuid, p_party_id uuid, p_name text, p_kind text',
  app_import_parties_close: 'p_run_id uuid, p_user_id uuid',
  app_parties_hold: 'p_party_ids uuid[]',
  app_parties_reopen: 'p_operation_id uuid, p_record_ids uuid[], p_user_id uuid',
}

export interface OpenedParty {
  readonly outcome: string
  readonly party_id: string | null
}

export async function importPartyOpen(
  client: pg.ClientBase,
  token: Buffer,
  projectId: string,
  runId: string,
  { id = randomUUID(), name = 'Örnek Firma', kind = 'subcontractor' }: PartyArgs = {},
): Promise<OpenedParty> {
  const r = await client.query<OpenedParty>(
    'select * from app_import_party_open($1, $2, $3, $4, $5, $6)',
    [token, projectId, runId, id, name, kind],
  )
  const row = r.rows[0]
  if (row === undefined || r.rows.length !== 1)
    throw new Error('app_import_party_open: not one row')
  return row
}

/** An upload of this person that is being written, into a project with a definition; written by the owner. */
export async function newImportRun(
  owner: pg.ClientBase,
  { accountId, projectId }: { readonly accountId: string; readonly projectId: string },
  userId: string,
): Promise<string> {
  const { rows } = await owner.query<{ id: string }>(
    'select current_definition_id as id from project where id = $1',
    [projectId],
  )
  const id = randomUUID()
  await insertRow(owner, 'import_run', {
    ...{ id, account_id: accountId, project_id: projectId, created_by: userId },
    ...{ definition_version_id: rows[0]?.id, record_type: 'sample_type', import_id: 'sample' },
    ...{ file_name: 'sample.xlsx', file_hash: 'a'.repeat(64), file_rows: 1 },
  })
  return id
}
