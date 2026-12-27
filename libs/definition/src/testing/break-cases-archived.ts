/**
 * Break cases of `archived_fields` of a record type (validator/archived-fields.ts; decision 0031 §9;
 * tools/break_archived.py), and of who owns a field in it.
 */
import { at, e, LABEL, list } from './break-case-helpers.ts'
import type { DefinitionCase, Obj } from './break-case-helpers.ts'

const WELD = 'record_types.weld.archived_fields'
const NOI = 'record_types/weld/archived_fields/noi_no'
const STATUS = 'record_types.welder.archived_fields.first_rt_status'

/** The field in the archive, whether or not it is among the fields. */
function put(d: Obj, rt: string, name: string, field: unknown, more: Obj = {}): void {
  const type = at(d, `record_types.${rt}`)
  type['archived_fields'] = {
    ...(type['archived_fields'] as Obj | undefined),
    [name]: { field, places: [], roles: {}, ...more },
  }
}

const plain = (d: Obj, name: string, field: Obj = {}): void => {
  put(d, 'weld', name, { type: 'text', label: LABEL, ...field })
}

function taken(d: Obj, path: string, name: string): unknown {
  const fields = at(d, path)
  const field = fields[name]
  // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- fixtures are changed in place
  delete fields[name]
  return field
}

function drop(d: Obj, path: string, entry: string): void {
  const entries = list(d, path)
  entries.splice(entries.indexOf(entry), 1)
}

/** A field of the type's own module, taken out of the one list that has it. */
function takeNoiNo(d: Obj, more: Obj = {}): void {
  put(d, 'weld', 'noi_no', taken(d, 'record_types.weld.fields', 'noi_no'), more)
  drop(d, 'views.weld_log_grid.columns', 'noi_no')
}

/** A field another module added to the record type, taken out of the lists that have it. */
function takeFirstRtStatus(d: Obj): void {
  const name = 'first_rt_status'
  put(d, 'welder', name, taken(d, 'record_types.welder.fields', name))
  drop(d, 'views.welder_grid.extensions.0.fields', name)
  delete at(d, 'views.welder_grid.extensions.0')['filters']
}

const archivedCase = (
  [id, description]: readonly [string, string],
  apply: (d: Obj) => void,
  [code, where, message]: readonly [string, string, string],
): DefinitionCase => ({ id, description, apply, expect: e(code, where, `${where}: ${message}`) })

const inUse = (name: string): readonly [string, string, string] => [
  ...(['archived_field_is_live', `${WELD}.${name}`] as const),
  `'${name}' is archived, and 'weld' has a field, a field group, a group item or a name of the engine called that`,
]
const notArchived = (name: string, what: string): readonly [string, string, string] => [
  ...(['archived_field_kind', `${WELD}.${name}`] as const),
  `a ${what} cannot be archived`,
]

const NAME_CASES: readonly DefinitionCase[] = [
  archivedCase(
    ['ar1_live_field', 'weld.noi_date is archived and still a field'],
    (d) => {
      plain(d, 'noi_date')
    },
    inUse('noi_date'),
  ),
  archivedCase(
    ['ar2_live_group', 'a field group of weld has the id of an archived field'],
    (d) => {
      plain(d, 'ndt')
    },
    inUse('ndt'),
  ),
  archivedCase(
    ['ar3_live_group_item', 'an item of a field group of weld has the id of an archived field'],
    (d) => {
      plain(d, 'rt')
    },
    inUse('rt'),
  ),
  archivedCase(
    ['ar4_engine_name', 'an archived field is called as what the engine returns with every record'],
    (d) => {
      plain(d, 'version')
    },
    inUse('version'),
  ),
  archivedCase(
    ['ar5_state_field', 'an archived field is called as the state field of weld'],
    (d) => {
      plain(d, 'inspection_state')
    },
    inUse('inspection_state'),
  ),
]

