// Package install helpers (decision 0012): the empty install base, the install patch (a generic diff from that
// base), catalog order and the canonical package set, and the admin-role criterion. Real packages come from the
// repository's packages/ folder; small definitions are made up.
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import { composeProject } from '../compose/compose.ts'
import { ComposeError, loadPackage } from '../compose/package-load.ts'
import type { Package, PackageSource } from '../compose/package-load.ts'
import { countErrors } from '../errors.ts'
import type { DefinitionError } from '../errors.ts'
import { isIntegralFloat, markFloats } from '../json/float-marks.ts'
import { deepFreeze } from '../json/freeze.ts'
import { parseJson } from '../json/parse.ts'
import type { JsonObject, JsonValue } from '../json/value.ts'
import { writeJson } from '../json/write.ts'
import { readPackageSource } from '../node/index.ts'
import { applyPatch } from '../patch/apply.ts'
import { applyOps } from '../patch/ops.ts'
import type { DefinitionPatch } from '../patch/types.ts'
import { validateDefinition } from '../validate.ts'
import { adminRoleKeys } from './admin-roles.ts'
import { EMPTY_INSTALL_BASE } from './base.ts'
import { canonicalPackageSet, catalogOrder } from './catalog.ts'
import { installPatch } from './diff.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const PACKAGES = join(ROOT, 'packages')
const REAL_IDS = ['core', 'piping', 'welding']
const SETS: readonly (readonly string[])[] = [
  ['core'],
  ['core', 'welding'],
  ['core', 'welding', 'piping'],
]
const L = { tr: 'x', en: 'x' }

function isDeepFrozen(v: unknown): boolean {
  if (typeof v !== 'object' || v === null) return true
  return Object.isFrozen(v) && Object.values(v).every(isDeepFrozen)
}

/** The skeleton the server composes with: a placeholder name, tr and en, no parties (decision 0012 §3, §11). */
function serverSkeleton(ids: readonly string[]): JsonObject {
  return { project: { name: '-', languages: ['tr', 'en'], parties: [] }, packages: [...ids] }
}

function compose(ids: readonly string[]): JsonObject {
  return composeProject(
    serverSkeleton(ids),
    ids.map((id) => readPackageSource(PACKAGES, id)),
  )
}

/** The base after the patch's ops, without validation (the made-up definitions are not valid). */
function replay(patch: DefinitionPatch): JsonValue {
  const r = applyOps(EMPTY_INSTALL_BASE, patch.ops)
  if (!r.ok) throw new Error(r.errors.map((e) => `${e.where}: ${e.message}`).join('\n'))
  return r.value
}

/** A definition shaped like the base with some sections changed (key order kept as in the base). */
function defn(changes: Readonly<Record<string, JsonValue>>): JsonObject {
  return { ...EMPTY_INSTALL_BASE, ...changes }
}

function pkg(id: string, requires: Readonly<Record<string, string>> = {}): Package {
  return { id, content: { package: { id, version: '1.0.0', requires } } }
}

let real: Package[] = []
const composed = new Map<string, JsonObject>()

beforeAll(() => {
  real = REAL_IDS.map((id) => loadPackage(readPackageSource(PACKAGES, id)))
  for (const ids of SETS) composed.set(ids.join(','), deepFreeze(compose(ids)))
})

function composedSet(ids: readonly string[]): JsonObject {
  const d = composed.get(ids.join(','))
  if (d === undefined) throw new Error(`not composed: ${ids.join(',')}`)
  return d
}

describe('EMPTY_INSTALL_BASE', () => {
  it('is the empty definition of decision 0012 §4, without groupings and lists', () => {
    expect(EMPTY_INSTALL_BASE).toEqual({
      schema_version: 1,
      project: { name: '', languages: [], parties: [], packages: {}, settings: {} },
      modules: {},
      option_lists: {},
      record_types: {},
      workflows: {},
      rules: [],
      metrics: {},
      views: {},
      imports: {},
      templates: {},
      scene: { sources: [], layers: [] },
      roles: {},
      schedules: [],
      data_sources: [],
    })
    expect(writeJson(EMPTY_INSTALL_BASE)).toContain('"schema_version": 1,')
  })

  it('is deeply frozen', () => {
    expect(isDeepFrozen(EMPTY_INSTALL_BASE)).toBe(true)
    expect(() => {
      ;(EMPTY_INSTALL_BASE['rules'] as JsonValue[]).push(1)
    }).toThrow(TypeError)
  })

  it('does not pass the validator (it is only a base)', () => {
    expect(countErrors(validateDefinition(EMPTY_INSTALL_BASE))).toBeGreaterThan(0)
  })
})

