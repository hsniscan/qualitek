// What GET .../roles needs of a definition version besides the person: worked out once per version and
// kept, as the compiled rights are (access/access-reader.ts). A stored version never changes. Read
// only for the version that is in force, inside an open scope.
import type { JsonObject } from '@qualitek/definition'
import type { ProjectScope, ScopedDb } from '@qualitek/db/query'
import { roleOverview, type RoleOverview } from '@qualitek/engine'
import { createRecent } from '../access/recent.ts'
import { catalogOf, type Catalog } from './catalog.ts'
import { readDocument } from './change-sql.ts'

/** Versions kept: only a few projects have their roles looked at in the same hour, and each is large. */
export const OVERVIEW_LIMIT = 10

export interface VersionView {
  readonly versionId: string
  readonly definition: JsonObject
  readonly overview: RoleOverview
  readonly catalog: Catalog
}

export interface Overviews {
  /** Null while the project has no definition. */
  readonly read: (tx: ScopedDb, scope: ProjectScope) => Promise<VersionView | null>
}

export function createOverviews(limit = OVERVIEW_LIMIT): Overviews {
  const versions = createRecent<VersionView>(limit)
  return {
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
