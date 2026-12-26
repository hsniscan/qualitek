/**
 * Break cases of `describe` and `new_row` (validator/cell-entry.ts; decision 0024 §3, §5; tools/break_cell_entry.py),
 * and of `happened` of a date, which the schema alone refuses.
 */
import { at, e, LABEL } from './break-case-helpers.ts'
import type { DefinitionCase, Expect, Obj } from './break-case-helpers.ts'

const WELDER = 'record_types.welder.describe'
const ROW = 'views.weld_log_grid.new_row'
const WPS_ROW = 'views.wps_grid.new_row'
const KINDS = 'text, number, range, date, datetime, boolean, choice, party, sequence'
const NOT_ADDED =
  "no row is added to this table: only to one with edit 'inline' and no filter of its own"
const SHARES = "'owner' decides who else sees the record and is not carried to the next one"

const describes =
  (fields: readonly string[], type = 'welder') =>
  (d: Obj): void => {
    at(d, `record_types.${type}`)['describe'] = fields
  }
const newRow =
  (row: Obj, view = 'weld_log_grid') =>
  (d: Obj): void => {
    at(d, `views.${view}`)['new_row'] = row
  }
const entryCase = (
  [id, description]: readonly [string, string],
  apply: (d: Obj) => void,
  [code, where, message]: readonly [string, string, string],
): DefinitionCase => ({ id, description, apply, expect: e(code, where, `${where}: ${message}`) })

const DESCRIBE_CASES: readonly DefinitionCase[] = [
  entryCase(
    ['z1_describe_unknown_field', 'welder describes itself by a field it does not have'],
    describes(['name', 'nickname']),
    ['describe_unknown_field', WELDER, "'nickname' is not a field of 'welder'"],
  ),
  entryCase(
    ['z2_describe_link', 'welder describes itself by a link'],
    describes(['qualified_wps']),
    [
      ...(['describe_field_kind', WELDER] as const),
      `'qualified_wps' cannot be shown beside the key (link); only ${KINDS} fields can`,
    ],
  ),
  entryCase(['z3_describe_key', 'welder describes itself by its key'], describes(['welder_no']), [
    ...(['describe_in_key', WELDER] as const),
    "'welder_no' is in the key, which is shown anyway",
  ]),
  entryCase(
    ['z4_describe_without_key', 'a type without a key says how it is told apart in a list'],
    (d) => {
      delete at(d, 'record_types.weather_day')['key']
      describes(['rain_mm'], 'weather_day')(d)
    },
    [
      ...(['describe_without_key', 'record_types.weather_day.describe'] as const),
      'records without a key are never chosen from a list',
    ],
  ),
  {
    id: 'z5_describe_too_many',
    description: 'welder describes itself by four fields',
    apply: describes(['company_no', 'name', 'company', 'status']),
    expect: e('schema.maxItems', 'record_types/welder/describe', 'record_types/welder/describe:'),
  },
  {
    id: 'z6_describe_past_link',
    description: 'welder describes itself by a path',
    apply: describes(['company.name']),
    expect: e(
      'schema.pattern',
      'record_types/welder/describe/0',
      "record_types/welder/describe/0: 'company.name' does not match",
    ),
  },
]