describe('installPatch on the repository packages', () => {
  it.each(SETS.map((ids) => [ids.join('+'), ids] as const))(
    '%s: replays to the same bytes, passes applyPatch and has no remove',
    (_name, ids) => {
      const d = composedSet(ids)
      const patch = installPatch(d)
      expect(patch.ops.filter((op) => op.op === 'remove')).toEqual([])
      expect(patch.ops.every((op) => op.op === 'add' || op.op === 'replace')).toBe(true)
      const r = applyPatch(EMPTY_INSTALL_BASE, patch)
      expect(r.ok).toBe(true)
      if (!r.ok) return
      expect(r.definition).toEqual(d)
      expect(writeJson(r.definition)).toBe(writeJson(d))
    },
  )

  it('starts with the name and the two languages, then adds one op per part', () => {
    const d = composedSet(['core', 'welding', 'piping'])
    const ops = installPatch(d).ops
    expect(ops.slice(0, 3)).toEqual([
      { op: 'replace', path: '/project/name', value: '-' },
      { op: 'add', path: '/project/languages/-', value: 'tr' },
      { op: 'add', path: '/project/languages/-', value: 'en' },
    ])
    expect(ops.filter((op) => op.path === '/project/name')).toHaveLength(1)
    const modulePaths = ops.filter((op) => op.path.startsWith('/modules/')).map((op) => op.path)
    expect(modulePaths).toEqual(Object.keys(d['modules'] as JsonObject).map((m) => `/modules/${m}`))
    const rules = d['rules'] as readonly JsonValue[]
    expect(ops.filter((op) => op.path === '/rules/-')).toHaveLength(rules.length)
    const packages = Object.keys((d['project'] as JsonObject)['packages'] as JsonObject)
    expect(
      ops.filter((op) => op.path.startsWith('/project/packages/')).map((op) => op.path),
    ).toEqual(packages.map((p) => `/project/packages/${p}`))
  })

  it('shares the values of its ops with the definition (no copies)', () => {
    const d = composedSet(['core', 'welding'])
    const ops = installPatch(d).ops
    const modules = d['modules'] as JsonObject
    for (const [id, part] of Object.entries(modules)) {
      expect(ops.find((op) => op.path === `/modules/${id}`)?.value).toBe(part)
    }
    const rules = d['rules'] as readonly JsonValue[]
    const ruleOps = ops.filter((op) => op.path === '/rules/-')
    rules.forEach((rule, i) => {
      expect(ruleOps[i]?.value).toBe(rule)
    })
  })

  it('gives the same patch for the same definition and changes neither input nor base', () => {
    const d = composedSet(['core'])
    const before = writeJson(d)
    const a = installPatch(d)
    const b = installPatch(structuredClone(d))
    expect(JSON.stringify(a)).toBe(JSON.stringify(b))
    expect(writeJson(d)).toBe(before)
    expect(isDeepFrozen(EMPTY_INSTALL_BASE)).toBe(true)
  })

  it('a changed name (edge lengths, non-ASCII) does not change the validation result', () => {
    const d = composedSet(['core', 'welding', 'piping'])
    const baseline = validateDefinition(d).map((e) => e.code)
    for (const name of ['a', 'ş'.repeat(120), 'Ünlü / 名前 🚧 ', 'x'.repeat(120)]) {
      const renamed = { ...d, project: { ...(d['project'] as JsonObject), name } }
      expect(validateDefinition(renamed).map((e) => e.code)).toEqual(baseline)
    }
  })
})

