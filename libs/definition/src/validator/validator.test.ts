// Unit tests for the pure validator pieces the break cases do not reach: path resolution, derived and rule
// cycles, value types, role access, separation of duty with member counts, rendering.
import { pyStr } from '../json/py.ts'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import { renderError } from '../errors.ts'
import type { JsonObject, JsonValue } from '../json/value.ts'
import { composeSkeletonFile } from '../node/index.ts'
import { at, list } from '../testing/break-cases.ts'
import type { Obj } from '../testing/break-cases.ts'
import { crossReferenceErrors, validateDefinition } from '../validate.ts'
import { createState } from './model.ts'
import { resolve, ResolveError, tryResolve } from './resolve.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
let base: JsonObject

beforeAll(() => {
  base = composeSkeletonFile(join(ROOT, 'packages', 'example.project.json'), {
    packagesDir: join(ROOT, 'packages'),
  })
})

function lines(change: (d: Obj) => void, roleMembers?: Record<string, number>): string[] {
  const d = structuredClone(base) as Obj
  change(d)
  return validateDefinition(d as JsonValue, roleMembers ? { roleMembers } : {}).map(renderError)
}

const L = { tr: 'x', en: 'x' }
const MINI: JsonObject = {
  project: { languages: ['tr', 'en'], settings: {} },
  modules: { m: {} },
  option_lists: { kinds: { items: [{ id: 'a' }, { id: 'b' }] } },
  record_types: {
    parent_rt: { module: 'm', fields: { title: { type: 'text', label: L } } },
    child_rt: {
      module: 'm',
      parent: 'parent_rt',
      fields: {
        kind: { type: 'choice', options: 'kinds', label: L },
        refs: { type: 'link', to: 'parent_rt', many: true, max: 2, label: L },
        one: { type: 'link', to: 'parent_rt', label: L },
        bad: { type: 'link', to: 'nowhere', label: L },
      },
      field_groups: {
        g: {
          repeat_over: 'kinds',
          label: L,
          fields: {
            x: { type: 'number', label: L },
            y: { type: 'number', label: L, only_for: ['a'] },
          },
        },
      },
    },
  },
  workflows: {},
}

describe('resolve', () => {
  const v = createState(MINI)
  const r = (rt: string, path: string): string => {
    try {
      const x = resolve(v, rt, path)
      return `${pyStr(x.fdef?.['type'] ?? 'records')} ${x.owner} ${String(x.key)} ${x.finalRt}`
    } catch (e) {
      return (e as ResolveError).code
    }
  }

  it('walks fields, links, indexes, groups, reverse hops and labels', () => {
    expect(r('child_rt', 'kind')).toBe('choice child_rt kind child_rt')
    expect(r('child_rt', 'kind.label')).toBe('text child_rt kind child_rt')
    expect(r('child_rt', 'refs[1].title')).toBe('text parent_rt title parent_rt')
    expect(r('child_rt', 'one')).toBe('link child_rt one child_rt')
    expect(r('child_rt', 'a.x')).toBe('number child_rt g.x child_rt')
    expect(r('child_rt', '{method}.y')).toBe('number child_rt g.y child_rt')
    expect(r('child_rt', 'parent.title')).toBe('text parent_rt title parent_rt')
    expect(r('parent_rt', 'children')).toBe('records parent_rt children child_rt')
    expect(r('parent_rt', 'child_rt.one')).toBe('records child_rt one child_rt')
    expect(r('child_rt', 'created_by')).toBe('user child_rt created_by child_rt')
  })

  it('reports each kind of bad path with its own code', () => {
    expect(r('nope', 'x')).toBe('path.unknown_record_type')
    expect(r('child_rt', 'one[0]')).toBe('path.index_on_single_value')
    expect(r('child_rt', 'refs[2]')).toBe('path.index_exceeds_max')
    expect(r('child_rt', 'a')).toBe('path.group_item_without_field')
    expect(r('child_rt', 'a.zz')).toBe('path.unknown_group_field')
    expect(r('child_rt', 'b.y')).toBe('path.group_field_only_for')
    expect(r('child_rt', 'bad.x')).toBe('path.unknown_link_target')
    expect(r('child_rt', 'kind.x')).toBe('path.cannot_traverse')
    expect(r('child_rt', 'zz')).toBe('path.not_a_field')
    expect(() => resolve(v, 'child_rt', 'zz', { where: 'w' })).toThrow(ResolveError)
  })

  it('notes every hop for ownership when a location is given', () => {
    const s = createState(MINI)
    tryResolve(s, 'here', 'child_rt', 'refs.title')
    expect(s.notes.map((n) => n.ref.join(':'))).toEqual([
      'rt:child_rt',
      'field:child_rt:refs',
      'rt:parent_rt',
      'field:parent_rt:title',
    ])
    tryResolve(s, 'here', 'child_rt', 'zz')
    expect(s.errors.map((e) => e.code)).toEqual(['path.not_a_field'])
  })

  it('checks mini definitions without crashing on missing parts', () => {
    expect(crossReferenceErrors(MINI).map((e) => e.code)).toContain('unknown_link_target')
    expect(crossReferenceErrors({}).length).toBe(0)
  })
})

