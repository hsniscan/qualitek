/** Break cases of `lookup`: how a rule finds the rows of its table (decision 0023 §4; tools/break_rule_table.py). */
import { at, e, LABEL, list } from './break-case-helpers.ts'
import type { DefinitionCase, Obj } from './break-case-helpers.ts'
import { addRateTable, RATE_FIELDS } from './rate-table.ts'

const RULE = 'rules.rate_lookup'
const MATCH = `${RULE}.lookup.match`

interface LookupCase {
  readonly id: string
  readonly description: string
  readonly change: (rule: Obj, d: Obj) => void
  readonly code: string
  readonly where: string
  readonly message: string
}

const on = (rule: Obj): unknown[] => list(rule, 'on')
const [TYPES, SIZE] = ['lookup.match.0', 'lookup.match.1']

const CASES: readonly LookupCase[] = [
  {
    id: 'q1_lookup_in_single',
    description: 'rate_lookup looks for the weld type in a field that holds one',
    change: (rule) => {
      at(rule, TYPES)['in'] = 'kind'
    },
    ...{ code: 'lookup_match_many', where: MATCH },
    message: "'kind' holds one value; 'in' needs a field that holds several",
  },
  {
    id: 'q2_lookup_equal_many',
    description: 'rate_lookup compares the one type of a weld with a list of types',
    change: (rule, d) => {
      at(d, 'record_types.weld.fields')['types'] = {
        ...{ label: LABEL, type: 'choice', options: 'weld_types' },
      }
      on(rule).push('update:types')
      list(rule, 'lookup.match')[0] = 'types'
    },
    ...{ code: 'lookup_match_many', where: MATCH },
    message: "'types' holds several values; name it with 'in'",
  },
  {
    id: 'q3_lookup_record_many',
    description: 'rate_lookup looks for the processes of a weld, which may be several',
    change: (rule, d) => {
      at(d, `${RATE_FIELDS}.types`)['options'] = 'welding_processes'
      at(rule, TYPES)['field'] = 'process'
      on(rule).push('update:process')
    },
    ...{ code: 'lookup_match_many', where: MATCH },
    message: "'process' of 'weld' holds several values and cannot be looked up by",
  },
  {
    id: 'q4_lookup_other_list',
    description: 'rate_lookup looks for a weld type among joint sides',
    change: (_rule, d) => {
      at(d, `${RATE_FIELDS}.types`)['options'] = 'joint_sides'
    },
    ...{ code: 'lookup_match_kind', where: MATCH },
    message:
      "'weld_type' (choice of 'weld_types') cannot be compared with 'types' (choice of 'joint_sides')",
  },
  {
    id: 'q5_lookup_other_unit',
    description:
      'rate_lookup compares the diameter, in inches, with a wall thickness in millimetres',
    change: (rule) => {
      at(rule, SIZE)['from'] = 'wall_min'
    },
    ...{ code: 'lookup_match_kind', where: MATCH },
    message: "'size_inch' (number in 'in') cannot be compared with 'wall_min' (number in 'mm')",
  },
  {
    id: 'q6_lookup_range_no_order',
    description: 'rate_lookup asks for the weld types from one on; they have no order',
    change: (rule) => {
      list(rule, 'lookup.match')[1] = { field: 'weld_type', from: 'kind' }
    },
    ...{ code: 'lookup_match_no_order', where: MATCH },
    message:
      "'kind' (choice of 'weld_types') has no order; 'from' and 'to' need a number or a date",
  },
  {
    id: 'q7_lookup_unknown_row_field',
    description: 'rate_lookup looks in a field the table does not have',
    change: (rule) => {
      at(rule, TYPES)['in'] = 'typess'
    },
    ...{ code: 'lookup_match_unknown_table_field', where: MATCH },
    message: "'typess' is not a field of rule table 'rate_rule'",
  },
  {
    id: 'q8_lookup_unknown_record_field',
    description: 'rate_lookup looks by a field a weld does not have',
    change: (rule) => {
      at(rule, SIZE)['field'] = 'size_inchh'
    },
    ...{ code: 'lookup_match_unknown_field', where: MATCH },
    message: "'size_inchh' is not a field of 'weld'",
  },
  {
    id: 'q9_lookup_trigger_missing',
    description:
      'rate_lookup does not run when the diameter is put right, so the old rate would stay',
    change: (rule) => {
      on(rule).pop()
    },
    ...{ code: 'lookup_trigger_missing', where: `${RULE}.on` },
    message: "looks up by 'size_inch' but does not run when it changes; add 'update:size_inch'",
  },
  {
    id: 'q10_lookup_prefer_missing',
    description: 'two rows of rate_rule can fit one weld and nothing says which counts',
    change: (rule) => {
      const { table, match } = at(rule, 'lookup')
      rule['lookup'] = { table, match }
    },
    ...{ code: 'lookup_prefer_missing', where: `${RULE}.lookup` },
    message: "several rows can fit; 'prefer' has to say which counts",
  },
  {
    id: 'q11_lookup_prefer_no_order',
    description: 'rate_lookup writes the highest of several remarks',
    change: (rule) => {
      list(rule, 'do').push({ set: 'cancel_reason', to: 'lookup.remark' })
    },
    ...{ code: 'lookup_prefer_no_order', where: `${RULE}.do[1].to` },
    message: "'lookup.remark' has no highest value (text)",
  },
  {
    id: 'q12_lookup_item_only_in_value',
    description: 'rate_lookup writes the rate of each method into one field',
    change: (rule) => {
      at(rule, 'do.0')['set'] = 'thickness_mm'
    },
    ...{ code: 'group_item_only_in_value', where: `${RULE}.do[0]` },
    message: "'{method}' in the value needs '{method}' in 'set'",
  },
  {
    id: 'q13_lookup_item_lists',
    description: 'rate_lookup writes rates of the methods into the sides of a joint',
    change: (rule, d) => {
      at(d, 'record_types.weld.field_groups.sides.fields')['share'] = {
        label: LABEL,
        type: 'number',
      }
      at(rule, 'do.0')['set'] = '{method}.share'
    },
    ...{ code: 'group_item_lists_differ', where: `${RULE}.do[0]` },
    message: "'set' repeats over 'joint_sides', the value over 'ndt_methods'",
  },
  {
    id: 'q16_lookup_range_other_unit',
    description: 'rate_lookup takes a wall thickness for the upper end of the diameter',
    change: (rule) => {
      at(rule, SIZE)['to'] = 'wall_min'
    },
    ...{ code: 'lookup_match_kind', where: MATCH },
    message: "'size_inch' (number in 'in') cannot be compared with 'wall_min' (number in 'mm')",
  },
  {
    id: 'q17_lookup_range_unknown_end',
    description: 'rate_lookup takes a field there is none of for the upper end of the diameter',
    change: (rule) => {
      at(rule, SIZE)['to'] = 'size_maxx'
    },
    ...{ code: 'lookup_match_unknown_table_field', where: MATCH },
    message: "'size_maxx' is not a field of rule table 'rate_rule'",
  },
  {
    id: 'q18_lookup_range_same_end',
    description: 'rate_lookup takes one field for both ends of the diameter',
    change: (rule) => {
      at(rule, SIZE)['to'] = 'size_min'
    },
    ...{ code: 'lookup_match_same_end', where: MATCH },
    message: "'size_min' is both ends of the range",
  },
  {
    id: 'q19_lookup_other_link',
    description: 'rate_lookup looks for the wps of a weld among welders',
    change: (rule, d) => {
      list(rule, 'lookup.match')[0] = { field: 'wps', in: 'by' }
      on(rule).push('update:wps')
      at(d, `${RATE_FIELDS}.by`)['many'] = true
    },
    ...{ code: 'lookup_match_kind', where: MATCH },
    message: "'wps' (link to 'wps') cannot be compared with 'by' (link to 'welder')",
  },
  {
    id: 'q20_lookup_computed_unit',
    description: 'rate_lookup compares a computed length, in millimetres, with a range in inches',
    change: (rule) => {
      at(rule, SIZE)['field'] = 'weld_length_mm'
      on(rule).push('update:weld_length_mm')
    },
    ...{ code: 'lookup_match_kind', where: MATCH },
    message:
      "'weld_length_mm' (number in 'mm') cannot be compared with 'size_min' (number in 'in')",
  },
  {
    id: 'q21_lookup_only_on_create',
    description: 'rate_lookup runs for a new weld only and never when it is put right',
    change: (rule) => {
      rule['on'] = ['create']
    },
    ...{ code: 'lookup_trigger_missing', where: `${RULE}.on` },
    message: "looks up by 'weld_type' but does not run when it changes; add 'update:weld_type'",
  },
  {
    id: 'q22_lookup_not_said',
    description: 'rate_lookup also asks for the scope, and the sentence of the row does not tell',
    change: (rule, d) => {
      at(d, RATE_FIELDS)['scope'] = { label: LABEL, type: 'choice', options: 'work_scopes' }
      list(rule, 'lookup.match').push('scope')
      on(rule).push('update:scope')
    },
    ...{ code: 'lookup_match_not_said', where: MATCH },
    message: "looks for 'scope', which the sentence of form 'rate_rule_form' does not say",
  },
]

