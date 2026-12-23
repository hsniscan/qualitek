// Records in a project, the functions of 0026 as the record functions of İş 5 will call them, and
// what a test reads back. Every value is made up (rule 9).
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { buildRow, insertRow } from './seed.ts'
import type { Row, Tenant } from './seed.ts'

/** The functions of 0026 the application role may run, with their arguments. */
export const RECORD_FUNCTIONS: Readonly<Record<string, string>> = {
  app_lock_records: 'p_record_ids uuid[], p_strengths text[], p_wait boolean',
  app_project_person_names: 'p_user_ids uuid[]',
  qualitek_fold: 'p_value text',
}

/** Raised when a function that trusts the scope of the project runs outside one. */
export const NO_SCOPE = 'QK018'

export type Strength = 'update' | 'no key update' | 'key share'

/** [record, what is asked of it] */
export type Ask = readonly [string, Strength]

export async function lockRecords(
  client: pg.ClientBase,
  asks: readonly Ask[],
  wait = false,
): Promise<number> {
  const { rows } = await client.query<{ n: number }>('select app_lock_records($1, $2, $3) as n', [
    asks.map(([id]) => id),
    asks.map(([, strength]) => strength),
    wait,
  ])
  return rows[0]?.n ?? -1
}

export interface PersonName {
  readonly user_id: string
  readonly display_name: string
}

export async function personNames(
  client: pg.ClientBase,
  ids: readonly string[] | null,
): Promise<readonly PersonName[]> {
  const { rows } = await client.query<PersonName>(
    'select * from app_project_person_names($1) order by user_id',
    [ids],
  )
  return rows
}

/** Records of the tenant, written by the owner: `n` of them, in the order of their ids. */
export async function newRecords(
  owner: pg.ClientBase,
  tenant: Tenant,
  n: number,
  over: Row = {},
): Promise<readonly string[]> {
  const ids = Array.from({ length: n }, () => randomUUID()).toSorted()
  for (const id of ids)
    await insertRow(owner, 'record', { ...(await buildRow(owner, 'record', tenant)), ...over, id })
  return ids
}

/** The scope settings of the tenant for the transaction that is open. */
export async function enterScope(
  client: pg.ClientBase,
  { accountId, projectId }: Pick<Tenant, 'accountId' | 'projectId'>,
): Promise<void> {
  await client.query(
    `select set_config('app.account_id', $1, true), set_config('app.project_id', $2, true)`,
    [accountId, projectId],
  )
}
