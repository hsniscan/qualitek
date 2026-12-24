/** Break cases of one place of a link named in a view, a metric or a template, and of the names of the places. */
import { at, e, LABEL, list } from './break-case-helpers.ts'
import type { DefinitionCase, Expect, Obj } from './break-case-helpers.ts'

const WELD = 'record_types.weld.fields'
/** A link to many without places. */
const FITTERS = { label: LABEL, type: 'link', to: 'welder', many: true, max: 2 }

const addFitters = (d: Obj, more: Obj = {}): void => {
  at(d, WELD)['fitters'] = { ...FITTERS, ...more }
}

/** Names for the places of weld.welders, by number and in no group. */
const namesOf = (...places: readonly number[]): Obj[] =>
  places.map((i) => ({ label: { tr: `${String(i)}. sira`, en: `Place ${String(i)}` } }))

const ROOT = { group: { tr: 'Kok', en: 'Root' } }
const CAP = { group: { tr: 'Kapak', en: 'Cap' } }

const nameWelders = (d: Obj, names: readonly Obj[]): void => {
  at(d, `${WELD}.welders`)['slot_labels'] = names
}

/** The error of a place named in a field without places, at `where`. */
const noPlace = (where: string, field: string, index = 0): Expect =>
  e(
    'path.index_without_slots',
    where,
    `${where}: index [${String(index)}] used on '${field}', which has no places of its own (slots)`,
  )

/** One column added to a list of a view, of a field that has no places. */
const inList = (
  id: string,
  description: string,
  path: string,
  where: string,
  value = 'fitters[0]',
): DefinitionCase => ({
  id,
  description,
  apply: (d) => {
    addFitters(d)
    list(d, path).push(value)
  },
  expect: noPlace(where, 'fitters', value.includes('[1]') ? 1 : 0),
})

const WITHOUT_PLACES: readonly DefinitionCase[] = [
  inList(
    'l1_place_in_column',
    'weld_log_grid has a column for the first of weld.fitters, which has no places',
    'views.weld_log_grid.columns',
    'views.weld_log_grid.columns',
  ),
  inList(
    'l2_place_in_sort',
    'weld_log_grid is sorted by the second of weld.fitters, which has no places',
    'views.weld_log_grid.sort',
    'views.weld_log_grid.sort',
    '-fitters[1].name',
  ),
  inList(
    'l3_place_in_group_by',
    'metric welded_joints is broken down by the first of weld.fitters, which has no places',
    'metrics.welded_joints.group_by',
    'metrics.welded_joints.group_by',
  ),
  inList(
    'l4_place_in_form',
    'weld_form asks for the first of weld.fitters, which has no places',
    'views.weld_form.sections.0.fields',
    'views.weld_form.sections[0]',
  ),
  inList(
    'l5_place_in_queue',
    'weld_queue makes the first of weld.fitters editable, which has no places',
    'views.weld_queue.editable',
    'views.weld_queue.editable',
  ),
  {
    id: 'l6_place_in_template',
    description:
      'official_weld_log prints the first qualified WPS of the first welder; only the welders have places',
    apply: (d) => {
      const columns = list(d, 'templates.official_weld_log.tables.0.columns')
      columns.push('welders[0].qualified_wps[0].wps_no')
    },
    expect: noPlace('templates.official_weld_log.tables[0].columns', 'qualified_wps'),
  },
  inList(
    'l7_place_in_detail',
    'weld_detail shows the first of weld.fitters in its header',
    'views.weld_detail.header',
    'views.weld_detail.header',
  ),
  {
    id: 'l8_place_in_matrix',
    description: 'a matrix has a row for each first fitter, which has no places',
    apply: (d) => {
      addFitters(d)
      at(d, 'views')['fitter_matrix'] = {
        type: 'matrix',
        module: 'weld_log',
        label: LABEL,
        record_type: 'weld',
        rows: 'fitters[0]',
        columns: 'welders[0]',
        cell: 'count',
      }
    },
    expect: noPlace('views.fitter_matrix.rows', 'fitters'),
  },
]

const GRID_COLUMNS = 'views.weld_log_grid.columns'

