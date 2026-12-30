/** Break cases of the rollup checks and of the three İş 1 limits, and the positive cases (tools/break_tests.py). */
import { at, e, LABEL, list, savedFilter } from './break-case-helpers.ts'
import type { DefinitionCase, Obj } from './break-case-helpers.ts'
import { okArchived } from './break-cases-archived.ts'
import { okCustomList, okGroupOrder } from './break-cases-custom-lists.ts'
import { okCardLayout } from './break-cases-card-layout.ts'
import { okLayout } from './break-cases-layout.ts'
import { okCellEntry, okNewRowFrom } from './break-cases-cell-entry.ts'
import { okViewDescription } from './break-cases-descriptions.ts'
import { okListFilters } from './break-cases-lists.ts'
import { okPlaces, okSlotGroupApart } from './break-cases-places.ts'
import { okRuleTable } from './break-cases-readings.ts'
import { okSlots } from './break-cases-slots.ts'

const ndtGroup = (d: Obj): Obj => at(d, 'record_types.weld.field_groups.ndt.fields')
const NDT = 'record_types.weld.field_groups.ndt.fields'

const COUNTED = 'record_types.weld.fields.counted.formula'
const nestedWhen = (
  [id, description, place]: readonly [string, string, string],
  inner: (cases: Obj) => Obj,
): DefinitionCase => ({
  ...{ id, description },
  apply: (d) => {
    const cases = [
      { when: { field: 'gone', is_not: null }, value: 2 },
      { otherwise: true, value: 1 },
    ]
    const formula = inner({ cases })
    at(d, 'record_types.weld.fields')['counted'] = { type: 'computed', label: LABEL, formula }
  },
  expect: e(
    'path.not_a_field',
    `${COUNTED}.${place}`,
    `${COUNTED}.${place}: 'gone' is not a field of 'weld' (path 'gone')`,
  ),
})

