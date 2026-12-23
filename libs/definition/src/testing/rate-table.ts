/**
 * A made-up rule table 'rate_rule' whose rows say how often a weld is tested, the rule that looks it up and the form
 * that says a row in one sentence (decision 0023 §3, §4; `rate_table` in tools/break_rule_table.py).
 */
import { at, LABEL, list } from './break-case-helpers.ts'
import type { Obj } from './break-case-helpers.ts'

export const RATE_FIELDS = 'record_types.rate_rule.fields'
export const READING = 'views.rate_rule_form.reads_as'

const number = (unit: string): Obj => ({ label: LABEL, type: 'number', unit })
const choice = (more: Obj = {}): Obj => ({
  label: LABEL,
  type: 'choice',
  options: 'weld_types',
  ...more,
})
const both = (tr: string, en: string): Obj => ({ tr, en })

/** The rate with the number of its rule beside it; the group of the rates has a field for that number. */
export function addRateWithRow(d: Obj, row: Obj): Obj {
  const rule = addRateTable(d)
  at(d, 'record_types.weld.field_groups.ndt.fields')['rule'] = { label: LABEL, type: 'text' }
  at(rule, 'do.0')['row'] = row
  return rule
}

/** Adds all three to a copy; returns the rule, which is in a list and has no path of its own. */
export function addRateTable(d: Obj): Obj {
  at(d, 'record_types')['rate_rule'] = {
    ...{ label: LABEL, module: 'weld_log', key: ['rule_no'] },
    fields: {
      rule_no: { label: LABEL, type: 'sequence', pattern: 'R-{000}' },
      types: choice({ many: true, empty_label: both('Hepsi', 'All') }),
      ...{ size_min: number('in'), size_max: number('in') },
      ...{ kind: choice(), wall_min: number('mm'), visual: number('%') },
      remark: { label: LABEL, type: 'text' },
      by: { label: LABEL, type: 'link', to: 'welder' },
    },
    field_groups: {
      rates: { label: LABEL, repeat_over: 'ndt_methods', fields: { percent: number('%') } },
    },
  }
  const rule: Obj = {
    ...{ id: 'rate_lookup', module: 'weld_log', label: LABEL, record_type: 'weld' },
    on: ['create', 'update:weld_type', 'update:size_inch'],
    lookup: {
      ...{ table: 'rate_rule', prefer: 'highest' },
      match: [
        { field: 'weld_type', in: 'types' },
        { field: 'size_inch', from: 'size_min', to: 'size_max' },
      ],
    },
    do: [{ set: '{method}.requirement_percent', to: 'lookup.{method}.percent' }],
  }
  // first: its place does not depend on how many rules the packages have
  list(d, 'rules').unshift(rule)
  at(d, 'views')['rate_rule_form'] = {
    ...{ type: 'form', module: 'weld_log', label: LABEL, record_type: 'rate_rule' },
    sections: [{ fields: ['types', 'size_min', 'size_max', 'group:rates'] }],
    reads_as: {
      parts: [
        {
          texts: [both('{types} kaynaklarinda', '{types} welds')],
          empty: both('Hepsinde', 'All'),
        },
        {
          texts: [
            both('{size_min} ile {size_max} arasinda', '{size_min} to {size_max}'),
            both('{size_min} ve ustunde', '{size_min} and over'),
            both('{size_max} ve altinda', '{size_max} and under'),
          ],
        },
      ],
      values: [
        { texts: [both('VT %{visual}', 'VT {visual}%')] },
        { group: 'rates', texts: [both('{item} %{percent}', '{item} {percent}%')] },
      ],
    },
  }
  return rule
}
