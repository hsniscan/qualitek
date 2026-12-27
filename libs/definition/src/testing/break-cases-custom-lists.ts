/**
 * Break cases of an option list that was written in the project for one added field (decision 0031, 6b-3;
 * tools/break_custom_lists.py). That no package carries one is a compose case (compose-cases.ts).
 */
import { at, e, list } from './break-case-helpers.ts'
import type { DefinitionCase, Obj } from './break-case-helpers.ts'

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
]

export const okCustomList = (d: Obj): void => {
  ownList(d)
}
