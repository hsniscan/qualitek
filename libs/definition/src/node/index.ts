/**
 * Node-only file access for the definition library (import '@qualitek/definition/node'). Everything here reads
 * files and hands their text to the pure modules; paths are built the way the Python tools build them
 * (os.path.join without normalising, os.path.normpath/split), so messages carry the same paths.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, dirname, isAbsolute, normalize, relative, sep } from 'node:path'
import { checkSkeleton, composeProject } from '../compose/compose.ts'
import { ComposeError, HEADER_FILE, readJson } from '../compose/package-load.ts'
import type { PackageSource } from '../compose/package-load.ts'
import { definitionError } from '../errors.ts'
import type { DefinitionError } from '../errors.ts'
import { loadJsonText } from '../json/load.ts'
import type { FileText, LoadResult } from '../json/load.ts'
import { sortedStrings } from '../json/py.ts'
import { get, isObject, keys } from '../json/value.ts'
import type { JsonObject } from '../json/value.ts'
import { validateDefinition } from '../validate.ts'
import { badRoleMember, ROLE_MEMBERS_MESSAGE } from '../validator/role-members.ts'
import type { ValidateOptions } from '../validate.ts'

export { packageDigest } from './digest.ts'
export {
  CATALOG_LOCK_FILE,
  lockedDigest,
  packageFolders,
  packagesWithoutFolder,
  parseCatalogLock,
} from './catalog-files.ts'
export type { CatalogLock } from './catalog-files.ts'

/** Python os.path.join(a, b) (no normalisation). */
export function pyJoin(a: string, b: string): string {
  if (isAbsolute(b) || a === '') return b
  return a.endsWith('/') || a.endsWith(sep) ? `${a}${b}` : `${a}${sep}${b}`
}

const STRERROR: Readonly<Record<string, string>> = {
  ENOENT: 'No such file or directory',
  EACCES: 'Permission denied',
  EPERM: 'Operation not permitted',
  ENOTDIR: 'Not a directory',
  EISDIR: process.platform === 'win32' ? 'Permission denied' : 'Is a directory',
}

function utf8Problem(bytes: Uint8Array): string | undefined {
  for (let i = 0; i < bytes.length;) {
    const b = bytes[i] ?? 0
    const need =
      b < 0x80
        ? 0
        : b >= 0xc2 && b <= 0xdf
          ? 1
          : b >= 0xe0 && b <= 0xef
            ? 2
            : b >= 0xf0 && b <= 0xf4
              ? 3
              : -1
    const at = `'utf-8' codec can't decode byte 0x${b.toString(16).padStart(2, '0')} in position ${String(i)}`
    if (need < 0) return `${at}: invalid start byte`
    for (let k = 1; k <= need; k += 1) {
      if (i + k >= bytes.length)
        return `'utf-8' codec can't decode byte 0x${b.toString(16)} in position ${String(i)}: unexpected end of data`
      const c = bytes[i + k] ?? 0
      if (c < 0x80 || c > 0xbf) return `${at}: invalid continuation byte`
    }
    i += need + 1
  }
  return undefined
}

/** A file's text as Python's open(path, encoding='utf-8').read() would see it, or why it cannot. */
export function readText(path: string): FileText {
  let bytes: Buffer
  try {
    bytes = readFileSync(path)
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code ?? ''
    return { readError: STRERROR[code] ?? (e as Error).message }
  }
  const problem = utf8Problem(bytes)
  if (problem !== undefined) return { decodeError: problem }
  return { text: bytes.toString('utf8') }
}

export function readJsonFile(path: string): LoadResult {
  return loadJsonText(path, readText(path))
}

