// The functions of the routes that write records (decision 0019 §4), bound as those that read are
// (record-functions.ts).
import {
  queryPath,
  readLinkedBy,
  readRecord,
  readRecords,
  recordWriter,
  writeRecords,
  type LinkedBy,
  type ReadRecord,
  type RecordGrant,
  type Wrote,
} from '@qualitek/engine'
import type { RecordRouteDeps } from '../projects/project-route.ts'
import type { WriteInput } from './write-input.ts'

/** The right to write some record of a type: of each record the engine asks again, under its lock. */
export type WriteGrant = RecordGrant<'create'> | RecordGrant<'update'> | RecordGrant<'delete'>

export interface RecordWriteFunctions {
  /** Opens, changes, deletes and brings back records of the type of the grant, in one operation. */
  readonly write: (grant: WriteGrant, input: WriteInput) => Promise<Wrote>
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
    write: ({ type }, { requestId, person, records }) =>
      writeRecords(tx, recordWriter(scope, { access, models }), {
        ...{ requestId, person, rows: records.map((record) => ({ type, ...record })) },
      }),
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
    linkedBy: (id) => readLinkedBy(tx, reader, id),
  }
}
