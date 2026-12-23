/**
 * What a write and the list of assignments ask the database about the work given to a party (decision 0014 §7, §9).
 * Pieces of a statement, like the row filter beside them: which columns are read and what becomes of the names of people
 * is for the record functions (İş 5).
 */
import { sql } from '@qualitek/db/query'
import type { RawBuilder } from '@qualitek/db/query'
import type { RecordGrant } from './grant.ts'
import { coversRow } from './row-filter.ts'
import { ALWAYS, both, column, either, existing, heldBy, NEVER } from './sql-parts.ts'
import type { Condition, Fragment, InProject } from './sql-parts.ts'
import type { Access, Permit } from './types.ts'
import { COLUMN_OF } from './way-sets.ts'
import type { RecordParties } from './write.ts'

/** The permits of a grant are those of one person and so of one party; null: none of them is for one party. */
const partyOf = (permits: readonly Permit[]): string | null =>
  permits.find(({ partyId }) => partyId !== null)?.partyId ?? null

/**
 * Whose the record `alias` is, for the checks of a write; the grant is that of the write itself.
 *
 * Read it, with the marks, in a statement of its own after the one that locked the record. An assignment stands in
 * another table: a statement that waited for the lock still sees the work a party had before it, and would let it write
 * after the work was taken back. Giving work and ending it lock the record for the same reason.
 */
export function recordParties(
  { permits }: RecordGrant<'update' | 'delete' | 'assign'>,
  at: InProject,
): (alias: string) => RawBuilder<RecordParties> {
  const partyId = partyOf(permits)
  return (alias) => {
    const columns = Object.entries(COLUMN_OF).map(
      ([kind, name]) => sql`${kind}::text, ${column(alias, name)}`,
    )
    const assigned = partyId === null ? NEVER : heldBy(alias, 'assigned', partyId, at)
    return sql<RecordParties>`jsonb_build_object(${sql.join(columns)}, 'assigned', ${assigned})`
  }
}

/**
 * Whether the person is told that the record was given to `party`: whoever sees all records or gives the work of this
 * one is told of every party, anybody else who sees the record only of their own. So a company does not learn that
 * another one has the same work. Asked for the history of the record as well; whether an assignment has ended is for the
 * caller to ask.
 */
export function assignmentFilter(
  access: Access,
  read: RecordGrant<'read'>,
  at: InProject,
): (record: string, party: Fragment) => Condition {
  const { type, permits } = read
  const all = permits.some(({ reach }) => reach === 'all')
  const gives = access.record(type, 'assign')
  const partyId = partyOf(permits)
  return (record, party) =>
    both(
      existing(record, type, at),
      coversRow(read, record, at),
      either([
        ...(all ? [ALWAYS] : []),
        ...(gives === null ? [] : [coversRow(gives, record, at)]),
        ...(partyId === null ? [] : [sql<boolean>`${party} = ${partyId}::uuid`]),
      ]),
    )
}
