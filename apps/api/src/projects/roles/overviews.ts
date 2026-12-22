// What GET .../roles needs of a definition version besides the person: worked out once per version and
// kept, as the compiled rights are (access/access-reader.ts). A stored version never changes. Read
// only for the version that is in force, inside an open scope.
import type { JsonObject } from '@qualitek/definition'
import type { ProjectScope, ScopedDb } from '@qualitek/db/query'
import { roleOverview, type RoleComparison, type RoleOverview } from '@qualitek/engine'
import { createRecent } from '../access/recent.ts'
import { catalogOf, type Catalog } from './catalog.ts'
import { readDocument } from './change-sql.ts'

/**
 * Versions kept, as many as of the compiled rights: a person can go through his projects in a round.
 * About 2.5 MB each for the three ready packages.
 */
export const OVERVIEW_LIMIT = 50
/** Ways back kept: about 5 MB each, and asked for only by a manager who does not own the account. */
export const UNDO_LIMIT = 10

export interface VersionView {
  readonly versionId: string
  readonly definition: JsonObject
  readonly overview: RoleOverview
  readonly catalog: Catalog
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
      const made = {
        versionId,
        definition,
        overview,
        catalog: catalogOf(definition, overview.actions),
      }
      versions.set(versionId, made)
      return made
    },
  }
}
