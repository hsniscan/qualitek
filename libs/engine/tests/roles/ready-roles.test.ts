// Role changes on the packages of the repository: what happens to each of the eleven roles when it is removed, against a
// table written by hand (decision 0014, "Bilinen sınırlar": nine of them stay), and copies of each.
import { validateDefinition } from '@qualitek/definition'
import { describe, expect, it } from 'vitest'
import { compileAccess, rolePlaces } from '../../src/index.ts'
import type { RoleChange } from '../../src/index.ts'
import { readRealDefinition } from '../support.ts'
import { accepted, lines, manager, names, NEW, OWNER, plan, roleOf } from './support.ts'

const definition = readRealDefinition()
const MANAGER = manager('project_manager')
const remove = (role: string): RoleChange => ({ kind: 'remove', role })
const copy = (from: string): RoleChange => ({ kind: 'copy', from, label: names('Copy') })

/** Where a role is the only one, or has an inspection point; null: it can be removed. */
const HELD: Readonly<Record<string, readonly string[] | null>> = {
  // in no list by itself, but the only role that manages the others
  project_manager: [],
  qc_engineer: [
    'approve /workflows/ncr_flow/steps/open/approve_roles',
    'submit /workflows/ncr_flow/steps/qa_approval/submit_roles',
    'submit /workflows/wpqt/steps/planning/submit_roles',
    'approve /workflows/wpqt/steps/ndt_mech/approve_roles',
    'approve /workflows/wpqt/steps/certificate/approve_roles',
    'revoke /workflows/wpqt/revoke_roles',
    'approve /workflows/weld_inspection/steps/fitup/approve_roles',
    'approve /workflows/weld_inspection/steps/welding/approve_roles',
    'approve /workflows/iso_processing/steps/review/approve_roles',
    'submit /workflows/ndt_request_status/submit_roles',
    'submit /workflows/ndt_request_status/states/closed/submit_roles',
    'submit /workflows/ndt_request_status/states/cancelled/submit_roles',
    'submit /workflows/test_package_status/states/internal_line_check_done/submit_roles',
    'submit /workflows/test_package_status/states/test_released/submit_roles',
    'submit /workflows/test_package_status/states/test_completed/submit_roles',
    'approve /workflows/punch_closure/steps/raise/approve_roles',
    'revoke /workflows/punch_closure/revoke_roles',
  ],
  qc_inspector: ['submit /workflows/wpqt/steps/visual/submit_roles'],
  welding_engineer: [
    'person /record_types/qualification/fields/scope_approved_by/roles',
    'submit /workflows/wpqt/steps/request/submit_roles',
    'submit /workflows/wpqt/steps/test_weld/submit_roles',
    'submit /workflows/wpqt/steps/certificate/submit_roles',
    'submit /workflows/wpqt/steps/site_number/submit_roles',
  ],
  construction_engineer: [
    'submit /workflows/iso_processing/steps/extract/submit_roles',
    'submit /workflows/iso_processing/steps/review/submit_roles',
    'submit /workflows/iso_processing/steps/apply/submit_roles',
    'submit /workflows/test_package_status/states/blowing_completed/submit_roles',
    'submit /workflows/test_package_status/states/reinstatement_completed/submit_roles',
  ],
  subcon_quality: null,
  client_qc: [
    'approve /workflows/ncr_flow/steps/qa_approval/approve_roles',
    'approve /workflows/test_package_status/states/test_released/approve_roles',
    'approve /workflows/test_package_status/states/test_completed/approve_roles',
    'point /workflows/wpqt/steps/planning/points',
    'point /workflows/weld_inspection/steps/fitup/points',
    'point /workflows/weld_inspection/steps/welding/points',
    'point /workflows/inspection_plans/client_hold_classes/steps/fitup/points',
    'point /workflows/inspection_plans/client_hold_classes/steps/welding/points',
  ],
  third_party: [
    'point /workflows/wpqt/steps/test_weld/points',
    'point /workflows/weld_inspection/steps/fitup/points',
    'point /workflows/inspection_plans/client_hold_classes/steps/fitup/points',
  ],
  read_only: null,
  ndt_contractor: [
    'submit /workflows/wpqt/steps/ndt_mech/submit_roles',
    'submit /workflows/ndt_request_status/states/accepted/submit_roles',
    'submit /workflows/ndt_request_status/states/performed/submit_roles',
    'submit /workflows/ndt_request_status/states/reported/submit_roles',
  ],
  client_commissioning: [
    'approve /workflows/test_package_status/states/reinstatement_completed/approve_roles',
  ],
}
const ROLES = Object.keys(HELD)

