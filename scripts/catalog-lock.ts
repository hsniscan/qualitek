// The package lock file (packages/catalog.lock.json, decision 0012 §1): shared by packages-lock.ts,
// which writes it, and check-packages.ts, which checks it. A version that is on the main branch is
// published: its digest never changes again. A version added only on this branch may still change.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { loadPackage } from '../libs/definition/src/index.ts'
import {
  CATALOG_LOCK_FILE,
  lockedDigest,
  packageDigest,
  packageFolders,
  packagesWithoutFolder,
  parseCatalogLock,
  readPackageSource,
} from '../libs/definition/src/node/index.ts'
import type { CatalogLock } from '../libs/definition/src/node/index.ts'

export type { CatalogLock }

export const MAIN_REF = 'origin/main'
/** The lock file's path in the repository, as git names it. */
export const LOCK_PATH = `packages/${CATALOG_LOCK_FILE}`
export const FETCH_HINT = 'git fetch origin main'
const MERGE_HINT = `git merge ${MAIN_REF}`

export interface PackageVersion {
  readonly id: string
  readonly version: string
  readonly digest: string
}

/** The lock file on the main branch: read, not there (its first branch), or not readable at all. */
export type MainLock =
  | { readonly state: 'read'; readonly lock: CatalogLock }
  | { readonly state: 'absent' }
  | { readonly state: 'unreadable'; readonly reason: string }

/** `--root <folder>` (the scripts' tests use a temporary repository), else this repository. */
export function repositoryRoot(): string {
  const { values } = parseArgs({ options: { root: { type: 'string' } } })
  return values.root ?? join(dirname(fileURLToPath(import.meta.url)), '..')
}

/** Runs a script's body; a problem with the files is a message and exit code 1, not a crash. */
export function runScript(body: () => void): void {
  try {
    body()
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    process.exit(1)
  }
}

/** Every package of <root>/packages with its version and digest today. */
export function currentPackages(root: string): PackageVersion[] {
  const dir = join(root, 'packages')
  return packageFolders(dir).map((id) => {
    const pkg = loadPackage(readPackageSource(dir, id))
    // loadPackage has checked the header against the package schema.
    const header = pkg.content['package'] as { readonly version: string }
    return { id, version: header.version, digest: packageDigest(pkg) }
  })
}

/** This branch's lock file; empty when it does not exist yet. */
export function readLock(root: string): CatalogLock {
  const path = join(root, LOCK_PATH)
  return existsSync(path) ? parseCatalogLock(readFileSync(path, 'utf8')) : {}
}

interface GitResult {
  readonly ok: boolean
  readonly stdout: string
}

function git(root: string, args: readonly string[]): GitResult {
  const result = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' })
  return { ok: result.status === 0, stdout: result.stdout }
}

/**
 * Reads the lock file from origin/main. "The reference is missing or git fails" and "the reference
 * is there but the file is not" are kept apart: only the second one is a reason to skip a check.
 */
export function readMainLock(root: string): MainLock {
  const unreadable = (what: string): MainLock => ({ state: 'unreadable', reason: what })
  const ref = git(root, ['rev-parse', '--verify', '--quiet', `refs/remotes/${MAIN_REF}^{commit}`])
  if (!ref.ok) return unreadable(`${MAIN_REF} bulunamadı / not found`)
  const commit = ref.stdout.trim()
  const listed = git(root, ['ls-tree', '--full-tree', '--name-only', commit, '--', LOCK_PATH])
  if (!listed.ok) return unreadable(`git ls-tree ${MAIN_REF} çalışmadı / failed`)
  if (listed.stdout.trim() === '') return { state: 'absent' }
  const shown = git(root, ['show', `${commit}:${LOCK_PATH}`])
  if (!shown.ok) return unreadable(`git show ${MAIN_REF}:${LOCK_PATH} çalışmadı / failed`)
  try {
    return { state: 'read', lock: parseCatalogLock(shown.stdout) }
  } catch (error) {
    return unreadable(`${MAIN_REF}: ${error instanceof Error ? error.message : String(error)}`)
  }
}

/** Every `id, version, digest` row of a lock file. */
export const lockRows = (lock: CatalogLock): PackageVersion[] =>
  Object.entries(lock).flatMap(([id, versions]) =>
    Object.entries(versions).map(([version, digest]) => ({ id, version, digest })),
  )

