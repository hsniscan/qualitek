// Temporary packages folders with made-up packages (rule 9), for the catalog tests and the refusals
// that the repository's packages cannot cause: broken packages, a lock file that does not match,
// packages that clash. The caller removes the folder.
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadPackage, type JsonObject } from '@qualitek/definition'
import {
  CATALOG_LOCK_FILE,
  packageDigest,
  packageFolders,
  readPackageSource,
} from '@qualitek/definition/node'
import { DEFAULT_PACKAGES_DIR } from '../packages/catalog.ts'

/** File name -> content; a string is written as it is. */
export type PackageFiles = Readonly<Record<string, unknown>>

const L = { tr: 'x', en: 'x' }

/**
 * Package versions that projects were installed with and that packages/ no longer has, as they were published: one
 * folder `<id>-<version>` each, its digest the one in packages/catalog.lock.json.
 */
const PUBLISHED = fileURLToPath(new URL('published', import.meta.url))

export interface SampleOptions {
  readonly version?: string
  readonly requires?: Readonly<Record<string, string>>
  /** The admin role's id; null leaves the package without an admin role. */
  readonly adminRole?: string | null
  readonly label?: Readonly<Record<string, string>>
}

/** A valid package on its own: one module with one record type, its table and one role. */
export function samplePackage(id: string, options: SampleOptions = {}): PackageFiles {
  const { version = '1.0.0', requires = {}, adminRole = `${id}_boss`, label = L } = options
  const role = {
    label: L,
    package: id,
    party_scope: 'all',
    modules: [`${id}_m`],
    records: { [`${id}_t`]: ['read', 'create', 'update', 'delete', 'export', 'import'] },
    definition: adminRole === null ? 'none' : 'edit',
    manage_users: adminRole !== null,
    ai_spend: false,
  }
  return {
    'package.json': {
      package: { id, label, version, kind: 'discipline', requires },
      roles: { [adminRole ?? `${id}_reader`]: role },
    },
    [`${id}_m.json`]: {
      modules: {
        [`${id}_m`]: { label: L, package: id, order: 1, requires: [], menu: [`${id}_grid`] },
      },
      record_types: {
        [`${id}_t`]: {
          label: L,
          module: `${id}_m`,
          key: ['f1'],
          fields: { f1: { type: 'text', label: L, required: true } },
        },
      },
      views: {
        [`${id}_grid`]: {
          module: `${id}_m`,
          label: L,
          type: 'grid',
          record_type: `${id}_t`,
          columns: ['f1'],
        },
      },
    },
  }
}

export interface PackageFolder {
  readonly dir: string
  /** Writes a package's files over what is there. */
  readonly write: (id: string, files: PackageFiles) => void
  /** Copies one of the repository's packages. */
  readonly copyReal: (id: string) => void
  /** Copies an earlier version of one of them. */
  readonly copyPublished: (id: string, version: string) => void
  /** Writes the lock file for the packages as they are now. */
  readonly lock: () => void
  readonly remove: () => void
}

export function packageFolder(): PackageFolder {
  const dir = mkdtempSync(join(tmpdir(), 'qualitek-packages-'))
  return {
    dir,
    write: (id, files) => {
      mkdirSync(join(dir, id), { recursive: true })
      for (const [name, content] of Object.entries(files)) {
        const text = typeof content === 'string' ? content : JSON.stringify(content)
        writeFileSync(join(dir, id, name), text)
      }
    },
    copyReal: (id) => {
      cpSync(join(DEFAULT_PACKAGES_DIR, id), join(dir, id), { recursive: true })
    },
    copyPublished: (id, version) => {
      cpSync(join(PUBLISHED, `${id}-${version}`), join(dir, id), { recursive: true })
    },
    lock: () => {
      const rows = packageFolders(dir).map((id) => {
        const pkg = loadPackage(readPackageSource(dir, id))
        const { version } = pkg.content['package'] as unknown as { version: string }
        return [id, { [version]: packageDigest(pkg) }] as const
      })
      writeFileSync(join(dir, CATALOG_LOCK_FILE), JSON.stringify(Object.fromEntries(rows)))
    },
    remove: () => {
      rmSync(dir, { recursive: true, force: true })
    },
  }
}

export interface Clashes {
  /** The module of core that clash_test defines again. */
  readonly moduleId: string
  /** The record type of core that field_test extends, and the field it adds although it is there. */
  readonly recordType: string
  readonly field: string
}

/**
 * core's copy with two packages that require it and clash with it: clash_test brings a module with
 * the id of one of core's, field_test adds a field that is already on one of core's record types.
 * Neither passes the startup check, so only loadCatalog is used on this folder.
 */
export function writeClashes(folder: PackageFolder): Clashes {
  folder.copyReal('core')
  const { content } = loadPackage(readPackageSource(folder.dir, 'core'))
  const first = (part: JsonObject): readonly [string, JsonObject] => {
    const found = Object.entries(part)[0]
    if (found === undefined) throw new Error('core has an empty section')
    return found as unknown as readonly [string, JsonObject]
  }
  const [moduleId, module] = first(content['modules'] as JsonObject)
  const [recordType, type] = first(content['record_types'] as JsonObject)
  const [field, spec] = first(type['fields'] as JsonObject)
  const header = (id: string): object => ({
    package: { id, label: L, version: '1.0.0', kind: 'discipline', requires: { core: '1' } },
    roles: {},
  })
  folder.write('clash_test', {
    'package.json': header('clash_test'),
    [`${moduleId}.json`]: { modules: { [moduleId]: { ...module, package: 'clash_test' } } },
  })
  const owner = type['module'] as string
  folder.write('field_test', {
    'package.json': header('field_test'),
    'field_m.json': {
      modules: {
        field_m: { label: L, package: 'field_test', order: 90, requires: [owner], menu: [] },
      },
      extend_record_types: [
        { record_type: recordType, module: 'field_m', fields: { [field]: spec } },
      ],
    },
  })
  folder.lock()
  return { moduleId, recordType, field }
}