function isDir(path: string): boolean {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

/** The files of package folder <packagesDir>/<pid>, as compose reads them. */
export function readPackageSource(packagesDir: string, pid: string): PackageSource {
  const folder = pyJoin(packagesDir, pid)
  if (!isDir(folder)) return { id: pid, folder, missing: true }
  const names = sortedStrings(readdirSync(folder)).filter((n) => n.endsWith('.json'))
  const files = names.map((name) => {
    const path = pyJoin(folder, name)
    return { name, path, content: readText(path) }
  })
  return { id: pid, folder, files }
}

/** pid followed by every package it requires (directly or not) whose folder exists (Python requires_closure). */
export function requiresClosure(packagesDir: string, pid: string): string[] {
  const seen: string[] = []
  const todo = [pid]
  while (todo.length > 0) {
    const cur = todo.shift() as string
    if (seen.includes(cur)) continue
    seen.push(cur)
    const headerPath = pyJoin(pyJoin(packagesDir, cur), HEADER_FILE)
    if (!existsSync(headerPath)) continue
    const content = readJson(headerPath, readText(headerPath))
    const requires = get(get(content, 'package'), 'requires')
    if (isObject(requires))
      todo.push(...keys(requires).filter((d) => isDir(pyJoin(packagesDir, d))))
  }
  return seen
}

/** Compose packages (by id, in request order) from a packages folder. Throws ComposeError. */
export function composeFromFolder(
  skeleton: JsonObject,
  packagesDir: string,
  requested: readonly string[],
): JsonObject {
  return composeProject(
    skeleton,
    requested.map((pid) => readPackageSource(packagesDir, pid)),
  )
}

export interface ComposeFileOptions {
  /** Subset of package ids to install (default: the skeleton's list). */
  readonly packages?: readonly string[]
  readonly packagesDir: string
}

/** Python compose.py main(): read and check the skeleton, compose. Throws ComposeError. */
export function composeSkeletonFile(skeletonPath: string, opts: ComposeFileOptions): JsonObject {
  const sk = readJson(skeletonPath, readText(skeletonPath))
  const problems = checkSkeleton(sk, skeletonPath)
  if (problems.length > 0 || !isObject(sk)) throw new ComposeError(problems)
  const requested =
    opts.packages !== undefined && opts.packages.length > 0
      ? opts.packages
      : (sk['packages'] as string[])
  return composeFromFolder(sk, opts.packagesDir, requested)
}

/** Default output: <buildDir>/<stem>[.<a>+<b>].definition.json (Python default_out). */
export function defaultOut(
  skeletonPath: string,
  subset: readonly string[] | undefined,
  buildDir: string,
): string {
  let stem = basename(skeletonPath)
  for (const suffix of ['.project.json', '.json']) {
    if (stem.endsWith(suffix)) {
      stem = stem.slice(0, -suffix.length)
      break
    }
  }
  if (subset !== undefined && subset.length > 0) stem = `${stem}.${subset.join('+')}`
  return pyJoin(buildDir, `${stem}.definition.json`)
}

/** Validate a composed definition file (Python validate.py <file>). */
export function validateDefinitionFile(
  path: string,
  options: ValidateOptions = {},
): DefinitionError[] {
  const r = readJsonFile(path)
  if (!r.ok) return [definitionError('load', r.code, r.where, r.message)]
  return validateDefinition(r.value, options)
}

/** Compose a package folder with the closure of its requires (Python compose_package). */
export function composePackageFolder(folder: string): {
  definition?: JsonObject
  problems: DefinitionError[]
} {
  const norm = normalize(folder)
  const packagesDir = dirname(norm)
  const pid = basename(norm)
  try {
    const closure = requiresClosure(packagesDir, pid)
    const headerPath = pyJoin(folder, HEADER_FILE)
    const header = readJson(headerPath, readText(headerPath))
    const label = isObject(header) ? get(get(header, 'package'), 'label') : undefined
    const langs =
      isObject(label) && Object.keys(label).length > 0
        ? sortedStrings(Object.keys(label))
        : ['en', 'tr']
    const skeleton: JsonObject = {
      project: { name: `package check: ${pid}`, languages: langs, parties: [] },
      packages: closure,
    }
    return {
      definition: composeFromFolder(skeleton, packagesDir, [...closure].reverse()),
      problems: [],
    }
  } catch (e) {
    if (!(e instanceof ComposeError)) throw e
    return { problems: [...e.problems] }
  }
}

/** Validate a package folder with the closure of its requires (Python validate.py --package). */
export function validatePackageFolder(
  folder: string,
  options: ValidateOptions = {},
): DefinitionError[] {
  const r = composePackageFolder(folder)
  return r.definition === undefined ? r.problems : validateDefinition(r.definition, options)
}

/** Role member counts from a JSON file ({role id: non-negative integer}); a load error otherwise. */
export function readRoleMembers(path: string): Record<string, number> | DefinitionError {
  const r = readJsonFile(path)
  if (!r.ok) return definitionError('load', r.code, r.where, r.message)
  const v = r.value
  if (badRoleMember(v) !== undefined) {
    return definitionError('load', 'load.role_members', path, ROLE_MEMBERS_MESSAGE)
  }
  return v as Record<string, number>
}

/** Python os.path.relpath for messages. */
export function relPath(path: string): string {
  return relative(process.cwd(), path)
}