const WRONG_PLACES: readonly DefinitionCase[] = [
  {
    id: 'l9_place_past_the_last',
    description: 'weld_log_grid has a column for a fifth welder; the places are 0 to 3',
    apply: (d) => list(d, GRID_COLUMNS).push('welders[4].name'),
    expect: e(
      'path.index_exceeds_max',
      GRID_COLUMNS,
      `${GRID_COLUMNS}: index [4] exceeds max 4 of 'welders'`,
    ),
  },
  {
    id: 'l10_place_of_single_link',
    description: 'weld_log_grid names a place of weld.wps, a link to one record',
    apply: (d) => list(d, GRID_COLUMNS).push('wps[0]'),
    expect: e(
      'path.index_on_single_value',
      GRID_COLUMNS,
      `${GRID_COLUMNS}: index [0] used on 'wps' which is not a many-link`,
    ),
  },
  {
    id: 'l11_place_of_group_item',
    description: 'ndt_log_grid names a place of rt, an item of a field group',
    apply: (d) => list(d, 'views.ndt_log_grid.columns').push('rt[0].result'),
    expect: e(
      'path.index_on_single_value',
      'views.ndt_log_grid.columns',
      "views.ndt_log_grid.columns: index [0] used on 'rt' which is not a many-link",
    ),
  },
  {
    id: 'l12_place_frozen',
    description: 'weld_submit_grid freezes the first welder but shows only the whole field',
    apply: (d) => {
      list(d, 'views.weld_submit_grid.frozen').push('welders[0]')
    },
    expect: e(
      'frozen_not_a_column',
      'views.weld_submit_grid.frozen',
      "views.weld_submit_grid.frozen: frozen column 'welders[0]' is not in the view's columns",
    ),
  },
  {
    id: 'l13_place_leading_zero',
    description:
      'weld_queue writes a place with two digits, so the same place would have two names',
    apply: (d) => list(d, 'views.weld_queue.columns').push('welders[00]'),
    expect: e(
      'schema.pattern',
      'views/weld_queue/columns/9',
      "views/weld_queue/columns/9: 'welders[00]' does not match",
    ),
  },
  {
    id: 'l14_place_beside_whole',
    description:
      'weld_form asks for all welders in one section and for the second welder in another',
    apply: (d) => list(d, 'views.weld_form.sections.2.fields').push('welders[1]'),
    expect: e(
      'place_beside_whole',
      'views.weld_form.sections',
      "views.weld_form.sections: 'welders' is listed both as a whole and by place ('welders[1]')",
    ),
  },
  {
    id: 'l15_place_twice',
    description: 'weld_queue makes the first welder editable twice',
    apply: (d) => {
      at(d, 'views.weld_queue')['editable'] = ['wps', 'welders[0]', 'welders[0]']
    },
    expect: e(
      'place_twice',
      'views.weld_queue.editable',
      "views.weld_queue.editable: place 'welders[0]' is listed twice",
    ),
  },
  {
    id: 'l16_place_beside_whole_grid',
    description:
      'weld_submit_grid, edited in its cells, has a column for all welders and one for the first',
    apply: (d) => list(d, 'views.weld_submit_grid.columns').push('welders[0]'),
    expect: e(
      'place_beside_whole',
      'views.weld_submit_grid.columns',
      "views.weld_submit_grid.columns: 'welders' is listed both as a whole and by place ('welders[0]')",
    ),
  },
]

