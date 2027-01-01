/**
 * The second part of a write: the operation its changes belong to (decision 0019 §4 step 8). Opened once every lock is
 * there, so that the ids of operations stand in the order their records were written in (0014 §9). An import, and
 * texts that are linked part by part, go on with their operation in later transactions.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { inProject } from '../../access/sql-parts.ts'
import { restarting } from './restart.ts'
import type { RecordWriter } from './writer.ts'

export type OperationKind = 'edit' | 'bulk_edit' | 'import' | 'rule_apply' | 'revert'

export interface NewOperation {
  readonly kind: OperationKind
  /** Of the client; null: nobody sends it again. */
  readonly requestId: string | null
  /** Where an import came from; of 'rule_apply' the table of the rules. */
  readonly sourceRef?: string
  /** The operation a revert undoes. */
  readonly reverts?: string
  /** Which of the undoings of one upload it is: whoever goes on with that of somebody else opens the next (0044). */
  readonly revertPart?: number
}

/** Rows may be written into it, in the transaction that opened it or went on with it. Made here only. */
export class OpenedOperation {
  readonly #tx: ScopedDb
  readonly id: string
  readonly kind: OperationKind

  constructor(tx: ScopedDb, { id, kind }: { readonly id: string; readonly kind: OperationKind }) {
    this.#tx = tx
    this.id = id
    this.kind = kind
  }

  isOf(tx: ScopedDb): boolean {
    return this.#tx === tx
  }
}

export function openOperation(
  tx: ScopedDb,
  { at, userId, partyId, definitionVersionId }: RecordWriter,
  { kind, requestId, sourceRef, reverts, revertPart = 0 }: NewOperation,
): Promise<OpenedOperation> {
  return restarting(async () => {
    const { rows } = await sql<{ id: string }>`
      insert into operation (account_id, project_id, kind, actor_id, actor_party_id, definition_version_id,
                             request_id, source_ref, reverts_operation_id, revert_part,
                             created_by)
      values (${at.accountId}::uuid, ${at.projectId}::uuid, ${kind}, ${userId}::uuid, ${partyId}::uuid,
              ${definitionVersionId}::uuid, ${requestId}::uuid, ${sourceRef ?? null}, ${reverts ?? null}::uuid,
              ${revertPart}, ${userId}::uuid)
      returning id`.execute(tx)
    const [row] = rows
    if (row === undefined) throw new Error('records: no operation')
    return new OpenedOperation(tx, { id: row.id, kind })
  })
}

export type Resumed =
  | { readonly ok: true; readonly operation: OpenedOperation }
  /**
   * `not_resumable`: there is none, somebody else's, of another kind, or undone. `party_changed`, `definition_changed`: the
   * operation says for whom and by which version its records were written, and that would no longer be true.
   */
  | { readonly ok: false; readonly code: 'not_resumable' | 'party_changed' | 'definition_changed' }

/**
 * Goes on with an import, with the undoing of one, or with texts that are linked part by part (bind-texts.ts). Called before the records are locked: undoing an operation begins with its row as well, so
 * the two never wait for each other in a circle, and one that was undone gets no more rows.
 */
export function resumeOperation(
  tx: ScopedDb,
  { at, userId, partyId, definitionVersionId }: RecordWriter,
  id: string,
  kind: 'import' | 'revert' | 'bulk_edit' = 'import',
): Promise<Resumed> {
  return restarting(async () => {
    const { rows } = await sql<{ party: string | null; version: string | null }>`
      select o.actor_party_id as party, o.definition_version_id as version from operation o
       where o.id = ${id}::uuid and ${inProject('o', at)} and o.kind = ${kind} and o.actor_id = ${userId}::uuid
         for no key update nowait`.execute(tx)
    const [found] = rows
    // asked after the lock: who undid it held the row until then
    const undone = await sql`
      select 1 from operation u where u.reverts_operation_id = ${id}::uuid and ${inProject('u', at)}`.execute(
      tx,
    )
    if (found === undefined || undone.rows.length > 0) return { ok: false, code: 'not_resumable' }
    if (found.party !== partyId) return { ok: false, code: 'party_changed' }
    if (found.version !== definitionVersionId) return { ok: false, code: 'definition_changed' }
    return { ok: true, operation: new OpenedOperation(tx, { id, kind }) }
  })
}
