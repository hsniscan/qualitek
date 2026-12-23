/**
 * What a write and the list of assignments ask the database about the work given to a party (decision 0014 §7, §9).
 * Pieces of a statement, like the row filter beside them: which columns are read and what becomes of the names of people
 * is for the record functions (İş 5).
 */
import { sql } from '@qualitek/db/query'
import type { RawBuilder } from '@qualitek/db/query'
import { requireGrant } from './grant.ts'
import type { RecordGrant } from './grant.ts'
import { coversRow } from './row-filter.ts'
import { rowParties } from './row-parties.ts'
import type { RecordParties, RowParties, WriteAction } from './row-parties.ts'
import { ALWAYS, both, column, either, existing, heldBy, NEVER } from './sql-parts.ts'
import type { Condition, Fragment, InProject } from './sql-parts.ts'
import { stampedColumn } from './stamped.ts'
import type { Stamped } from './stamped.ts'
import type { Access, Permit } from './types.ts'
import { COLUMN_OF } from './way-sets.ts'

/** The permits of a grant are those of one person and so of one party; null: none of them is for one party. */
const partyOf = (permits: readonly Permit[]): string | null =>
  permits.find(({ partyId }) => partyId !== null)?.partyId ?? null

export interface PartyFilter<A extends WriteAction = WriteAction> {
  /** One column; `alias` is a row of `record` with its id, project and party columns. */
  readonly parties: (alias: string) => RawBuilder<Stamped<RecordParties>>
  /** The value of that column, read back for the row `id`; that of another row or filter is an error, as with marks. */
  readonly partiesOf: (value: unknown, id: string) => RowParties<A>
}

const isIdOrNull = (value: unknown): boolean => value === null || typeof value === 'string'

function isParties(value: unknown): value is RecordParties {
  if (typeof value !== 'object' || value === null) return false
  const { owner, second, creator, assigned } = value as Record<string, unknown>
  return [owner, second, creator].every(isIdOrNull) && typeof assigned === 'boolean'
}

/**
 * Whose a record is, for the checks of a write; the grant is that of the write itself.
 *
 * Read it, with the marks, in a statement of its own after the one that locked the record. An assignment stands in
 * another table: a statement that waited for the lock still sees the work a party had before it, and would let it write
 * after the work was taken back. Giving work and ending it lock the record for the same reason.
 */
export function recordParties<A extends WriteAction>(
  grant: RecordGrant<A>,
  at: InProject,
): PartyFilter<A> {
  requireGrant(grant)
  const partyId = partyOf(grant.permits)
  const asked = stampedColumn('parties', isParties)
  return {
    parties: (alias) => {
      const columns = Object.entries(COLUMN_OF).map(
        ([kind, name]) => sql`${kind}::text, ${column(alias, name)}`,
      )
      const assigned = partyId === null ? NEVER : heldBy(alias, 'assigned', partyId, at)
      return asked.write(
        alias,
        sql`jsonb_build_object(${sql.join(columns)}, 'assigned', ${assigned})`,
      )
    },
    partiesOf: (value, id) => rowParties(grant, asked.read(value, id), id),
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
  requireGrant(read)
  const { type, permits } = read
  if (access.record(type, 'read') !== read) throw new Error('access: a grant of another person')
  const all = permits.some(({ reach }) => reach === 'all')
  const gives = access.record(type, 'assign')
  const partyId = partyOf(permits)
  // the party first: a day's work given to another company is thousands of rows that need no look at their records
  return (record, party) =>
    both(
      existing(record, type, at),
      either([
        ...(all ? [ALWAYS] : []),
        ...(partyId === null ? [] : [sql<boolean>`${party} = ${partyId}::uuid`]),
        ...(gives === null ? [] : [coversRow(gives, record, at)]),
      ]),
      coversRow(read, record, at),
    )
}
