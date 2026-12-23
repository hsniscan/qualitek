/** Break cases of decisions 0002 and 0003 (ownership, reference rule, views; tools/break_tests.py). */
import { at, clone, e, LABEL, list, ndtColumn, rule } from './break-case-helpers.ts'
import type { DefinitionCase } from './break-case-helpers.ts'

export const OWNERSHIP_CASES: readonly DefinitionCase[] = [
  {
    id: 'b1',
    description: "unknown field type 'textt' on weld.weld_no",
    apply: (d) => {
      at(d, 'record_types.weld.fields.weld_no')['type'] = 'textt'
    },
    expect: e('schema.enum', 'record_types/weld/fields/weld_no/type', 'textt'),
  },
  {
    id: 'b2',
    description: 'rule ndt_requirement references missing fields piping_klass / fluid_kode',
    apply: (d) => {
      list(rule(d, 'ndt_requirement'), 'on').push('update:piping_klass')
      list(rule(d, 'ndt_requirement'), 'lookup.match').push('fluid_kode')
    },
    expect: e('path.not_a_field', 'rules.ndt_requirement.on', 'piping_klass'),
  },
  {
    id: 'b3',
    description: 'weld_inspection.welding approve_roles only contains a non-existent role',
    apply: (d) => {
      at(d, 'workflows.weld_inspection.steps.1')['approve_roles'] = ['quality_engineer_typo']
    },
    expect: e(
      'no_approver',
      'workflows.weld_inspection.steps.welding',
      'no existing role can approve',
    ),
  },
  {
    id: 'b4',
    description: 'welder.loop_a sums weld.loop_b which sums welder.loop_a',
    apply: (d) => {
      at(d, 'record_types.welder.fields')['loop_a'] = {
        type: 'rollup',
        label: LABEL,
        from: 'weld.welders',
        aggregate: 'sum',
        field: 'loop_b',
      }
      at(d, 'record_types.weld.fields')['loop_b'] = {
        type: 'rollup',
        label: LABEL,
        from: 'welders',
        aggregate: 'sum',
        field: 'loop_a',
      }
    },
    expect: e('derived_cycle', 'record_types', 'cyclic rollup'),
  },
  {
    id: 'b5',
    description: 'module weld_log menu points to non-existent view weld_log_grid_v2',
    apply: (d) => {
      list(d, 'modules.weld_log.menu').push('weld_log_grid_v2')
    },
    expect: e('menu_unknown_view', 'modules.weld_log.menu[3]', 'weld_log_grid_v2'),
  },
  {
    id: 'b6',
    description: 'view ncr_grid has no module',
    apply: (d) => {
      delete at(d, 'views.ncr_grid')['module']
    },
    expect: e(
      'schema.required',
      'views/ncr_grid',
      "views/ncr_grid: 'module' is a required property",
    ),
  },
  {
    id: 'b7',
    description: 'a metric names module ghost_module',
    apply: (d) => {
      at(d, `metrics.${Object.keys(at(d, 'metrics'))[0] ?? ''}`)['module'] = 'ghost_module'
    },
    expect: e(
      'part_unknown_module',
      'metrics.ncr_open.module',
      "part names unknown module 'ghost_module'",
    ),
  },
  {
    id: 'b8',
    description: 'ncr no longer requires tasks but links to task',
    apply: (d) => {
      at(d, 'modules.ncr')['requires'] = []
    },
    expect: e(
      'reference_outside_requires',
      'rules.task_from_ncr.do[0].task.values',
      "module 'ncr' references record type 'task' of module 'tasks', which is not in its requires",
    ),
  },
  {
    id: 'b9',
    description: 'core ncr.area uses piping option list weld_types',
    apply: (d) => {
      at(d, 'record_types.ncr.fields.area')['options'] = 'weld_types'
    },
    expect: e(
      'reference_against_package',
      'record_types.ncr.fields.area',
      "module 'ncr' (package 'core') references option list 'weld_types' of module 'weld_log' (package 'piping'): package 'core' does not require package 'piping'",
    ),
  },
  {
    id: 'b10',
    description: 'core workflow ncr_flow names piping role client_commissioning',
    apply: (d) => {
      list(d, 'workflows.ncr_flow.steps.0.submit_roles').push('client_commissioning')
    },
    expect: e(
      'role_reference_against_package',
      'workflows.ncr_flow.steps.open.submit_roles',
      "references role 'client_commissioning' of package 'piping', which package 'core' does not require",
    ),
  },
  {
    id: 'b11',
    description: 'ncr menu lists task_grid owned by tasks',
    apply: (d) => {
      list(d, 'modules.ncr.menu').push('task_grid')
    },
    expect: e(
      'menu_view_other_module',
      'modules.ncr.menu[2]',
      "menu entry 'task_grid' is a view owned by module 'tasks', not by 'ncr'",
    ),
  },
  {
    id: 'b12',
    description: 'welding module requires piping module weld_log',
    apply: (d) => {
      list(d, 'modules.welding_resources.requires').push('weld_log')
    },
    expect: e(
      'module_requires_against_package',
      'modules.welding_resources.requires',
      "module 'welding_resources' (package 'welding') requires 'weld_log' of package 'piping', which package 'welding' does not require",
    ),
  },
  {
    id: 'b13',
    description: 'module site_data names package tank',
    apply: (d) => {
      at(d, 'modules.site_data')['package'] = 'tank'
    },
    expect: e(
      'module_package_not_installed',
      'modules.site_data.package',
      "module 'site_data' names package 'tank', which is not in project.packages",
    ),
  },
  {
    id: 'b15',
    description: 'isometrics adds ncr.iso but no longer requires ncr',
    apply: (d) => {
      const req = list(d, 'modules.isometrics.requires')
      req.splice(req.indexOf('ncr'), 1)
    },
    expect: e(
      'field_module_missing_requires',
      'record_types.ncr.fields.iso.module',
      "field added by module 'isometrics' to record type 'ncr' of module 'ncr', which 'isometrics' does not require",
    ),
  },
  {
    id: 'd1_filter',
    description: 'ncr_grid.filters += iso (piping field)',
    apply: (d) => {
      list(d, 'views.ncr_grid.filters').push('iso')
    },
    expect: e(
      'reference_against_package',
      'views.ncr_grid.filters',
      "views.ncr_grid.filters: module 'ncr' (package 'core') references field 'ncr.iso' of module 'isometrics' (package 'piping')",
    ),
  },
  {
    id: 'd1_where',
    description: 'ncr_grid.where uses iso (piping field)',
    apply: (d) => {
      at(d, 'views.ncr_grid')['where'] = { field: 'iso', is_not: null }
    },
    expect: e(
      'reference_against_package',
      'views.ncr_grid.where.field',
      "views.ncr_grid.where.field: module 'ncr' (package 'core') references field 'ncr.iso' of module 'isometrics' (package 'piping')",
    ),
  },
  {
    id: 'd1_section',
    description: 'ncr_open_form.sections[0] += iso (piping field)',
    apply: (d) => {
      list(d, 'views.ncr_open_form.sections.0.fields').push('iso')
    },
    expect: e(
      'reference_against_package',
      'views.ncr_open_form.sections[0]',
      "views.ncr_open_form.sections[0]: module 'ncr' (package 'core') references field 'ncr.iso' of module 'isometrics' (package 'piping')",
    ),
  },
  {
    id: 'd1_extension',
    description:
      'ncr_grid.extensions entry of module punch (does not require ncr, does not own iso)',
    apply: (d) => {
      at(d, 'views.ncr_grid')['extensions'] = [{ module: 'punch', fields: ['iso'] }]
    },
    expect: e(
      'extension_module_requires',
      'views.ncr_grid.extensions[0].module',
      "view extension module 'punch' must be another module that requires the view's module 'ncr'",
    ),
  },
  {
    id: 'd3_forged',
    description: 'ncr.description claims module isometrics',
    apply: (d) => {
      at(d, 'record_types.ncr.fields.description')['module'] = 'isometrics'
    },
    expect: e(
      'reference_against_package',
      'views.ncr_grid.columns',
      "module 'ncr' (package 'core') references field 'ncr.description' of module 'isometrics' (package 'piping')",
    ),
  },
  {
    id: 'd3_own_module',
    description: 'ncr.description names module ncr',
    apply: (d) => {
      at(d, 'record_types.ncr.fields.description')['module'] = 'ncr'
    },
    expect: e(
      'field_names_own_module',
      'record_types.ncr.fields.description.module',
      "field names its own record type's module 'ncr'",
    ),
  },
  {
    id: 'd4_menu_form',
    description: 'ncr menu += ncr_open_form (form view)',
    apply: (d) => {
      list(d, 'modules.ncr.menu').push('ncr_open_form')
    },
    expect: e(
      'menu_view_type',
      'modules.ncr.menu[2]',
      "menu entry 'ncr_open_form' is a form view; a menu holds only grid, queue, dashboard, matrix, scene views",
    ),
  },
  {
    id: 'r1_step_points',
    description: 'ncr_flow step open points name piping role client_commissioning',
    apply: (d) => {
      at(d, 'workflows.ncr_flow.steps.0')['points'] = { client_commissioning: 'hold' }
    },
    expect: e(
      'role_reference_against_package',
      'workflows.ncr_flow.steps.open.points',
      "workflows.ncr_flow.steps.open.points: module 'ncr' (package 'core') references role 'client_commissioning' of package 'piping'",
    ),
  },
  {
    id: 'r1_plan_points',
    description: 'core inspection plan points name piping role client_commissioning',
    apply: (d) => {
      const plan = clone(at(d, 'workflows.inspection_plans.0'))
      at(d, 'workflows.ncr_flow.steps.1')['points'] = {}
      Object.assign(plan, {
        id: 'ncr_plan',
        module: 'ncr',
        workflow: 'ncr_flow',
        when: { field: 'kind', is_not: null },
        steps: { open: { points: { client_commissioning: 'witness' } } },
      })
      list(d, 'workflows.inspection_plans').push(plan)
    },
    expect: e(
      'role_reference_against_package',
      'workflows.inspection_plans[1].steps.open.points',
      "workflows.inspection_plans[1].steps.open.points: module 'ncr' (package 'core') references role 'client_commissioning' of package 'piping'",
    ),
  },
  {
    id: 'r2_scene_layers',
    description: 'copy of site_scene owned by ncr',
    apply: (d) => {
      at(d, 'views')['ncr_scene'] = { ...at(d, 'views.site_scene'), module: 'ncr' }
    },
    expect: e(
      'reference_against_package',
      'views.ncr_scene',
      "views.ncr_scene: module 'ncr' (package 'core') references scene layer 'site_status' of module 'site_3d' (package 'piping')",
    ),
  },
  {
    id: 'r3_step_event_workflow',
    description: 'core metric on step_event.workflow = weld_inspection',
    apply: (d) => {
      at(d, 'metrics')['ncr_weld_steps'] = {
        module: 'ncr',
        label: LABEL,
        record_type: 'step_event',
        where: { field: 'workflow', is: 'weld_inspection' },
        count: '*',
      }
    },
    expect: e(
      'reference_against_package',
      'metrics.ncr_weld_steps.where.is',
      "metrics.ncr_weld_steps.where.is: module 'ncr' (package 'core') references workflow 'weld_inspection' of module 'inspections' (package 'piping')",
    ),
  },
  {
    id: 'r3_step_event_step',
    description: 'core metric on step_event.step = fitup',
    apply: (d) => {
      at(d, 'metrics')['ncr_fitup_steps'] = {
        module: 'ncr',
        label: LABEL,
        record_type: 'step_event',
        where: { field: 'step', is: 'fitup' },
        count: '*',
      }
    },
    expect: e(
      'reference_step_outside_requires',
      'metrics.ncr_fitup_steps.where.is',
      "module 'ncr' references workflow step 'fitup', which only workflows of module(s) ['inspections'] have",
    ),
  },
  {
    id: 'r6_data_sources',
    description: "data_sources holds 'weather' twice",
    apply: (d) => {
      list(d, 'data_sources').push(clone(list(d, 'data_sources')[0]))
    },
    expect: e('duplicate_id', 'data_sources', "data_sources: duplicate id(s) ['weather']"),
  },
  {
    id: 'r6_inspection_plans',
    description: 'inspection_plans holds the same id twice',
    apply: (d) => {
      list(d, 'workflows.inspection_plans').push(clone(list(d, 'workflows.inspection_plans')[0]))
    },
    expect: e(
      'duplicate_id',
      'workflows.inspection_plans',
      "workflows.inspection_plans: duplicate id(s) ['client_hold_classes']",
    ),
  },
  {
    id: 'i1_id_key_newline',
    description: "role 'read_only\\n' (trailing newline) passes the id pattern",
    apply: (d) => {
      at(d, 'roles')['read_only\n'] = clone(at(d, 'roles.read_only'))
    },
    expect: e(
      'bad_id_chars',
      'roles',
      "[ref] roles: id 'read_only\\n' contains whitespace or a control character",
    ),
  },
  {
    id: 'i2_id_value_newline',
    description: "rule 'zz_copy\\n' (trailing newline) passes the id pattern",
    apply: (d) => {
      list(d, 'rules').push({ ...clone(rule(d, 'task_completed_date')), id: 'zz_copy\n' })
    },
    expect: e(
      'bad_id_chars',
      'rules[31]',
      "id 'zz_copy\\n' contains whitespace or a control character",
    ),
  },
]

