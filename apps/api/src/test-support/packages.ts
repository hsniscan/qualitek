// A small made-up package catalog for tests that do not need the repository's packages (rule 9):
// nothing is read from disk, composed or validated. The real catalog is used only where the real
// definition matters, once per test file.
import { EMPTY_INSTALL_BASE, installPatch, type JsonObject } from '@qualitek/definition'
import type { CatalogPackage, PackageCatalog } from '../packages/catalog.ts'
import { createInstallCache } from '../packages/install-cache.ts'
import {
  PLACEHOLDER_NAME,
  type InstallEntry,
  type InstallOutcome,
} from '../packages/install-compute.ts'
import { createRateLimiter } from '../packages/rate-limit.ts'
import type { PackagesDeps } from '../packages/setup.ts'

const fakePackage = (id: string, requires: readonly string[]): CatalogPackage => ({
  id,
  version: '1.0.0',
  kind: 'discipline',
  label: { tr: `${id} paketi`, en: `${id} package` },
  requires,
  sha256: id.padEnd(64, '0'),
  source: { id, folder: `<pk>/${id}`, missing: true },
})

/** base; middle requires base; top requires both. */
export const TEST_CATALOG: PackageCatalog = {
  order: ['base', 'middle', 'top'],
  byId: new Map(
    [
      fakePackage('base', []),
      fakePackage('middle', ['base']),
      fakePackage('top', ['base', 'middle']),
    ].map((p) => [p.id, p]),
  ),
}

/** A role with the three fields that make an admin role; its id is made up. */
const ADMIN_ROLE = { definition: 'edit', manage_users: true, party_scope: 'all' }

/**
 * What installing `ids` would write: a definition shaped like a real one, not a valid one. `parts`
 * are parts of the definition besides the roles.
 */
export function fakeEntry(
  ids: readonly string[],
  sizeBytes = 1000,
  roles: JsonObject = { sample_admin: ADMIN_ROLE },
  parts: JsonObject = {},
): InstallEntry {
  const base = EMPTY_INSTALL_BASE['project'] as JsonObject
  const packages = Object.fromEntries(
    ids.map((id) => [id, { version: '1.0.0', kind: 'discipline', label: { tr: id, en: id } }]),
  )
  const definition: JsonObject = {
    ...EMPTY_INSTALL_BASE,
    ...parts,
    project: { ...base, name: PLACEHOLDER_NAME, languages: ['tr', 'en'], packages },
    roles,
  }
  return {
    definition,
    patch: installPatch(definition),
    impact: { parts: [], counts: { added: 0, changed: 0, removed: 0 }, approvalRemoved: [] },
    adminRoles: ['sample_admin'],
    packages: ids.map((id) => ({ id, version: '1.0.0', sha256: id.padEnd(64, '0') })),
    sizeBytes,
  }
}

export interface CountingCompute {
  readonly compute: (ids: readonly string[]) => InstallOutcome
  /** The sets computed so far, each joined with `,`. */
  readonly sets: string[]
}

/** Stands in for computeInstall and records every set it is asked for. */
export function countingCompute(
  outcome: (ids: readonly string[]) => InstallOutcome = (ids) => ({
    kind: 'ready',
    entry: fakeEntry(ids),
  }),
): CountingCompute {
  const sets: string[] = []
  return {
    sets,
    compute: (ids) => {
      sets.push(ids.join(','))
      return outcome(ids)
    },
  }
}

export const testPackagesDeps = (over: Partial<PackagesDeps> = {}): PackagesDeps => ({
  catalog: TEST_CATALOG,
  installs: createInstallCache({ compute: countingCompute().compute }),
  limiter: createRateLimiter({ now: () => performance.now() }),
  ...over,
})