const NEW_ROW_CASES: readonly DefinitionCase[] = [
  entryCase(
    ['z7_new_row_unknown_field', 'a new weld carries a field that does not exist'],
    newRow({ carry: ['company', 'colour'] }),
    [
      ...(['path.not_a_field', `${ROW}.carry[1]`] as const),
      "'colour' is not a field of 'weld' (path 'colour')",
    ],
  ),
  entryCase(
    ['z8_new_row_linked_field', 'a new weld carries a field of its isometric'],
    newRow({ carry: ['iso.revision'] }),
    [
      ...(['new_row_linked_field', `${ROW}.carry[0]`] as const),
      "'iso.revision' is not a field of the record itself",
    ],
  ),
  entryCase(
    ['z9_new_row_not_a_column', 'a new weld carries a field the table does not show'],
    newRow({ carry: ['position'] }),
    ['new_row_not_a_column', `${ROW}.carry[0]`, "'position' is not in the view's columns"],
  ),
  entryCase(
    ['z10_new_row_not_typed', 'a new weld carries a result of its reports'],
    newRow({ carry: [{ field: 'iso', with: ['rt.result'] }] }),
    [
      ...(['new_row_not_typed', `${ROW}.carry[0].with`] as const),
      "'rt.result' is not typed into a cell (rollup)",
    ],
  ),
  entryCase(
    ['z11_new_row_engine_field', 'a new weld carries how the inspection of the one before stands'],
    newRow({ carry: ['inspection_state'] }),
    [
      ...(['new_row_not_typed', `${ROW}.carry[0]`] as const),
      "'inspection_state' is not typed into a cell (_state)",
    ],
  ),
  entryCase(
    ['z12_new_row_shares', 'a new WPS carries the owner, who decides who else sees it'],
    newRow({ carry: ['owner'] }, 'wps_grid'),
    ['new_row_shares', `${WPS_ROW}.carry[0]`, SHARES],
  ),
  entryCase(
    ['z13_new_row_shares_with', 'a new WPS carries the owner beside a link'],
    newRow({ carry: [{ field: 'pqrs', with: ['owner'] }] }, 'wps_grid'),
    ['new_row_shares', `${WPS_ROW}.carry[0].with`, SHARES],
  ),
  entryCase(
    ['z14_new_row_with_no_link', 'the area of a new weld is emptied with a field that is no link'],
    newRow({ carry: [{ field: 'company', with: ['area'] }] }),
    [
      ...(['new_row_with_no_link', `${ROW}.carry[0]`] as const),
      "'company' is not a link, so nothing is emptied with it",
    ],
  ),
  entryCase(
    ['z15_new_row_twice', 'a new weld carries its area by itself and with the isometric'],
    newRow({ carry: ['area', { field: 'iso', with: ['area'] }] }),
    ['new_row_twice', `${ROW}.carry[1].with`, "'area' is named twice"],
  ),
  entryCase(
    [
      'z16_new_row_next_is_carried',
      'the number of a new weld is that of the one before and one more',
    ],
    newRow({ carry: ['weld_no'], next: 'weld_no' }),
    ['new_row_twice', `${ROW}.next`, "'weld_no' is named twice"],
  ),
  entryCase(
    ['z17_new_row_next_not_text', 'a new weld counts its diameter on'],
    newRow({ next: 'size_inch' }),
    ['new_row_next_not_text', `${ROW}.next`, "'size_inch' is not a text field"],
  ),
  entryCase(
    ['z18_new_row_has_filter', 'a table with a filter of its own says what a new row begins with'],
    newRow({ carry: ['company'] }, 'fitup_submit_grid'),
    ['new_row_not_added', 'views.fitup_submit_grid.new_row', NOT_ADDED],
  ),
  entryCase(
    ['z19_new_row_not_inline', 'a table that is only read says what a new row begins with'],
    newRow({ carry: ['company'] }, 'ndt_log_grid'),
    ['new_row_not_added', 'views.ndt_log_grid.new_row', NOT_ADDED],
  ),
  {
    id: 'z20_new_row_empty',
    description: 'new_row says nothing',
    apply: newRow({}),
    expect: e(
      'schema.minProperties',
      'views/weld_log_grid/new_row',
      'views/weld_log_grid/new_row:',
    ),
  },
  entryCase(
    ['z21_new_row_group_placeholder', 'a new weld carries a field of every item of a group'],
    newRow({ carry: ['{method}.group_rate'] }),
    [
      ...(['new_row_not_a_column', `${ROW}.carry[0]`] as const),
      "'{method}.group_rate' is not in the view's columns",
    ],
  ),
]

