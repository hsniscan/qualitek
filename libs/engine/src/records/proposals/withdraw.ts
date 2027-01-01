/**
 * Whoever asked for a value takes it back (decision 0034 §7); nobody else does, of their own company either. It changes no
 * record, so there is no operation.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import type { RecordGrant } from '../../access/grant.ts'
import type { RecordWriter } from '../write/writer.ts'
import { lockProposals, withdrawOpen } from './close.ts'
import { askedByThem } from './read.ts'

export interface WithdrawAsked {
  /** On whose behalf the client sends it. */
  readonly person: string
  readonly ids: readonly string[]
}

export type ProposalsWithdrawn =
  | { readonly outcome: 'person_changed' }
  | {
      readonly outcome: 'withdrawn'
      /**
       * Those that were taken back before too: an answer that was lost is asked for again, and another value of their
       * side may have taken the place of one.
       */
      readonly withdrawn: readonly string[]
      /**
       * `not_found`: there is none, it is somebody else's, or the person does not see its record or its field any more;
       * which of them is not said. `decided`: somebody said yes or no before.
       */
      readonly skipped: readonly { readonly id: string; readonly code: 'not_found' | 'decided' }[]
    }

export async function withdrawProposals(
  tx: ScopedDb,
  writer: RecordWriter,
  grant: RecordGrant<'read'>,
  { person, ids }: WithdrawAsked,
): Promise<ProposalsWithdrawn> {
  const { userId } = writer
  if (person !== userId) return { outcome: 'person_changed' }
  const own = sql<boolean>`v.created_by = ${userId}::uuid`
  await lockProposals(tx, writer, sql<boolean>`v.id = any (${ids}::uuid[]) and ${own}`)
  const found = new Map((await askedByThem(tx, writer, grant, ids)).map((one) => [one.id, one]))
  const open = [...found.values()].flatMap(({ id, isOpen }) => (isOpen ? [id] : []))
  if (open.length > 0) await withdrawOpen(tx, writer, sql<boolean>`v.id = any (${open}::uuid[])`)
  const isBack = (id: string): boolean => {
    const one = found.get(id)
    return one !== undefined && (one.isOpen || one.isBack)
  }
  return {
    outcome: 'withdrawn',
    withdrawn: ids.filter(isBack),
    skipped: ids.flatMap((id) =>
      isBack(id) ? [] : [{ id, code: found.has(id) ? 'decided' : 'not_found' } as const],
    ),
  }
}
