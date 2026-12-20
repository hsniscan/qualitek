// Node file access: Python-compatible paths and read errors, package folders, role member files.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { renderError } from '../errors.ts'
import {
  composePackageFolder,
  composeSkeletonFile,
  defaultOut,
  pyJoin,
  readJsonFile,
  readPackageSource,
  readRoleMembers,
  readText,
  relPath,
  requiresClosure,
  validateDefinitionFile,
  validatePackageFolder,
} from './index.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const PACKAGES = join(ROOT, 'packages')
let tmp: string

beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), 'qualitek-node-'))
})

afterAll(() => {
  rmSync(tmp, { recursive: true, force: true })
})

describe('paths and reading', () => {
  it('joins like os.path.join', () => {
    expect(pyJoin('a/b', 'c')).toBe(`a/b${sep}c`)
    expect(pyJoin('a/', 'c')).toBe('a/c')
    expect(pyJoin('', 'c')).toBe('c')
    expect(pyJoin('a', tmp)).toBe(tmp)
    expect(defaultOut('x/example.project.json', undefined, 'out')).toBe(
      `out${sep}example.definition.json`,
    )
    expect(defaultOut('x/plain.json', ['core', 'welding'], 'out')).toBe(
      `out${sep}plain.core+welding.definition.json`,
    )
    expect(defaultOut('x/noext', [], 'out')).toBe(`out${sep}noext.definition.json`)
    expect(relPath(join(process.cwd(), 'a'))).toBe('a')
  })

  it('reports read and decode problems as Python would', () => {
    expect(readText(join(tmp, 'missing.json'))).toEqual({ readError: 'No such file or directory' })
    expect('readError' in readText(tmp)).toBe(true)
    const bad = join(tmp, 'bad.json')
    writeFileSync(bad, Buffer.from([0x7b, 0xff, 0x7d]))
    expect(readText(bad)).toEqual({
      decodeError: "'utf-8' codec can't decode byte 0xff in position 1: invalid start byte",
    })
    writeFileSync(bad, Buffer.from([0x22, 0xc3, 0x41, 0x22]))
    expect(readText(bad)).toEqual({
      decodeError: "'utf-8' codec can't decode byte 0xc3 in position 1: invalid continuation byte",
    })
    writeFileSync(bad, Buffer.from([0x22, 0xe2, 0x82]))
    expect(readText(bad)).toEqual({
      decodeError: "'utf-8' codec can't decode byte 0xe2 in position 1: unexpected end of data",
    })
    expect(readJsonFile(bad)).toMatchObject({ ok: false, code: 'load.invalid_json' })
    writeFileSync(bad, '{"a": "ç"}', 'utf8')
    expect(readJsonFile(bad)).toMatchObject({ ok: true, value: { a: 'ç' } })
  })

  it('reads role member files', () => {
    const f = join(tmp, 'members.json')
    writeFileSync(f, '{"a": 1, "b": 0}', 'utf8')
    expect(readRoleMembers(f)).toEqual({ a: 1, b: 0 })
    writeFileSync(f, '{"a": -1}', 'utf8')
    expect(readRoleMembers(f)).toMatchObject({ kind: 'load', code: 'load.role_members' })
    for (const text of ['{"a": 1.0}', '{"a": 1e0}', '{"a": 1.5}', '{"a": true}', '[1]']) {
      writeFileSync(f, text, 'utf8')
      expect(readRoleMembers(f)).toEqual({
        kind: 'load',
        code: 'load.role_members',
        where: f,
        message: 'role members must be an object of role id -> non-negative integer',
      })
    }
    expect(readRoleMembers(join(tmp, 'none.json'))).toMatchObject({
      kind: 'load',
      code: 'load.unreadable',
    })
  })
})

describe('packages on disk', () => {
  it('lists package files and the requires closure', () => {
    const src = readPackageSource(PACKAGES, 'core')
    expect('files' in src && src.files.map((f) => f.name)[0]).toBe('analysis.json')
    expect(readPackageSource(PACKAGES, 'nope')).toMatchObject({ missing: true })
    expect(requiresClosure(PACKAGES, 'piping')).toEqual(['piping', 'core', 'welding'])
    expect(requiresClosure(PACKAGES, 'nope')).toEqual(['nope'])
  })

  it('validates package folders and composed files', () => {
    expect(validatePackageFolder(join(PACKAGES, 'piping')).map(renderError)).toEqual([])
    expect(
      validatePackageFolder(join(PACKAGES, 'piping'), { roleMembers: { qc_engineer: 2 } }),
    ).toEqual([])
    expect(composePackageFolder(join(tmp, 'nope')).problems.map(renderError)[0]).toContain(
      'cannot read file',
    )
    const out = join(tmp, 'core-only.json')
    writeFileSync(
      out,
      JSON.stringify(
        composeSkeletonFile(join(PACKAGES, 'example.project.json'), {
          packagesDir: PACKAGES,
          packages: ['core'],
        }),
      ),
      'utf8',
    )
    expect(validateDefinitionFile(out)).toEqual([])
    expect(validateDefinitionFile(join(tmp, 'none.json')).map(renderError)[0]).toMatch(
      /^\[load\] .*none\.json: cannot read file \(No such file or directory\)$/,
    )
  })

  it('composes a package whose header has no label with default languages', () => {
    const dir = join(tmp, 'pk', 'solo')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'package.json'), '{"package": {"id": "solo"}}', 'utf8')
    const r = composePackageFolder(dir)
    expect(r.definition).toBeUndefined()
    expect(
      r.problems.map(renderError).some((l) => l.startsWith("[package] [schema] package 'solo'")),
    ).toBe(true)
  })
})
