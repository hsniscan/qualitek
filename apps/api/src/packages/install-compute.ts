// The heavy, synchronous part of an installation (decision 0012 §3): compose the packages with the
// server's skeleton, turn the result into the install patch, prove once that the patch replays to
// the same valid definition, and freeze everything. Done once per package set (install-cache.ts);
// a request only puts the project's name into a shallow copy (withProjectName).
import { isDeepStrictEqual } from 'node:util'
import {
  adminRoleKeys,
  applyPatch,
  ComposeError,
  composeProject,
  deepFreeze,
  EMPTY_INSTALL_BASE,
  installPatch,
  writeJson,
  type DefinitionError,
  type DefinitionPatch,
  type JsonObject,
  type PatchImpact,
} from '@qualitek/definition'
import { catalogPackage, type PackageCatalog } from './catalog.ts'
import { rejectionOf, type InstallProblem, type Rejection } from './install-problems.ts'

/** Largest definition an installation may write, as writeJson prints it. */
export const MAX_DEFINITION_BYTES = 2 * 1024 * 1024

/** Stands for the project's name until the request puts the real one in. */
export const PLACEHOLDER_NAME = '-'

export interface InstalledPackage {
  readonly id: string
  readonly version: string
  readonly sha256: string
}

/** Everything an installation of one package set writes, with the placeholder name. Deeply frozen. */
export interface InstallEntry {
  readonly definition: JsonObject
  readonly patch: DefinitionPatch
  readonly impact: PatchImpact
  /** Never empty: a set without an admin role is rejected. */
  readonly adminRoles: readonly string[]
  /** In catalog order. */
  readonly packages: readonly InstalledPackage[]
  readonly sizeBytes: number
}

export type InstallOutcome =
  | { readonly kind: 'ready'; readonly entry: InstallEntry }
  | ({ readonly kind: 'rejected' } & Rejection)
  /** The server's own fault (the patch does not reproduce the definition); answered with 500. */
  | { readonly kind: 'internal'; readonly reason: string }

/** The one skeleton the server composes with (decision 0012 §3). */
const serverSkeleton = (ids: readonly string[]): JsonObject => ({
  project: { name: PLACEHOLDER_NAME, languages: ['tr', 'en'], parties: [] },
  packages: [...ids],
})

const rejected = (errors: readonly DefinitionError[]): InstallOutcome => ({
  kind: 'rejected',
  ...rejectionOf(errors.filter((e) => e.kind !== 'info')),
})

function outcomeOf(catalog: PackageCatalog, ids: readonly string[]): InstallOutcome {
  const packages = ids.map((id) => catalogPackage(catalog, id))
  let definition: JsonObject
  try {
    definition = composeProject(
      serverSkeleton(ids),
      packages.map((p) => p.source),
    )
  } catch (error) {
    if (error instanceof ComposeError) return rejected(error.problems)
    throw error
  }
  const patch = installPatch(definition)
  const applied = applyPatch(EMPTY_INSTALL_BASE, patch)
  if (!applied.ok) {
    // A problem of the patch itself is ours; a problem of the definition is the packages'.
    return applied.errors.some((e) => e.kind === 'patch')
      ? { kind: 'internal', reason: 'patch_refused' }
      : rejected(applied.errors)
  }
  if (!isDeepStrictEqual(applied.definition, definition)) {
    return { kind: 'internal', reason: 'patch_differs' }
  }

  const adminRoles = adminRoleKeys(definition)
  const sizeBytes = Buffer.byteLength(writeJson(definition), 'utf8')
  const problems: InstallProblem[] = [
    ...(adminRoles.length === 0 ? [{ code: 'no_admin_role' as const }] : []),
    ...(sizeBytes > MAX_DEFINITION_BYTES ? [{ code: 'definition_too_large' as const }] : []),
  ]
  if (problems.length > 0) return { kind: 'rejected', problems, logged: [] }
  return {
    kind: 'ready',
    entry: deepFreeze({
      definition,
      patch,
      impact: applied.impact,
      adminRoles,
      packages: packages.map(({ id, version, sha256 }) => ({ id, version, sha256 })),
      sizeBytes,
    }),
  }
}

/**
 * What installing `ids` (in catalog order) gives. Never throws: an unexpected error is a server
 * fault that would repeat for the same set, so it is a result like the others and the set is not
 * computed again for every request.
 */
export function computeInstall(catalog: PackageCatalog, ids: readonly string[]): InstallOutcome {
  try {
    return outcomeOf(catalog, ids)
  } catch (error) {
    return { kind: 'internal', reason: error instanceof Error ? error.name : 'unknown' }
  }
}

const NAME_PATH = '/project/name'

export interface NamedInstall {
  readonly definition: JsonObject
  readonly patch: DefinitionPatch
}

/**
 * The entry with the project's name in place of the placeholder: shallow copies, everything else
 * shared with the cache. The validator checks a name only against the schema (text, not empty) and
 * the database keeps project names between 1 and 120 characters, so the name cannot make a valid
 * definition invalid. Null when the patch does not have exactly one operation on the name.
 */
export function withProjectName(entry: InstallEntry, name: string): NamedInstall | null {
  const { definition, patch } = entry
  if (patch.ops.filter((op) => op.path === NAME_PATH).length !== 1) return null
  return {
    definition: {
      ...definition,
      project: { ...(definition['project'] as JsonObject), name },
    },
    patch: { ops: patch.ops.map((op) => (op.path === NAME_PATH ? { ...op, value: name } : op)) },
  }
}
