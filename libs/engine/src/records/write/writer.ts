/** Who writes, in which project and by which version of the definition (decision 0019 §4). */
import type { ProjectScope } from '@qualitek/db/query'
import type { Access } from '../../access/types.ts'
import type { CompiledRecords } from '../model/types.ts'
import { creatingParty } from '../party-columns.ts'

export interface RecordWriter {
  readonly access: Access
  readonly models: CompiledRecords
  readonly at: { readonly accountId: string; readonly projectId: string }
  readonly userId: string
  /** The company the person works for today: of the operation, and of what it opens. */
  readonly partyId: string | null
  /** The version that was read under the lock of the project. */
  readonly definitionVersionId: string
}

/** `access` and `models` are those of the version of the scope: the gate of the route asked for them under its lock. */
export function recordWriter(
  scope: ProjectScope,
  { access, models }: Pick<RecordWriter, 'access' | 'models'>,
): RecordWriter {
  const definitionVersionId = scope.locked?.definitionVersionId ?? null
  if (definitionVersionId === null)
    throw new Error('records: writing needs a scope that locks a project with a definition')
  return {
    ...{ access, models, definitionVersionId },
    at: { accountId: scope.accountId, projectId: scope.projectId },
    userId: scope.userId,
    partyId: creatingParty(scope),
  }
}
