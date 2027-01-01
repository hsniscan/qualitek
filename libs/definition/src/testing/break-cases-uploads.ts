/**
 * Break cases of what uploading an Excel file asks of the definition (validator/uploads.ts; decision 0034 §4, §5, §7;
 * tools/break_uploads.py), and the definitions of before it, which go on being valid: a project as it was installed on
 * the 31st of December 2026 (core 1.2.1, welding 1.3.1, piping 1.8.1) and a template saved from one that was changed.
 */
import { installedBefore } from '../node/installed-fixture.ts'
import { at, e, LABEL, list } from './break-case-helpers.ts'
import type { DefinitionCase, Obj } from './break-case-helpers.ts'

const NDT = 'record_types.weld.field_groups.ndt.fields'
const WELD = 'record_types.weld.fields'
const UPLOAD = 'imports.weld_log_import'

const upload = (d: Obj, more: Obj): void => {
  Object.assign(at(d, UPLOAD), more)
}

/** The case, with its message where it is said. */
const broken = (
  id: string,
  description: string,
  apply: (d: Obj) => void,
  [code, where, message]: readonly [string, string, string],
): DefinitionCase => ({ id, description, apply, expect: e(code, where, `${where}: ${message}`) })

const EXCLUDE = "'replace_by' and 'importable' exclude each other"
const NO_ROLE = "'importable' needs 'editable_by': who may upload the value"

const IMPORTABLE_CASES: readonly DefinitionCase[] = [
  broken(
    'q1_importable_not_latest',
    'the highest of several values is uploaded',
    (d) => {
      at(d, `${NDT}.result`)['aggregate'] = 'max'
    },
    [
      'importable_not_latest',
      `${NDT}.result`,
      "'importable' is only for a rollup with aggregate 'latest'",
    ],
  ),
  broken(
    'q2_importable_type',
    'a link is uploaded in the place of the result',
    (d) => {
      at(d, `${NDT}.result`)['field'] = 'request'
    },
    ['importable_type', `${NDT}.result`, 'a value of type link cannot be uploaded'],
  ),
  broken(
    'q3_importable_without_role',
    'nobody may upload the result',
    (d) => {
      at(d, `${NDT}.result`)['editable_by'] = []
    },
    ['importable_without_role', `${NDT}.result`, NO_ROLE],
  ),
  broken(
    'q4_importable_no_roles_said',
    'nothing says who may upload the report number',
    (d) => {
      delete at(d, `${NDT}.report`)['editable_by']
    },
    ['importable_without_role', `${NDT}.report`, NO_ROLE],
  ),
  broken(
    'q5_importable_false',
    'the result says that it is not uploaded',
    (d) => {
      at(d, `${NDT}.result`)['importable'] = false
    },
    ['schema.const', `${NDT.replaceAll('.', '/')}/result/importable`, 'True was expected'],
  ),
  broken(
    'q6_importable_plain_field',
    'a plain field says that it can be uploaded, which all are',
    (d) => {
      at(d, `${WELD}.weld_date`)['importable'] = true
    },
    [
      'schema.unevaluatedProperties',
      'record_types/weld/fields/weld_date',
      "Unevaluated properties are not allowed ('importable' was unexpected)",
    ],
  ),
  broken(
    'q7_import_not_importable',
    'the weld log uploads a rollup that is not for it',
    (d) => {
      delete at(d, `${NDT}.result`)['importable']
    },
    [
      'import_into_derived_field',
      `${UPLOAD}.columns['RT RESULT']`,
      "cannot import into derived field 'rt.result'",
    ],
  ),
  broken(
    'q8_import_match_importable',
    'a weld is found by an uploaded value',
    (d) => {
      upload(d, { match: ['iso', 'spool', 'weld_no', 'rt.report'] })
    },
    [
      'import_into_derived_field',
      `${UPLOAD}.columns['RT REPORT NO']`,
      "cannot import into derived field 'rt.report'",
    ],
  ),
]

