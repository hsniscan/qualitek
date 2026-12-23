"""Break cases of what a list can be filtered by (list_conditions.py; decision 0021 §3). break_tests.py runs them; the
TypeScript cases are in libs/definition/src/testing/break-cases-lists.ts."""
from __future__ import annotations

from typing import Callable

LABEL = {"tr": "x", "en": "x"}


def ready_filter(d, where):
    d["views"]["weld_log_grid"]["saved_filters"].append({"label": LABEL, "where": where})


def y1_filter_same_record(d):
    d["views"]["weld_log_grid"]["where"] = {"field": "fitup_date", "lte": "this.weld_date"}
    return "the filter of weld_log_grid compares two fields of the record"


def y2_filter_same_record_in(d):
    ready_filter(d, {"all": [{"field": "is_repair", "is": True}, {"not": {"field": "weld_no", "in": ["x", "this.remarks"]}}]})
    return "a ready filter compares weld_no with a list that has a field of the record in it"


def y3_filter_each(d):
    ready_filter(d, {"each": "welders", "field": "name", "is": "x"})
    return "a ready filter asks each welder of the weld"


def y4_filter_shares(d):
    ready_filter(d, {"field": "process", "shares": "this.process"})
    return "a ready filter asks what two lists share"


def y5_filter_related(d):
    d["views"]["weld_log_grid"]["where"] = {"any": [{"related": "ndt_report", "count": {"gt": 0}}]}
    return "the filter of weld_log_grid asks about other records"


def y6_filter_no_zone(d):
    ready_filter(d, {"field": "fitup_approved_at", "gte": "2026-01-01T10:00:00"})
    return "a ready filter compares a moment with one that does not say its zone"


def y7_filter_no_such_day(d):
    ready_filter(d, {"field": "fitup_approved_at", "lt": "2026-02-30"})
    return "a ready filter compares a moment with a day that is in no calendar"


def y8_filter_setting_no_moment(d):
    d["project"]["settings"]["opened_on"] = {"label": LABEL, "module": "weld_log", "type": "text", "value": "01.02.2026"}
    ready_filter(d, {"field": "fitup_approved_at", "gte": "settings.opened_on"})
    return "a ready filter compares a moment with a setting that holds none"


def report_filter(d, where):
    d["views"]["ndt_reports_grid"].setdefault("saved_filters", []).append({"label": LABEL, "where": where})


def y9_filter_uncounted_place(d):
    d["views"]["ndt_reports_grid"]["where"] = {"not": {"field": "welds[5].weld_no", "is": None}}
    return "the filter of ndt_reports_grid names a place of a link whose places have no numbers"


def y10_filter_long_path(d):
    report_filter(d, {"any": [{"field": "welds.repair_of.repair_of.repair_of.repair_of.weld_no", "is_not": None}]})
    return "a ready filter goes through five links"


def ok_list_filters(d):  # positive: what a list can be asked, and the same questions where they are worked out in memory
    for where in [{"field": "fitup_approved_at", "gte": "2026-01-01T10:00:00+03:00"},
                  {"field": "fitup_approved_at", "gte": "2026-01-01"}, {"field": "fitup_approved_at", "lt": "today"},
                  {"field": "piping_class", "in": "settings.client_hold_piping_classes"},
                  {"field": "welders[0].welder_no", "is_not": None}, {"field": "repair_of.repair_of.repair_of.repair_of", "is": None},
                  {"not": {"field": "welders.name", "is": None}}]:
        ready_filter(d, where)
    d["metrics"]["welded_joints"]["where"] = {"all": [
        {"field": "fitup_date", "lte": "this.weld_date"}, {"each": "welders", "field": "name", "is_not": None}]}
    return "ready filters by a moment with its zone, a day, today, a setting that is a list, a place and linked records"


SAVED = "views.weld_log_grid.saved_filters[3]"
SAME = "a list cannot compare a field with another one of the same record yet"
NO_MOMENT = "is not a moment a list can filter by"
LIST_EXPECT: dict[Callable, str] = {
    y1_filter_same_record: f"views.weld_log_grid.where.lte: {SAME} ('this.weld_date')",
    y2_filter_same_record_in: f"{SAVED}.all[1].not.in: {SAME} ('this.remarks')",
    y3_filter_each: f"{SAVED}: a list cannot be filtered by 'each' yet",
    y4_filter_shares: f"{SAVED}: a list cannot be filtered by 'shares' yet",
    y5_filter_related: "views.weld_log_grid.where.any[0]: a list cannot be filtered by 'related' yet",
    y6_filter_no_zone: f"{SAVED}.gte: '2026-01-01T10:00:00' {NO_MOMENT}",
    y7_filter_no_such_day: f"{SAVED}.lt: '2026-02-30' {NO_MOMENT}",
    y8_filter_setting_no_moment: f"{SAVED}.gte: '01.02.2026' {NO_MOMENT}",
    y9_filter_uncounted_place: "views.ndt_reports_grid.where.not: index [5] used on 'welds', which has no places of its own (slots)",
    y10_filter_long_path: "views.ndt_reports_grid.saved_filters[0].any[0]: a list cannot be filtered through more than 4 links "
                          "('welds.repair_of.repair_of.repair_of.repair_of.weld_no')",
}
