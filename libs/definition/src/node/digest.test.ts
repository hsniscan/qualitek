// packageDigest (decision 0012 §1): sha256 of the loaded package's text as writeJson prints it, independent of line
// endings and formatting, sensitive to the order of keys and parts.
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { loadPackage } from '../compose/package-load.ts'
import type { PackageSource } from '../compose/package-load.ts'
import { writeJson } from '../json/write.ts'
import { packageDigest } from './digest.ts'
import { readPackageSource } from './index.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const PACKAGES = join(ROOT, 'packages')
const L = { tr: 'x', en: 'x' }

const HEADER = {
  package: { id: 'a', label: L, version: '1.0.0', kind: 'discipline', requires: {} },
  roles: {},
}
const MODULE = { label: L, package: 'a', order: 1, requires: [], menu: [] }

function source(files: Readonly<Record<string, string>>): PackageSource {
  return {
    id: 'a',
    folder: '<pk>/a',
    files: Object.entries(files).map(([name, text]) => ({
      name,
      path: `<pk>/a/${name}`,
      content: { text },
    })),
  }
}

describe('packageDigest', () => {
  it('is the sha256 of writeJson(content) as 64 hex digits', () => {
    const pkg = loadPackage(readPackageSource(PACKAGES, 'core'))
    const expected = createHash('sha256').update(writeJson(pkg.content), 'utf8').digest('hex')
    expect(packageDigest(pkg)).toBe(expected)
    expect(packageDigest(pkg)).toMatch(/^[0-9a-f]{64}$/)
  })

  it('ignores formatting, line endings and a file split that keeps the merged order', () => {
    const o1 = { module: 'ma', label: L, items: [{ id: 'i', label: L }] }
    const o2 = { module: 'mb', label: L, items: [{ id: 'j', label: L }] }
    const one = source({
      'package.json': JSON.stringify(HEADER),
      'ma.json': JSON.stringify({ modules: { ma: MODULE }, option_lists: { o1 } }),
      'mb.json': JSON.stringify({ modules: { mb: { ...MODULE, order: 2 } }, option_lists: { o2 } }),
    })
    const reformatted = source({
      'package.json': JSON.stringify(HEADER, null, 4).replaceAll('\n', '\r\n'),
      'ma.json': JSON.stringify({ modules: { ma: MODULE }, option_lists: { o1, o2 } }, null, 1),
      'mb.json': JSON.stringify({ modules: { mb: { ...MODULE, order: 2 } } }),
    })
    expect(packageDigest(loadPackage(reformatted))).toBe(packageDigest(loadPackage(one)))
  })

  it('changes with the order of keys and sections', () => {
    const o1 = { module: 'ma', label: L, items: [{ id: 'i', label: L }] }
    const digestOf = (module: object): string =>
      packageDigest(
        loadPackage(
          source({ 'package.json': JSON.stringify(HEADER), 'ma.json': JSON.stringify(module) }),
        ),
      )
    const plain = digestOf({ modules: { ma: MODULE }, option_lists: { o1 } })
    expect(digestOf({ option_lists: { o1 }, modules: { ma: MODULE } })).not.toBe(plain)
    const label = { en: 'x', tr: 'x' }
    expect(digestOf({ modules: { ma: { ...MODULE, label } }, option_lists: { o1 } })).not.toBe(
      plain,
    )
  })

  it('changes when the content changes', () => {
    const a = source({
      'package.json': JSON.stringify(HEADER),
      'ma.json': JSON.stringify({ modules: { ma: MODULE } }),
    })
    const b = source({
      'package.json': JSON.stringify(HEADER),
      'ma.json': JSON.stringify({ modules: { ma: { ...MODULE, order: 3 } } }),
    })
    expect(packageDigest(loadPackage(a))).not.toBe(packageDigest(loadPackage(b)))
  })
})