const byVersion = (a: string, b: string): number => {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number))
  for (let i = 0; i < 3; i += 1) {
    const order = (x?.[i] ?? 0) - (y?.[i] ?? 0)
    if (order !== 0) return order
  }
  return 0
}

/** The lock file's text: packages by id, versions in version order. A later row replaces an earlier one. */
export function lockText(rows: readonly PackageVersion[]): string {
  const ids = [...new Set(rows.map((r) => r.id))].sort()
  const lock = Object.fromEntries(
    ids.map((id) => [
      id,
      Object.fromEntries(
        rows
          .filter((r) => r.id === id)
          .toSorted((a, b) => byVersion(a.version, b.version))
          .map((r) => [r.version, r.digest]),
      ),
    ]),
  )
  return `${JSON.stringify(lock, null, 2)}\n`
}

export type LockUpdate =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly refused: readonly PackageVersion[] }

/**
 * The lock file after adding the packages as they are now. Rows of the main branch are never
 * rewritten (and come back if this branch lost them); rows only this branch has are, and they go when
 * their package's folder is gone (renamed or deleted before it was published). When the main branch
 * cannot be read, no existing row is rewritten or taken out.
 */
export function updatedLock(
  own: CatalogLock,
  main: MainLock,
  packages: readonly PackageVersion[],
): LockUpdate {
  const published = main.state === 'read' ? main.lock : main.state === 'absent' ? {} : own
  const refused = packages.filter((p) => {
    const locked = lockedDigest(published, p.id, p.version)
    return locked !== undefined && locked !== p.digest
  })
  if (refused.length > 0) return { ok: false, refused }
  const folders = new Set(packages.map((p) => p.id))
  const kept = lockRows(own).filter((row) => folders.has(row.id))
  return { ok: true, text: lockText([...kept, ...packages, ...lockRows(published)]) }
}

/** What check:packages reports; empty when everything is in order. */
export function lockProblems(
  own: CatalogLock,
  main: MainLock,
  packages: readonly PackageVersion[],
): string[] {
  const unlocked = packages
    .filter((p) => lockedDigest(own, p.id, p.version) !== p.digest)
    .map(
      (p) =>
        `${p.id}@${p.version}: içeriğin özeti ${LOCK_PATH} içinde yok ya da farklı; ` +
        '`pnpm packages:lock` çalıştırın / the digest is missing from the lock file or differs; ' +
        'run `pnpm packages:lock`',
    )
  const folders = packages.map((p) => p.id)
  const gone = packagesWithoutFolder(own, folders).map(
    (id) =>
      `${id}: ${LOCK_PATH} içinde var ama packages/${id} klasörü yok; paket yayımlanmadıysa ` +
      '`pnpm packages:lock` satırı siler, yayımlandıysa klasörü geri getirin / in the lock file but ' +
      'its folder is missing; `pnpm packages:lock` removes the row of an unpublished package, a ' +
      'published one needs its folder back',
  )
  if (main.state === 'unreadable') {
    return [
      ...unlocked,
      ...gone,
      `ana dal okunamadı (${main.reason}); önce \`${FETCH_HINT}\` çalıştırın / the main branch ` +
        `cannot be read; run \`${FETCH_HINT}\` first`,
    ]
  }
  const published = lockRows(main.state === 'read' ? main.lock : {})
  const changed = published.flatMap((row) => {
    const locked = lockedDigest(own, row.id, row.version)
    if (locked === row.digest) return []
    const name = `${row.id}@${row.version}`
    // Not here at all: usually main moved on after this branch was cut.
    return locked === undefined
      ? `${name}: ana dalda kilitli, bu dalda yok; önce ana dalı alın: \`${MERGE_HINT}\` (satır ` +
          'burada silindiyse `pnpm packages:lock` geri getirir) / locked on the main branch, not ' +
          `here; take the main branch first: \`${MERGE_HINT}\``
      : `${name}: ana dalda kilitli satır bu dalda değişmiş; paketin sürümünü artırın / a row ` +
          "locked on the main branch changed here; raise the package's version"
  })
  return [...unlocked, ...gone, ...changed]
}