const REPLACE_CASES: readonly DefinitionCase[] = [
  broken(
    'q9_replace_by_unknown_role',
    'a role that is not there changes the VT result',
    (d) => {
      at(d, `${WELD}.vt_result`)['replace_by'] = ['ghost_role']
    },
    ['unknown_role', `${WELD}.vt_result.replace_by`, "unknown role 'ghost_role'"],
  ),
  broken(
    'q10_replace_by_empty',
    'nobody changes the VT result',
    (d) => {
      at(d, `${WELD}.vt_result`)['replace_by'] = []
    },
    ['schema.minItems', 'record_types/weld/fields/vt_result/replace_by', '[] should be non-empty'],
  ),
  broken(
    'q11_replace_by_importable',
    'an uploaded result says twice who changes it',
    (d) => {
      at(d, `${NDT}.result`)['replace_by'] = ['qc_engineer']
    },
    ['replace_by_importable', `${NDT}.result`, EXCLUDE],
  ),
  broken(
    'q12_replace_by_nested',
    'the result of one weld of a report says who changes it',
    (d) => {
      const result = at(d, 'record_types.ndt_report.fields.welds.through.result')
      result['replace_by'] = ['qc_engineer']
    },
    [
      'replace_by_nested',
      'record_types.ndt_report.fields.welds.through.result',
      "'replace_by' is not for a field inside a table",
    ],
  ),
  broken(
    'q13_replace_by_archived',
    'an archived field says who changes its value',
    (d) => {
      const field = { type: 'text', label: LABEL, replace_by: ['qc_engineer'] }
      at(d, 'record_types.weld')['archived_fields'] = { remark: { field, places: [], roles: {} } }
    },
    [
      'archived_field_kind',
      'record_types.weld.archived_fields.remark',
      "a field with 'replace_by' cannot be archived",
    ],
  ),
]

const OPEN = `${UPLOAD}.open`
const STAND_IN = `${UPLOAD}.stand_in`

const OPEN_CASES: readonly DefinitionCase[] = [
  broken(
    'q14_open_not_link',
    'an area is opened from the file',
    (d) => {
      upload(d, { open: ['line', 'iso', 'area'] })
    },
    ['open_not_link', OPEN, "'area' is not a link of 'weld'"],
  ),
  broken(
    'q15_open_not_mapped',
    'a test package is opened, and the file has no column for it',
    (d) => {
      upload(d, { open: ['iso', 'test_package'] })
    },
    ['open_not_mapped', OPEN, "'test_package' is not mapped from any column"],
  ),
  broken(
    'q16_open_itself',
    'the weld that is repaired is opened from the file',
    (d) => {
      at(d, `${UPLOAD}.columns`)['REPAIR OF'] = 'repair_of'
      upload(d, { open: ['iso', 'repair_of'] })
    },
    ['open_itself', OPEN, "'repair_of' opens records of 'weld' itself"],
  ),
  broken(
    'q17_open_cycle',
    'a line is linked to a spool, which is linked to an isometric, which is linked to a line',
    (d) => {
      at(d, 'record_types.line.fields')['first_spool'] = { type: 'link', to: 'spool', label: LABEL }
    },
    [
      'open_cycle',
      OPEN,
      'no order to open them in, they are linked in a circle: line, isometric, spool',
    ],
  ),
  broken(
    'q18_open_empty',
    'a list of nothing is opened',
    (d) => {
      upload(d, { open: [] })
    },
    ['schema.minItems', 'imports/weld_log_import/open', '[] should be non-empty'],
  ),
  broken(
    'q19_stand_in_not_link',
    'an area stands in for the isometric',
    (d) => {
      upload(d, { stand_in: { iso: 'area' } })
    },
    ['stand_in_not_link', STAND_IN, "'area' is not a link of 'weld'"],
  ),
  broken(
    'q20_stand_in_not_in_key',
    'the isometric stands in for the line, which is not in the number of a weld',
    (d) => {
      upload(d, { stand_in: { line: 'iso' } })
    },
    ['stand_in_not_in_key', STAND_IN, "'line' is not in the key of 'weld'"],
  ),
  broken(
    'q21_stand_in_not_opened',
    'the line stands in for an isometric that is not opened',
    (d) => {
      upload(d, { open: ['line', 'spool'] })
    },
    ['stand_in_not_opened', STAND_IN, "'iso' is not in 'open'"],
  ),
  broken(
    'q22_stand_in_number',
    'the line stands in for a spool, whose number has two parts',
    (d) => {
      upload(d, { stand_in: { spool: 'line' } })
    },
    ['stand_in_number', STAND_IN, "the number of 'spool' ('spool') is not one text field"],
  ),
  broken(
    'q23_stand_in_itself',
    'the isometric stands in for itself',
    (d) => {
      upload(d, { stand_in: { iso: 'iso' } })
    },
    ['stand_in_itself', STAND_IN, "'iso' cannot stand in for itself"],
  ),
]

