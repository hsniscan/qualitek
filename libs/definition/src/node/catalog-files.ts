/**
 * The files behind the package catalog (decision 0012 §1): which folders under packages/ are packages, and the lock
 * file that records the digest of every published package version. Shared by the API's catalog loader and by
 * scripts/packages-lock.ts and scripts/check-packages.ts.
 */
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { HEADER_FILE } from '../compose/package-load.ts'
import { sortedStrings } from '../json/py.ts'

/** A package folder's name; `_build` and any file with an extension fall outside it. */
const PACKAGE_FOLDER = /^[a-z][a-z0-9_]{0,63}$/

/** The lock file, directly under the packages folder. */
export const CATALOG_LOCK_FILE = 'catalog.lock.json'

/** Package id -> version -> digest (packageDigest). */
export type CatalogLock = Readonly<Record<string, Readonly<Record<string, string>>>>

/** The ids of the packages in `packagesDir` (folders with a package.json), in code point order. */
export function packageFolders(packagesDir: string): string[] {
  const names = readdirSync(packagesDir).filter(
    (name) => PACKAGE_FOLDER.test(name) && existsSync(join(packagesDir, name, HEADER_FILE)),
  )
  return sortedStrings(names)
}

/** The locked digest of a package version, or undefined. Own keys only: `constructor` is a valid package id. */
export function lockedDigest(lock: CatalogLock, id: string, version: string): string | undefined {
  const versions = Object.hasOwn(lock, id) ? lock[id] : undefined
  return versions !== undefined && Object.hasOwn(versions, version) ? versions[version] : undefined
}

const VERSION = /^[0-9]+\.[0-9]+\.[0-9]+$/
const DIGEST = /^[0-9a-f]{64}$/

const isRecord = (v: unknown): v is Readonly<Record<string, unknown>> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/** Reads the lock file's text. Throws an Error naming the first entry that breaks the format. */
export function parseCatalogLock(text: string): CatalogLock {
  const broken = (what: string): Error => new Error(`${CATALOG_LOCK_FILE}: ${what}`)
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    throw broken('geçersiz JSON / invalid JSON')
  }
  if (!isRecord(value)) throw broken('nesne değil / not an object')
  const lock: Record<string, Readonly<Record<string, string>>> = {}
  for (const [id, versions] of Object.entries(value)) {
    if (!PACKAGE_FOLDER.test(id) || !isRecord(versions)) {
      throw broken(`geçersiz paket / invalid package ${JSON.stringify(id)}`)
    }
    const digests: Record<string, string> = {}
    for (const [version, digest] of Object.entries(versions)) {
      if (!VERSION.test(version) || typeof digest !== 'string' || !DIGEST.test(digest)) {
        throw broken(`geçersiz satır / invalid entry ${id}@${version}`)
      }
      digests[version] = digest
    }
    lock[id] = digests
  }
  return lock
}