const GIVEN = `${ROW}.carry[0].with`
const given = (entry: Obj, field = 'iso'): ((d: Obj) => void) =>
  newRow({ carry: [{ field, with: [entry] }] })
const ofIsometric =
  (field: string, more: Obj, entry: Obj) =>
  (d: Obj): void => {
    Object.assign(at(d, `record_types.isometric.fields.${field}`), more)
    given(entry)(d)
  }
const refusedShape = (id: string, description: string, entry: Obj): DefinitionCase => ({
  ...{ id, description, apply: given(entry) },
  expect: e(
    'schema.oneOf',
    'views/weld_log_grid/new_row/carry/0/with/0',
    'views/weld_log_grid/new_row/carry/0/with/0:',
  ),
})
const FROM_CASES: readonly DefinitionCase[] = [
  entryCase(
    [
      'z25_new_row_from_unknown',
      'the area of a new weld comes from a field its isometric does not have',
    ],
    given({ field: 'area', from: 'colour' }),
    ['new_row_from_unknown', GIVEN, "'colour' is not a field of 'isometric'"],
  ),
  entryCase(
    [
      'z26_new_row_from_other_list',
      'the area of a new weld comes from the piping class of its isometric, another list',
    ],
    given({ field: 'area', from: 'piping_class' }),
    [
      ...(['new_row_from_other_kind', GIVEN] as const),
      "'area' cannot be given 'piping_class' of 'isometric': not the same options",
    ],
  ),
  entryCase(
    ['z27_new_row_from_other_kind', 'the area of a new weld comes from the line of its isometric'],
    given({ field: 'area', from: 'line' }),
    [
      ...(['new_row_from_other_kind', GIVEN] as const),
      "'area' cannot be given 'line' of 'isometric': not the same type, options, to",
    ],
  ),
  entryCase(
    [
      'z28_new_row_from_other_unit',
      'the diameter of a new weld, in inches, comes from one in millimetres',
    ],
    ofIsometric('size_inch', { unit: 'mm' }, { field: 'size_inch', from: 'size_inch' }),
    [
      ...(['new_row_from_other_kind', GIVEN] as const),
      "'size_inch' cannot be given 'size_inch' of 'isometric': not the same unit",
    ],
  ),
  entryCase(
    [
      'z29_new_row_from_several',
      'the one area of a new weld comes from the several of its isometric',
    ],
    ofIsometric('area', { many: true }, { field: 'area', from: 'area' }),
    [
      ...(['new_row_from_several', GIVEN] as const),
      "'area' is given one value of one record, and one of the fields takes several",
    ],
  ),
  refusedShape(
    'z30_new_row_from_past_link',
    'the area of a new weld comes from the line of its isometric, two links away',
    { field: 'area', from: 'line.area' },
  ),
  entryCase(
    [
      'z31_new_row_from_no_link',
      'the area of a new weld comes from its company, which is no record',
    ],
    given({ field: 'area', from: 'area' }, 'company'),
    [
      ...(['new_row_with_no_link', `${ROW}.carry[0]`] as const),
      "'company' is not a link, so nothing is emptied with it",
    ],
  ),
  entryCase(
    [
      'z32_new_row_from_twice',
      'a new weld carries its area by itself and is given that of the isometric',
    ],
    newRow({ carry: ['area', { field: 'iso', with: [{ field: 'area', from: 'area' }] }] }),
    ['new_row_twice', `${ROW}.carry[1].with`, "'area' is named twice"],
  ),
  entryCase(
    [
      'z33_new_row_from_not_a_column',
      'a field the table does not show is given a value of the isometric',
    ],
    given({ field: 'position', from: 'area' }),
    ['new_row_not_a_column', GIVEN, "'position' is not in the view's columns"],
  ),
  refusedShape('z34_new_row_from_without_field', 'a value of the isometric is given to nothing', {
    from: 'area',
  }),
  entryCase(
    [
      'z35_new_row_from_wider',
      'the diameter of a new weld, at most 60, comes from one without an end',
    ],
    (d) => {
      at(d, 'record_types.weld.fields.size_inch')['max'] = 60
      given({ field: 'size_inch', from: 'size_inch' })(d)
    },
    [
      ...(['new_row_from_other_kind', GIVEN] as const),
      "'size_inch' cannot be given 'size_inch' of 'isometric': not the same max",
    ],
  ),
  entryCase(
    [
      'z36_new_row_from_other_pattern',
      'the area of a new weld comes from one that is written in another way',
    ],
    (d) => {
      for (const [type, pattern] of Object.entries({ isometric: '^P', weld: '^T' }))
        at(d, `record_types.${type}.fields`)['area'] = { type: 'text', label: LABEL, pattern }
      given({ field: 'area', from: 'area' })(d)
    },
    [
      ...(['new_row_from_other_kind', GIVEN] as const),
      "'area' cannot be given 'area' of 'isometric': not the same pattern",
    ],
  ),
  entryCase(
    ['z37_new_row_from_many_linked', 'the one area of a new weld comes from several isometrics'],
    (d) => {
      at(d, 'record_types.weld.fields.iso')['many'] = true
      given({ field: 'area', from: 'area' })(d)
    },
    [
      ...(['new_row_from_several', GIVEN] as const),
      "'area' is given one value of one record, and one of the fields takes several",
    ],
  ),
]

