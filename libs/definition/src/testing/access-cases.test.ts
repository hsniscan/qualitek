// The party access and role field rules (decision 0014, part 4-1a): every shared break case with its stable code and
// location, what composition writes, the default-deny rule, the dependency map, and the rules written into a copy of
// the real packages in each set they are installed in.
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { ComposeError } from '../compose/package-load.ts'
import { renderError, renderProblem } from '../errors.ts'
import type { DefinitionError } from '../errors.ts'
import { pyStr } from '../json/py.ts'
import { get } from '../json/value.ts'
import type { JsonObject, JsonValue } from '../json/value.ts'
import { validateDefinition } from '../validate.ts'
import { visibilityDependencies } from '../validator/visibility.ts'
import { composeFixture, edited, editedFile } from './access-fixtures.ts'
import type { AccessCases, FixtureOp, PackageFiles } from './access-fixtures.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const readJson = (...path: string[]): unknown =>
  JSON.parse(readFileSync(join(ROOT, ...path), 'utf8'))

const PACKAGES = (
  readJson('tools', 'fixtures', 'access_packages.json') as { packages: PackageFiles }
).packages
const CASES = readJson('tools', 'fixtures', 'access_cases.json') as AccessCases
const base = composeFixture(PACKAGES, ['base', 'extra'])

const at = (d: JsonObject, ...path: (string | number)[]): JsonValue | undefined =>
  path.reduce<JsonValue | undefined>(
    (x, k) => (typeof k === 'number' ? (x as readonly JsonValue[])[k] : get(x, k)),
    d,
  )
const change = (...ops: FixtureOp[]): JsonObject => edited(base, ops) as JsonObject

describe('definition cases (tools/fixtures/access_cases.json)', () => {
  it.each(CASES.definition.map((c) => [c.id, c] as const))('%s', (_id, c) => {
    const errors = validateDefinition(edited(base, c.ops) as JsonValue, {
      roleScopes: c.role_scopes === true,
    })
    if (c.expect === null) {
      expect(errors.map(renderError)).toEqual([])
      return
    }
    const { code, where, needle } = c.expect
    const hit = errors.find((x) => x.code === code && x.where === where)
    expect(hit, `${code} @ ${where} in\n${errors.map(renderError).join('\n')}`).toBeDefined()
    expect(errors.some((x) => renderError(x).includes(needle))).toBe(true)
  })
})

describe('package cases (tools/fixtures/access_cases.json)', () => {
  const problems = (packages: PackageFiles, ids: readonly string[]): readonly DefinitionError[] => {
    try {
      return validateDefinition(composeFixture(packages, ids))
    } catch (e) {
      if (e instanceof ComposeError) return e.problems
      throw e
    }
  }
  it.each(CASES.package.map((c) => [c.id, c] as const))('%s', (_id, c) => {
    const ids = c.package === 'base' ? ['base'] : ['base', 'extra']
    const found = problems(editedFile(PACKAGES, c.file, c.ops), ids)
    if (c.expect === null) {
      expect(found.map(renderProblem)).toEqual([])
      return
    }
    const { code, where, needle } = c.expect
    const hit = found.find((x) => x.code === code && x.where === where)
    expect(hit, `${code} @ ${where} in\n${found.map(renderProblem).join('\n')}`).toBeDefined()
    expect(found.some((x) => renderProblem(x).includes(needle))).toBe(true)
  })
})