export const ROLLUP_CASES: readonly DefinitionCase[] = [
  nestedWhen(
    [
      'f1_when_in_args',
      'a condition inside an operation asks for a field that is not there',
      'args[1].cases[0].when.field',
    ],
    (cases) => ({ op: 'add', args: [1, cases] }),
  ),
  nestedWhen(
    [
      'f2_when_in_value',
      'a condition inside the value of a case asks for a field that is not there',
      'cases[0].value.cases[0].when.field',
    ],
    (cases) => ({
      cases: [
        { when: { field: 'noi_no', is_not: null }, value: cases },
        { otherwise: true, value: 1 },
      ],
    }),
  ),
  {
    id: 'c1_count_distinct_no_field',
    description: 'welder.days_worked counts distinct values without naming a field',
    apply: (d) => {
      at(d, 'record_types.welder.fields')['days_worked'] = {
        type: 'rollup',
        label: LABEL,
        module: 'weld_log',
        from: 'weld.welders',
        aggregate: 'count_distinct',
      }
    },
    expect: e(
      'rollup_count_distinct_needs_field',
      'record_types.welder.fields.days_worked',
      "record_types.welder.fields.days_worked: aggregate 'count_distinct' needs 'field'",
    ),
  },
  {
    id: 'c2_count_distinct_measure',
    description: 'welder.days_worked gives count_distinct a measure',
    apply: (d) => {
      at(d, 'record_types.welder.fields')['days_worked'] = {
        type: 'rollup',
        label: LABEL,
        module: 'weld_log',
        from: 'weld.welders',
        aggregate: 'count_distinct',
        field: 'weld_date',
        measure: 'inch_dia',
      }
    },
    expect: e(
      'rollup_count_distinct_measure',
      'record_types.welder.fields.days_worked',
      "aggregate 'count_distinct' takes 'field', not 'measure'",
    ),
  },
  {
    id: 'c3_count_distinct_metric_path',
    description: 'welder_daily_avg_inch_dia counts distinct values of a missing field',
    apply: (d) => {
      at(d, 'metrics.welder_daily_avg_inch_dia.ratio.den')['count_distinct'] = 'weld_daet'
    },
    expect: e(
      'path.not_a_field',
      'metrics.welder_daily_avg_inch_dia.ratio.den',
      "metrics.welder_daily_avg_inch_dia.ratio.den: 'weld_daet' is not a field of 'weld'",
    ),
  },
  {
    id: 'n1_group_item_outside_group',
    description: "a metric compares rt_category with '{method}' outside any field group",
    apply: (d) => {
      list(d, 'metrics.welded_joints.where.all').push({ field: 'rt_category', is: '{method}' })
    },
    expect: e(
      'group_item_outside_group',
      'metrics.welded_joints.where.all[2].is',
      "'{method}' as a value is only meaningful in the 'where' of a rollup inside a field group",
    ),
  },
  {
    id: 'n2_group_item_wrong_list',
    description:
      'weld ndt.request compares request_type (ndt_request_types) with the group item (ndt_methods)',
    apply: (d) => {
      at(ndtGroup(d), 'request')['where'] = { field: 'request_type', is: '{method}' }
    },
    expect: e(
      'group_item_wrong_field',
      `${NDT}.request.where.is`,
      `${NDT}.request.where.is: '{method}' must be compared (is/is_not/in) with a choice field over 'ndt_methods'`,
    ),
  },
  {
    id: 'n3_link_field_without_through',
    description:
      'weld ndt.request reads link.result from ndt_request.welds, which has no through fields',
    apply: (d) => {
      at(ndtGroup(d), 'request')['field'] = 'link.result'
    },
    expect: e(
      'rollup_link_field_without_through',
      `${NDT}.request.field`,
      "'link.result' used but the rollup's link 'ndt_request.welds' has no 'through' fields",
    ),
  },
  {
    id: 'n4_link_field_unknown',
    description: 'weld ndt.result reads link.verdict, not a through field of ndt_report.welds',
    apply: (d) => {
      at(ndtGroup(d), 'result')['field'] = 'link.verdict'
    },
    expect: e(
      'rollup_link_field_unknown',
      `${NDT}.result.field`,
      "'verdict' is not a 'through' field of link 'ndt_report.welds'",
    ),
  },
  {
    id: 'n5_rollup_literal',
    description:
      "ndt_rt_rejected compares the rollup rt.result with 'reject' (acc_rej has acc/rej)",
    apply: (d) => {
      at(d, 'metrics.ndt_rt_rejected.where')['is'] = 'reject'
    },
    expect: e(
      'value_not_in_option_list',
      'metrics.ndt_rt_rejected.where.is',
      "metrics.ndt_rt_rejected.where.is: value 'reject' is not an item of option list 'acc_rej'",
    ),
  },
  {
    id: 'n6_sync_rule_back',
    description: 'the removed sync rule writing weld {method}.result is added back',
    apply: (d) => {
      list(d, 'rules').push({
        id: 'ndt_report_to_weld_log',
        module: 'ndt',
        label: LABEL,
        on: ['create', 'update'],
        record_type: 'ndt_report',
        do: [{ set: 'welds.{method}.result', to: 'link.result' }],
      })
    },
    expect: e(
      'set_derived_field',
      'rules.ndt_report_to_weld_log.do[0]',
      "cannot set derived field 'welds.{method}.result'",
    ),
  },
  {
    id: 'o1_order_by_aggregate',
    description: 'spool.weld_count (count) is given an order_by',
    apply: (d) => {
      at(d, 'record_types.spool.fields.weld_count')['order_by'] = 'weld_date'
    },
    expect: e(
      'rollup_order_by_aggregate',
      'record_types.spool.fields.weld_count.order_by',
      "record_types.spool.fields.weld_count.order_by: 'order_by' is only meaningful with aggregate 'latest' or 'previous', not 'count'",
    ),
  },
  {
    id: 'o2_order_by_missing',
    description: 'weld ndt.result orders by a missing report field',
    apply: (d) => {
      at(ndtGroup(d), 'result')['order_by'] = 'report_dait'
    },
    expect: e(
      'path.not_a_field',
      `${NDT}.result.order_by`,
      `${NDT}.result.order_by: 'report_dait' is not a field of 'ndt_report'`,
    ),
  },
  {
    id: 'o3_order_by_type',
    description: 'weld ndt.result orders by report_no, a text field',
    apply: (d) => {
      at(ndtGroup(d), 'result')['order_by'] = 'report_no'
    },
    expect: e(
      'rollup_order_by_type',
      `${NDT}.result.order_by`,
      "order_by 'report_no' is a text field; it must be one of ['date', 'datetime', 'number', 'sequence']",
    ),
  },
]

