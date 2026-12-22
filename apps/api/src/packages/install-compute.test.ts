// What one package set installs (decision 0012 §3, §4): the repository's packages composed once for
// this file, and small made-up packages for the refusals.
import {
  applyPatch,
  countErrors,
  EMPTY_INSTALL_BASE,
  validateDefinition,
  type JsonObject,
} from '@qualitek/definition'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  packageFolder,
  samplePackage,
  writeClashes,
  type Clashes,
  type PackageFolder,
} from '../test-support/package-folder.ts'
import { loadCatalog, type PackageCatalog } from './catalog.ts'
import {
  computeInstall,
  replay,
  withProjectName,
  type InstallEntry,
  type InstallOutcome,
} from './install-compute.ts'
import { rejectionOf } from './install-problems.ts'

const SETS = [['core'], ['core', 'welding'], ['core', 'welding', 'piping']] as const

let real: PackageCatalog
const entries = new Map<string, InstallEntry>()
let clashFolder: PackageFolder
let clashes: Clashes
let samples: PackageFolder

beforeAll(() => {
  real = loadCatalog()
  for (const ids of SETS) {
    const outcome = computeInstall(real, ids)
    if (outcome.kind !== 'ready') throw new Error(`${ids.join(',')}: ${outcome.kind}`)
    entries.set(ids.join(','), outcome.entry)
  }
  clashFolder = packageFolder()
  clashes = writeClashes(clashFolder)
  samples = packageFolder()
  samples.write('plain', samplePackage('plain', { adminRole: null }))
  samples.write('second', samplePackage('second', { requires: { plain: '2' } }))
  samples.lock()
})

afterAll(() => {
  clashFolder.remove()
  samples.remove()
})

const entryOf = (ids: readonly string[]): InstallEntry => {
  const entry = entries.get(ids.join(','))
  if (entry === undefined) throw new Error('not composed')
  return entry
}

const isDeepFrozen = (v: unknown): boolean =>
  typeof v !== 'object' || v === null
    ? true
    : Object.isFrozen(v) && Object.values(v).every(isDeepFrozen)

const problemsOf = (outcome: InstallOutcome): unknown =>
  outcome.kind === 'rejected' ? outcome.problems : outcome.kind

describe('computeInstall on the repository packages', () => {
  it.each(SETS.map((ids) => [ids.join('+'), ids] as const))(
    '%s: a valid, frozen definition that its patch reproduces without a remove',
    (_name, ids) => {
      const entry = entryOf(ids)
      expect(isDeepFrozen(entry)).toBe(true)
      expect(entry.patch.ops.filter((op) => op.op === 'remove')).toEqual([])
      const applied = applyPatch(EMPTY_INSTALL_BASE, entry.patch)
      expect(applied.ok && applied.definition).toEqual(entry.definition)
      expect(entry.packages.map((p) => p.id)).toEqual(ids)
      expect(entry.adminRoles.length).toBeGreaterThan(0)
      expect(entry.sizeBytes).toBeGreaterThan(10_000)
      expect((entry.definition['project'] as JsonObject)['languages']).toEqual(['tr', 'en'])
    },
  )

  it('shares the parts of the patch with the definition instead of copying them', () => {
    const { definition, patch } = entryOf(SETS[1])
    for (const [id, part] of Object.entries(definition['modules'] as JsonObject)) {
      expect(patch.ops.find((op) => op.path === `/modules/${id}`)?.value).toBe(part)
    }
  })
})

describe('withProjectName', () => {
  it.each(['a', 'x'.repeat(120), 'ş'.repeat(120), '名前 🚧'])(
    'puts %j into definition and patch, still valid and reproducible, the cache unchanged',
    (name) => {
      const entry = entryOf(SETS[2])
      const named = withProjectName(entry, name)
      if (named === null) throw new Error('no name operation')
      expect((named.definition['project'] as JsonObject)['name']).toBe(name)
      expect(countErrors(validateDefinition(named.definition))).toBe(0)
      const applied = applyPatch(EMPTY_INSTALL_BASE, named.patch)
      expect(applied.ok && applied.definition).toEqual(named.definition)
      expect((entry.definition['project'] as JsonObject)['name']).toBe('-')
      expect(named.definition['modules']).toBe(entry.definition['modules'])
    },
  )

  it('finds the operation by its path, not by its place; none or two give null', () => {
    const entry = entryOf(SETS[0])
    const reversed = { ...entry, patch: { ops: entry.patch.ops.toReversed() } }
    const ops = withProjectName(reversed, 'Ad')?.patch.ops.filter((op) => op.value === 'Ad')
    expect(ops).toEqual([{ op: 'replace', path: '/project/name', value: 'Ad' }])
    const without = entry.patch.ops.filter((op) => op.path !== '/project/name')
    expect(withProjectName({ ...entry, patch: { ops: without } }, 'Ad')).toBeNull()
    const twice = [...entry.patch.ops, { op: 'replace', path: '/project/name', value: 'x' } as const]
    expect(withProjectName({ ...entry, patch: { ops: twice } }, 'Ad')).toBeNull()
  })
})