const FIRST = 'imports.welder_import'
const SECOND = 'imports.qualification_import'
const THEN = `${FIRST}.then`
const CERTIFICATE = 'record_types.qualification'

const then = (d: Obj, more: Obj): void => {
  at(d, FIRST)['then'] = { import: 'qualification_import', link: 'welder', ...more }
}

const THEN_CASES: readonly DefinitionCase[] = [
  broken(
    'q24_then_unknown',
    'the rows are read again by an import that is not there',
    (d) => {
      then(d, { import: 'ghost_import' })
    },
    ['then_unknown', THEN, "unknown import 'ghost_import'"],
  ),
  broken(
    'q25_then_itself',
    'the rows are read again for records of the same type',
    (d) => {
      then(d, { import: 'welder_status_update' })
    },
    ['then_itself', THEN, "'welder_status_update' is for records of 'welder' too"],
  ),
  broken(
    'q26_then_link',
    'the link of a certificate that leads to a test request stands for its welder',
    (d) => {
      then(d, { link: 'wpqt_request' })
    },
    ['then_link', THEN, "'wpqt_request' is not a link of 'qualification' to one 'welder'"],
  ),
  broken(
    'q27_then_link_many',
    'a certificate has several welders',
    (d) => {
      at(d, `${CERTIFICATE}.fields.welder`)['many'] = true
    },
    ['then_link', THEN, "'welder' is not a link of 'qualification' to one 'welder'"],
  ),
  broken(
    'q28_then_link_in_key',
    'the welder is a part of the number of a certificate',
    (d) => {
      list(d, `${CERTIFICATE}.key`).push('welder')
    },
    ['then_link_in_key', THEN, "'welder' is in the key of 'qualification'"],
  ),
  broken(
    'q29_then_mode_first',
    'the first import adds no record',
    (d) => {
      at(d, FIRST)['mode'] = 'update'
    },
    ['then_mode', THEN, "'welder_import' is not an upsert"],
  ),
  broken(
    'q30_then_mode_second',
    'the second import finds no record',
    (d) => {
      at(d, SECOND)['mode'] = 'insert'
    },
    ['then_mode', THEN, "'qualification_import' is not an upsert"],
  ),
  broken(
    'q31_then_more',
    'the second import opens records besides',
    (d) => {
      at(d, SECOND)['open'] = ['wpqt_request']
      at(d, `${SECOND}.columns`)['REQUEST NO'] = 'wpqt_request'
    },
    ['then_more', THEN, "'qualification_import' has 'open'"],
  ),
  broken(
    'q32_then_chain',
    'the rows are read a third time',
    (d) => {
      at(d, SECOND)['then'] = { import: 'weld_log_import', link: 'wps' }
    },
    ['then_more', THEN, "'qualification_import' has 'then'"],
  ),
  broken(
    'q33_then_link_mapped',
    'the welder of a certificate has two sources',
    (d) => {
      at(d, `${SECOND}.columns`)['WELDER NO'] = 'welder'
    },
    ['then_link_mapped', THEN, "'welder' is mapped from a column of 'qualification_import' too"],
  ),
  {
    id: 'q34_then_without_link',
    description: 'nobody says which link holds the two together',
    apply: (d) => {
      delete at(d, THEN)['link']
    },
    expect: e(
      'schema.required',
      'imports/welder_import/then',
      "imports/welder_import/then: 'link' is a required property",
    ),
  },
]

const together = (d: Obj, ...groups: readonly (readonly string[])[]): void => {
  at(d, 'record_types.weld')['decided_together'] = groups
}
const TOGETHER = 'record_types.weld.decided_together[0]'
const IN_SCHEMA = 'record_types/weld/decided_together/0'