const KIND_CASES: readonly DefinitionCase[] = [
  archivedCase(
    ['ar6_link', 'a link is archived'],
    (d) => {
      plain(d, 'old_wps', { type: 'link', to: 'wps' })
    },
    notArchived('old_wps', 'link field'),
  ),
  archivedCase(
    ['ar7_table', 'a table is archived'],
    (d) => {
      plain(d, 'readings', { type: 'table', columns: { point: { type: 'text', label: LABEL } } })
    },
    notArchived('readings', 'table field'),
  ),
  archivedCase(
    ['ar8_editable_by', 'an archived field says who may write it'],
    (d) => {
      plain(d, 'remark', { editable_by: ['qc_engineer'] })
    },
    notArchived('remark', "field with 'editable_by'"),
  ),
  archivedCase(
    ['ar9_roles', 'an archived field says whose names it takes'],
    (d) => {
      plain(d, 'checked_by', { type: 'user', roles: ['qc_engineer'] })
    },
    notArchived('checked_by', "field with 'roles'"),
  ),
  archivedCase(
    ['ar10_required', 'a required field is archived'],
    (d) => {
      plain(d, 'remark', { required: true, visible_when: { field: 'noi_no', is: 'x' } })
    },
    notArchived('remark', 'required field'),
  ),
]

const CONTENT_CASES: readonly DefinitionCase[] = [
  archivedCase(
    ['ar11_unknown_list', 'the option list of an archived field is gone'],
    (d) => {
      plain(d, 'colour', { type: 'choice', options: 'colours' })
    },
    ['unknown_option_list', `${WELD}.colour`, "unknown option list 'colours'"],
  ),
  archivedCase(
    ['ar12_unknown_field', 'the condition of an archived field asks for a field that is not there'],
    (d) => {
      plain(d, 'remark', { visible_when: { field: 'colour', is: 'x' } })
    },
    [
      ...(['path.not_a_field', `${WELD}.remark.visible_when.field`] as const),
      "'colour' is not a field of 'weld' (path 'colour')",
    ],
  ),
  archivedCase(
    ['ar13_reads_archived', 'an archived field is worked out from another archived one'],
    (d) => {
      takeNoiNo(d)
      const formula = { op: 'add', args: ['noi_no', 'noi_no'] }
      plain(d, 'noi_twice', { type: 'computed', formula })
    },
    [
      ...(['path.not_a_field', `${WELD}.noi_twice.formula`] as const),
      "'noi_no' is not a field of 'weld' (path 'noi_no')",
    ],
  ),
  archivedCase(
    [
      'ar14_other_module',
      'an archived field reads what the module of its record type does not require',
    ],
    (d) => {
      takeFirstRtStatus(d)
      delete at(d, `${STATUS}.field`)['module']
    },
    [
      ...(['reference_against_package', STATUS] as const),
      "module 'welding_resources' (package 'welding') references option list",
    ],
  ),
  archivedCase(
    ['ar15_own_module', 'an archived field names the module of its own record type'],
    (d) => {
      plain(d, 'remark', { module: 'weld_log' })
    },
    [
      ...(['field_names_own_module', `${WELD}.remark.module`] as const),
      "field names its own record type's module 'weld_log'",
    ],
  ),
  archivedCase(
    ['ar16_label_language', 'the label of an archived field lacks a language'],
    (d) => {
      plain(d, 'remark', { label: { tr: 'x' } })
    },
    [
      ...(['label_missing_language', `$.${WELD}.remark.field.label`] as const),
      "missing label language(s) ['en']",
    ],
  ),
]