const SCHEMA_CASES: readonly DefinitionCase[] = [
  {
    id: 'q23_lookup_no_criterion',
    description: 'rate_lookup asks for nothing, so every row fits every weld',
    apply: (d) => {
      at(addRateTable(d), 'lookup')['match'] = []
    },
    expect: e('schema.minItems', 'rules/0/lookup/match', 'lookup/match: [] should be non-empty'),
  },
  {
    id: 'q14_lookup_range_without_end',
    description: 'rate_lookup names the diameter and nothing to compare it with',
    apply: (d) => {
      list(addRateTable(d), 'lookup.match')[1] = { field: 'size_inch' }
    },
    expect: e(
      'schema.required',
      'rules/0/lookup/match/1',
      "lookup/match/1: 'in' is a required property",
    ),
  },
  {
    id: 'q15_lookup_prefer_unknown',
    description: 'rate_lookup prefers in a way there is none of',
    apply: (d) => {
      at(addRateTable(d), 'lookup')['prefer'] = 'lowest'
    },
    expect: e('schema.const', 'rules/0/lookup/prefer', "lookup/prefer: 'highest' was expected"),
  },
]

export const LOOKUP_CASES: readonly DefinitionCase[] = [
  ...CASES.map(({ id, description, change, code, where, message }) => ({
    ...{ id, description },
    apply: (d: Obj) => {
      change(addRateTable(d), d)
    },
    expect: e(code, where, `${where}: ${message}`),
  })),
  ...SCHEMA_CASES,
]
