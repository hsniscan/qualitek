/**
 * Which records or companies a text of a file may mean, for the person to choose among them, and what a column names that
 * only stands in the number (a person need not be allowed to write it to find their own records by it). The records are
 * found by read/called.ts.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { circleOf } from '../../access/actor.ts'
import { seesOtherParties } from '../../access/people-of-records.ts'
import { ALWAYS, both, inProject, NEVER } from '../../access/sql-parts.ts'
import type { RecordField } from '../model/types.ts'
import { compared, recordsCalled } from '../read/called.ts'
import type { CalledAsked } from '../read/called.ts'
import type { RecordWriter } from '../write/writer.ts'

/**
 * The companies the person is told of beside the records of a type: those a filter offers them (field-options.ts), and
 * every one where they may write the field. That there is another one is told by nothing.
 */
export interface PartiesAsked {
  readonly type: string
  readonly mayWrite: boolean
}
const partiesTold = (
  { access }: RecordWriter,
  { type, mayWrite }: PartiesAsked,
): ReturnType<typeof circleOf> => {
  const circle = circleOf({ access, seesPeople: seesOtherParties(access, type) })
  return { ...circle, everybody: circle.everybody || mayWrite }
}
export function isPartyTold(writer: RecordWriter, asked: PartiesAsked, id: string): boolean {
  const { everybody, partyId } = partiesTold(writer, asked)
  return everybody || partyId === id
}

async function partiesCalled(
  tx: ScopedDb,
  writer: RecordWriter,
  told: PartiesAsked,
  asked: readonly CalledAsked[],
): Promise<readonly (readonly string[])[]> {
  const { everybody, partyId } = partiesTold(writer, told)
  const own = partyId === null ? NEVER : sql<boolean>`p.id = ${partyId}::uuid`
  const { rows } = await sql<{ id: string; name: string }>`
    select p.id, p.name from party p
     where ${both(inProject('p', writer.at), everybody ? ALWAYS : own)} and p.closed_at is null order by p.name, p.id`.execute(
    tx,
  )
  return asked.map(({ text }) =>
    rows.filter(({ name }) => compared(name) === compared(text)).map(({ id }) => id),
  )
}

/** For each text the ids of those the person sees that are called so. */
export const called = (
  tx: ScopedDb,
  writer: RecordWriter,
  field: RecordField,
  told: PartiesAsked,
  asked: readonly CalledAsked[],
): Promise<readonly (readonly string[])[]> =>
  field.type === 'link'
    ? recordsCalled(tx, writer, field, asked, 'first')
    : partiesCalled(tx, writer, told, asked)