const SF = 'views.weld_log_grid.saved_filters[3]'
const ROLE_IDS = [
  'project_manager',
  'qc_engineer',
  'qc_inspector',
  'welding_engineer',
  'construction_engineer',
  'subcon_quality',
  'client_qc',
  'third_party',
  'read_only',
  'ndt_contractor',
  'client_commissioning',
]
const members = (n: number, qc: number): Record<string, number> => ({
  ...Object.fromEntries(ROLE_IDS.map((r) => [r, n])),
  qc_engineer: qc,
})

/** İş 1, the three known limits closed: (a) value types, (b) role access, (c) separation of duty. */
export const LIMIT_CASES: readonly DefinitionCase[] = [
  {
    id: 'v1_text_for_number',
    description: "saved filter compares size_inch (number) with the text '2'",
    apply: (d) => {
      savedFilter(d, { field: 'size_inch', gt: '2' })
    },
    expect: e(
      'value_type_mismatch',
      `${SF}.gt`,
      "text value '2' does not match the field's type (number)",
    ),
  },
  {
    id: 'v2_text_for_boolean',
    description: "saved filter compares is_repair (boolean) with the text 'yes'",
    apply: (d) => {
      savedFilter(d, { field: 'is_repair', is: 'yes' })
    },
    expect: e(
      'value_type_mismatch',
      `${SF}.is`,
      "text value 'yes' does not match the field's type (boolean)",
    ),
  },
  {
    id: 'v3_date_format',
    description: "saved filter compares weld_date with '01.02.2026', not an ISO date",
    apply: (d) => {
      savedFilter(d, { field: 'weld_date', gte: '01.02.2026' })
    },
    expect: e(
      'value_type_mismatch',
      `${SF}.gte`,
      "text value '01.02.2026' is not a date (YYYY-MM-DD)",
    ),
  },
  {
    id: 'v8_non_ascii_digits',
    description: 'saved filter compares weld_date with a date written in Arabic-Indic digits',
    apply: (d) => {
      savedFilter(d, { field: 'weld_date', gte: '\u0662\u0660\u0662\u0666-01-01' })
    },
    expect: e(
      'value_type_mismatch',
      `${SF}.gte`,
      "text value '\u0662\u0660\u0662\u0666-01-01' is not a date (YYYY-MM-DD)",
    ),
  },
  {
    id: 'v4_order_on_choice',
    description: 'saved filter orders the choice field weld_type with gt',
    apply: (d) => {
      savedFilter(d, { field: 'weld_type', gt: 'BW' })
    },
    expect: e(
      'value_type_order_operator',
      `${SF}.gt`,
      "operator 'gt' needs a number, date or datetime field, not a choice field",
    ),
  },
  {
    id: 'v5_setting_type',
    description: 'saved filter compares size_inch with a text_list setting',
    apply: (d) => {
      savedFilter(d, { field: 'size_inch', gte: 'settings.client_hold_piping_classes' })
    },
    expect: e(
      'value_type_mismatch',
      `${SF}.gte`,
      "setting of type 'text_list' does not match the field's type (number) with 'gte'",
    ),
  },
  {
    id: 'v6_field_ref_type',
    description: 'saved filter compares weld_date with the number field size_inch',
    apply: (d) => {
      savedFilter(d, { field: 'weld_date', is: 'this.size_inch' })
    },
    expect: e(
      'value_type_mismatch',
      `${SF}.is`,
      "'this.size_inch' is a number field; it does not match the field's type (date)",
    ),
  },
  {
    id: 'v7_number_for_choice',
    description: 'saved filter compares vt_result (choice) with the number 1',
    apply: (d) => {
      savedFilter(d, { field: 'vt_result', is: 1 })
    },
    expect: e(
      'value_type_mismatch',
      `${SF}.is`,
      "number value does not match the field's type (choice)",
    ),
  },
  {
    id: 'v9_default_setting',
    description: 'weld.size_inch begins with a setting',
    apply: (d) => {
      at(d, 'record_types.weld.fields.size_inch')['default'] = 'settings.no_such_setting'
    },
    expect: e(
      'default_is_setting',
      'record_types.weld.fields.size_inch',
      "default 'settings.no_such_setting' is a setting; a default is a fixed value",
    ),
  },
  {
    id: 'v10_default_setting_choice',
    description: 'the choice weld.weld_type begins with a setting',
    apply: (d) => {
      at(d, 'record_types.weld.fields.weld_type')['default'] = 'settings.no_such_setting'
    },
    expect: e(
      'default_is_setting',
      'record_types.weld.fields.weld_type',
      "default 'settings.no_such_setting' is a setting; a default is a fixed value",
    ),
  },
  {
    id: 'a1_role_module',
    description: 'subcon_quality submits weld_inspection steps but loses module inspections',
    apply: (d) => {
      const mods = list(d, 'roles.subcon_quality.modules')
      mods.splice(mods.indexOf('inspections'), 1)
    },
    expect: e(
      'role_without_module',
      'workflows.weld_inspection.steps.fitup.submit_roles',
      "workflows.weld_inspection.steps.fitup.submit_roles: role 'subcon_quality' submits step 'fitup' of workflow 'weld_inspection' but has no access to module 'inspections'",
    ),
  },
  {
    id: 'a2_role_record',
    description: 'client_qc approves punch closure but cannot read punch_item',
    apply: (d) => {
      at(d, 'roles.client_qc.records')['punch_item'] = ['create']
    },
    expect: e(
      'role_without_permission',
      'workflows.punch_closure.steps.close.approve_roles',
      "workflows.punch_closure.steps.close.approve_roles: role 'client_qc' approves step 'close' of workflow 'punch_closure' but has no 'read' permission on record type 'punch_item'",
    ),
  },
  {
    id: 'a3_editable_by',
    description: 'client_qc may edit weld.cancel_flag but has only read/export on weld',
    apply: (d) => {
      list(d, 'record_types.weld.fields.cancel_flag.editable_by').push('client_qc')
    },
    expect: e(
      'role_without_permission',
      'record_types.weld.fields.cancel_flag.editable_by',
      "record_types.weld.fields.cancel_flag.editable_by: role 'client_qc' may edit field 'weld.cancel_flag' but has no 'update' permission on record type 'weld'",
    ),
  },
  {
    id: 'a4_import_approval',
    description:
      'client_commissioning approves weld_log_import but has no access to module weld_log',
    apply: (d) => {
      list(d, 'imports.weld_log_import.approval_roles').push('client_commissioning')
    },
    expect: e(
      'role_without_module',
      'imports.weld_log_import.approval_roles',
      "imports.weld_log_import.approval_roles: role 'client_commissioning' approves import 'weld_log_import' but has no access to module 'weld_log'",
    ),
  },
  {
    id: 's1_sod_static',
    description:
      'under separation of duty, punch raise is approved only by qc_engineer, who loses module punch',
    apply: (d) => {
      const mods = list(d, 'roles.qc_engineer.modules')
      mods.splice(mods.indexOf('punch'), 1)
    },
    expect: e(
      'sod_no_capable_approver',
      'workflows.punch_closure.steps.raise',
      "workflows.punch_closure.steps.raise: under separation_of_duty no second person can approve step 'raise': none of its approver roles ['qc_engineer'] can act on the record",
    ),
  },
  {
    id: 's2_sod_members',
    description:
      'punch raise: qc_engineer is the only approver and, with every other submitter role empty, the only submitter',
    apply: () => undefined,
    roleMembers: members(0, 1),
    expect: e(
      'sod_single_person',
      'workflows.punch_closure.steps.raise',
      "workflows.punch_closure.steps.raise: under separation_of_duty no second person can approve step 'raise': the only member who can approve (role 'qc_engineer') is also the only member who can submit",
    ),
  },
]