describe('cycles', () => {
  it('finds rules that trigger each other through update: triggers', () => {
    const out = lines((d) => {
      const rules = list(d, 'rules')
      rules.push(
        {
          id: 'r_a',
          module: 'weld_log',
          label: L,
          on: ['update:noi_no'],
          record_type: 'weld',
          do: [{ set: 'vt_report_no', to: 'x' }],
        },
        {
          id: 'r_b',
          module: 'weld_log',
          label: L,
          on: ['update:vt_report_no'],
          record_type: 'weld',
          do: [{ set: 'noi_no', to: 'y' }],
        },
      )
    })
    expect(out).toContain('[ref] rules: rules trigger each other in a cycle: r_a -> r_b -> r_a')
  })
})

describe('value types (known limit a)', () => {
  const filter =
    (where: Obj) =>
    (d: Obj): void => {
      list(d, 'views.weld_log_grid.saved_filters').push({ label: L, where })
    }

  it('accepts matching values and references', () => {
    for (const where of [
      { field: 'weld_date', lt: 'today' },
      { field: 'weld_date', is: '2026-01-02' },
      { field: 'created_at', gte: '2026-01-02T10:00:00Z' },
      { field: 'size_inch', gte: 'settings.reject_rate_length_threshold_inch' },
      { field: 'piping_class', in: 'settings.client_hold_piping_classes' },
      { field: 'vt_result', is: ['acc', null] },
      { field: 'weld_no', contains: 'W' },
      { field: 'fitup_date', lte: 'this.weld_date' },
    ]) {
      expect(lines(filter(where))).toEqual([])
    }
  })

  it('reports mismatches with the field type', () => {
    expect(lines(filter({ field: 'created_at', gte: 'yesterday' }))).toEqual([
      "[ref] views.weld_log_grid.saved_filters[2].gte: text value 'yesterday' is not a date or date-time (ISO 8601)",
    ])
    expect(lines(filter({ field: 'size_inch', is: 'today' }))).toEqual([
      "[ref] views.weld_log_grid.saved_filters[2].is: 'today' does not match the field's type (number)",
    ])
    expect(lines(filter({ field: 'is_repair', is: 1 }))).toEqual([
      "[ref] views.weld_log_grid.saved_filters[2].is: number value does not match the field's type (boolean)",
    ])
    expect(lines(filter({ field: 'weld_no', is: true }))).toEqual([
      "[ref] views.weld_log_grid.saved_filters[2].is: boolean value does not match the field's type (text)",
    ])
    expect(
      lines(filter({ field: 'size_inch', in: 'settings.client_hold_piping_classes' })),
    ).toEqual([
      "[ref] views.weld_log_grid.saved_filters[2].in: setting of type 'text_list' does not match the field's type (number) with 'in'",
    ])
    expect(lines(filter({ field: 'size_inch', in: 'settings.continuity_days' }))).toEqual([
      "[ref] views.weld_log_grid.saved_filters[2].in: setting of type 'integer' does not match the field's type (number) with 'in'",
    ])
  })
})

describe('role access and separation of duty (known limits b, c)', () => {
  it('checks status chains, transitions, revokers and plan points', () => {
    const out = lines((d) => {
      list(d, 'roles.client_qc.records.test_package').splice(0)
      at(d, 'workflows.test_package_status')['transitions'] = [
        { from: 'not_received', to: 'reinstated', roles: ['client_qc'] },
      ]
    })
    expect(out.filter((l) => l.includes("role 'client_qc'")).length).toBeGreaterThan(2)
    expect(
      out.some((l) =>
        l.includes("moves records of 'test_package_status' from 'not_received' to 'reinstated'"),
      ),
    ).toBe(true)
  })

  it('with member counts finds approver roles without members and skips unknown roles', () => {
    const zero = Object.fromEntries(Object.keys(at(base, 'roles')).map((r) => [r, 0]))
    expect(lines(() => undefined, zero).some((l) => l.includes('have no members'))).toBe(true)
    expect(lines(() => undefined, {})).toEqual([])
  })

  it('reports nothing for a status state whose approvers are all unknown roles', () => {
    const out = lines((d) => {
      at(d, 'workflows.test_package_status.states.5')['approve_roles'] = ['nobody']
    })
    expect(out.some((l) => l.includes('under separation_of_duty'))).toBe(false)
    expect(out.some((l) => l.includes("unknown role 'nobody'"))).toBe(true)
  })
})

describe('roleMembers passed programmatically', () => {
  const MSG = 'role members must be an object of role id -> non-negative integer'
  it.each([
    ['a fraction', 1.5],
    ['a negative count', -1],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
  ])('rejects %s instead of using it', (_name, n) => {
    expect(validateDefinition(base, { roleMembers: { qc_engineer: n } })).toEqual([
      { kind: 'load', code: 'load.role_members', where: 'roleMembers.qc_engineer', message: MSG },
    ])
  })

  it('rejects a value that is not an object and a non-number count', () => {
    const notObject = [] as unknown as Record<string, number>
    expect(validateDefinition(base, { roleMembers: notObject })).toEqual([
      { kind: 'load', code: 'load.role_members', where: 'roleMembers', message: MSG },
    ])
    const text = { qc_engineer: '1' } as unknown as Record<string, number>
    expect(validateDefinition(base, { roleMembers: text }).map((e) => e.where)).toEqual([
      'roleMembers.qc_engineer',
    ])
  })

  it('accepts non-negative integer counts', () => {
    expect(validateDefinition(base, { roleMembers: { qc_engineer: 2 } })).toEqual([])
  })
})