describe('installPatch as a generic diff', () => {
  it('returns no op for the base itself', () => {
    expect(installPatch(EMPTY_INSTALL_BASE)).toEqual({ ops: [] })
  })

  it('adds missing keys whole, appends to empty arrays and replaces changed values', () => {
    const target = defn({
      schema_version: 2,
      project: {
        name: 'P',
        languages: ['tr'],
        parties: [{ id: 'p1', label: L }],
        packages: { a: { version: '1.0.0' } },
        settings: { s: { value: 1 } },
        groupings: { g: { label: L } },
      },
      modules: { m: { label: L, menu: [] } },
      rules: [{ id: 'r1' }, { id: 'r2' }],
    })
    const ops = installPatch(target).ops
    expect(ops).toEqual([
      { op: 'replace', path: '/schema_version', value: 2 },
      { op: 'replace', path: '/project/name', value: 'P' },
      { op: 'add', path: '/project/languages/-', value: 'tr' },
      { op: 'add', path: '/project/parties/-', value: { id: 'p1', label: L } },
      { op: 'add', path: '/project/packages/a', value: { version: '1.0.0' } },
      { op: 'add', path: '/project/settings/s', value: { value: 1 } },
      { op: 'add', path: '/project/groupings', value: { g: { label: L } } },
      { op: 'add', path: '/modules/m', value: { label: L, menu: [] } },
      { op: 'add', path: '/rules/-', value: { id: 'r1' } },
      { op: 'add', path: '/rules/-', value: { id: 'r2' } },
    ])
    expect(writeJson(replay({ ops }))).toBe(writeJson(target))
  })

  it('removes keys the target lacks and replaces on a type change', () => {
    const noMetrics = Object.fromEntries(
      Object.entries(EMPTY_INSTALL_BASE).filter(([k]) => k !== 'metrics'),
    )
    const target: JsonObject = { ...noMetrics, rules: {}, views: [] }
    const ops = installPatch(target).ops
    expect(ops).toEqual([
      { op: 'replace', path: '/rules', value: {} },
      { op: 'remove', path: '/metrics' },
      { op: 'replace', path: '/views', value: [] },
    ])
    expect(replay({ ops })).toEqual(target)
  })

  it('escapes keys as JSON Pointer segments', () => {
    const target = defn({ modules: { 'a/b~c': { label: L } } })
    const ops = installPatch(target).ops
    expect(ops).toEqual([{ op: 'add', path: '/modules/a~1b~0c', value: { label: L } }])
    expect(replay({ ops })).toEqual(target)
  })

  it('keeps integral floats written as floats', () => {
    const settings: JsonObject = parseJson('{"tol": 1.0, "n": 2}') as JsonObject
    const languages = parseJson('[1.0, 2]') as JsonValue[]
    const target = {
      ...EMPTY_INSTALL_BASE,
      project: { ...(EMPTY_INSTALL_BASE['project'] as JsonObject), settings, languages },
    }
    markFloats(target, new Set(['schema_version']))
    const ops = installPatch(target).ops
    expect(ops.map((op) => op.path)).toEqual([
      '/schema_version',
      '/project/languages/-',
      '/project/languages/-',
      '/project/settings/tol',
      '/project/settings/n',
    ])
    expect(isIntegralFloat(ops[0] as unknown as JsonObject, 'value')).toBe(true)
    expect(isIntegralFloat(ops[1] as unknown as JsonObject, 'value')).toBe(true)
    expect(isIntegralFloat(ops[2] as unknown as JsonObject, 'value')).toBe(false)
    expect(isIntegralFloat(ops[3] as unknown as JsonObject, 'value')).toBe(true)
    expect(writeJson(replay({ ops }))).toBe(writeJson(target))
    expect(writeJson(replay({ ops }))).toContain('"tol": 1.0')
  })

  it('replaces an object whole when adding into it would change its key order', () => {
    // compose puts the skeleton's scene origin before sources and layers; adding it would put it last.
    const target = defn({ scene: { origin: { e: 0 }, sources: [], layers: [] } })
    const ops = installPatch(target).ops
    expect(ops).toEqual([
      { op: 'replace', path: '/scene', value: { origin: { e: 0 }, sources: [], layers: [] } },
    ])
    expect(writeJson(replay({ ops }))).toBe(writeJson(target))
  })

  it('replaces an object whose keys are the same but in another order', () => {
    const target = defn({ scene: { layers: [], sources: [] } })
    const ops = installPatch(target).ops
    expect(ops).toEqual([{ op: 'replace', path: '/scene', value: { layers: [], sources: [] } }])
    expect(writeJson(replay({ ops }))).toBe(writeJson(target))
  })

  it('refuses a root key order the replay cannot give; new root keys go last', () => {
    const reversed = Object.fromEntries(Object.entries(EMPTY_INSTALL_BASE).reverse())
    expect(() => installPatch(reversed)).toThrow(RangeError)
    expect(() => installPatch({ extra: 1, ...EMPTY_INSTALL_BASE })).toThrow(RangeError)
    const { rules, metrics, ...others } = EMPTY_INSTALL_BASE
    const { schema_version, project, ...rest } = EMPTY_INSTALL_BASE
    for (const middle of [
      { ...others, metrics: metrics ?? {}, rules: rules ?? [] },
      { schema_version: schema_version ?? 1, extra: 1, project: project ?? {}, ...rest },
    ]) {
      expect(() => installPatch(middle)).toThrow(RangeError)
    }
    const last = defn({ extra: 1 })
    const patch = installPatch(last)
    expect(patch.ops).toEqual([{ op: 'add', path: '/extra', value: 1 }])
    expect(writeJson(replay(patch))).toBe(writeJson(last))
  })

  it('replaces a non-empty base array and an array that cannot be appended element by element', () => {
    const noIdAfterId = defn({ rules: [{ id: 'r1' }, { x: 1 }] })
    expect(installPatch(noIdAfterId).ops).toEqual([
      { op: 'replace', path: '/rules', value: [{ id: 'r1' }, { x: 1 }] },
    ])
    expect(replay(installPatch(noIdAfterId))).toEqual(noIdAfterId)
    const twice = defn({ rules: [{ id: 'r1' }, { id: 'r1' }] })
    expect(installPatch(twice).ops).toEqual([
      { op: 'replace', path: '/rules', value: [{ id: 'r1' }, { id: 'r1' }] },
    ])
    expect(replay(installPatch(twice))).toEqual(twice)
    const mixed = defn({ rules: [{ x: 1 }, { id: 'r1' }] })
    expect(installPatch(mixed).ops.map((op) => op.op)).toEqual(['add', 'add'])
    expect(replay(installPatch(mixed))).toEqual(mixed)
  })
})