const QC = `${NOI}/roles/qc_engineer`
const SHAPE_CASES: readonly DefinitionCase[] = [
  archivedCase(
    ['ar17_without_roles', 'the archive does not say who saw the field'],
    (d) => {
      takeNoiNo(d)
      delete at(d, `${WELD}.noi_no`)['roles']
    },
    ['schema.required', NOI, "'roles' is a required property"],
  ),
  {
    id: 'ar18_entry_not_text',
    description: 'the entry of a place is no text',
    apply: (d) => {
      const entry = { field: 'noi_no', with: ['area'] }
      takeNoiNo(d, { places: [{ at: ['views', 'weld_log_grid', 'new_row'], entry }] })
    },
    expect: e('schema.type', `${NOI}/places/0/entry`, `${NOI}/places/0/entry:`),
  },
  archivedCase(
    ['ar19_role_without_sees', 'the archive does not say whether a role saw the field'],
    (d) => {
      takeNoiNo(d, { roles: { qc_engineer: { listed: false, in: [] } } })
    },
    ['schema.required', QC, "'sees' is a required property"],
  ),
  archivedCase(
    ['ar20_unknown_role_list', 'a role named the field in a list that is not one of fields'],
    (d) => {
      takeNoiNo(d, { roles: { qc_engineer: { sees: true, listed: false, in: ['records'] } } })
    },
    ['schema.enum', `${QC}/in/0`, "'records' is not one of"],
  ),
  archivedCase(
    [
      'ar21_role_without_listed',
      'the archive does not say whether a role had a list of what it sees',
    ],
    (d) => {
      takeNoiNo(d, { roles: { qc_engineer: { sees: true, in: [] } } })
    },
    ['schema.required', QC, "'listed' is a required property"],
  ),
  archivedCase(
    ['ar22_role_without_in', 'the archive does not say which lists of a role named the field'],
    (d) => {
      takeNoiNo(d, { roles: { qc_engineer: { sees: true, listed: false } } })
    },
    ['schema.required', QC, "'in' is a required property"],
  ),
  archivedCase(
    ['ar23_role_list_twice', 'a role named the field twice in one list'],
    (d) => {
      const twice = ['hidden_fields', 'hidden_fields']
      takeNoiNo(d, { roles: { qc_engineer: { sees: true, listed: false, in: twice } } })
    },
    [
      ...(['schema.uniqueItems', `${QC}/in`] as const),
      "['hidden_fields', 'hidden_fields'] has non-unique elements",
    ],
  ),
  archivedCase(
    ['ar24_without_places', 'the archive does not say where the field stood'],
    (d) => {
      takeNoiNo(d)
      delete at(d, `${WELD}.noi_no`)['places']
    },
    ['schema.required', NOI, "'places' is a required property"],
  ),
  archivedCase(
    ['ar25_place_nowhere', 'a place has no address'],
    (d) => {
      takeNoiNo(d, { places: [{ at: [], entry: 'noi_no' }] })
    },
    ['schema.minItems', `${NOI}/places/0/at`, '[] should be non-empty'],
  ),
]

export const ARCHIVED_CASES: readonly DefinitionCase[] = [
  ...NAME_CASES,
  ...KIND_CASES,
  ...CONTENT_CASES,
  ...SHAPE_CASES,
]

/** Places and roles that are gone, a field added in the project, and one of another module. */
export function okArchived(d: Obj): void {
  const own = ['views', 'weld_log_grid', 'columns']
  takeNoiNo(d, {
    places: [
      { at: own, entry: 'noi_no', before: 'test_package.test_date', after: 'noi_date' },
      {
        at: ['views', 'gone_form', 'sections', 0, 'fields'],
        ...{ entry: 'noi_no', before: 'group:gone' },
      },
      { at: ['imports', 'gone_import', 'columns'], key: 'NOI no', entry: 'noi_no' },
    ],
    roles: {
      qc_engineer: { sees: true, listed: false, in: [] },
      role_gone: {
        ...{ sees: false, listed: true },
        in: ['hidden_fields', 'readonly_fields', 'visible_fields'],
      },
    },
  })
  plain(d, 'field_0123456789ab', { custom: true })
  takeFirstRtStatus(d)
  at(d, 'record_types.line')['archived_fields'] = {}
}
