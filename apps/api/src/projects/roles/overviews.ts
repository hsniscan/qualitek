// What GET .../roles needs of a definition version besides the person: worked out once per version and
// kept, as the compiled rights are (access/access-reader.ts). A stored version never changes. Read
// only for the version that is in force, inside an open scope.
import type { JsonObject } from '@qualitek/definition'
import type { ProjectScope, ScopedDb } from '@qualitek/db/query'
import { roleOverview, type RoleComparison, type RoleOverview } from '@qualitek/engine'
import { createRecent } from '../access/recent.ts'
import { catalogOf, type Catalog } from './catalog.ts'
import { readDocument } from './change-sql.ts'
import { isOutdated } from './outdated.ts'

/**
 * Versions kept: three times as many as one person can open projects of his own (1 account of 10), so
 * going through them in a round works each out once, for a few people at the same time. With the three ready packages about 2.8 MB each, and
 * 4.6 MB with 50 roles, the most a project has: 140 MB at worst.
 */
export const OVERVIEW_LIMIT = 30
/**
 * Ways back kept, asked for only by a manager who does not own the account: about 1.5 MB each, and
 * 3.2 MB with 50 roles.
 */
export const UNDO_LIMIT = 10

export interface VersionView {
  readonly versionId: string
  readonly definition: JsonObject
  readonly overview: RoleOverview
  readonly catalog: Catalog
  /** Whether the definition passes no change any more; worked out when it is first asked. */
  readonly outdated: () => boolean
}

export interface Overviews {
  /** Null while the project has no definition. */
  readonly read: (tx: ScopedDb, scope: ProjectScope) => Promise<VersionView | null>
  /** What going back to `baseId` would be, the version this one was made from: a version has one. */
  readonly undoTo: (
    tx: ScopedDb,
    projectId: string,
    view: VersionView,
    baseId: string,
  ) => Promise<RoleComparison>
}

export function createOverviews(limit = OVERVIEW_LIMIT): Overviews {
  const versions = createRecent<VersionView>(limit)
  const undone = createRecent<RoleComparison>(UNDO_LIMIT)
  return {
    undoTo: async (tx, projectId, { versionId, overview }, baseId) => {
      const known = undone.get(versionId)
      if (known !== undefined) return known
      const made = overview.undoTo(await readDocument(tx, projectId, baseId))
      undone.set(versionId, made)
      return made
    },
    read: async (tx, { projectId, definitionVersionId: versionId }) => {
      if (versionId === null) return null
      const known = versions.get(versionId)
      if (known !== undefined) return known
      const definition = await readDocument(tx, projectId, versionId)
      const overview = roleOverview(definition)
      let outdated: boolean | undefined
      const made = {
        versionId,
        definition,
        overview,
        catalog: catalogOf(definition, overview.actions),
        outdated: () => (outdated ??= isOutdated(definition)),
      }
      versions.set(versionId, made)
      return made
    },
  }
}
