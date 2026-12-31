// Every case of tools/break_tests.py as a Vitest test: each break must be caught with its stable code at its
// location; each positive case must pass. The Python case list and this one must hold the same ids.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { renderError } from '../errors.ts'
import type { DefinitionError } from '../errors.ts'
import type { JsonObject, JsonValue } from '../json/value.ts'
import {
  composeSkeletonFile,
  validateDefinitionFile,
  validatePackageFolder,
} from '../node/index.ts'
import { validateDefinition } from '../validate.ts'
import {
  ALL_CASE_IDS,
  DEFINITION_CASES,
  PACKAGE_CASES,
  POSITIVE_CASES,
  RAW_CASES,
} from './break-cases.ts'
import type { Expect, Obj } from './break-cases.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const PACKAGES = join(ROOT, 'packages')
let base: JsonObject
let tmp: string

beforeAll(() => {
  base = composeSkeletonFile(join(PACKAGES, 'example.project.json'), { packagesDir: PACKAGES })
  tmp = mkdtempSync(join(tmpdir(), 'qualitek-break-'))
})

afterAll(() => {
  rmSync(tmp, { recursive: true, force: true })
})

function caught(errors: readonly DefinitionError[], want: Expect, file = ''): void {
  const where = want.where === '<file>' ? file : want.where
  const hit = errors.find((x) => x.code === want.code && x.where === where)
  expect(hit, `${want.code} @ ${where} in\n${errors.map(renderError).join('\n')}`).toBeDefined()
  expect(errors.map(renderError).some((line) => line.includes(want.needle))).toBe(true)
}

describe('definition break cases (tools/break_tests.py DEF_EXPECT)', () => {
  it.each(DEFINITION_CASES.map((c) => [c.id, c] as const))('%s is caught', (_id, c) => {
    const d = structuredClone(base) as Obj
    c.apply(d)
    const opts = c.roleMembers ? { roleMembers: c.roleMembers } : {}
    const errors = validateDefinition(d as JsonValue, opts)
    expect(c.expect).toBeDefined()
    if (c.expect) caught(errors, c.expect)
  })
})

describe('positive cases (tools/break_tests.py POSITIVE)', () => {
  it('the composed example is valid', () => {
    expect(validateDefinition(base).map(renderError)).toEqual([])
  })
  it.each(POSITIVE_CASES.map((c) => [c.id, c] as const))('%s passes', (_id, c) => {
    const d = structuredClone(base) as Obj
    c.apply(d)
    const opts = c.roleMembers ? { roleMembers: c.roleMembers } : {}
    expect(validateDefinition(d as JsonValue, opts).map(renderError)).toEqual([])
  })
})

describe('raw-file cases (tools/break_tests.py RAW_EXPECT)', () => {
  it.each(RAW_CASES.map((c) => [c.id, c] as const))('%s is reported without a crash', (id, c) => {
    const path = join(tmp, `${id}.json`)
    if (c.text !== undefined) writeFileSync(path, c.text, 'utf8')
    caught(validateDefinitionFile(path), c.expect, path)
  })
})

describe('package-folder cases (tools/break_tests.py PKG_EXPECT)', () => {
  it.each(PACKAGE_CASES.map((c) => [c.id, c] as const))('%s is caught', (id, c) => {
    const root = join(tmp, id)
    cpSync(PACKAGES, root, {
      recursive: true,
      filter: (src) => !src.includes('_build') && !src.endsWith('.definition.json'),
    })
    const file = join(root, c.file)
    writeFileSync(file, c.change(readFileSync(file, 'utf8')), 'utf8')
    caught(validatePackageFolder(join(root, c.pid)), c.expect, file)
  })
})

describe('case list', () => {
  it('holds the same ids as tools/break_tests.py', () => {
    const source = (name: string): string =>
      readFileSync(join(ROOT, 'tools', name), 'utf8').replace(/\r\n/g, '\n')
    const [py, tables] = [source('break_tests.py'), source('break_rule_table.py')]
    const [lists, entry] = [source('break_lists.py'), source('break_cell_entry.py')]
    const [archived, layout] = [source('break_archived.py'), source('break_layout.py')]
    const [custom, cards] = [source('break_custom_lists.py'), source('break_card_layout.py')]
    const uploads = source('break_uploads.py')
    const block = (name: string, text = py): string => {
      const start = text.indexOf(`${name}:`)
      return text.slice(start, text.indexOf('\n}', start))
    }
    const definition = [
      block('DEF_EXPECT'),
      block('RULE_TABLE_EXPECT', tables),
      block('LIST_EXPECT', lists),
      block('CELL_ENTRY_EXPECT', entry),
      block('ARCHIVED_EXPECT', archived),
      block('LAYOUT_EXPECT', layout),
      block('CUSTOM_LIST_EXPECT', custom),
      block('CARD_LAYOUT_EXPECT', cards),
      block('UPLOAD_EXPECT', uploads),
    ].join('\n')
    const defIds = [...definition.matchAll(/(?:^ {4}|, )(\w+): f?"/gm)].map((m) => m[1])
    const rawIds = [...block('RAW_EXPECT').matchAll(/^ {4}"(\w+)": /gm)].map((m) => m[1])
    const pkgIds = [...block('PKG_EXPECT').matchAll(/^ {4}(\w+): /gm)].map((m) => m[1])
    const positive = (/^POSITIVE = \[([^\]]*)\]/m.exec(py)?.[1] ?? '')
      .split(',')
      .map((x) => x.trim())
    const missing = py.includes('"raw_missing"') ? ['raw_missing'] : []
    const python = [...defIds, ...rawIds, ...missing, ...pkgIds, ...positive].sort()
    expect([...ALL_CASE_IDS].sort()).toEqual(python)
    expect(python.length).toBeGreaterThan(80)
  })
})