describe('composition', () => {
  it('appends added paths with the module that added them and changes nothing else', () => {
    const path = { link: ['spot.person'], assigned: true, scopes: ['assigned'] }
    expect(at(base, 'record_types', 'person', 'party_access')).toEqual({
      via: [{ module: 'site', ...path }],
    })
    const own = { link: ['person'], party: 'employer', scopes: ['own'] }
    expect(at(base, 'record_types', 'card', 'party_access', 'via')).toEqual([
      own,
      { module: 'site', ...path, link: ['person', 'spot.person'] },
    ])
    expect(at(base, 'record_types', 'card', 'fields', 'site_note', 'module')).toBe('site')
    expect(at(base, 'record_types', 'job', 'party_access')).toEqual(
      at(PACKAGES['base']?.['jobs.json'] as JsonObject, 'record_types', 'job', 'party_access'),
    )
  })

  it("ignores a 'module' written in the extension and keeps the other party_access keys", () => {
    const ops: FixtureOp[] = [
      { at: ['extend_record_types', 0, 'party_access', 'via', 0, 'module'], set: 'jobs' },
      { at: ['extend_record_types', 0, 'record_type'], set: 'job' },
      {
        at: ['extend_record_types', 0, 'party_access', 'via', 0, 'link'],
        set: ['crew', 'spot.person'],
      },
    ]
    const d = composeFixture(editedFile(PACKAGES, 'extra/site.json', ops), ['base', 'extra'])
    expect(at(d, 'record_types', 'job', 'party_access', 'via', 1, 'module')).toBe('site')
    expect(at(d, 'record_types', 'job', 'party_access', 'assignable')).toEqual(['third_party'])
    expect(validateDefinition(d).map(renderError)).toEqual([])
  })

  it('adds read-only and visible fields to a role, opening visible_fields where it gives read', () => {
    expect(at(base, 'roles', 'sub', 'readonly_fields')).toEqual({
      job: ['note', 'checks.result', 'readings'],
      card: ['site_note'],
    })
    expect(at(base, 'roles', 'lab', 'visible_fields')).toEqual({
      job: ['note', 'checks.result', 'crew.remark', 'readings.value'],
      spot: ['person', 'created_at', 'spot_state', 'spot_holder'],
    })
    expect(at(base, 'roles', 'checker', 'visible_fields')).toBeUndefined()
  })

  it('lets a package add its own field to a list another package opened', () => {
    const added = editedFile(PACKAGES, 'extra/site.json', [
      {
        at: ['extend_record_types'],
        append: {
          record_type: 'job',
          module: 'site',
          fields: { site_note: { type: 'text', label: { tr: 'x', en: 'x' } } },
        },
      },
    ])
    const both = editedFile(added, 'extra/package.json', [
      { at: ['extend_roles', 2, 'visible_fields', 'job'], set: ['site_note'] },
    ])
    const hidden = composeFixture(added, ['base', 'extra'])
    expect(at(hidden, 'roles', 'lab', 'visible_fields', 'job')).not.toContain('site_note')
    const shown = composeFixture(both, ['base', 'extra'])
    expect(at(shown, 'roles', 'lab', 'visible_fields', 'job')).toContain('site_note')
    expect(validateDefinition(shown).map(renderError)).toEqual([])
  })

  it('is valid with the base package alone', () => {
    const d = composeFixture(PACKAGES, ['base'])
    expect(validateDefinition(d, { roleScopes: true }).map(renderError)).toEqual([])
  })
})

describe('dependency map cases (tools/fixtures/access_cases.json)', () => {
  it.each(CASES.map.map((c) => [c.id, c] as const))('%s', (_id, c) => {
    const found = Object.fromEntries(
      Object.entries(visibilityDependencies(change(...c.ops))).flatMap(([rt, fields]) =>
        Object.entries(fields).map(([path, info]) => [`${rt} ${path}`, info]),
      ),
    )
    const names = Object.keys(c.deps)
    const shown = Object.fromEntries(
      names.map((n) => [n, found[n]?.fields.map((k) => k.join(' ')) ?? null]),
    )
    expect(shown).toEqual(c.deps)
    expect(names.filter((n) => found[n]?.unresolved)).toEqual(c.unresolved)
    if (c.complete === true) expect(Object.keys(found).sort()).toEqual([...names].sort())
  })
})

