// The package catalog (decision 0012 §1): what is read at startup, the comparison with the lock
// file, and the startup check of every package with what it requires.
import { rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  packageFolder,
  samplePackage,
  writeClashes,
  type PackageFolder,
} from '../test-support/package-folder.ts'
import { CatalogError, loadCatalog, requiredClosure } from './catalog.ts'
import { checkCatalog, packagesDeps, preparePackages } from './setup.ts'

let folder: PackageFolder

beforeEach(() => {
  folder = packageFolder()
})

afterEach(() => {
  folder.remove()
})

/** Three valid packages; `alone` has no admin role. */
function writeSamples(): void {
  folder.write('zeta', samplePackage('zeta'))
  folder.write('alone', samplePackage('alone', { adminRole: null }))
  folder.write('beta', samplePackage('beta', { requires: { zeta: '1' }, version: '1.2.0' }))
  folder.lock()
}

describe('loadCatalog', () => {
  it('reads every package in catalog order with its header, digest and files', () => {
    writeSamples()
    const catalog = loadCatalog(folder.dir)
    expect(catalog.order).toEqual(['alone', 'zeta', 'beta'])
    const beta = catalog.byId.get('beta')
    expect(beta).toMatchObject({
      id: 'beta',
      version: '1.2.0',
      kind: 'discipline',
      label: { tr: 'x', en: 'x' },
      requires: ['zeta'],
      sha256: expect.stringMatching(/^[0-9a-f]{64}$/) as string,
    })
    expect(Object.isFrozen(beta)).toBe(true)
    // The text stays in memory: later changes on disk change nothing.
    rmSync(join(folder.dir, 'beta'), { recursive: true })
    expect(packagesDeps(catalog).installs.resolve(['zeta', 'beta']).kind).toBe('ready')
  })

  it("reads the repository's own packages, which match the lock file", () => {
    const catalog = loadCatalog()
    expect(catalog.order).toEqual(['core', 'welding', 'piping'])
    expect(catalog.byId.get('piping')?.requires).toEqual(['core', 'welding'])
  })

  it.each(['constructor', '__proto__', 'toString', '../core'])('%s finds nothing', (id) => {
    expect(loadCatalog().byId.has(id)).toBe(false)
  })

  it('refuses content that changed under a locked version, naming package and version', () => {
    writeSamples()
    folder.write('beta', samplePackage('beta', { version: '1.2.0', label: { tr: 'y', en: 'y' } }))
    expect(() => loadCatalog(folder.dir)).toThrow(CatalogError)
    expect(() => loadCatalog(folder.dir)).toThrow(/beta@1\.2\.0.*lock file/s)
  })

  it('refuses a version the lock file does not have', () => {
    writeSamples()
    folder.write('beta', samplePackage('beta', { requires: { zeta: '1' }, version: '1.3.0' }))
    expect(() => loadCatalog(folder.dir)).toThrow(/beta@1\.3\.0.*no entry/s)
  })

  it.each<[string, () => void, RegExp]>([
    [
      'a missing lock file',
      () => {
        rmSync(join(folder.dir, 'catalog.lock.json'))
      },
      /lock file cannot be read/,
    ],
    [
      'a broken lock file',
      () => {
        writeFileSync(join(folder.dir, 'catalog.lock.json'), '{')
      },
      /lock file cannot be read/,
    ],
    [
      'a package file that is not JSON',
      () => {
        folder.write('beta', { 'beta_m.json': '{' })
      },
      /broken package beta/,
    ],
    [
      'a label without both languages',
      () => {
        folder.write('beta', samplePackage('beta', { label: { tr: 'x' } }))
        folder.lock()
      },
      /beta: .*tr and en/,
    ],
  ])('refuses %s', (_name, breakIt, message) => {
    writeSamples()
    breakIt()
    expect(() => loadCatalog(folder.dir)).toThrow(CatalogError)
    expect(() => loadCatalog(folder.dir)).toThrow(message)
  })

  it('says where in the code an unexpected error of the startup check came from', () => {
    writeSamples()
    const deps = packagesDeps(loadCatalog(folder.dir))
    const trace = { message: 'failed', at: ['compose compose.ts:1:2'] }
    const broken = { kind: 'internal', reason: 'TypeError', trace } as const
    const installs = { ...deps.installs, pin: () => broken }
    const check = (): unknown => checkCatalog({ ...deps, installs })
    expect(check).toThrow(CatalogError)
    expect(check).toThrow(/TypeError\s+failed\s+compose compose\.ts:1:2/)
  })

  it('refuses a folder that cannot be a package, and a locked package without a folder', () => {
    writeSamples()
    folder.write('my-pack', samplePackage('beta'))
    expect(() => loadCatalog(folder.dir)).toThrow(CatalogError)
    expect(() => loadCatalog(folder.dir)).toThrow(/my-pack/)
    rmSync(join(folder.dir, 'my-pack'), { recursive: true })
    rmSync(join(folder.dir, 'beta'), { recursive: true })
    expect(() => loadCatalog(folder.dir)).toThrow(CatalogError)
    expect(() => loadCatalog(folder.dir)).toThrow(/beta/)
  })

  it('refuses a folder that is missing or has no package', () => {
    expect(() => loadCatalog(join(folder.dir, 'none'))).toThrow(CatalogError)
    expect(() => loadCatalog(folder.dir)).toThrow(CatalogError)
  })
})

describe('requiredClosure', () => {
  it('is the package with everything it requires, in catalog order', () => {
    const catalog = loadCatalog()
    expect(requiredClosure(catalog, 'core')).toEqual(['core'])
    expect(requiredClosure(catalog, 'piping')).toEqual(['core', 'welding', 'piping'])
  })
})

describe('the startup check', () => {
  it('composes and validates each package with what it requires and keeps the results', () => {
    writeSamples()
    const result = preparePackages(folder.dir)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.checked.map((s) => s.packages)).toEqual(['alone', 'zeta', 'zeta,beta'])
    expect(result.checked.every((s) => s.ms >= 0)).toBe(true)
    expect(result.deps.installs.peek(['zeta', 'beta'])?.kind).toBe('ready')
    // Valid but not installable alone: no reason to keep the server down.
    expect(result.deps.installs.peek(['alone'])).toMatchObject({
      kind: 'rejected',
      problems: [{ code: 'no_admin_role' }],
    })
  })

  it.each<[string, () => void, string]>([
    [
      'a requirement the catalog does not have',
      () => {
        folder.write('beta', samplePackage('beta', { requires: { gone: '1' } }))
      },
      'requirement_missing',
    ],
    [
      'a definition the validator refuses',
      () => {
        const files = samplePackage('beta')
        const module = files['beta_m.json'] as { views: { beta_grid: { columns: string[] } } }
        module.views.beta_grid.columns = ['no_such_field']
        folder.write('beta', files)
      },
      'invalid_definition',
    ],
    [
      'packages that clash with what they require',
      () => {
        writeClashes(folder)
      },
      'id_collision',
    ],
  ])('stops the server on %s', (_name, write, code) => {
    write()
    folder.lock()
    const result = preparePackages(folder.dir)
    expect(result).toMatchObject({ ok: false, message: expect.stringContaining(code) as string })
    expect(() => checkCatalog(packagesDeps(loadCatalog(folder.dir)))).toThrow(CatalogError)
  })

  it('reports a catalog problem as a message, not as a crash', () => {
    expect(preparePackages(join(folder.dir, 'none'))).toMatchObject({ ok: false })
  })
})