describe('catalogOrder and canonicalPackageSet', () => {
  it('orders the repository packages by dependency', () => {
    expect(catalogOrder(real)).toEqual(['core', 'welding', 'piping'])
    expect(catalogOrder([...real].reverse())).toEqual(['core', 'welding', 'piping'])
  })

  it('puts required packages first and breaks ties by code point', () => {
    const made = [pkg('c', { a: '1', b: '1' }), pkg('a', { z: '1' }), pkg('z'), pkg('b'), pkg('B')]
    expect(catalogOrder(made)).toEqual(['B', 'b', 'z', 'a', 'c'])
    expect(catalogOrder([...made].reverse())).toEqual(['B', 'b', 'z', 'a', 'c'])
  })

  it('ignores requirements outside the catalog and ends cycles in code point order', () => {
    expect(catalogOrder([pkg('b', { gone: '1' }), pkg('a')])).toEqual(['a', 'b'])
    expect(catalogOrder([pkg('a', { gone: '1' }), pkg('b')])).toEqual(['a', 'b'])
    expect(
      catalogOrder([pkg('y', { x: '1' }), pkg('x', { y: '1' }), pkg('a', { x: '1' })]),
    ).toEqual(['a', 'x', 'y'])
  })

  it('sorts a request into catalog order without changing it', () => {
    const order = ['core', 'welding', 'piping']
    const request = Object.freeze(['piping', 'welding', 'core'])
    expect(canonicalPackageSet(request, order)).toEqual(['core', 'welding', 'piping'])
    expect(canonicalPackageSet(['welding', 'core'], order)).toEqual(['core', 'welding'])
    expect(request).toEqual(['piping', 'welding', 'core'])
  })

  it('refuses an unknown or repeated id', () => {
    const order = ['core', 'welding']
    expect(() => canonicalPackageSet(['core', 'nope'], order)).toThrow(RangeError)
    expect(() => canonicalPackageSet(['constructor'], order)).toThrow(RangeError)
    expect(() => canonicalPackageSet(['__proto__'], order)).toThrow(RangeError)
    expect(() => canonicalPackageSet(['core', 'core'], order)).toThrow(RangeError)
  })

  it('refuses a catalog that lists an id twice', () => {
    expect(() => canonicalPackageSet(['b', 'a'], ['a', 'b', 'a'])).toThrow(RangeError)
  })

  it('any request order gives the same definition and patch', () => {
    const order = catalogOrder(real)
    const texts = [
      ['piping', 'welding', 'core'],
      ['welding', 'piping', 'core'],
      ['core', 'welding', 'piping'],
    ].map((request) => {
      const d = compose(canonicalPackageSet(request, order))
      return `${writeJson(d)}${JSON.stringify(installPatch(d))}`
    })
    expect(new Set(texts).size).toBe(1)
  })
})

