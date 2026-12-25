// What the person of a request may do in the project, from the roles and the version the scope read
// in one row (decision 0014 §1, §11), and the record types the record functions work with (0019 §0).
// Compiling a definition takes about 25 ms, so the result is kept by the id of its version; a stored
// version never changes, so it never goes stale. Read only inside an open scope, that is after the
// database let the person in, and only for the version that is current: a version a transaction has
// just written could still be rolled back.
import {
  compileAccess,
  compileRecords,
  effectiveAccess,
  type Access,
  type AccessProblem,
  type CompiledAccess,
  type CompiledRecords,
  type IdleRule,
  type IgnoredRole,
  type RecordProblem,
} from '@qualitek/engine'
import type { JsonObject } from '@qualitek/definition'
import { sql, type ProjectScope, type ScopedDb } from '@qualitek/db/query'
import type { Logger } from '../../logger.ts'
import { DatabaseContractError, onlyRow } from '../../people/rows.ts'
import { isAccountOwner } from '../account-owner.ts'
import { createRecent } from './recent.ts'

/** Versions kept: about 1 MB each, and about 14 ms to read and compile one again. */
export const COMPILED_LIMIT = 50
/** Warnings remembered so that they are not written again. */
export const WARNED_LIMIT = 1000
/** Problems written in one log line; the line says how many there are. */
export const LOGGED_PROBLEMS = 20

export interface AccessReader {
  /** Null while the project has no definition: then there is no role to read a right from. */
  readonly read: (tx: ScopedDb, scope: ProjectScope) => Promise<Access | null>
  /** The record types of the version these rights were worked out from. */
  readonly models: (access: Access) => CompiledRecords
}

export interface AccessReaderOptions {
  readonly logger: Logger
  readonly limit?: number
  readonly warnedLimit?: number
  readonly compile?: (definition: JsonObject) => CompiledAccess
}

const isObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

async function readDocument(
  tx: ScopedDb,
  projectId: string,
  versionId: string,
): Promise<JsonObject> {
  const { rows } = await sql<{ document: unknown }>`
    select document from definition_version
     where project_id = ${projectId}::uuid and id = ${versionId}::uuid`.execute(tx)
  const { document } = onlyRow('definition_version', rows) as { document: unknown }
  if (!isObject(document)) {
    throw new DatabaseContractError('definition_version', 'a malformed document')
  }
  return document
}

/**
 * Ids of a definition, alone or as a path, and the one phrase of the engine's own. A broken
 * definition, or an old row, can hold any text where an id belongs; that text is not written.
 */
const ID_TEXT = /^(?:not an object|[a-z][a-z0-9_]*(?:(?:\.|: )[a-z][a-z0-9_]*)*)$/
const LOGGED_LENGTH = 200
const idText = (text: string): string =>
  text.length <= LOGGED_LENGTH && ID_TEXT.test(text) ? text : '(not an id)'

const problemForLog = (
  problem: AccessProblem | RecordProblem | IdleRule,
): Readonly<Record<string, string>> =>
  Object.fromEntries(
    Object.entries<string>({ ...problem }).map(([name, text]) => [name, idText(text)]),
  )

export function createAccessReader({
  logger,
  limit = COMPILED_LIMIT,
  warnedLimit = WARNED_LIMIT,
  compile = compileAccess,
}: AccessReaderOptions): AccessReader {
  const versions = createRecent<CompiledAccess>(limit)
  const warned = createRecent<true>(warnedLimit)
  /** By the rights, so that the two are of one version, and as long as anybody holds these. */
  const modelsOf = new WeakMap<CompiledAccess, CompiledRecords>()

  const logProblems = (
    message: string,
    version: { readonly projectId: string; readonly definitionVersionId: string },
    problems: readonly (AccessProblem | RecordProblem | IdleRule)[],
  ): void => {
    if (problems.length === 0) return
    logger.error(message, {
      ...version,
      count: problems.length,
      problems: problems.slice(0, LOGGED_PROBLEMS).map(problemForLog),
    })
  }

  const compiledOf = async (
    tx: ScopedDb,
    projectId: string,
    versionId: string,
  ): Promise<CompiledAccess> => {
    const known = versions.get(versionId)
    if (known !== undefined) return known
    const document = await readDocument(tx, projectId, versionId)
    // Another request may have compiled it while this one read the document.
    const meanwhile = versions.get(versionId)
    if (meanwhile !== undefined) return meanwhile
    const compiled = compile(document)
    const models = compileRecords(document)
    modelsOf.set(compiled, models)
    versions.set(versionId, compiled)
    const version = { projectId, definitionVersionId: versionId }
    logProblems('definition gives less than it says', version, compiled.problems)
    // Records of such a type are read; a request that writes one is answered with type_not_ready.
    logProblems('record types that are not as they should be', version, models.problems)
    // The records are written without them, and their table says that they are not applied (decision 0030 §1).
    logProblems('rules that look up a table and do not run', version, models.idleRules)
    return compiled
  }

  /**
   * Once for each version, person and role: such a role gives nothing until somebody changes it, and
   * the person goes on working. Remembered as it is written, so a long text costs no memory.
   */
  const warnOnce = (
    ids: {
      readonly userId: string
      readonly definitionVersionId: string
      readonly projectId: string
    },
    ignored: readonly IgnoredRole[],
  ): void => {
    const roles = ignored
      .map(({ role, reason }) => ({ role: idText(role), reason }))
      .filter(({ role }) => {
        const key = `${ids.definitionVersionId} ${ids.userId} ${role}`
        const known = warned.get(key) === true
        if (!known) warned.set(key, true)
        return !known
      })
    if (roles.length > 0) logger.warn('roles that give nothing', { ...ids, roles })
  }

  return {
    models: ({ compiled }) => {
      const models = modelsOf.get(compiled)
      if (models === undefined)
        throw new Error('access reader: rights that were not worked out here')
      return models
    },
    read: async (tx, scope) => {
      const { definitionVersionId, projectId, userId } = scope
      if (definitionVersionId === null) return null
      const compiled = await compiledOf(tx, projectId, definitionVersionId)
      const access = effectiveAccess(compiled, {
        accountOwner: isAccountOwner(scope.accountRole),
        isMember: scope.isMember,
        roleKeys: scope.roleKeys,
        partyId: scope.partyId,
        // Not asked here: a route that needs the level is of the kind `people` (decision 0014 §1).
        people: null,
      })
      warnOnce({ userId, projectId, definitionVersionId }, access.ignoredRoles)
      return access
    },
  }
}
