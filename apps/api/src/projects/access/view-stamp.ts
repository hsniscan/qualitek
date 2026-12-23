// The stamp of what a person is shown (decision 0021 §3, "görüş damgası"): the same as long as the
// same person sees the same project the same way. The page only compares it: an answer with another
// one means that what it holds was read with rights that are no longer these. It is made here and
// nowhere else, for the definition of a view as for its rows and their number.
//
// It also changes with the program: a part of it that starts to run and another form of the answers
// change what is shown without a change of the definition.
//
// It speaks of the person, not of the rows: a piece of work that is given to them or taken back
// leaves it as it is.
import { createHash } from 'node:crypto'
import { sql, type ProjectScope, type ScopedDb } from '@qualitek/db/query'
import { ANSWER_FORM, RUNS, type Runs } from '@qualitek/engine'
import { onlyRow } from '../../people/rows.ts'
import { isAccountOwner } from '../account-owner.ts'

export type Stamped = Pick<
  ProjectScope,
  | 'projectId'
  | 'userId'
  | 'definitionVersionId'
  | 'isMember'
  | 'roleKeys'
  | 'partyId'
  | 'accountRole'
>

/** The roles of a membership that has ended do not count (decision 0014 §2). */
const rolesOf = ({ isMember, roleKeys }: Stamped): readonly string[] =>
  isMember ? [...new Set(roleKeys)].toSorted() : []

/** What of the program decides on the answers. */
export interface Program {
  readonly form: number
  readonly runs: Runs
}
const PROGRAM: Program = { form: ANSWER_FORM, runs: RUNS }

export function stampOf(
  who: Stamped,
  partyKind: string | null,
  { form, runs }: Program = PROGRAM,
): string {
  const { projectId, userId, definitionVersionId, partyId, accountRole } = who
  const seen = [
    ...[projectId, userId, definitionVersionId, rolesOf(who)],
    ...[partyId, partyKind, isAccountOwner(accountRole)],
    ...[form, runs],
  ]
  return createHash('sha256').update(JSON.stringify(seen)).digest('hex')
}

/** The kind of the person's party is the one thing the scope has not read. */
export async function readStamp(tx: ScopedDb, scope: ProjectScope): Promise<string> {
  const { projectId, partyId } = scope
  if (partyId === null) return stampOf(scope, null)
  const { rows } = await sql<{ kind: unknown }>`
    select kind from party where project_id = ${projectId}::uuid and id = ${partyId}::uuid`.execute(
    tx,
  )
  const { kind } = onlyRow('party', rows) as { kind: unknown }
  if (typeof kind !== 'string') throw new Error('the party of a person has no kind')
  return stampOf(scope, kind)
}
