// Everything the package routes need, built once at startup (decision 0012 §1, §3): the catalog,
// the cache filled by the startup check and the per-person request limit. Handed to createApp;
// tests build their own.
import { readSample, type Sample } from '../demo/sample.ts'
import { loadCatalog, CatalogError, requiredClosure, type PackageCatalog } from './catalog.ts'
import { createInstallCache, type InstallCache } from './install-cache.ts'
import { computeInstall, type InstallOutcome } from './install-compute.ts'
import { createRateLimiter, type RateLimiter } from './rate-limit.ts'

export interface PackagesDeps {
  readonly catalog: PackageCatalog
  readonly installs: InstallCache
  readonly limiter: RateLimiter
}

/** The dependencies for a catalog, with an empty cache. */
export const packagesDeps = (catalog: PackageCatalog): PackagesDeps => ({
  catalog,
  installs: createInstallCache({ compute: (ids) => computeInstall(catalog, ids) }),
  limiter: createRateLimiter({ now: () => performance.now() }),
})

export interface CheckedSet {
  readonly packages: string
  readonly ms: number
}

/** Refusals that leave a set composed and valid: it can be offered, not installed on its own. */
const STILL_VALID: ReadonlySet<string> = new Set(['no_admin_role', 'definition_too_large'])

function broken(outcome: InstallOutcome): string | undefined {
  if (outcome.kind === 'internal') {
    const { reason, trace } = outcome
    return [reason, ...(trace === undefined ? [] : [trace.message, ...trace.at])].join('\n    ')
  }
  if (outcome.kind === 'ready') return undefined
  const problems = outcome.problems.filter((p) => !STILL_VALID.has(p.code))
  if (problems.length === 0) return undefined
  const places = outcome.logged.map((p) => `${p.code} ${p.where}`.trim())
  return [...problems.map((p) => JSON.stringify(p)), ...places].join('\n  - ')
}

/**
 * The startup check: each package with everything it requires is composed and validated, and the
 * result stays in the cache for good. Throws CatalogError when a set fails; the server then does
 * not start. Returns how long each set took.
 */
export function checkCatalog(deps: PackagesDeps): readonly CheckedSet[] {
  return deps.catalog.order.map((id) => {
    const ids = requiredClosure(deps.catalog, id)
    const start = performance.now()
    const problem = broken(deps.installs.pin(ids))
    if (problem !== undefined) {
      const version = deps.catalog.byId.get(id)?.version ?? ''
      throw new CatalogError(
        `${id}@${version}: paket gerektirdikleriyle birleştirilemedi ya da doğrulanamadı / the ` +
          `package does not compose or validate with what it requires:\n  - ${problem}`,
      )
    }
    return { packages: ids.join(','), ms: Math.round(performance.now() - start) }
  })
}

export type PackagesStartup =
  | {
      readonly ok: true
      readonly deps: PackagesDeps
      readonly checked: readonly CheckedSet[]
      /** What a trial project is filled with; null when the folder has none. */
      readonly sample: Sample | null
    }
  | { readonly ok: false; readonly message: string }

/** Loads the catalog and the sample and runs the startup check; `dir` is PACKAGES_DIR when it is set. */
export function preparePackages(dir?: string): PackagesStartup {
  try {
    const deps = packagesDeps(loadCatalog(dir))
    return { ok: true, deps, checked: checkCatalog(deps), sample: readSample(deps.catalog, dir) }
  } catch (error) {
    if (error instanceof CatalogError) return { ok: false, message: error.message }
    throw error
  }
}