describe('a patch that does not give the definition', () => {
  it('is a server fault: it applies but gives something else, or does not apply', () => {
    const { definition, patch } = entryOf(SETS[0])
    expect(replay(definition, patch)).toMatchObject({ kind: 'replayed' })
    const renamed = patch.ops.map((op) =>
      op.path === '/project/name' ? { ...op, value: 'x' } : op,
    )
    expect(replay(definition, { ops: renamed })).toEqual({
      kind: 'internal',
      reason: 'patch_differs',
    })
    const refused = [...patch.ops, { op: 'remove', path: '/modules/no_such_module' } as const]
    expect(replay(definition, { ops: refused })).toEqual({
      kind: 'internal',
      reason: 'patch_refused',
    })
  })
})

describe('sets that cannot be installed', () => {
  it('names every missing requirement', () => {
    expect(problemsOf(computeInstall(real, ['piping']))).toEqual([
      { code: 'requirement_missing', package: 'piping', requires: 'core' },
      { code: 'requirement_missing', package: 'piping', requires: 'welding' },
    ])
    expect(problemsOf(computeInstall(real, ['core', 'piping']))).toEqual([
      { code: 'requirement_missing', package: 'piping', requires: 'welding' },
    ])
  })

  it('names the wanted and the found major version', () => {
    expect(problemsOf(computeInstall(loadCatalog(samples.dir), ['plain', 'second']))).toEqual([
      { code: 'major_mismatch', package: 'second', requires: 'plain', major: '2', found: '1.0.0' },
    ])
  })

  it('names the clashing id or field and the package that has it already', () => {
    const catalog = loadCatalog(clashFolder.dir)
    expect(problemsOf(computeInstall(catalog, ['core', 'clash_test']))).toEqual([
      {
        code: 'id_collision',
        section: 'modules',
        id: clashes.moduleId,
        package: 'clash_test',
        installedBy: 'core',
      },
    ])
    expect(problemsOf(computeInstall(catalog, ['core', 'field_test']))).toEqual([
      {
        code: 'field_collision',
        package: 'field_test',
        recordType: clashes.recordType,
        fields: [clashes.field],
      },
    ])
  })

  it('refuses a valid set without a role that can manage the project', () => {
    expect(problemsOf(computeInstall(loadCatalog(samples.dir), ['plain']))).toEqual([
      { code: 'no_admin_role' },
    ])
  })

  it('refuses a definition above 2 MiB', () => {
    const folder = packageFolder()
    try {
      const huge = 'x'.repeat(2 * 1024 * 1024)
      folder.write('huge', samplePackage('huge'))
      const files = samplePackage('huge')
      const module = files['huge_m.json'] as { views: { huge_grid: { label: object } } }
      module.views.huge_grid.label = { tr: huge, en: 'x' }
      folder.write('huge', files)
      folder.lock()
      expect(problemsOf(computeInstall(loadCatalog(folder.dir), ['huge']))).toEqual([
        { code: 'definition_too_large' },
      ])
    } finally {
      folder.remove()
    }
  })

  it('an unexpected error is a server fault, given as a result', () => {
    expect(computeInstall(real, ['not_there'])).toEqual({
      kind: 'internal',
      reason: 'Error',
      trace: {
        message: 'package id is not in the catalog',
        at: expect.arrayContaining([
          expect.stringMatching(/catalogPackage .*catalog\.ts:\d+/) as string,
        ]) as string[],
      },
    })
  })
})

describe('rejectionOf', () => {
  it('turns every other problem into one invalid_definition; at most 20 go to the log', () => {
    const other = (i: number) =>
      ({
        kind: 'ref',
        code: 'ref.unknown',
        where: `views.v${String(i)}`,
        message: 'secret text',
      }) as const
    const known = {
      kind: 'package',
      code: 'package.requirement_missing',
      where: '',
      message: 'm',
      params: { package: 'b', requires: 'a' },
    } as const
    const result = rejectionOf([...Array.from({ length: 25 }, (_, i) => other(i)), known])
    expect(result.problems).toEqual([
      { code: 'requirement_missing', package: 'b', requires: 'a' },
      { code: 'invalid_definition' },
    ])
    expect(result.logged).toHaveLength(20)
    expect(result.logged[0]).toEqual({ code: 'ref.unknown', where: 'views.v0' })
    expect(JSON.stringify(result)).not.toContain('secret')
  })

  it('a known code without its parameters counts as invalid_definition', () => {
    const bare = { kind: 'package', code: 'package.id_collision', where: '', message: 'm' } as const
    expect(rejectionOf([bare]).problems).toEqual([{ code: 'invalid_definition' }])
  })
})
