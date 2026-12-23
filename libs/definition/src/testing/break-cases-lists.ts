/** Break cases of what a list can be filtered by (validator/list-conditions.ts; decision 0021 §3; tools/break_lists.py). */
import { at, e, LABEL, savedFilter } from './break-case-helpers.ts'
import type { DefinitionCase, Obj } from './break-case-helpers.ts'

const VIEW = 'views.weld_log_grid'
const SAVED = `${VIEW}.saved_filters[2]`
const REPORTS = 'views.ndt_reports_grid'
const LONG = 'welds.repair_of.repair_of.repair_of.repair_of.weld_no'
const SAME = 'a list cannot compare a field with another one of the same record yet'
const NO_MOMENT = 'is not a moment a list can filter by'

const ofTable =
  (where: Obj) =>
  (d: Obj): void => {
    at(d, VIEW)['where'] = where
  }
const ready =
  (where: Obj) =>
  (d: Obj): void => {
    savedFilter(d, where)
  }
const listCase = (
  [id, description]: readonly [string, string],
  apply: (d: Obj) => void,
  [code, where, message]: readonly [string, string, string],
): DefinitionCase => ({ id, description, apply, expect: e(code, where, `${where}: ${message}`) })

export const LIST_CASES: readonly DefinitionCase[] = [
  listCase(
    ['y1_filter_same_record', 'the filter of weld_log_grid compares two fields of the record'],
    ofTable({ field: 'fitup_date', lte: 'this.weld_date' }),
    ['list_condition_same_record', `${VIEW}.where.lte`, `${SAME} ('this.weld_date')`],
  ),
  listCase(
    ['y2_filter_same_record_in', 'a ready filter has a field of the record in a list'],
    ready({
      all: [
        { field: 'is_repair', is: true },
        { not: { field: 'weld_no', in: ['x', 'this.remarks'] } },
      ],
    }),
    ['list_condition_same_record', `${SAVED}.all[1].not.in`, `${SAME} ('this.remarks')`],
  ),
  listCase(
    ['y3_filter_each', 'a ready filter asks each welder of the weld'],
    ready({ each: 'welders', field: 'name', is: 'x' }),
    ['list_condition_kind', SAVED, "a list cannot be filtered by 'each' yet"],
  ),
  listCase(
    ['y4_filter_shares', 'a ready filter asks what two lists share'],
    ready({ field: 'process', shares: 'this.process' }),
    ['list_condition_kind', SAVED, "a list cannot be filtered by 'shares' yet"],
  ),
  listCase(
    ['y5_filter_related', 'the filter of weld_log_grid asks about other records'],
    ofTable({ any: [{ related: 'ndt_report', count: { gt: 0 } }] }),
    ['list_condition_kind', `${VIEW}.where.any[0]`, "a list cannot be filtered by 'related' yet"],
  ),
  listCase(
    ['y6_filter_no_zone', 'a ready filter compares a moment with one without a zone'],
    ready({ field: 'fitup_approved_at', gte: '2026-01-01T10:00:00' }),
    ['list_condition_moment', `${SAVED}.gte`, `'2026-01-01T10:00:00' ${NO_MOMENT}`],
  ),
  listCase(
    ['y7_filter_no_such_day', 'a ready filter compares a moment with a day in no calendar'],
    ready({ field: 'fitup_approved_at', lt: '2026-02-30' }),
    ['list_condition_moment', `${SAVED}.lt`, `'2026-02-30' ${NO_MOMENT}`],
  ),
  listCase(
    ['y8_filter_setting_no_moment', 'a ready filter compares a moment with a setting that is none'],
    (d) => {
      const setting = { label: LABEL, module: 'weld_log', type: 'text', value: '01.02.2026' }
      at(d, 'project.settings')['opened_on'] = setting
      savedFilter(d, { field: 'fitup_approved_at', gte: 'settings.opened_on' })
    },
    ['list_condition_moment', `${SAVED}.gte`, `'01.02.2026' ${NO_MOMENT}`],
  ),
  listCase(
    [
      'y9_filter_uncounted_place',
      'the filter of ndt_reports_grid names a place of a link whose places have no numbers',
    ],
    (d) => {
      at(d, REPORTS)['where'] = { not: { field: 'welds[5].weld_no', is: null } }
    },
    [
      'path.index_without_slots',
      `${REPORTS}.where.not`,
      "index [5] used on 'welds', which has no places of its own (slots)",
    ],
  ),
  listCase(
    ['y10_filter_long_path', 'a ready filter goes through five links'],
    (d) => {
      const where = { any: [{ field: LONG, is_not: null }] }
      at(d, REPORTS)['saved_filters'] = [{ label: LABEL, where }]
    },
    [
      'list_condition_long_path',
      `${REPORTS}.saved_filters[0].any[0]`,
      `a list cannot be filtered through more than 4 links ('${LONG}')`,
    ],
  ),
]

/** What a list can be asked, and the same questions where they are worked out in memory. */
export const okListFilters = (d: Obj): void => {
  for (const where of [
    { field: 'fitup_approved_at', gte: '2026-01-01T10:00:00+03:00' },
    { field: 'fitup_approved_at', gte: '2026-01-01' },
    { field: 'fitup_approved_at', lt: 'today' },
    { field: 'piping_class', in: 'settings.client_hold_piping_classes' },
    { field: 'welders[0].welder_no', is_not: null },
    { field: 'repair_of.repair_of.repair_of.repair_of', is: null },
    { not: { field: 'welders.name', is: null } },
  ])
    savedFilter(d, where)
  at(d, 'metrics.welded_joints')['where'] = {
    all: [
      { field: 'fitup_date', lte: 'this.weld_date' },
      { each: 'welders', field: 'name', is_not: null },
    ],
  }
}
