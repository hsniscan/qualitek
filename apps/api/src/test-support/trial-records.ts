// Record routes for the tests: no real one exists yet (İş 5). The functions here stand in for the
// real record functions and are made like them: bound to the transaction of one request, each asks
// for a grant, and none hands the transaction on. Every value is made up (rule 9).
import { randomUUID } from 'node:crypto'
import type { RecordGrant } from '@qualitek/engine'
import { sql, type ProjectScope, type ScopedDb } from '@qualitek/db/query'
import type { RecordRouteDeps } from '../projects/project-route.ts'

export interface TrialRecords {
  /** Writes a record under the version its grant was worked out from; answers its id. */
  readonly insert: (grant: RecordGrant<'create'>) => Promise<string>
  /** How many records of the type the project has. */
  readonly count: (grant: RecordGrant<'read'>) => Promise<number>
}

export const trialRecords: RecordRouteDeps<TrialRecords>['records'] = (
  tx: ScopedDb,
  scope: ProjectScope,
) => ({
  insert: async (grant) => {
    const id = randomUUID()
    const { accountId, projectId, userId, definitionVersionId } = scope
    await sql`
      insert into operation (account_id, project_id, kind, actor_id, created_by)
      values (${accountId}, ${projectId}, 'edit', ${userId}, ${userId})`.execute(tx)
    await sql`
      insert into record (id, account_id, project_id, type, key, definition_version_id,
                          created_by, updated_by)
      values (${id}, ${accountId}, ${projectId}, ${grant.type}, ${id}, ${definitionVersionId},
              ${userId}, ${userId})`.execute(tx)
    return id
  },
  count: async (grant) => {
    const { rows } = await sql<{ n: number }>`
      select count(*)::int as n from record
       where project_id = ${scope.projectId}::uuid and type = ${grant.type}`.execute(tx)
    return rows[0]?.n ?? 0
  },
})
