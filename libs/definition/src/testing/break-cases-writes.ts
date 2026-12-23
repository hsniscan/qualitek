/**
 * Break cases of what a rule writes of the row it found: 'lookup.<field>' as a value, 'prefer' and 'row' (decision
 * 0023 §4, §5; tools/break_rule_table.py).
 */
import { at, e, LABEL, list } from './break-case-helpers.ts'
import type { DefinitionCase, Obj } from './break-case-helpers.ts'
import { addRateTable, addRateWithRow, RATE_FIELDS } from './rate-table.ts'

const RULE = 'rules.rate_lookup'
const DO = `${RULE}.do`

type Expected = readonly [code: string, where: string, message: string]

const writeCase = (
  [id, description]: readonly [string, string],
  apply: (d: Obj) => void,
  [code, where, message]: Expected,
): DefinitionCase => ({ id, description, apply, expect: e(code, where, `${where}: ${message}`) })

const alsoDo =
  (action: Obj) =>
  (d: Obj): void => {
    list(addRateTable(d), 'do').push(action)
  }

const withRow =
  (row: Obj) =>
  (d: Obj): void => {
    addRateWithRow(d, row)
  }

const NO_ORDER = "'lookup.remark' has no highest value (text)"

const VALUE_CASES: readonly DefinitionCase[] = [
  writeCase(
    [
      'q24_lookup_prefer_in_create',
      'rate_lookup opens a record with the highest of several remarks',
    ],
    alsoDo({ create: 'task', values: { title: 'lookup.remark' } }),
    ['lookup_prefer_no_order', `${DO}[1].values.title`, NO_ORDER],
  ),
  writeCase(
    ['q25_lookup_prefer_in_task', 'rate_lookup opens a task with the highest of several remarks'],
    alsoDo({ task: { record_type: 'task', values: { title: 'lookup.remark' } } }),
    ['lookup_prefer_no_order', `${DO}[1].task.values.title`, NO_ORDER],
  ),
  writeCase(
    ['q26_lookup_prefer_in_list', 'rate_lookup writes the highest of several types, in a list'],
    alsoDo({ set: 'process', to: ['lookup.kind'] }),
    ['lookup_prefer_no_order', `${DO}[1].to`, "'lookup.kind' has no highest value (choice)"],
  ),
  writeCase(
    ['q27_lookup_prefer_in_check', 'rate_lookup compares with the highest of several remarks'],
    (d) => {
      const rule = addRateTable(d)
      Reflect.deleteProperty(rule, 'do')
      rule['check'] = { not: { field: 'cancel_reason', is: 'lookup.remark' } }
      rule['else'] = 'warn'
      rule['message'] = LABEL
    },
    ['lookup_prefer_no_order', `${RULE}.check`, NO_ORDER],
  ),
  writeCase(
    [
      'q28_lookup_item_in_record',
      'rate_lookup opens one record with the rate of no method in particular',
    ],
    alsoDo({ create: 'task', values: { title: 'lookup.{method}.percent' } }),
    [
      'group_item_in_record',
      `${DO}[1].values.title`,
      "'lookup.{method}.percent' has no item here; only 'set' repeats for each",
    ],
  ),
  writeCase(
    [
      'q29_lookup_write_unit',
      'rate_lookup writes a rate, in percent, into a thickness in millimetres',
    ],
    alsoDo({ set: 'thickness_mm', to: 'lookup.visual' }),
    [
      'lookup_value_kind',
      `${DO}[1].to`,
      "'lookup.visual' (number in '%') cannot be written into 'thickness_mm' (number in 'mm')",
    ],
  ),
  writeCase(
    ['q30_lookup_write_type', 'rate_lookup writes a remark into a number'],
    (d) => {
      const rule = addRateTable(d)
      rule['lookup'] = { table: 'rate_rule', match: ['weld_type'] }
      at(d, RATE_FIELDS)['weld_type'] = { label: LABEL, type: 'choice', options: 'weld_types' }
      rule['do'] = [{ set: 'size_inch', to: 'lookup.remark' }]
    },
    [
      'lookup_value_kind',
      `${DO}[0].to`,
      "'lookup.remark' (text) cannot be written into 'size_inch' (number in 'in')",
    ],
  ),
  writeCase(
    [
      'q31_lookup_write_several',
      'rate_lookup writes the list of types into a field that holds one',
    ],
    alsoDo({ set: 'weld_type', to: 'lookup.types' }),
    [
      'lookup_value_many',
      `${DO}[1].to`,
      "'lookup.types' holds several values and cannot be written into 'weld_type', which holds one",
    ],
  ),
]

