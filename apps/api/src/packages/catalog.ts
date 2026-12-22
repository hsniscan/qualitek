// The package catalog (decision 0012 §1): every package folder, read once at startup, checked
// against packages/catalog.lock.json and kept in memory unchanged. No request builds a file path or
// reads a file; a package id from a request is only looked up in this catalog.
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  catalogOrder,
  ComposeError,
  loadPackage,
  renderProblem,
  type Package,
  type PackageSource,
} from '@qualitek/definition'
import {
  CATALOG_LOCK_FILE,
  lockedDigest,
  packageDigest,
  packageFolders,
  packagesWithoutFolder,
  parseCatalogLock,
  readPackageSource,
  type CatalogLock,
} from '@qualitek/definition/node'

export interface PackageLabel {
  readonly tr: string
  readonly en: string
}

export interface CatalogPackage {
  readonly id: string
  readonly version: string
  readonly kind: string
  readonly label: PackageLabel
  /** Ids of the packages it requires, in catalog order (an id outside the catalog last). */
  readonly requires: readonly string[]
  readonly sha256: string
  /** The files' text, as composeProject takes it. */
  readonly source: PackageSource
}

export interface PackageCatalog {
  /** Every id: required packages first, then code point order (catalogOrder). */
  readonly order: readonly string[]
  /** A Map, not an object: `constructor` or `__proto__` from a request finds nothing. */
  readonly byId: ReadonlyMap<string, CatalogPackage>
}

/** Why the server must not start; the message names the package and its version, in tr and en. */
export class CatalogError extends Error {
  override readonly name = 'CatalogError'
}

/** <repository>/packages: src/ and dist/ are at the same depth. */
export const DEFAULT_PACKAGES_DIR = resolve(
  fileURLToPath(new URL('../../../../packages', import.meta.url)),
)

function readPackages(dir: string): readonly { source: PackageSource; pkg: Package }[] {
  let ids: readonly string[]
  try {
    ids = packageFolders(dir)
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    throw new CatalogError(
      `Paket klasörü okunamadı / packages folder cannot be read: ${dir}: ${reason}`,
    )
  }
  if (ids.length === 0) {
    throw new CatalogError(`Paket klasöründe paket yok / no package in the folder: ${dir}`)
  }
  return ids.map((id) => {
    const source = readPackageSource(dir, id)
    try {
      return { source, pkg: loadPackage(source) }
    } catch (error) {
      if (!(error instanceof ComposeError)) throw error
      const problems = error.problems.map(renderProblem).join('\n  - ')
      throw new CatalogError(`Paket bozuk / broken package ${id}:\n  - ${problems}`)
    }
  })
}

function readLock(dir: string): CatalogLock {
  try {
    return parseCatalogLock(readFileSync(join(dir, CATALOG_LOCK_FILE), 'utf8'))
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    throw new CatalogError(`Kilit dosyası okunamadı / lock file cannot be read: ${reason}`)
  }
}

/** The header as the package schema has checked it (loadPackage). */
interface Header {
  readonly version: string
  readonly kind: string
  readonly label: Readonly<Record<string, string>>
  readonly requires: Readonly<Record<string, string>>
}

/** The definition's two languages are fixed (decision 0012 §3), so a label needs both. */
function labelOf(id: string, label: Header['label']): PackageLabel {
  const { tr, en } = label
  if (tr === undefined || en === undefined) {
    throw new CatalogError(`${id}: etikette tr ve en gerekli / the label needs tr and en`)
  }
  return { tr, en }
}

/** Reads the packages of `dir` and compares each one's digest with the lock file. Throws CatalogError. */
export function loadCatalog(dir: string = DEFAULT_PACKAGES_DIR): PackageCatalog {
  const packages = readPackages(dir)
  const lock = readLock(dir)
  const order = catalogOrder(packages.map((p) => p.pkg))
  const gone = packagesWithoutFolder(lock, order)
  if (gone.length > 0) {
    throw new CatalogError(
      `${CATALOG_LOCK_FILE} içinde olup klasörü olmayan paket / package in the lock file without ` +
        `a folder: ${gone.join(', ')}`,
    )
  }
  const rank = new Map(order.map((id, i) => [id, i]))
  const place = (id: string): number => rank.get(id) ?? order.length
  const loaded = packages.map(({ source, pkg }): CatalogPackage => {
    const header = pkg.content['package'] as unknown as Header
    const sha256 = packageDigest(pkg)
    const locked = lockedDigest(lock, pkg.id, header.version)
    if (locked !== sha256) {
      throw new CatalogError(
        `${pkg.id}@${header.version}: paketin içeriği ${CATALOG_LOCK_FILE} ile uyuşmuyor` +
          `${locked === undefined ? ' (satır yok)' : ''}; pnpm packages:lock / the package does ` +
          `not match the lock file${locked === undefined ? ' (no entry)' : ''}`,
      )
    }
    return Object.freeze({
      id: pkg.id,
      version: header.version,
      kind: header.kind,
      label: Object.freeze(labelOf(pkg.id, header.label)),
      requires: Object.freeze(
        Object.keys(header.requires).sort((a, b) => place(a) - place(b) || (a < b ? -1 : 1)),
      ),
      sha256,
      source,
    })
  })
  return Object.freeze({
    order: Object.freeze(order),
    byId: new Map(loaded.map((p) => [p.id, p])),
  })
}

/** The package, which must be in the catalog (ids come from the catalog itself or were checked). */
export function catalogPackage(catalog: PackageCatalog, id: string): CatalogPackage {
  const found = catalog.byId.get(id)
  if (found === undefined) throw new Error('package id is not in the catalog')
  return found
}

/** `id` and every package it requires, directly or not, that the catalog has; in catalog order. */
export function requiredClosure(catalog: PackageCatalog, id: string): readonly string[] {
  const seen = new Set<string>()
  const visit = (current: string): void => {
    const found = catalog.byId.get(current)
    if (found === undefined || seen.has(current)) return
    seen.add(current)
    found.requires.forEach(visit)
  }
  visit(id)
  return catalog.order.filter((known) => seen.has(known))
}