export const VIEW_CASES: readonly DefinitionCase[] = [
  {
    id: 't1_frozen',
    description: "ncr_grid freezes 'photos', which is not one of its columns",
    apply: (d) => {
      list(d, 'views.ncr_grid.frozen').push('photos')
    },
    expect: e(
      'frozen_not_a_column',
      'views.ncr_grid.frozen',
      "views.ncr_grid.frozen: frozen column 'photos' is not in the view's columns",
    ),
  },
  {
    id: 't2_summary_unknown',
    description: "weld_log_grid ndt summary names 'bogus'",
    apply: (d) => {
      list(ndtColumn(d), 'summary').push('bogus')
    },
    expect: e(
      'summary_field_unknown',
      'views.weld_log_grid.columns',
      "summary field 'bogus' is not a field of group 'ndt'",
    ),
  },
  {
    id: 't2_summary_only_for',
    description: "weld_log_grid ndt summary names 'film_no' (only_for rt)",
    apply: (d) => {
      list(ndtColumn(d), 'summary').push('film_no')
    },
    expect: e(
      'summary_field_only_for',
      'views.weld_log_grid.columns',
      "summary field 'film_no' of group 'ndt' exists only for ['rt'], not for every item",
    ),
  },
  {
    id: 't2_group_unknown',
    description: "weld_log_grid column object names unknown group 'nope'",
    apply: (d) => {
      list(d, 'views.weld_log_grid.columns').push({ group: 'nope', summary: ['result'] })
    },
    expect: e(
      'unknown_field_group',
      'views.weld_log_grid.columns',
      "views.weld_log_grid.columns: unknown field group 'nope' on 'weld'",
    ),
  },
  {
    id: 't3_tone',
    description: "task_status state 'open' has tone 'red'",
    apply: (d) => {
      at(d, 'workflows.task_status.states.0')['tone'] = 'red'
    },
    expect: e(
      'schema.enum',
      'workflows/task_status/states/0/tone',
      "workflows/task_status/states/0/tone: 'red' is not one of ['done', 'wait', 'err', 'none']",
    ),
  },
  {
    id: 't5_form_module',
    description: "weld_inspection's fitup form owned by weld_log",
    apply: (d) => {
      at(d, 'views.fitup_form')['module'] = 'weld_log'
    },
    expect: e(
      'step_form_other_module',
      'workflows.weld_inspection.steps.fitup.form',
      "workflows.weld_inspection.steps.fitup.form: step form 'fitup_form' belongs to module 'weld_log', not to the workflow's module 'inspections'",
    ),
  },
  {
    id: 't6_declared',
    description: 'weld declares fitup_submitted_by',
    apply: (d) => {
      at(d, 'record_types.weld.fields')['fitup_submitted_by'] = { type: 'user', label: LABEL }
    },
    expect: e(
      'engine_actor_field_declared',
      'record_types.weld.fields.fitup_submitted_by',
      "'fitup_submitted_by' is an engine actor field of workflow 'weld_inspection' and must not be declared",
    ),
  },
  {
    id: 't6_import',
    description: 'fitup_import maps INSPECTOR to fitup_submitted_by',
    apply: (d) => {
      at(d, 'imports.fitup_import.columns')['INSPECTOR'] = 'fitup_submitted_by'
    },
    expect: e(
      'import_into_actor_field',
      "imports.fitup_import.columns['INSPECTOR']",
      "imports.fitup_import.columns['INSPECTOR']: cannot import into engine actor field 'fitup_submitted_by'",
    ),
  },
  {
    id: 't6_form_input',
    description: 'fitup_form asks for fitup_approved_by',
    apply: (d) => {
      list(d, 'views.fitup_form.sections.0.fields').push('fitup_approved_by')
    },
    expect: e(
      'actor_field_not_writable',
      'views.fitup_form.sections[0]',
      "views.fitup_form.sections[0]: 'fitup_approved_by' is an engine actor field (read-only) and cannot be a form input",
    ),
  },
  {
    id: 't6_queue_editable',
    description: 'fitup_queue makes fitup_submitted_at editable',
    apply: (d) => {
      const q = at(d, 'views.fitup_queue')
      q['editable'] = [...((q['editable'] as unknown[] | undefined) ?? []), 'fitup_submitted_at']
    },
    expect: e(
      'actor_field_not_writable',
      'views.fitup_queue.editable',
      "views.fitup_queue.editable: 'fitup_submitted_at' is an engine actor field (read-only) and cannot be editable in a queue",
    ),
  },
  {
    id: 't6_rule_set',
    description: 'a rule sets welding_approved_at',
    apply: (d) => {
      list(d, 'rules').push({
        id: 'set_actor',
        module: 'inspections',
        label: LABEL,
        on: ['manual'],
        record_type: 'weld',
        do: [{ set: 'welding_approved_at', to: 'today' }],
      })
    },
    expect: e(
      'set_actor_field',
      'rules.set_actor.do[0]',
      "cannot set engine actor field 'welding_approved_at'",
    ),
  },
  {
    id: 't4_action',
    description: 'ncr_grid offers the scheduled rule ncr_overdue as a row action',
    apply: (d) => {
      list(d, 'views.ncr_grid.actions').push('ncr_overdue')
    },
    expect: e(
      'action_not_manual_rule',
      'views.ncr_grid.actions',
      "views.ncr_grid.actions: rule 'ncr_overdue' is not a manual rule on 'ncr'",
    ),
  },
]
