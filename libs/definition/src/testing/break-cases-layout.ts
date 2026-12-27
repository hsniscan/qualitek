/**
 * Break cases of `layout` of a grid view: how a table is arranged for everybody (decision 0031, 6b-6;
 * tools/break_layout.py). The schema alone checks it: whether the table has such a column is not asked.
 */
import { at, e } from './break-case-helpers.ts'
import type { DefinitionCase, Obj } from './break-case-helpers.ts'

const ID = '3f9a0c71be24'
const LAYOUT = 'views/weld_log_grid/layout'

const arrange = (d: Obj, more: Obj = {}, view = 'weld_log_grid'): void => {
  at(d, `views.${view}`)['layout'] = { id: ID, order: [], hidden: [], ...more }
}
const layoutCase = (
  [id, description]: readonly [string, string],
  more: Obj,
  [code, where, message]: readonly [string, string, string],
): DefinitionCase => ({
  ...{ id, description },
  apply: (d) => {
    arrange(d, more)
  },
  expect: e(`schema.${code}`, `${LAYOUT}${where}`, `${LAYOUT}${where}: ${message}`),
})
const fields = (count: number): string[] =>
  Array.from({ length: count }, (_one, i) => `field_${String(i)}`)

export const LAYOUT_CASES: readonly DefinitionCase[] = [
  {
    id: 'j1_layout_of_form',
    description: 'a form is arranged like a table',
    apply: (d) => {
      arrange(d, {}, 'weld_form')
    },
    expect: e(
      'schema.unevaluatedProperties',
      'views/weld_form',
      "views/weld_form: Unevaluated properties are not allowed ('layout' was unexpected)",
    ),
  },
  {
    id: 'j2_layout_without_hidden',
    description: 'the layout of weld_log_grid does not say what starts hidden',
    apply: (d) => {
      at(d, 'views.weld_log_grid')['layout'] = { id: ID, order: [] }
    },
    expect: e('schema.required', LAYOUT, `${LAYOUT}: 'hidden' is a required property`),
  },
  layoutCase(
    ['j3_layout_unknown_key', 'the layout says more than the order and what starts hidden'],
    { dense: true },
    [
      ...(['additionalProperties', ''] as const),
      "Additional properties are not allowed ('dense' was unexpected)",
    ],
  ),
  layoutCase(
    ['j4_layout_id', 'the id of the layout is not written in small hexadecimal digits'],
    { id: '3F9A0C71BE24' },
    ['pattern', '/id', "'3F9A0C71BE24' does not match"],
  ),
  layoutCase(['j5_layout_id_length', 'the id of the layout has 13 digits'], { id: `${ID}0` }, [
    'pattern',
    '/id',
    `'${ID}0' does not match`,
  ]),
  layoutCase(
    ['j6_layout_order_twice', 'a column stands twice in the order'],
    { order: ['company', 'area', 'company'] },
    ['uniqueItems', '/order', "['company', 'area', 'company'] has non-unique elements"],
  ),
  layoutCase(
    ['j7_layout_hidden_twice', 'a column starts hidden twice'],
    { hidden: ['area', 'area'] },
    ['uniqueItems', '/hidden', "['area', 'area'] has non-unique elements"],
  ),
  layoutCase(['j8_layout_too_long', 'the order has 401 columns'], { order: fields(401) }, [
    ...(['maxItems', '/order', "['field_0', "] as const),
  ]),
  layoutCase(
    ['j9_layout_group', 'the order names a group, not the columns it stands for'],
    { order: ['company', 'group:ndt'] },
    ['pattern', '/order/1', "'group:ndt' does not match"],
  ),
  layoutCase(
    ['j10_layout_leading_zero', 'a place is written with two digits: it would have two names'],
    { hidden: ['welders[00]'] },
    ['pattern', '/hidden/0', "'welders[00]' does not match"],
  ),
]

/** Names the table has no column for say nothing; and as many names as there can be. */
export const okLayout = (d: Obj): void => {
  const places = ['ndt.rt.result', 'welders[0]', 'welders[3].welder_no']
  const order = ['weld_no', 'company', ...places, 'gone', 'side_9.gone']
  arrange(d, { order, hidden: ['gone', 'weld_no'] })
  arrange(d, {}, 'ncr_grid')
  arrange(d, { order: fields(400), hidden: fields(400) }, 'ndt_log_grid')
}