describe('a made-up package that clashes with core', () => {
  /** clash_test defines core's first module again, with core's first rule (decision 0012, Testler 4). */
  function clashSource(): PackageSource {
    const core = loadPackage(readPackageSource(PACKAGES, 'core'))
    const [mid, module] = Object.entries(core.content['modules'] as JsonObject)[0] ?? []
    const rule = ((core.content['rules'] as readonly JsonObject[] | undefined) ?? [])[0]
    if (mid === undefined || rule === undefined) throw new Error('core has no module or rule')
    const header = {
      package: {
        id: 'clash_test',
        label: L,
        version: '1.0.0',
        kind: 'discipline',
        requires: { core: '1' },
      },
      roles: {},
    }
    const part = {
      modules: { [mid]: { ...(module as JsonObject), package: 'clash_test' } },
      rules: [{ ...rule, module: mid }],
    }
    return {
      id: 'clash_test',
      folder: '<pk>/clash_test',
      files: [
        {
          name: 'package.json',
          path: '<pk>/clash_test/package.json',
          content: { text: JSON.stringify(header) },
        },
        {
          name: `${mid}.json`,
          path: `<pk>/clash_test/${mid}.json`,
          content: { text: JSON.stringify(part) },
        },
      ],
    }
  }

  it('reports both collisions with params, installedBy being the package earlier in catalog order', () => {
    const clash = clashSource()
    const order = catalogOrder([...real, loadPackage(clash)])
    const ids = canonicalPackageSet(['clash_test', 'core'], order)
    expect(ids).toEqual(['core', 'clash_test'])
    const byId = (id: string): PackageSource =>
      id === 'clash_test' ? clash : readPackageSource(PACKAGES, id)
    let problems: readonly DefinitionError[] = []
    try {
      composeProject(serverSkeleton(ids), ids.map(byId))
    } catch (e) {
      if (!(e instanceof ComposeError)) throw e
      problems = e.problems
    }
    const params = problems.map((p) => p.params)
    expect(params).toHaveLength(2)
    expect(params[0]).toMatchObject({
      section: 'modules',
      package: 'clash_test',
      installedBy: 'core',
    })
    expect(params[1]).toMatchObject({
      section: 'rules',
      package: 'clash_test',
      installedBy: 'core',
    })
    expect(problems.every((p) => p.code === 'package.id_collision')).toBe(true)
  })
})

describe('adminRoleKeys', () => {
  const ADMIN = { definition: 'edit', manage_users: true, party_scope: 'all' }

  it('finds no role in a definition without one', () => {
    expect(adminRoleKeys(EMPTY_INSTALL_BASE)).toEqual([])
    expect(
      adminRoleKeys(defn({ roles: { viewer: { definition: 'view', party_scope: 'all' } } })),
    ).toEqual([])
    expect(adminRoleKeys(null)).toEqual([])
    expect(adminRoleKeys(defn({ roles: [] }))).toEqual([])
  })

  it('needs all three: definition edit, manage_users true, party_scope all', () => {
    const roles = {
      admin: ADMIN,
      no_users: { ...ADMIN, manage_users: false },
      users_missing: { definition: 'edit', party_scope: 'all' },
      own_scope: { ...ADMIN, party_scope: 'own' },
      future_scope: { ...ADMIN, party_scope: 'some_later_scope' },
      view_only: { ...ADMIN, definition: 'view' },
      no_definition: { ...ADMIN, definition: 'none' },
      users_text: { ...ADMIN, manage_users: 'true' },
      not_object: 'edit',
    }
    expect(adminRoleKeys(defn({ roles }))).toEqual(['admin'])
  })

  it('sorts two or more roles by UTF-16 code unit, not by locale', () => {
    expect(adminRoleKeys(defn({ roles: { qaa: ADMIN, qa_lead: ADMIN } }))).toEqual([
      'qa_lead',
      'qaa',
    ])
    expect(adminRoleKeys(defn({ roles: { a_b: ADMIN, a1: ADMIN, b: ADMIN } }))).toEqual([
      'a1',
      'a_b',
      'b',
    ])
  })

  it('finds the admin role of the repository packages', () => {
    for (const ids of SETS) expect(adminRoleKeys(composedSet(ids))).toEqual(['project_manager'])
  })
})