const TOGETHER_CASES: readonly DefinitionCase[] = [
  broken(
    'q35_decided_unknown_field',
    'a field that is not there is approved with the VT date',
    (d) => {
      together(d, ['vt_date', 'vt_film'])
    },
    ['decided_unknown_field', TOGETHER, "'vt_film' is not a field of 'weld'"],
  ),
  broken(
    'q36_decided_field_kind',
    'a link is approved with the VT date',
    (d) => {
      at(d, `${WELD}.wps`)['replace_by'] = [...list(d, `${WELD}.vt_date.replace_by`)]
      together(d, ['vt_date', 'wps'])
    },
    ['decided_field_kind', TOGETHER, "a value of 'wps' never waits for an approval (link)"],
  ),
  broken(
    'q37_decided_without_roles',
    'nobody is said to approve the weld date that goes with the VT date',
    (d) => {
      together(d, ['vt_date', 'weld_date'])
    },
    ['decided_without_roles', TOGETHER, "'weld_date' needs 'replace_by': who approves its value"],
  ),
  broken(
    'q38_decided_other_roles',
    'the date and the result are approved by others',
    (d) => {
      at(d, `${WELD}.vt_result`)['replace_by'] = ['qc_engineer']
      together(d, ['vt_date', 'vt_result'])
    },
    ['decided_other_roles', TOGETHER, "'vt_result' and 'vt_date' name other roles in 'replace_by'"],
  ),
  broken(
    'q39_decided_twice',
    'the VT date is in two groups',
    (d) => {
      together(d, ['vt_date', 'vt_result'], ['vt_report_no', 'vt_date'])
    },
    [
      'decided_twice',
      'record_types.weld.decided_together[1]',
      "'vt_date' is in more than one group",
    ],
  ),
  broken(
    'q40_decided_alone',
    'a group of one field',
    (d) => {
      together(d, ['vt_date'])
    },
    ['schema.minItems', IN_SCHEMA, "['vt_date'] is too short"],
  ),
  broken(
    'q41_decided_same_field',
    'a group that names one field twice',
    (d) => {
      together(d, ['vt_date', 'vt_date'])
    },
    ['schema.uniqueItems', IN_SCHEMA, "['vt_date', 'vt_date'] has non-unique elements"],
  ),
  broken(
    'q42_decided_in_group',
    'a group of fields is approved with the VT date',
    (d) => {
      together(d, ['vt_date', 'ndt'])
    },
    ['decided_unknown_field', TOGETHER, "'ndt' is not a field of 'weld'"],
  ),
]

export const UPLOAD_CASES: readonly DefinitionCase[] = [
  ...IMPORTABLE_CASES,
  ...REPLACE_CASES,
  ...OPEN_CASES,
  ...THEN_CASES,
  ...TOGETHER_CASES,
]

/** Positive: a link to its own type and one to the type of the file leave the order as it is. */
const okUploads = (d: Obj): void => {
  Object.assign(at(d, 'record_types.line.fields'), {
    runs_on_from: { type: 'link', to: 'line', label: LABEL },
    first_weld: { type: 'link', to: 'weld', label: LABEL },
  })
  at(d, `${WELD}.noi_result`)['replace_by'] = ['qc_engineer']
  at(d, `${NDT}.request`)['editable_by'] = ['qc_engineer']
}

/** Positive: the order of the roles says nothing. */
const okDecidedTogether = (d: Obj): void => {
  list(d, `${WELD}.vt_result.replace_by`).reverse()
  for (const name of ['noi_result', 'noi_date'])
    at(d, `${WELD}.${name}`)['replace_by'] = ['qc_engineer']
  together(d, ['vt_date', 'vt_result'], ['noi_result', 'noi_date'])
}

const okInstalledBefore = (d: Obj): void => {
  for (const key of Object.keys(d)) Reflect.deleteProperty(d, key)
  Object.assign(d, installedBefore())
}

const okTemplateBefore = (d: Obj): void => {
  okInstalledBefore(d)
  const custom = 'field_3f9a0c71be24'
  const role = 'role_3f9a0c71be24'
  const added = { type: 'text', label: LABEL, custom: true }
  at(d, WELD)[custom] = added
  list(d, 'views.weld_log_grid.columns').push(custom)
  at(d, 'record_types.weld')['archived_fields'] = {
    field_3f9a0c71be25: { field: added, places: [], roles: {} },
  }
  at(d, 'roles')[role] = { ...at(d, 'roles.qc_engineer'), label: LABEL }
  delete at(d, `roles.${role}`)['package']
  list(d, `${UPLOAD}.approval_roles`).push(role)
}

export const UPLOAD_POSITIVE_CASES: readonly DefinitionCase[] = [
  {
    id: 'ok_uploads',
    description: 'lines are linked to lines and to welds, and one more field says who changes it',
    apply: okUploads,
  },
  {
    id: 'ok_decided_together',
    description: 'two groups, each with its own roles',
    apply: okDecidedTogether,
  },
  {
    id: 'ok_installed_before',
    description: 'a project installed before the packages had uploads',
    apply: okInstalledBefore,
  },
  {
    id: 'ok_template_before',
    description:
      'a template of a company: that project with an added column, an archived one and a role of its own',
    apply: okTemplateBefore,
  },
]
