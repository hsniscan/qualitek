// applyPatch against the composed example definition: shape errors, op errors, validator rejections, a realistic
// valid patch with its impact summary, and immutability of a deep-frozen input.
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import type { JsonObject } from '../json/value.ts'
import { composeSkeletonFile } from '../node/index.ts'
import { validateDefinition } from '../validate.ts'
import { LIMIT_CASES } from '../testing/break-cases-checks.ts'
import { applyPatch } from './apply.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const L = { tr: 'Not', en: 'Remark' }
let base: JsonObject

function deepFreeze<T>(v: T): T {
  if (typeof v === 'object' && v !== null) {
    for (const x of Object.values(v)) deepFreeze(x)
    Object.freeze(v)
  }
  return v
}

beforeAll(() => {
  base = deepFreeze(
    composeSkeletonFile(join(ROOT, 'packages', 'example.project.json'), {
      packagesDir: join(ROOT, 'packages'),
    }),
  )
})

const ADD_REMARK = {
  ops: [
    { op: 'add', path: '/record_types/task/fields/remark', value: { type: 'text', label: L } },
    { op: 'add', path: '/views/task_grid/columns/-', value: 'remark', before: 'evidence' },
  ],
}

describe('applyPatch', () => {
  it('the fixture is valid', () => {
    expect(validateDefinition(base)).toEqual([])
  })

  it('applies a valid patch: the result validates and the impact lists both parts', () => {
    const snapshot = structuredClone(base)
    const r = applyPatch(base, ADD_REMARK)
    if (!r.ok) throw new Error(JSON.stringify(r.errors))
    expect(validateDefinition(r.definition)).toEqual([])
    const grid = (r.definition['views'] as JsonObject)['task_grid'] as JsonObject
    const cols = grid['columns'] as string[]
    expect(cols.slice(-2)).toEqual(['remark', 'evidence'])
    expect(r.impact).toEqual({
      parts: [
        {
          part: 'record_types',
          id: 'task',
          change: 'changed',
          paths: ['/record_types/task/fields/remark'],
        },
        {
          part: 'views',
          id: 'task_grid',
          change: 'changed',
          paths: ['/views/task_grid/columns/-'],
        },
      ],
      counts: { added: 0, changed: 2, removed: 0 },
      approvalRemoved: [],
    })
    expect(base).toEqual(snapshot)
  })

  it('an empty op list is a valid no-op', () => {
    const r = applyPatch(base, { ops: [] })
    expect(r.ok && r.definition).toEqual(base)
    expect(r.ok && r.impact).toEqual({
      parts: [],
      counts: { added: 0, changed: 0, removed: 0 },
      approvalRemoved: [],
    })
  })

  it('rejects a malformed patch before applying anything', () => {
    const r = applyPatch(base, { ops: [{ op: 'copy', path: '/views' }] })
    expect(r).toEqual({
      ok: false,
      errors: [
        {
          kind: 'patch',
          code: 'patch.unknown_op',
          where: 'ops[0] /views',
          message: "unknown op 'copy'; expected one of add, replace, remove",
        },
      ],
    })
  })

  it('a failing third op applies nothing and returns no definition', () => {
    const snapshot = structuredClone(base)
    const r = applyPatch(base, {
      ops: [...ADD_REMARK.ops, { op: 'remove', path: '/views/task_grid/columns/nope' }],
    })
    expect(r.ok).toBe(false)
    expect(r).not.toHaveProperty('definition')
    expect(!r.ok && r.errors.map((e) => [e.code, e.where])).toEqual([
      ['patch.not_found', 'ops[2] /views/task_grid/columns/nope'],
    ])
    expect(base).toEqual(snapshot)
  })

  it('rejects a clean patch whose result is invalid (field still used by a view)', () => {
    const r = applyPatch(base, { ops: [{ op: 'remove', path: '/record_types/task/fields/title' }] })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.errors.length).toBeGreaterThan(0)
    expect(r.errors.every((e) => e.kind !== 'patch')).toBe(true)
    expect(r.errors.some((e) => e.kind === 'ref' && e.where.startsWith('views.task_grid'))).toBe(
      true,
    )
  })

  it("rejects taking away the step approver's access to the module", () => {
    const r = applyPatch(base, {
      ops: [{ op: 'remove', path: '/roles/qc_engineer/modules/ncr' }],
    })
    expect(r.ok).toBe(false)
    expect(!r.ok && r.errors.map((e) => [e.code, e.where])).toContainEqual([
      'role_without_module',
      'workflows.ncr_flow.steps.open.approve_roles',
    ])
  })

  it('rejects removing a role that is still referenced', () => {
    const r = applyPatch(base, { ops: [{ op: 'remove', path: '/roles/qc_engineer' }] })
    expect(!r.ok && r.errors.map((e) => e.code)).toContain('unknown_role')
  })

  it('passes validator options through (roleMembers of break case s2_sod_members)', () => {
    const sod = LIMIT_CASES.find((c) => c.id === 's2_sod_members')
    if (sod?.roleMembers === undefined || sod.expect === undefined) throw new Error('no s2 case')
    expect(applyPatch(base, { ops: [] }).ok).toBe(true)
    const r = applyPatch(base, { ops: [] }, { roleMembers: sod.roleMembers })
    expect(r.ok).toBe(false)
    expect(!r.ok && r.errors.map((e) => [e.code, e.where])).toContainEqual([
      sod.expect.code,
      sod.expect.where,
    ])
  })

  it('returns schema errors unchanged, with the skipped notice', () => {
    const r = applyPatch(base, { ops: [{ op: 'replace', path: '/schema_version', value: 2 }] })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.errors).toEqual(validateDefinition({ ...base, schema_version: 2 }))
    expect(r.errors.some((e) => e.kind === 'info')).toBe(true)
  })

  it('adds and removes whole parts', () => {
    const view = { ...((base['views'] as JsonObject)['task_grid'] as JsonObject) }
    const r = applyPatch(base, {
      ops: [
        { op: 'add', path: '/views/task_grid_copy', value: view },
        { op: 'remove', path: '/rules/ncr_overdue' },
        { op: 'remove', path: '/schedules/daily_ncr_overdue' },
      ],
    })
    if (!r.ok) throw new Error(JSON.stringify(r.errors))
    expect(r.impact.counts).toEqual({ added: 1, changed: 0, removed: 2 })
    expect(r.impact.parts.map((p) => [p.part, p.id, p.change])).toEqual([
      ['rules', 'ncr_overdue', 'removed'],
      ['schedules', 'daily_ncr_overdue', 'removed'],
      ['views', 'task_grid_copy', 'added'],
    ])
  })

  describe('approval removal', () => {
    const OPEN = '/workflows/ncr_flow/steps/open'
    const removals: [string, unknown][] = [
      [
        'replaces the approver list with []',
        { op: 'replace', path: `${OPEN}/approve_roles`, value: [] },
      ],
      ['removes the last approver', { op: 'remove', path: `${OPEN}/approve_roles/qc_engineer` }],
      ['removes the approver list', { op: 'remove', path: `${OPEN}/approve_roles` }],
    ]

    it.each(removals)('rejects a patch that %s', (_name, op) => {
      const r = applyPatch(base, { ops: [op] })
      expect(r).toEqual({
        ok: false,
        errors: [
          {
            kind: 'patch',
            code: 'patch.approval_removed',
            where: OPEN,
            message: `step ${OPEN} no longer has any role that can approve it; pass allowApprovalRemoval to allow this`,
          },
        ],
      })
    })

    it.each(removals)(
      'applies it with allowApprovalRemoval and lists the step (%s)',
      (_name, op) => {
        const r = applyPatch(base, { ops: [op] }, { allowApprovalRemoval: true })
        if (!r.ok) throw new Error(JSON.stringify(r.errors))
        expect(r.impact.approvalRemoved).toEqual([OPEN])
      },
    )

    it('reports a status state and sorts several removals', () => {
      const r = applyPatch(
        base,
        {
          ops: [
            {
              op: 'replace',
              path: '/workflows/test_package_status/states/test_released/approve_roles',
              value: [],
            },
            { op: 'remove', path: `${OPEN}/approve_roles` },
          ],
        },
        { allowApprovalRemoval: true },
      )
      if (!r.ok) throw new Error(JSON.stringify(r.errors))
      expect(r.impact.approvalRemoved).toEqual([
        OPEN,
        '/workflows/test_package_status/states/test_released',
      ])
      const denied = applyPatch(base, {
        ops: [
          {
            op: 'replace',
            path: '/workflows/test_package_status/states/test_released/approve_roles',
            value: [],
          },
        ],
      })
      expect(!denied.ok && denied.errors.map((e) => [e.code, e.message])).toEqual([
        [
          'patch.approval_removed',
          'state /workflows/test_package_status/states/test_released no longer has any role that can approve it; pass allowApprovalRemoval to allow this',
        ],
      ])
    })

    it('does not count changing approvers, deleting the step or a step that had none', () => {
      const r = applyPatch(base, {
        ops: [
          { op: 'replace', path: `${OPEN}/approve_roles`, value: ['client_qc'] },
          { op: 'add', path: '/workflows/ncr_flow/steps/accept/approve_roles', value: [] },
        ],
      })
      if (!r.ok) throw new Error(JSON.stringify(r.errors))
      expect(r.impact.approvalRemoved).toEqual([])
      expect(applyPatch(base, { ops: [] }).ok && true).toBe(true)
      const gone = applyPatch(base, {
        ops: [
          { op: 'remove', path: '/workflows/punch_closure' },
          { op: 'remove', path: '/schedules/pending_punch_approvals' },
        ],
      })
      expect(gone.ok || gone.errors.every((e) => e.code !== 'patch.approval_removed')).toBe(true)
    })
  })

  describe('impact of a renamed id', () => {
    it('reports the old rule id removed and the new one added', () => {
      const r = applyPatch(base, {
        ops: [{ op: 'replace', path: '/rules/task_completed_date/id', value: 'zz_renamed' }],
      })
      if (!r.ok) throw new Error(JSON.stringify(r.errors))
      expect(r.impact.parts).toEqual([
        {
          part: 'rules',
          id: 'task_completed_date',
          change: 'removed',
          paths: ['/rules/task_completed_date/id'],
        },
        {
          part: 'rules',
          id: 'zz_renamed',
          change: 'added',
          paths: ['/rules/task_completed_date/id'],
        },
      ])
      expect(r.impact.counts).toEqual({ added: 1, changed: 0, removed: 1 })
    })

    it('reports a schedule replaced by one with a new id as removed plus added', () => {
      const schedules = base['schedules'] as JsonObject[]
      const old = schedules.find((x) => x['id'] === 'daily_ncr_overdue') as JsonObject
      const r = applyPatch(base, {
        ops: [
          {
            op: 'replace',
            path: '/schedules/daily_ncr_overdue',
            value: { ...old, id: 'zz_daily' },
          },
        ],
      })
      if (!r.ok) throw new Error(JSON.stringify(r.errors))
      expect(r.impact.parts.map((p) => [p.part, p.id, p.change, p.paths])).toEqual([
        ['schedules', 'daily_ncr_overdue', 'removed', ['/schedules/daily_ncr_overdue']],
        ['schedules', 'zz_daily', 'added', ['/schedules/daily_ncr_overdue']],
      ])
      expect(r.impact.counts).toEqual({ added: 1, changed: 0, removed: 1 })
    })
  })

  describe('never throws', () => {
    const cyclic: Record<string, unknown> = {}
    cyclic['me'] = cyclic
    let deep: unknown = 'x'
    for (let i = 0; i < 2000; i += 1) deep = { x: deep }
    const values: [string, unknown][] = [
      ['NaN', Number.NaN],
      ['Infinity', Number.POSITIVE_INFINITY],
      ['undefined', undefined],
      ['nested undefined', { sample: { a: undefined } }],
      ['a function', () => 1],
      ['a Date', new Date(0)],
      ['a cyclic value', cyclic],
      ['a value nested 2000 deep', deep],
    ]

    it.each(values)('rejects %s as a patch value', (_name, value) => {
      const r = applyPatch(base, {
        ops: [{ op: 'add', path: '/record_types/task/fields/remark', value }],
      })
      expect(!r.ok && r.errors.map((e) => e.code)).toEqual(['patch.bad_value'])
    })

    it.each([null, 1, 'x', [], { ops: null }, { ops: [null] }, { ops: [{ op: 'add' }] }])(
      'rejects the malformed patch %j',
      (patch) => {
        const r = applyPatch(base, patch)
        expect(r.ok).toBe(false)
      },
    )
  })
})
