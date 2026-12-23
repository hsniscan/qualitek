/** The names of parties: in a record everybody reads them (decision 0019 §7). By the id, and by the key a key holds. */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { inProject } from '../../access/sql-parts.ts'
import type { InProject } from '../../access/sql-parts.ts'

export interface PartyName {
  readonly id: string
  readonly key: string
  readonly name: string
}

/** What is asked twice is asked once; for nothing no statement is sent. */
export async function partiesBy(
  tx: ScopedDb,
  column: 'id' | 'key',
  values: readonly string[],
  at: InProject,
): Promise<ReadonlyMap<string, PartyName>> {
  if (values.length === 0) return new Map()
  const asked = [...new Set(values)]
  const isAsked =
    column === 'id'
      ? sql<boolean>`p.id = any (${asked}::uuid[])`
      : sql<boolean>`p.key = any (${asked}::text[])`
  const { rows } = await sql<PartyName>`
    select p.id, p.key, p.name from party p where ${inProject('p', at)} and ${isAsked}`.execute(tx)
  return new Map(rows.map((party) => [party[column], party]))
}
