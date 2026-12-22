// The files behind the package catalog (decision 0012 §1): package folders and the lock file's format.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  lockedDigest,
  packageFolders,
  packagesWithoutFolder,
  parseCatalogLock,
} from './catalog-files.ts'

let dir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'qualitek-catalog-files-'))
  for (const name of ['b', 'a_1', 'constructor']) add(name)
  // Neither is meant as a package: generated output and a tool's own folder.
  mkdirSync(join(dir, '_build'))
  mkdirSync(join(dir, '.idea'))
  writeFileSync(join(dir, 'catalog.lock.json'), '{}')
  writeFileSync(join(dir, 'example.project.json'), '{}')
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

function add(name: string, header = true): void {
  mkdirSync(join(dir, name))
  if (header) writeFileSync(join(dir, name, 'package.json'), '{}')
}

const D = 'a'.repeat(64)

describe('packageFolders', () => {
  it('lists folders with a valid name and a package.json, in code point order', () => {
    expect(packageFolders(dir)).toEqual(['a_1', 'b', 'constructor'])
  })

  it.each([
    ['a name with a hyphen', 'my-pack', true],
    ['a name with a capital', 'Upper', true],
    ['a folder without package.json', 'no_header', false],
  ])('refuses %s instead of leaving it out', (_name, folder, header) => {
    add(folder, header)
    expect(() => packageFolders(dir)).toThrow(folder)
  })
})

describe('packagesWithoutFolder', () => {
  it('names the locked packages that are not there', () => {
    const lock = parseCatalogLock(JSON.stringify({ gone: { '1.0.0': D }, a: { '1.0.0': D } }))
    expect(packagesWithoutFolder(lock, ['a', 'b'])).toEqual(['gone'])
  })
})

describe('parseCatalogLock', () => {
  it('reads package, version and digest', () => {
    const lock = parseCatalogLock(JSON.stringify({ a: { '1.0.0': D, '1.0.1': 'b'.repeat(64) } }))
    expect(lockedDigest(lock, 'a', '1.0.0')).toBe(D)
    expect(lockedDigest(lock, 'a', '1.0.2')).toBeUndefined()
    expect(lockedDigest(lock, 'b', '1.0.0')).toBeUndefined()
  })

  it('never finds an inherited key', () => {
    const lock = parseCatalogLock('{"a": {}}')
    expect(lockedDigest(lock, 'constructor', 'name')).toBeUndefined()
    expect(lockedDigest(lock, 'a', 'constructor')).toBeUndefined()
  })

  it.each([
    ['not JSON', '{'],
    ['an array', '[]'],
    ['a bad package id', JSON.stringify({ 'A-b': { '1.0.0': D } })],
    ['__proto__ as an id', `{"__proto__": {"1.0.0": "${D}"}}`],
    ['versions that are not an object', '{"a": []}'],
    ['a bad version', JSON.stringify({ a: { '1.0': D } })],
    ['a bad digest', JSON.stringify({ a: { '1.0.0': D.toUpperCase() } })],
  ])('refuses %s', (_name, text) => {
    expect(() => parseCatalogLock(text)).toThrow('catalog.lock.json')
  })
})