describe('visibilityDependencies', () => {
  const deps = visibilityDependencies(base)
  const of = (rt: string, path: string, map = deps): string[] | undefined =>
    map[rt]?.[path]?.fields.map((k) => k.join(' '))

  it('follows formulas, conditions and links to the end', () => {
    expect(of('job', 'double_cost')).toEqual(['job cost'])
    expect(of('job', 'cost_note')).toEqual(['job cost', 'job double_cost'])
    expect(of('job', 'origin_owner')).toEqual(['doc title', 'job doc', 'job origin'])
    expect(of('job', 'checks.reason')).toEqual(['job checks.result'])
  })

  it('counts the link a rollup walks, its extra field, condition, order and measure', () => {
    expect(of('job', 'call_count')).toEqual(['call jobs'])
    expect(of('job', 'last_outcome')).toEqual([
      'sheet jobs',
      'sheet jobs.outcome',
      'sheet sheet_date',
    ])
    expect(of('job', 'checks.sheet_no')).toEqual(['sheet jobs', 'sheet kind', 'sheet sheet_no'])
    expect(of('person', 'cost_sum')).toEqual(['job cost', 'job crew'])
    expect(of('person', 'valid_cards')).toEqual(['card person', 'card valid'])
  })

  it('reads through a metric: where, ratio, measure and the metrics of its formula, not group_by', () => {
    const rate = ['job cost', 'job crew', 'job done', 'job note']
    expect(of('person', 'done_rate')).toEqual(rate)
    expect(of('person', 'level')).toEqual([...rate, 'person done_rate'])
    const d = change(
      {
        at: ['metrics', 'outer'],
        set: { record_type: 'job', formula: { op: 'add', args: [{ metric: 'job_done_rate' }, 1] } },
      },
      {
        at: ['metrics', 'job_done_rate', 'variants'],
        set: [{ when: { field: 'owner', is_not: null }, sum: 'double_cost' }],
      },
      { at: ['record_types', 'person', 'fields', 'done_rate', 'metric'], set: 'outer' },
    )
    expect(of('person', 'done_rate', visibilityDependencies(d))).toEqual([
      'job cost',
      'job crew',
      'job done',
      'job double_cost',
      'job note',
      'job owner',
    ])
  })

  it('reads the values and linked records of a condition', () => {
    const when = {
      any: [
        { not: { field: 'cost', gt: 'this.owner' } },
        {
          related: 'card',
          each: 'crew',
          where: { field: 'person', is: 'item.level' },
          count: { gt: 0 },
        },
        { field: 'employer', each: 'crew', is: ['item.name', 'x'] },
      ],
    }
    const d = change({ at: ['record_types', 'job', 'fields', 'note', 'visible_when'], set: when })
    expect(of('job', 'note', visibilityDependencies(d))).toEqual(
      expect.arrayContaining([
        'card person',
        'job cost',
        'job crew',
        'job owner',
        'person employer',
        'person level',
        'person name',
        'job done', // through person.level and its metric
      ]),
    )
  })

  it('walks children, extra fields with a condition, and leaves plain fields out', () => {
    const d = change(
      { at: ['record_types', 'card', 'parent'], set: 'spot' },
      {
        at: ['record_types', 'spot', 'fields', 'n'],
        set: { type: 'rollup', from: 'children', aggregate: 'max', field: 'card_no' },
      },
      {
        at: ['record_types', 'job', 'fields', 'crew', 'through', 'hours', 'visible_when'],
        set: { field: 'done', is: true },
      },
    )
    const map = visibilityDependencies(d)
    expect(of('spot', 'n', map)).toEqual(['card card_no', 'card parent'])
    expect(of('job', 'crew.hours', map)).toEqual(['job done'])
    expect(map['job']?.['cost']).toBeUndefined()
    expect(map['call']).toBeUndefined()
  })

  it('marks what it cannot follow, also for the fields built on it, and ends on a cycle', () => {
    const d = change(
      { at: ['record_types', 'person', 'fields', 'done_rate', 'metric'], set: 'ghost' },
      { at: ['record_types', 'person', 'fields', 'cost_sum', 'measure'], set: 'ghost' },
      { at: ['record_types', 'job', 'fields', 'double_cost', 'formula'], set: 'cost_note' },
      { at: ['record_types', 'job', 'fields', 'call_count', 'from'], set: 'call.ghost' },
    )
    const map = visibilityDependencies(d)
    expect(map['person']?.['level']?.unresolved).toBe(true)
    expect(map['person']?.['cost_sum']?.unresolved).toBe(true)
    expect(map['job']?.['call_count']?.unresolved).toBe(true)
    expect(map['person']?.['job_count']?.unresolved).toBe(false)
    expect(of('job', 'double_cost', map)).toEqual(['job cost_note'])
  })
})

describe('the real packages', () => {
  const sets = [['core'], ['core', 'welding'], ['core', 'welding', 'piping']] as const
  const real: PackageFiles = Object.fromEntries(
    sets[2].map((pid) => [
      pid,
      Object.fromEntries(
        readdirSync(join(ROOT, 'packages', pid)).map((n) => [n, readJson('packages', pid, n)]),
      ),
    ]),
  )
  const overlay = readJson('tools', 'fixtures', 'access_example.json') as {
    files: Record<string, FixtureOp[]>
  }
  const example = Object.entries(overlay.files).reduce(
    (acc, [file, ops]) => editedFile(acc, file, ops),
    real,
  )

  it.each(sets.map((s) => [s.join('+'), s] as const))('%s is valid as it is today', (_n, set) => {
    expect(validateDefinition(composeFixture(real, set)).map(renderError)).toEqual([])
  })

  it.each(sets.map((s) => [s.join('+'), s] as const))(
    '%s passes with the rules written in, default deny included',
    (_n, set) => {
      const d = composeFixture(example, set)
      expect(validateDefinition(d, { roleScopes: true }).map(renderError)).toEqual([])
    },
  )

  it.each(sets.map((s) => [s.join('+'), s] as const))(
    '%s has no derived field whose dependencies cannot be followed',
    (_n, set) => {
      for (const packages of [real, example]) {
        const d = composeFixture(packages, set)
        const map = visibilityDependencies(d)
        const lost = Object.entries(map).flatMap(([rt, fields]) =>
          Object.entries(fields).flatMap(([p, x]) => (x.unresolved ? [`${rt}.${p}`] : [])),
        )
        expect(lost).toEqual([])
        const types = Object.entries(d['record_types'] as JsonObject)
        const derived = types.flatMap(([rt, r]) =>
          Object.entries(get(r, 'fields') as JsonObject).flatMap(([name, f]) =>
            ['computed', 'rollup'].includes(pyStr(get(f, 'type'))) ? [[rt, name]] : [],
          ),
        )
        expect(derived.length).toBeGreaterThan(0)
        for (const [rt = '', name = ''] of derived)
          expect(map[rt]?.[name]?.fields.length, `${rt}.${name}`).toBeGreaterThan(0)
      }
    },
  )
})