const NAMES_OF_PLACES: readonly DefinitionCase[] = [
  {
    id: 'l17_slot_labels_without_slots',
    description: 'weld.fitters has no places but names them',
    apply: (d) => {
      addFitters(d, { slot_labels: namesOf(1, 2) })
    },
    expect: e(
      'slot_labels_without_slots',
      `${WELD}.fitters`,
      `${WELD}.fitters: 'slot_labels' needs slots: true`,
    ),
  },
  {
    id: 'l18_slot_labels_count',
    description: 'weld.welders has four places and three names for them',
    apply: (d) => {
      nameWelders(d, namesOf(1, 2, 3))
    },
    expect: e(
      'slot_labels_count',
      `${WELD}.welders`,
      `${WELD}.welders: 'slot_labels' has 3 names for 4 places`,
    ),
  },
  {
    id: 'l19_slot_labels_language',
    description: 'the second place of weld.welders has no English name',
    apply: (d) => {
      nameWelders(d, [...namesOf(1), { label: { tr: 'x' } }, ...namesOf(3, 4)])
    },
    expect: e(
      'label_missing_language',
      `$.${WELD}.welders.slot_labels[1].label`,
      `$.${WELD}.welders.slot_labels[1].label: missing label language(s) ['en']`,
    ),
  },
  {
    id: 'l21_slot_group_language',
    description: 'the group of the first place of weld.welders has no Turkish name',
    apply: (d) => {
      const [first = {}, ...rest] = namesOf(1, 2, 3, 4)
      nameWelders(d, [{ ...first, group: { en: 'Root' } }, ...rest])
    },
    expect: e(
      'label_missing_language',
      `$.${WELD}.welders.slot_labels[0].group`,
      `$.${WELD}.welders.slot_labels[0].group: missing label language(s) ['tr']`,
    ),
  },
  {
    id: 'l22_slot_group_split',
    description:
      'group Root has the first and the third place of weld.welders, with another place between them',
    apply: (d) => {
      const names = namesOf(1, 2, 3, 4)
      nameWelders(
        d,
        names.map((name, i) => (i === 0 || i === 2 ? { ...ROOT, ...name } : name)),
      )
    },
    expect: e(
      'slot_group_split',
      `${WELD}.welders.slot_labels`,
      `${WELD}.welders.slot_labels: the places of group 'Kok' are not side by side`,
    ),
  },
  {
    id: 'l23_slot_labels_same_name',
    description:
      'the second and the last place of weld.welders have the same name in the same group',
    apply: (d) => {
      nameWelders(
        d,
        namesOf(1, 2, 3, 2).map((name) => ({ ...ROOT, ...name })),
      )
    },
    expect: e(
      'slot_labels_same_name',
      `${WELD}.welders.slot_labels`,
      `${WELD}.welders.slot_labels: two places are called 'Kok, 2. sira'`,
    ),
  },
  {
    id: 'l20_place_in_role_list',
    description: 'read_only hides one place; a role hides the field with all its places',
    apply: (d) => {
      const role = at(d, 'roles.read_only')
      role['hidden_fields'] = {
        ...(role['hidden_fields'] as Obj | undefined),
        weld: ['welders[0]'],
      }
    },
    expect: e(
      'schema.pattern',
      'roles/read_only/hidden_fields/weld/0',
      "roles/read_only/hidden_fields/weld/0: 'welders[0]' does not match",
    ),
  },
]

const IMPORT = 'imports.subcon_weld_update.columns'
const LABELS = `${WELD}.welders.slot_labels`

