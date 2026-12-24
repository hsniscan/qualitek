"""Break cases of 'describe' and 'new_row' (cell_entry.py; decision 0024 §3, §5), and of 'happened' of a date, which the
schema alone refuses. break_tests.py runs them; the TypeScript cases are in libs/definition/src/testing/break-cases-cell-entry.ts."""
from __future__ import annotations

from typing import Callable


def describe(d, fields, rt="welder"):
    d["record_types"][rt]["describe"] = fields


def new_row(d, row, view="weld_log_grid"):
    d["views"][view]["new_row"] = row


def z1_describe_unknown_field(d):
    describe(d, ["name", "nickname"])
    return "welder describes itself by a field it does not have"


def z2_describe_link(d):
    describe(d, ["qualified_wps"])
    return "welder describes itself by a link"


def z3_describe_key(d):
    describe(d, ["welder_no"])
    return "welder describes itself by its key"


def z4_describe_without_key(d):
    del d["record_types"]["weather_day"]["key"]
    describe(d, ["rain_mm"], "weather_day")
    return "a type without a key says how it is told apart in a list"


def z5_describe_too_many(d):
    describe(d, ["company_no", "name", "company", "status"])
    return "welder describes itself by four fields"


def z6_describe_past_link(d):
    describe(d, ["company.name"])
    return "welder describes itself by a path"


def z7_new_row_unknown_field(d):
    new_row(d, {"carry": ["company", "colour"]})
    return "a new weld carries a field that does not exist"


def z8_new_row_linked_field(d):
    new_row(d, {"carry": ["iso.revision"]})
    return "a new weld carries a field of its isometric"


def z9_new_row_not_a_column(d):
    new_row(d, {"carry": ["position"]})
    return "a new weld carries a field the table does not show"


def z10_new_row_not_typed(d):
    new_row(d, {"carry": [{"field": "iso", "with": ["rt.result"]}]})
    return "a new weld carries a result of its reports"


def z11_new_row_engine_field(d):
    new_row(d, {"carry": ["inspection_state"]})
    return "a new weld carries how the inspection of the one before stands"


def z12_new_row_shares(d):
    new_row(d, {"carry": ["owner"]}, "wps_grid")
    return "a new WPS carries the owner, who decides who else sees it"


def z13_new_row_shares_with(d):
    new_row(d, {"carry": [{"field": "pqrs", "with": ["owner"]}]}, "wps_grid")
    return "a new WPS carries the owner beside a link"


def z14_new_row_with_no_link(d):
    new_row(d, {"carry": [{"field": "company", "with": ["area"]}]})
    return "the area of a new weld is emptied with a field that is no link"


def z15_new_row_twice(d):
    new_row(d, {"carry": ["area", {"field": "iso", "with": ["area"]}]})
    return "a new weld carries its area by itself and with the isometric"


def z16_new_row_next_is_carried(d):
    new_row(d, {"carry": ["weld_no"], "next": "weld_no"})
    return "the number of a new weld is that of the one before and one more"


def z17_new_row_next_not_text(d):
    new_row(d, {"next": "size_inch"})
    return "a new weld counts its diameter on"


def z18_new_row_has_filter(d):
    new_row(d, {"carry": ["company"]}, "fitup_submit_grid")
    return "a table with a filter of its own says what a new row begins with"


def z19_new_row_not_inline(d):
    new_row(d, {"carry": ["company"]}, "ndt_log_grid")
    return "a table that is only read says what a new row begins with"


def z20_new_row_empty(d):
    new_row(d, {})
    return "new_row says nothing"


def z21_new_row_group_placeholder(d):
    new_row(d, {"carry": ["{method}.group_rate"]})
    return "a new weld carries a field of every item of a group"


def z22_happened_false(d):
    d["record_types"]["weld"]["fields"]["noi_date"]["happened"] = False
    return "weld.noi_date says happened: false; a planned day says nothing"


def z23_happened_on_text(d):
    d["record_types"]["weld"]["fields"]["noi_no"]["happened"] = True
    return "weld.noi_no, a text, is said to be the day on which something was done"


def z24_happened_with_time(d):
    d["record_types"]["weld"]["fields"]["noi_date"].update(type="datetime", happened=True)
    return "weld.noi_date has a time beside the day; only a day is marked"


def ok_cell_entry(d):  # positive: all that both can say, a field of a group and a place of a link among it
    describe(d, ["name", "company", "status"])
    new_row(d, {"carry": ["company", {"field": "iso", "with": ["line", "area", "spool", "piping_class", "size_inch"]},
                          "location", "weld_type", "side_1.material_grade", "rt.group_rate", "welders[0]"],
                "next": "weld_no"})
    new_row(d, {"next": "wps_no"}, "wps_grid")
    return "welder is told apart by three fields, and a new weld begins with what the one before had"


ROW = "views.weld_log_grid.new_row"
KINDS = "text, number, range, date, datetime, boolean, choice, party, sequence"
NOT_ADDED = "no row is added to this table: only to one with edit 'inline' and no filter of its own"
CELL_ENTRY_EXPECT: dict[Callable, str] = {
    z1_describe_unknown_field: "record_types.welder.describe: 'nickname' is not a field of 'welder'",
    z2_describe_link: f"record_types.welder.describe: 'qualified_wps' cannot be shown beside the key (link); only {KINDS} fields can",
    z3_describe_key: "record_types.welder.describe: 'welder_no' is in the key, which is shown anyway",
    z4_describe_without_key: "record_types.weather_day.describe: records without a key are never chosen from a list",
    z5_describe_too_many: "record_types/welder/describe:",
    z6_describe_past_link: "record_types/welder/describe/0: 'company.name' does not match",
    z7_new_row_unknown_field: f"{ROW}.carry[1]: 'colour' is not a field of 'weld' (path 'colour')",
    z8_new_row_linked_field: f"{ROW}.carry[0]: 'iso.revision' is not a field of the record itself",
    z9_new_row_not_a_column: f"{ROW}.carry[0]: 'position' is not in the view's columns",
    z10_new_row_not_typed: f"{ROW}.carry[0].with: 'rt.result' is not typed into a cell (rollup)",
    z11_new_row_engine_field: f"{ROW}.carry[0]: 'inspection_state' is not typed into a cell (_state)",
    z12_new_row_shares: "views.wps_grid.new_row.carry[0]: 'owner' decides who else sees the record and is not carried to the next one",
    z13_new_row_shares_with: "views.wps_grid.new_row.carry[0].with: 'owner' decides who else sees the record and is not carried to the next one",
    z14_new_row_with_no_link: f"{ROW}.carry[0]: 'company' is not a link, so nothing is emptied with it",
    z15_new_row_twice: f"{ROW}.carry[1].with: 'area' is named twice",
    z16_new_row_next_is_carried: f"{ROW}.next: 'weld_no' is named twice",
    z17_new_row_next_not_text: f"{ROW}.next: 'size_inch' is not a text field",
    z18_new_row_has_filter: f"views.fitup_submit_grid.new_row: {NOT_ADDED}",
    z19_new_row_not_inline: f"views.ndt_log_grid.new_row: {NOT_ADDED}",
    z20_new_row_empty: "views/weld_log_grid/new_row:",
    z21_new_row_group_placeholder: f"{ROW}.carry[0]: '{{method}}.group_rate' is not in the view's columns",
    z22_happened_false: "record_types/weld/fields/noi_date/happened: True was expected",
    z23_happened_on_text: "('happened' was unexpected)",
    z24_happened_with_time: "('happened' was unexpected)",
}