const isValid = (d: Parameters<typeof validateDefinition>[0]): boolean =>
  validateDefinition(d).every(({ kind }) => kind === 'info')

describe('removing a ready role', () => {
  it('is tried with all of them', () => {
    expect(Object.keys(definition['roles'] as object).sort()).toEqual([...ROLES].sort())
    expect(Object.values(HELD).filter((places) => places !== null)).toHaveLength(9)
  })

  it.each(Object.entries(HELD))('%s', (role, places) => {
    const made = plan(remove(role), OWNER, definition)
    if (made.ok) {
      expect(places).toBeNull()
      accepted(remove(role), OWNER, definition)
      expect(isValid(made.definition)).toBe(true)
      expect(JSON.stringify(made.definition)).not.toContain(`"${role}"`)
      expect(compileAccess(made.definition).problems).toEqual([])
      return
    }
    expect(made.code).toBe(role === 'project_manager' ? 'no_admin_role' : 'role_has_duty')
    if (made.code !== 'role_has_duty') return
    const told = made.places.map(({ kind, at }) => `${kind} ${at}`)
    expect(told.sort()).toEqual([...(places ?? [])].sort())
  })
})

describe('copying a ready role', () => {
  it.each(ROLES)('%s, by the owner and by the project manager', (role) => {
    const full = accepted(copy(role), OWNER, definition)
    expect(full.effect.dropped).toEqual([])
    const less = accepted(copy(role), MANAGER, definition)
    for (const made of [full, less]) {
      expect(isValid(made.definition)).toBe(true)
      expect(compileAccess(made.definition).problems).toEqual([])
      expect(roleOf(made.definition, NEW)['package']).toBeUndefined()
    }
  })

  it('the copy changes a VT result that is there, as its source does (decision 0034 §7)', () => {
    const lists = (of: string): readonly string[] =>
      rolePlaces(accepted(copy(of), MANAGER, definition).definition).flatMap(
        ({ kind, at, roles }) => (kind === 'replace' && roles.includes(NEW) ? [at] : []),
      )
    expect(lists('qc_inspector')).toEqual(
      ['vt_report_no', 'vt_date', 'vt_result'].map(
        (field) => `/record_types/weld/fields/${field}/replace_by`,
      ),
    )
    expect(lists('subcon_quality')).toEqual([])
  })

  // lists the project manager is not in (§13: on purpose)
  const LISTS = {
    rt: 'edit /record_types/weld/fields/rt_category/editable_by',
    cancel: 'edit /record_types/weld/fields/cancel_flag/editable_by',
    rate: 'edit /record_types/weld/field_groups/ndt/fields/group_rate/editable_by',
    visual: 'edit /record_types/weld/fields/vt_rate/editable_by',
    exception: 'edit /record_types/weld/fields/scope_exception_reason/editable_by',
    approver: 'person /record_types/qualification/fields/scope_approved_by/roles',
  }
  const DROPPED: Readonly<Record<string, readonly string[]>> = {
    qc_engineer: [LISTS.rt, LISTS.cancel, LISTS.exception, LISTS.rate, LISTS.visual],
    welding_engineer: [LISTS.rt, LISTS.exception, LISTS.approver, LISTS.rate, LISTS.visual],
    construction_engineer: [LISTS.cancel],
  }

  it.each(ROLES)('%s loses only its place in these lists', (role) => {
    const { dropped } = accepted(copy(role), MANAGER, definition).effect
    const told = lines(dropped).filter((right) => !right.startsWith('field '))
    if (role === 'project_manager')
      expect(told).toEqual(['ai_spend', 'definition edit', 'manage_users'])
    else expect(told).toEqual((DROPPED[role] ?? []).map((list) => `list ${list}`).sort())
    // and the fields of those lists; one of a group is a field of every method
    const fields = new Set(
      dropped.flatMap((right) =>
        right.kind === 'field' ? [`/fields/${right.path.split('.').at(-1) ?? ''}/`] : [],
      ),
    )
    const lists = DROPPED[role]?.filter((list) => list.startsWith('edit ')) ?? []
    expect(fields.size).toBe(lists.length)
    for (const field of fields) expect(lists.some((list) => list.includes(field))).toBe(true)
  })
})