/** Found by the audit of 5-0b: where the two validators said different things, or nothing. */
const AUDITED: readonly DefinitionCase[] = [
  {
    id: 'l24_place_of_reverse_hop',
    description:
      'iso_grid names a place among the welds that point at the isometric; they are in no order',
    apply: (d) => list(d, 'views.iso_grid.columns').push('weld[0].iso.weld_no'),
    expect: e(
      'path.index_on_single_value',
      'views.iso_grid.columns',
      "views.iso_grid.columns: index [0] used on 'weld' which is not a many-link",
    ),
  },
  {
    id: 'l25_place_of_children',
    description: 'task_grid names a place among the children of a task; they are in no order',
    apply: (d) => {
      at(d, 'record_types.task')['parent'] = 'task'
      list(d, 'views.task_grid.columns').push('children[0].title')
    },
    expect: e(
      'path.index_on_single_value',
      'views.task_grid.columns',
      "views.task_grid.columns: index [0] used on 'children' which is not a many-link",
    ),
  },
  {
    id: 'l26_slot_labels_same_name_in_english',
    description: 'the first and the last place of weld.welders have the same name, only in English',
    apply: (d) => {
      nameWelders(d, [...namesOf(1, 2, 3), { label: { tr: '4. sira', en: 'Place 1' } }])
    },
    expect: e('slot_labels_same_name', LABELS, `${LABELS}: two places are called 'Place 1'`),
  },
  {
    id: 'l27_slot_group_split_in_english',
    description:
      'two groups of weld.welders have the same name in English, with another group between them',
    apply: (d) => {
      nameWelders(
        d,
        namesOf(1, 2, 3, 4).map((name, i) => ({
          group: { tr: 'ABCD'.charAt(i), en: ['Root', 'Fill', 'Root', 'Cap'][i] },
          ...name,
        })),
      )
    },
    expect: e(
      'slot_group_split',
      LABELS,
      `${LABELS}: the places of group 'Root' are not side by side`,
    ),
  },
  {
    id: 'l28_slot_groups_differ',
    description:
      'four places are in two groups in Turkish and, by the same word, in one in English',
    apply: (d) => {
      const names = namesOf(1, 2, 3, 4)
      nameWelders(
        d,
        names.map((name, i) => ({ group: { tr: i < 2 ? 'Kok' : 'Kapak', en: 'Root' }, ...name })),
      )
    },
    expect: e(
      'slot_groups_differ',
      LABELS,
      `${LABELS}: places 2 and 3 are in one group in 'en' and in two in 'tr'`,
    ),
  },
  {
    id: 'l29_import_place_twice',
    description: 'subcon_weld_update writes the first welder from two columns',
    apply: (d) => {
      at(d, IMPORT)['WELDER 4'] = 'welders[0]'
    },
    expect: e('place_twice', IMPORT, `${IMPORT}: place 'welders[0]' is listed twice`),
  },
  {
    id: 'l30_import_place_beside_whole',
    description:
      'subcon_weld_update writes all welders from one column and each of them from another',
    apply: (d) => {
      at(d, IMPORT)['WELDERS'] = 'welders'
    },
    expect: e(
      'place_beside_whole',
      IMPORT,
      `${IMPORT}: 'welders' is listed both as a whole and by place ('welders[0]')`,
    ),
  },
  {
    id: 'l31_import_leading_zero',
    description:
      'subcon_weld_update writes a place with two digits, so the same place would have two names',
    apply: (d) => {
      at(d, IMPORT)['WELDER 1'] = 'welders[00]'
    },
    expect: e(
      'schema.pattern',
      'imports/subcon_weld_update/columns/WELDER 1',
      "imports/subcon_weld_update/columns/WELDER 1: 'welders[00]' does not match",
    ),
  },
]

export const PLACE_CASES: readonly DefinitionCase[] = [
  ...AUDITED,
  ...WITHOUT_PLACES,
  ...WRONG_PLACES,
  ...NAMES_OF_PLACES,
]

/** A place in every list that takes one, of a field that names its places and of one that does not. */
export const okPlaces = (d: Obj): void => {
  addFitters(d, { slots: true })
  nameWelders(
    d,
    [ROOT, CAP].flatMap((group) => namesOf(1, 2).map((name) => ({ ...group, ...name }))),
  )
  list(d, 'metrics.welded_joints.group_by').push(
    'welders[0]',
    'fitters[1].company',
    'month:welders[0].created_at',
  )
  list(d, 'views.productivity_dashboard.parts').push({
    kind: 'table',
    metric: 'welded_joints',
    group_by: ['welders[0]'],
  })
  Object.assign(at(d, 'views.ndt_log_grid'), {
    columns: [
      'iso',
      'weld_no',
      'fitters[0]',
      'fitters[0].name',
      'fitters[1]',
      'welders[3].welder_no',
    ],
    frozen: ['weld_no', 'fitters[0]'],
    sort: ['-fitters[0]', 'welders[3].welder_no', 'iso'],
  })
  Object.assign(at(d, 'views.weld_log_grid'), {
    // past the link a place is only read
    columns: ['iso', 'welders', 'welders[0].welder_no'],
    frozen: ['iso'],
  })
  // it names columns that are gone
  delete at(d, 'views.weld_log_grid')['new_row']
  list(d, 'views.weld_form.sections.1.fields').push('fitters[0]', 'fitters[1]')
  list(d, 'views.weld_detail.header').push('welders[0]')
  list(d, 'views.weld_detail.sections.0.fields').push('welders[0].name')
  Object.assign(at(d, 'views.weld_queue'), {
    columns: ['iso', 'welders[0]'],
    editable: ['welders[0]', 'welders[1]'],
  })
  at(d, 'views')['place_matrix'] = {
    type: 'matrix',
    module: 'weld_log',
    label: LABEL,
    record_type: 'weld',
    rows: 'welders[0]',
    columns: 'weld_type',
    cell: 'count',
  }
  list(d, 'templates.official_weld_log.tables.0.columns').push('welders[0].welder_no', 'welders[3]')
}