const WELD = 'record_types.weld.fields'
const unexpected = (field: string): Expect =>
  e(
    'schema.unevaluatedProperties',
    `record_types/weld/fields/${field}`,
    "('happened' was unexpected)",
  )
const HAPPENED_CASES: readonly DefinitionCase[] = [
  {
    id: 'z22_happened_false',
    description: 'weld.noi_date says happened: false; a planned day says nothing',
    apply: (d) => {
      at(d, `${WELD}.noi_date`)['happened'] = false
    },
    expect: e(
      'schema.const',
      'record_types/weld/fields/noi_date/happened',
      'record_types/weld/fields/noi_date/happened: True was expected',
    ),
  },
  {
    id: 'z23_happened_on_text',
    description: 'weld.noi_no, a text, is said to be the day on which something was done',
    apply: (d) => {
      at(d, `${WELD}.noi_no`)['happened'] = true
    },
    expect: unexpected('noi_no'),
  },
  {
    id: 'z24_happened_with_time',
    description: 'weld.noi_date has a time beside the day; only a day is marked',
    apply: (d) => {
      Object.assign(at(d, `${WELD}.noi_date`), { type: 'datetime', happened: true })
    },
    expect: unexpected('noi_date'),
  },
]

export const CELL_ENTRY_CASES: readonly DefinitionCase[] = [
  ...DESCRIBE_CASES,
  ...NEW_ROW_CASES,
  ...FROM_CASES,
  ...HAPPENED_CASES,
]

/** What decision 0024 writes for the ready packages, and beside it a field of a group and a place of a link. */
export function okCellEntry(d: Obj): void {
  describes(['name', 'company', 'status'])(d)
  newRow({
    carry: [
      'company',
      { field: 'iso', with: ['line', 'area', 'spool', 'piping_class', 'size_inch'] },
      ...['location', 'weld_type', 'side_1.material_grade', 'rt.group_rate', 'welders[0]'],
    ],
    next: 'weld_no',
  })(d)
  newRow({ next: 'wps_no' }, 'wps_grid')(d)
}

/** Values of the linked record: a choice, a link and a number, beside what only comes along. */
export function okNewRowFrom(d: Obj): void {
  const same = (field: string): Obj => ({ field, from: field })
  newRow({
    carry: [{ field: 'iso', with: ['spool', same('area'), same('line'), same('size_inch')] }],
  })(d)
}
