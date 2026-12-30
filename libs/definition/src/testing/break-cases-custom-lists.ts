/**
 * Break cases of an option list that was written in the project for one added field (decision 0031, 6b-3;
 * tools/break_custom_lists.py). That no package carries one is a compose case (compose-cases.ts).
 */
import { at, e, list } from './break-case-helpers.ts'
import type { DefinitionCase, Expect, Obj } from './break-case-helpers.ts'

const LIST = 'list_3f9a0c71be24'
const FIELD = 'field_3f9a0c71be24'
const twice = (name: string): Obj => ({ tr: name, en: name })

const ownList = (d: Obj, more: Obj = {}): void => {
  at(d, 'option_lists')[LIST] = {
    ...{ label: twice('Shift'), module: 'weld_log', custom: true },
    items: [
      { id: 'option_1', label: twice('Day') },
      { id: 'option_2', label: twice('Night') },
    ],
    ...more,
  }
  at(d, 'record_types.weld.fields')[FIELD] = {
    ...{ type: 'choice', options: LIST, label: twice('Shift'), custom: true },
  }
}

/** The order of a field that was added to a group (6b-5). */
const SIDES = 'record_types.weld.field_groups.sides.fields'
const ADDED = { type: 'text', label: twice('Certificate'), custom: true }
const notInGroup = (where: string): Expect =>
  e(
    'order_not_in_group',
    where,
    `${where}: 'order' is only for a field added in the project ('custom') inside a field group`,
  )

/** Positive. */
export const okGroupOrder = (d: Obj): void => {
  at(d, SIDES)[FIELD] = { ...ADDED, order: 1 }
}

export const CUSTOM_LIST_CASES: readonly DefinitionCase[] = [
  {
    id: 'o1_custom_list_false',
    description: 'a list says that it was not written in the project',
    apply: (d) => {
      ownList(d, { custom: false })
    },
    expect: e(
      'schema.const',
      `option_lists/${LIST}/custom`,
      `option_lists/${LIST}/custom: True was expected`,
    ),
  },
  {
    id: 'o2_custom_list_option',
    description: 'an option of a list says that it was added',
    apply: (d) => {
      ownList(d)
      Object.assign(list(d, `option_lists.${LIST}.items`)[0] as Obj, { custom: true })
    },
    expect: e(
      'schema.additionalProperties',
      `option_lists/${LIST}/items/0`,
      `option_lists/${LIST}/items/0: Additional properties are not allowed ('custom' was unexpected)`,
    ),
  },
  {
    id: 'o3_custom_list_other_module',
    description: 'a list was written for a weld and belongs to the tasks',
    apply: (d) => {
      ownList(d, { module: 'tasks' })
    },
    expect: e(
      'reference_outside_requires',
      `record_types.weld.fields.${FIELD}`,
      `module 'weld_log' references option list '${LIST}' of module 'tasks', which is not in its requires`,
    ),
  },
  {
    id: 'o4_order_not_in_group',
    description: 'an added field that stands in no group has a place in one',
    apply: (d) => {
      at(d, 'record_types.weld.fields')[FIELD] = { ...ADDED, order: 1 }
    },
    expect: notInGroup(`record_types.weld.fields.${FIELD}`),
  },
  {
    id: 'o5_order_not_custom',
    description:
      'a field of a group that was not added in the project has a place among those that were',
    apply: (d) => {
      at(d, SIDES)[FIELD] = { type: 'text', label: twice('Certificate'), order: 1 }
    },
    expect: notInGroup(`${SIDES}.${FIELD}`),
  },
  {
    id: 'o6_order_zero',
    description: 'the first added field of a group has the number 0',
    apply: (d) => {
      at(d, SIDES)[FIELD] = { ...ADDED, order: 0 }
    },
    expect: e(
      'schema.minimum',
      `${SIDES.replaceAll('.', '/')}/${FIELD}/order`,
      `${SIDES.replaceAll('.', '/')}/${FIELD}/order: 0 is less than the minimum of 1`,
    ),
  },
]

export const okCustomList = (d: Obj): void => {
  ownList(d)
}