const ROW = `${DO}[0].row`

const ROW_CASES: readonly DefinitionCase[] = [
  writeCase(
    ['w1_row_without_value', 'rate_lookup writes the number of a row that did not give the rate'],
    (d) => {
      at(addRateWithRow(d, { '{method}.rule': 'rule_no' }), 'do.0')['to'] = 10
    },
    ['row_without_row_value', ROW, "needs a value of the row in 'to' ('lookup.<field>')"],
  ),
  writeCase(
    ['w2_row_item_only_in_value', 'rate_lookup writes the rule of each method into one field'],
    withRow({ cancel_reason: 'rule_no' }),
    [
      'row_item_only_in_one',
      `${ROW}.cancel_reason`,
      "'{method}.requirement_percent' and 'cancel_reason' have to name '{method}' both or neither",
    ],
  ),
  writeCase(
    ['w3_row_item_lists', 'rate_lookup writes the rules of the methods into the sides of a joint'],
    (d) => {
      const sides = at(d, 'record_types.weld.field_groups.sides.fields')
      sides['rule_no'] = { label: LABEL, type: 'text' }
      addRateWithRow(d, { '{method}.rule_no': 'rule_no' })
    },
    [
      'group_item_lists_differ',
      `${ROW}.{method}.rule_no`,
      "'set' repeats over 'ndt_methods', '{method}.rule_no' over 'joint_sides'",
    ],
  ),
  writeCase(
    ['w4_row_kind', 'rate_lookup writes a rate where the number of the rule belongs'],
    withRow({ '{method}.rule': 'visual' }),
    [
      'lookup_value_kind',
      `${ROW}.{method}.rule`,
      "'visual' (number in '%') cannot be written into '{method}.rule' (text)",
    ],
  ),
  writeCase(
    ['w5_row_unknown_row_field', 'rate_lookup writes a field the row does not have'],
    withRow({ '{method}.rule': 'rule_noo' }),
    [
      'path.not_a_field',
      `${ROW}.{method}.rule`,
      "'rule_noo' is not a field of 'rate_rule' (path 'rule_noo')",
    ],
  ),
  writeCase(
    [
      'w6_row_unknown_target',
      'rate_lookup writes the number of the rule into a field the weld does not have',
    ],
    withRow({ '{method}.rulee': 'rule_no' }),
    [
      'path.unknown_group_field',
      `${ROW}.{method}.rulee`,
      "no field-group field 'rulee' for item '{method}' in record type 'weld'",
    ],
  ),
  writeCase(
    [
      'w7_row_derived_target',
      'rate_lookup writes the number of the rule into a field that is counted',
    ],
    withRow({ '{method}.result': 'rule_no' }),
    ['set_derived_field', `${ROW}.{method}.result`, "cannot set derived field '{method}.result'"],
  ),
  writeCase(
    ['w8_row_target_is_set', 'rate_lookup writes the rate twice'],
    withRow({ '{method}.requirement_percent': 'visual' }),
    [
      'row_target_is_set',
      `${ROW}.{method}.requirement_percent`,
      "'{method}.requirement_percent' is written by 'set'",
    ],
  ),
  {
    id: 'w9_row_empty',
    description: 'rate_lookup says it writes more of the row and names nothing',
    apply: withRow({}),
    expect: e('schema.minProperties', 'rules/0/do/0/row', 'do/0/row: {} should be non-empty'),
  },
  {
    id: 'w10_row_cycle',
    description:
      'rate_lookup writes the number of the rule, rate_back follows it and starts rate_lookup again',
    apply: (d) => {
      addRateWithRow(d, { '{method}.rule': 'rule_no' })
      list(d, 'rules').push({
        ...{ id: 'rate_back', module: 'weld_log', label: LABEL, record_type: 'weld' },
        ...{ on: ['update:{method}.rule'], do: [{ set: 'size_inch', to: 2 }] },
      })
    },
    expect: e('rule_cycle', 'rules', 'rules trigger each other in a cycle'),
  },
]

export const WRITE_CASES: readonly DefinitionCase[] = [...VALUE_CASES, ...ROW_CASES]
