// The functions of the routes that write records (decision 0019 §4), bound as those that read are
// (record-functions.ts).
import {
  createRecords,
  queryPath,
  readRecord,
  readRecords,
  recordWriter,
  type Created,
  type ReadRecord,
  type RecordGrant,
} from '@qualitek/engine'
import type { RecordRouteDeps } from '../projects/project-route.ts'
import type { CreateInput } from './write-input.ts'

export interface RecordWriteFunctions {
  /** Opens records of the type of the grant, in one operation. */
  readonly open: (grant: RecordGrant<'create'>, input: CreateInput) => Promise<Created>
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
}

export const recordWriteFunctions: RecordRouteDeps<RecordWriteFunctions>['records'] = (
  tx,
  scope,
  { access, models },
) => {
  const reader = { access, models, userId: scope.userId, at: { projectId: scope.projectId } }
  return {
    open: ({ type }, { requestId, person, records }) =>
      createRecords(tx, recordWriter(scope, { access, models }), {
        ...{ requestId, person },
        rows: records.map(({ id, values }) => ({ type, id, values })),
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
  }
}