export const POSITIVE_CASES: readonly DefinitionCase[] = [
  {
    id: 'ok_role_grant',
    description: 'core role qc_inspector granted piping module reporting and record test_package',
    apply: (d) => {
      list(d, 'roles.qc_inspector.modules').push('reporting')
      at(d, 'roles.qc_inspector.records')['test_package'] = ['read', 'export']
    },
  },
  {
    id: 'ok_actor_columns',
    description:
      'weld_log_grid shows welding_approved_by, filters on fitup_approved_at, saved filter on welding_submitted_by',
    apply: (d) => {
      list(d, 'views.weld_log_grid.columns').push('welding_approved_by')
      list(d, 'views.weld_log_grid.filters').push('fitup_approved_at')
      savedFilter(d, { field: 'welding_submitted_by', is_not: null })
    },
  },
  {
    id: 'ok_count_distinct_rollup',
    description:
      'welder.days_worked (count_distinct weld_date) and welder.daily_inch_dia = inch_dia / days_worked',
    apply: (d) => {
      const w = at(d, 'record_types.welder.fields')
      w['days_worked'] = {
        type: 'rollup',
        label: LABEL,
        module: 'weld_log',
        from: 'weld.welders',
        aggregate: 'count_distinct',
        field: 'weld_date',
      }
      w['daily_inch_dia'] = {
        type: 'computed',
        label: LABEL,
        module: 'weld_log',
        formula: { op: 'round', args: [{ op: 'div', args: ['inch_dia', 'days_worked'] }, 2] },
      }
    },
  },
  {
    id: 'ok_sod_members',
    description: 'punch raise with two qc engineers and one member in every other role',
    apply: () => undefined,
    roleMembers: members(1, 2),
  },
  {
    id: 'ok_slots',
    description:
      'weld.fitters has two places with a note each; views name a place of welders and fitters',
    apply: okSlots,
  },
  {
    id: 'ok_places',
    description:
      'views, a metric and a template name single places of weld.welders and weld.fitters',
    apply: okPlaces,
  },
  {
    id: 'ok_view_description',
    description: 'weld_log_grid has the longest description there can be, ndt_log_grid none',
    apply: okViewDescription,
  },
  {
    id: 'ok_rule_table',
    description:
      'rate_lookup finds rows by equal, listed and ranged criteria and prefers the highest rate',
    apply: okRuleTable,
  },
  {
    id: 'ok_list_filters',
    description: 'ready filters by a moment with its zone, a day, today, a setting that is a list',
    apply: okListFilters,
  },
  {
    id: 'ok_cell_entry',
    description:
      'welder is told apart by three fields, and a new weld begins with what the one before had',
    apply: okCellEntry,
  },
  {
    id: 'ok_new_row_from',
    description: 'a new weld begins with the area, the line and the diameter of its isometric',
    apply: okNewRowFrom,
  },
  {
    id: 'ok_archived',
    description: 'fields of three origins are archived, with places and roles that are gone',
    apply: okArchived,
  },
  {
    id: 'ok_layout',
    description:
      'three tables are arranged: with columns that are gone, with nothing, with as many as there can be',
    apply: okLayout,
  },
  {
    id: 'ok_custom_list',
    description: 'weld has an added field with a list of its own',
    apply: okCustomList,
  },
  {
    id: 'ok_group_order',
    description: 'the sides of a weld have an added field with its place',
    apply: okGroupOrder,
  },
  {
    id: 'ok_slot_group_apart',
    description: 'group Root has the first and the third place of weld.welders',
    apply: okSlotGroupApart,
  },
  {
    id: 'ok_card_layout',
    description: 'weld names what it has and what it does not have, spool as much as there can be',
    apply: okCardLayout,
  },
]
