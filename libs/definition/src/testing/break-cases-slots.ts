/** Break cases of the ordered places of a link field, `slots` (decision 0019 §2; tools/break_tests.py). */
import { at, e, LABEL, list, savedFilter } from './break-case-helpers.ts'
import type { DefinitionCase, Obj } from './break-case-helpers.ts'

const WELD = 'record_types.weld.fields'
const SLOTS = { label: LABEL, type: 'link', to: 'welder', many: true, max: 4, slots: true }
const NEEDS = "'slots' needs many: true and max"
const NESTED =
  "'slots' is only for a link field of the record type itself, not inside a field group, a table or a link's 'through'"

const without = (o: Obj, key: string): Obj =>
  Object.fromEntries(Object.entries(o).filter(([k]) => k !== key))

export const SLOT_CASES: readonly DefinitionCase[] = [
  {
    id: 'k1_slots_single_link',
    description: 'weld.wps, a link to one record, is given slots',
    apply: (d) => {
      at(d, `${WELD}.wps`)['slots'] = true
    },
    expect: e('link_slots_without_many_or_max', `${WELD}.wps`, `${WELD}.wps: ${NEEDS}`),
  },
  {
    id: 'k2_slots_without_max',
    description:
      'weld.welders keeps its slots but loses max, so nobody knows how many places there are',
    apply: (d) => {
      at(d, WELD)['welders'] = without(at(d, `${WELD}.welders`), 'max')
    },
    expect: e('link_slots_without_many_or_max', `${WELD}.welders`, `${WELD}.welders: ${NEEDS}`),
  },
  {
    id: 'k3_slots_without_many',
    description: 'weld.welders keeps its slots and max but loses many',
    apply: (d) => {
      at(d, WELD)['welders'] = without(at(d, `${WELD}.welders`), 'many')
    },
    expect: e('link_slots_without_many_or_max', `${WELD}.welders`, `${WELD}.welders: ${NEEDS}`),
  },
  {
    id: 'k4_slots_in_group',
    description:
      'a link with slots inside the field group weld.sides, where no path can name a place',
    apply: (d) => {
      at(d, 'record_types.weld.field_groups.sides.fields')['fitters'] = { ...SLOTS }
    },
    expect: e(
      'link_slots_nested',
      'record_types.weld.field_groups.sides.fields.fitters',
      `record_types.weld.field_groups.sides.fields.fitters: ${NESTED}`,
    ),
  },
  {
    id: 'k5_slots_in_table',
    description: 'a table column of weld that is a link with slots',
    apply: (d) => {
      at(d, WELD)['passes'] = {
        label: LABEL,
        type: 'table',
        rows: 'free',
        columns: { by: { ...SLOTS } },
      }
    },
    expect: e(
      'link_slots_nested',
      `${WELD}.passes.columns.by`,
      `${WELD}.passes.columns.by: ${NESTED}`,
    ),
  },
  {
    id: 'k6_slots_in_through',
    description: 'an extra field of ndt_report.welds that is a link with slots',
    apply: (d) => {
      at(d, 'record_types.ndt_report.fields.welds.through')['readers'] = { ...SLOTS }
    },
    expect: e(
      'link_slots_nested',
      'record_types.ndt_report.fields.welds.through.readers',
      `record_types.ndt_report.fields.welds.through.readers: ${NESTED}`,
    ),
  },
  {
    id: 'k7_slots_false',
    description: 'weld.welders says slots: false; a field without places does not name them',
    apply: (d) => {
      at(d, `${WELD}.welders`)['slots'] = false
    },
    expect: e(
      'schema.const',
      'record_types/weld/fields/welders/slots',
      'record_types/weld/fields/welders/slots: True was expected',
    ),
  },
  {
    id: 'k8_slots_on_choice',
    description: 'weld.process, a choice of many, is given slots',
    apply: (d) => {
      at(d, `${WELD}.process`)['slots'] = true
    },
    expect: e(
      'schema.unevaluatedProperties',
      'record_types/weld/fields/process',
      "('slots' was unexpected)",
    ),
  },
  {
    id: 'k9_slots_past_the_last',
    description: 'subcon_weld_update writes a fifth welder; the places are 0 to 3',
    apply: (d) => {
      at(d, 'imports.subcon_weld_update.columns')['WELDER 5'] = 'welders[4]'
    },
    expect: e(
      'path.index_exceeds_max',
      "imports.subcon_weld_update.columns['WELDER 5']",
      "imports.subcon_weld_update.columns['WELDER 5']: index [4] exceeds max 4 of 'welders'",
    ),
  },
]

/** Places with extra fields on the link; a place read in a filter, a condition and past a link. */
export const okSlots = (d: Obj): void => {
  at(d, WELD)['fitters'] = { ...SLOTS, max: 2, through: { note: { type: 'text', label: LABEL } } }
  list(d, 'views.weld_log_grid.columns').push('fitters')
  list(d, 'views.weld_log_grid.filters').push('welders[0]', 'fitters[1]')
  savedFilter(d, {
    all: [
      { field: 'welders[0]', is: null },
      { field: 'welders[3].status', is: 'active' },
    ],
  })
}
