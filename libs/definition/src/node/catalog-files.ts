/**
 * The files behind the package catalog (decision 0012 §1): which folders under packages/ are packages, and the lock
 * file that records the digest of every published package version. Shared by the API's catalog loader and by
 * scripts/packages-lock.ts and scripts/check-packages.ts.
 */
import { existsSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { HEADER_FILE } from '../compose/package-load.ts'
import { sortedStrings } from '../json/py.ts'

/** A package folder's name. */
const PACKAGE_FOLDER = /^[a-z][a-z0-9_]{0,63}$/

/** The lock file, directly under the packages folder. */
export const CATALOG_LOCK_FILE = 'catalog.lock.json'

/** Package id -> version -> digest (packageDigest). */
export type CatalogLock = Readonly<Record<string, Readonly<Record<string, string>>>>

/** A folder that is not meant as a package: generated output (`_build`) or a tool's own (`.idea`). */
const OTHER_FOLDER = /^[_.]/

/**
 * The ids of the packages in `packagesDir`, in code point order. Files are not packages; every
 * folder but those starting with `_` or `.` has to be one. Throws an Error naming the folders that
 * cannot be (a name outside the pattern, or no package.json) instead of leaving them out.
 */
export function packageFolders(packagesDir: string): string[] {
  const folders = sortedStrings(
    readdirSync(packagesDir).filter(
      (name) => !OTHER_FOLDER.test(name) && statSync(join(packagesDir, name)).isDirectory(),
    ),
  )
  const odd = folders.filter(
    (name) => !PACKAGE_FOLDER.test(name) || !existsSync(join(packagesDir, name, HEADER_FILE)),
  )
  if (odd.length > 0) {
    throw new Error(
      `paket olamayan klasör (ad a-z, 0-9 ve _ olmalı, içinde ${HEADER_FILE} bulunmalı) / not a ` +
        `package folder (name of a-z, 0-9 and _, with a ${HEADER_FILE}): ${odd.join(', ')}`,
    )
  }
  return folders
}

/** Packages the lock file has although their folder is not among `ids`. */
export const packagesWithoutFolder = (lock: CatalogLock, ids: readonly string[]): string[] =>
  Object.keys(lock).filter((id) => !ids.includes(id))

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
