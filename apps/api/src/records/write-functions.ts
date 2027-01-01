// The functions of the routes that write records (decision 0019 §4), bound as those that read are
// (record-functions.ts).
import {
  acceptProposals,
  applyFills,
  bindTexts,
  queryPath,
  readLinkedBy,
  readRecord,
  readRecords,
  recordWriter,
  rejectProposals,
  undoOperation,
  withdrawProposals,
  writeRecords,
  type AcceptAsked,
  type Accepted,
  type AppliedFills,
  type BoundTexts,
  type FillsAskedFor,
  type LinkedBy,
  type ProposalsWithdrawn,
  type ReadRecord,
  type RecordGrant,
  type RejectAsked,
  type Rejected,
  type TextsToBind,
  type UndoAsked,
  type Undid,
  type WithdrawAsked,
  type Wrote,
} from '@qualitek/engine'
import type { RecordRouteDeps } from '../projects/project-route.ts'
import type { TypedInput } from './write-input.ts'

/** The right to write some record of a type: of each record the engine asks again, under its lock. */
export type WriteGrant = RecordGrant<'create'> | RecordGrant<'update'> | RecordGrant<'delete'>

/** What one request does; each record says its type. */
export interface WriteAsked {
  readonly requestId: string
  readonly person: string
  readonly records: readonly TypedInput[]
}

export interface RecordWriteFunctions {
  /** Opens, changes, deletes and brings back records of the types of the grants, in one operation. */
  readonly write: (grants: readonly WriteGrant[], asked: WriteAsked) => Promise<Wrote>
  /**
   * Those of the records the person sees as they are now. `columns`: paths of a view; one that is
   * unknown or closed to the person is left out and never a reason to refuse what was written. Null:
   * every field.
   */
  readonly now: (
    type: string,
    ids: readonly string[],
    columns: readonly string[] | null,
  ) => Promise<readonly ReadRecord[]>
  /** Undoes an operation; the engine asks for the rights to everything it did. */
  readonly undo: (asked: Omit<UndoAsked, 'people'>) => Promise<Undid>
  /** Puts the rules of a table to the records that stand; the engine asks for the rights to all of them. */
  readonly applyFills: (asked: FillsAskedFor) => Promise<AppliedFills>
  /** Links a text on many records; the engine asks for the field and for each record. */
  readonly bindTexts: (asked: TextsToBind) => Promise<BoundTexts>
  /** The yes and the no to what waits (decision 0034 §7); null: they see none of it. */
  readonly accept: (type: string, asked: AcceptAsked) => Promise<Accepted | null>
  readonly reject: (type: string, asked: RejectAsked) => Promise<Rejected | null>
  /** Takes back what the person has asked for and nobody has decided (decision 0034 §7); null: they see none of it. */
  readonly withdraw: (type: string, asked: WithdrawAsked) => Promise<ProposalsWithdrawn | null>
  /** What the records are called, of those the person sees, there or in the bin. */
  readonly names: (type: string, ids: readonly string[]) => Promise<ReadonlyMap<string, string>>
  /** Who points to a record that was not deleted for that reason. */
  readonly linkedBy: (id: string) => Promise<LinkedBy>
}

export const recordWriteFunctions: RecordRouteDeps<RecordWriteFunctions>['records'] = (
  tx,
  scope,
  { access, models },
) => {
  const reader = { access, models, userId: scope.userId, at: { projectId: scope.projectId } }
  return {
    write: (grants, { requestId, person, records: rows }) => {
      const granted = new Set(grants.map(({ type }) => type))
      if (rows.some(({ type }) => !granted.has(type)))
        throw new Error('records: a write of a type nobody asked the right for')
      return writeRecords(tx, recordWriter(scope, { access, models }), { requestId, person, rows })
    },
    now: async (type, ids, columns) => {
      const grant = access.record(type, 'read')
      if (grant === null || ids.length === 0) return []
      if (columns !== null) {
        const seen = columns.filter((path) => queryPath(access, grant, path) !== null)
        return readRecords(tx, reader, grant, ids, seen)
      }
      const [id = '', ...more] = ids
      if (more.length > 0) return readRecords(tx, reader, grant, ids)
      const record = await readRecord(tx, reader, grant, id)
      return record === null ? [] : [record]
    },
    undo: (asked) => {
      const writer = recordWriter(scope, { access, models })
      return undoOperation(tx, writer, { ...asked, people: access.people })
    },
    applyFills: (asked) => applyFills(tx, recordWriter(scope, { access, models }), asked),
    bindTexts: (asked) => bindTexts(tx, recordWriter(scope, { access, models }), asked),
    accept: async (type, asked) => {
      const grant = access.record(type, 'read')
      const writer = recordWriter(scope, { access, models })
      return grant && acceptProposals(tx, writer, grant, asked)
    },
    reject: async (type, asked) => {
      const grant = access.record(type, 'read')
      const writer = recordWriter(scope, { access, models })
      return grant && rejectProposals(tx, writer, grant, asked)
    },
    withdraw: async (type, asked) => {
      const grant = access.record(type, 'read')
      const writer = recordWriter(scope, { access, models })
      return grant && withdrawProposals(tx, writer, grant, asked)
    },
    names: async (type, ids) => {
      const read = access.record(type, 'read')
      const bin = access.record(type, 'delete')
      if (read === null || ids.length === 0) return new Map()
      const found = [
        ...(await readRecords(tx, reader, read, ids, [])),
        ...(bin === null ? [] : await readRecords(tx, reader, read, ids, [], bin)),
      ]
      return new Map(found.flatMap(({ id, key }) => (key === null ? [] : [[id, key]])))
    },
    linkedBy: (id) => readLinkedBy(tx, reader, id),
  }
}
