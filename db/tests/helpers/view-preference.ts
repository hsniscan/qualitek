// The two functions of 0029 (decision 0021 §2), as the server calls them.
import type pg from 'pg'

/** Name and argument list of the functions, as the catalog has them. */
export const VIEW_FUNCTIONS: Readonly<Record<string, string>> = {
  app_view_preference_read: 'p_token_hash bytea, p_project_id uuid, p_view_id text',
  app_view_preference_write: 'p_token_hash bytea, p_project_id uuid, p_view_id text, p_data jsonb',
}

export const VIEW = 'sample_table'

/** What the person of the session has saved: '{}' when nothing, null when they may not enter. */
export async function preferenceRead(
  client: pg.ClientBase,
  token: Buffer | null,
  projectId: string | null,
  view: string | null = VIEW,
): Promise<unknown> {
  const r = await client.query<{ data: unknown }>(
    'select app_view_preference_read($1, $2, $3) as data',
    [token, projectId, view],
  )
  return r.rows[0]?.data
}

/** `data` as JSON text, so that a value that is no object can be sent too. */
export async function preferenceWrite(
  client: pg.ClientBase,
  token: Buffer | null,
  projectId: string | null,
  data: string | null = '{"dense": true}',
  view: string | null = VIEW,
): Promise<string | undefined> {
  const r = await client.query<{ outcome: string }>(
    'select app_view_preference_write($1, $2, $3, $4::jsonb) as outcome',
    [token, projectId, view, data],
  )
  return r.rows[0]?.outcome
}
