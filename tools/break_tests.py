#!/usr/bin/env python3
"""Deliberately break definitions and packages in temporary copies and confirm validate.py catches each break
with the intended check (asserted on the error message, not only on the exit code).

Definition breaks mutate packages/_build/example.definition.json (composed first with tools/compose.py).
Package breaks mutate a temporary copy of packages/ and run validate.py --package on it.
The cases of the party access and role field rules are in access_tests.py, those of rule tables in break_rule_table.py,
those of what a list can be filtered by in break_lists.py, those of typing into a table in break_cell_entry.py,
those of fields taken away in the project in break_archived.py, those of how a table is arranged for everybody in
break_layout.py, those of how a card is in break_card_layout.py, those of a list written in the project in
break_custom_lists.py, those of uploading a file in break_uploads.py."""
from __future__ import annotations

import copy, json, os, shutil, subprocess, sys, tempfile
from typing import Callable

from access_tests import run_access_cases
from break_archived import ARCHIVED_EXPECT, ok_archived
from break_card_layout import CARD_LAYOUT_EXPECT, ok_card_layout
from break_cell_entry import CELL_ENTRY_EXPECT, ok_cell_entry, ok_new_row_from
from break_uploads import UPLOAD_EXPECT, ok_decided_together, ok_installed_before, ok_template_before, ok_uploads
from break_custom_lists import CUSTOM_LIST_EXPECT, ok_custom_list, ok_group_order
from break_layout import LAYOUT_EXPECT, ok_layout
from break_lists import LIST_EXPECT, ok_list_filters
from break_rule_table import RULE_TABLE_EXPECT, ok_rule_table

HERE = os.path.dirname(os.path.abspath(__file__))
PACKAGES = os.path.join(HERE, "..", "packages")
SKELETON = os.path.join(PACKAGES, "example.project.json")
PKG = os.path.join(PACKAGES, "_build", "example.definition.json")
LABEL = {"tr": "x", "en": "x"}


# ----------------------------------------------------------------------------- definition breaks
def b1(d):  # unknown field type
    d["record_types"]["weld"]["fields"]["weld_no"]["type"] = "textt"
    return "unknown field type 'textt' on weld.weld_no"


def b2(d):  # rule referencing a missing field
    for r in d["rules"]:
        if r["id"] == "ndt_requirement":
            r["on"].append("update:piping_klass")
            r["lookup"]["match"].append("fluid_kode")
    return "rule ndt_requirement references missing fields piping_klass / fluid_kode"


def b3(d):  # step with no approver role that exists
    d["workflows"]["weld_inspection"]["steps"][1]["approve_roles"] = ["quality_engineer_typo"]
    return "weld_inspection.welding approve_roles only contains a non-existent role"


def b4(d):  # cyclic rollups
    w = d["record_types"]["welder"]["fields"]
    wl = d["record_types"]["weld"]["fields"]
    w["loop_a"] = {"type": "rollup", "label": LABEL, "from": "weld.welders", "aggregate": "sum", "field": "loop_b"}
    wl["loop_b"] = {"type": "rollup", "label": LABEL, "from": "welders", "aggregate": "sum", "field": "loop_a"}
    return "welder.loop_a sums weld.loop_b which sums welder.loop_a"


def b5(d):  # menu entry to a missing view
    d["modules"]["weld_log"]["menu"].append("weld_log_grid_v2")
    return "module weld_log menu points to non-existent view weld_log_grid_v2"


def b6(d):  # part without module
    del d["views"]["ncr_grid"]["module"]
    return "view ncr_grid has no module"


def b7(d):  # part naming a module that does not exist
    d["metrics"][next(iter(d["metrics"]))]["module"] = "ghost_module"
    return "a metric names module ghost_module"


def b8(d):  # reference to a module not in requires (same package)
    d["modules"]["ncr"]["requires"] = []
    return "ncr no longer requires tasks but links to task"


def b9(d):  # core part referencing a piping part
    d["record_types"]["ncr"]["fields"]["area"]["options"] = "weld_types"
    return "core ncr.area uses piping option list weld_types"


def b10(d):  # role reference in the wrong direction
    d["workflows"]["ncr_flow"]["steps"][0]["submit_roles"].append("client_commissioning")
    return "core workflow ncr_flow names piping role client_commissioning"


def b11(d):  # menu entry pointing at a view owned by another module
    d["modules"]["ncr"]["menu"].append("task_grid")
    return "ncr menu lists task_grid owned by tasks"


def b12(d):  # module requires against the package direction
    d["modules"]["welding_resources"]["requires"].append("weld_log")
    return "welding module requires piping module weld_log"


def b13(d):  # module names a package that is not installed
    d["modules"]["site_data"]["package"] = "tank"
    return "module site_data names package tank"


def b15(d):  # field added by a module that does not require the record type's module
    d["modules"]["isometrics"]["requires"].remove("ncr")
    return "isometrics adds ncr.iso but no longer requires ncr"


def d1_filter(d):  # reviewer: ncr.iso hand-written into the core grid's own filters
    d["views"]["ncr_grid"]["filters"].append("iso")
    return "ncr_grid.filters += iso (piping field)"


def d1_where(d):  # reviewer: ncr.iso in a core grid's where
    d["views"]["ncr_grid"]["where"] = {"field": "iso", "is_not": None}
    return "ncr_grid.where uses iso (piping field)"


def d1_section(d):  # reviewer: ncr.iso in the core form's own section
    d["views"]["ncr_open_form"]["sections"][0]["fields"].append("iso")
    return "ncr_open_form.sections[0] += iso (piping field)"


def d1_extension(d):  # view extension by a module that does not require the view's module
    d["views"]["ncr_grid"]["extensions"] = [{"module": "punch", "fields": ["iso"]}]
    return "ncr_grid.extensions entry of module punch (does not require ncr, does not own iso)"


def d3_forged(d):  # reviewer: forged field module on a core field
    d["record_types"]["ncr"]["fields"]["description"]["module"] = "isometrics"
    return "ncr.description claims module isometrics"


def d3_own_module(d):  # field naming its own record type's module
    d["record_types"]["ncr"]["fields"]["description"]["module"] = "ncr"
    return "ncr.description names module ncr"


def d4_menu_form(d):  # reviewer: a form in a menu
    d["modules"]["ncr"]["menu"].append("ncr_open_form")
    return "ncr menu += ncr_open_form (form view)"


def r1_step_points(d):  # reviewer: role in workflow step points, wrong direction
    d["workflows"]["ncr_flow"]["steps"][0]["points"] = {"client_commissioning": "hold"}
    return "ncr_flow step open points name piping role client_commissioning"


def r1_plan_points(d):  # role in inspection-plan points, wrong direction (piping -> ... is fine; use a core plan copy)
    plan = copy.deepcopy(d["workflows"]["inspection_plans"][0])
    d["workflows"]["ncr_flow"]["steps"][1]["points"] = {}
    plan.update({"id": "ncr_plan", "module": "ncr", "workflow": "ncr_flow", "when": {"field": "kind", "is_not": None},
                 "steps": {"open": {"points": {"client_commissioning": "witness"}}}})
    d["workflows"]["inspection_plans"].append(plan)
    return "core inspection plan points name piping role client_commissioning"


def r2_scene_layers(d):  # reviewer: a core scene view using piping scene layers
    d["views"]["ncr_scene"] = {**d["views"]["site_scene"], "module": "ncr"}
    return "copy of site_scene owned by ncr"


def r3_step_event_workflow(d):  # reviewer: core metric counting step events of a piping workflow
    d["metrics"]["ncr_weld_steps"] = {"module": "ncr", "label": LABEL, "record_type": "step_event",
                                      "where": {"field": "workflow", "is": "weld_inspection"}, "count": "*"}
    return "core metric on step_event.workflow = weld_inspection"


def r3_step_event_step(d):  # step id literal only piping workflows have
    d["metrics"]["ncr_fitup_steps"] = {"module": "ncr", "label": LABEL, "record_type": "step_event",
                                       "where": {"field": "step", "is": "fitup"}, "count": "*"}
    return "core metric on step_event.step = fitup"


def r6_data_sources(d):  # reviewer: two identical weather data sources
    d["data_sources"].append(copy.deepcopy(d["data_sources"][0]))
    return "data_sources holds 'weather' twice"


def r6_inspection_plans(d):  # duplicate inspection plan id
    d["workflows"]["inspection_plans"].append(copy.deepcopy(d["workflows"]["inspection_plans"][0]))
    return "inspection_plans holds the same id twice"


def i1_id_key_newline(d):  # ids: '$' of the id pattern also matches before a final newline
    d["roles"]["read_only\n"] = copy.deepcopy(d["roles"]["read_only"])
    return "role 'read_only\\n' (trailing newline) passes the id pattern"


def i2_id_value_newline(d):
    d["rules"].append({**copy.deepcopy(next(r for r in d["rules"] if r["id"] == "task_completed_date")), "id": "zz_copy\n"})
    return "rule 'zz_copy\\n' (trailing newline) passes the id pattern"


def ok_role_grant(d):  # positive (D2): a core role granted a piping module by hand
    d["roles"]["qc_inspector"]["modules"].append("reporting")
    d["roles"]["qc_inspector"]["records"]["test_package"] = ["read", "export"]
    return "core role qc_inspector granted piping module reporting and record test_package"


def t1_frozen(d):  # decision 0003 §1
    d["views"]["ncr_grid"]["frozen"].append("photos")
    return "ncr_grid freezes 'photos', which is not one of its columns"


def ndt_column(d):
    return next(c for c in d["views"]["weld_log_grid"]["columns"] if isinstance(c, dict))


def t2_summary_unknown(d):  # decision 0003 §2
    ndt_column(d)["summary"].append("bogus")
    return "weld_log_grid ndt summary names 'bogus'"


def t2_summary_only_for(d):
    ndt_column(d)["summary"].append("film_no")
    return "weld_log_grid ndt summary names 'film_no' (only_for rt)"


def t2_group_unknown(d):
    d["views"]["weld_log_grid"]["columns"].append({"group": "nope", "summary": ["result"]})
    return "weld_log_grid column object names unknown group 'nope'"


def t3_tone(d):  # decision 0003 §3
    d["workflows"]["task_status"]["states"][0]["tone"] = "red"
    return "task_status state 'open' has tone 'red'"


def t5_form_module(d):  # decision 0003 §5
    d["views"]["fitup_form"]["module"] = "weld_log"
    return "weld_inspection's fitup form owned by weld_log"


def t6_declared(d):  # decision 0003 §6
    d["record_types"]["weld"]["fields"]["fitup_submitted_by"] = {"type": "user", "label": LABEL}
    return "weld declares fitup_submitted_by"


def t6_import(d):
    d["imports"]["fitup_import"]["columns"]["INSPECTOR"] = "fitup_submitted_by"
    return "fitup_import maps INSPECTOR to fitup_submitted_by"


def t6_form_input(d):
    d["views"]["fitup_form"]["sections"][0]["fields"].append("fitup_approved_by")
    return "fitup_form asks for fitup_approved_by"


def t6_queue_editable(d):
    d["views"]["fitup_queue"].setdefault("editable", []).append("fitup_submitted_at")
    return "fitup_queue makes fitup_submitted_at editable"


def t6_rule_set(d):
    d["rules"].append({"id": "set_actor", "module": "inspections", "label": LABEL, "on": ["manual"], "record_type": "weld",
                       "do": [{"set": "welding_approved_at", "to": "today"}]})
    return "a rule sets welding_approved_at"


def t4_action(d):  # decision 0003 §4 (check existed before)
    d["views"]["ncr_grid"]["actions"].append("ncr_overdue")
    return "ncr_grid offers the scheduled rule ncr_overdue as a row action"


def ndt_group(d):
    return d["record_types"]["weld"]["field_groups"]["ndt"]["fields"]


def c1_count_distinct_no_field(d):  # count_distinct (İş 1)
    d["record_types"]["welder"]["fields"]["days_worked"] = {"type": "rollup", "label": LABEL, "module": "weld_log", "from": "weld.welders",
                                                            "aggregate": "count_distinct"}
    return "welder.days_worked counts distinct values without naming a field"


def c2_count_distinct_measure(d):
    d["record_types"]["welder"]["fields"]["days_worked"] = {"type": "rollup", "label": LABEL, "module": "weld_log", "from": "weld.welders",
                                                            "aggregate": "count_distinct", "field": "weld_date",
                                                            "measure": "inch_dia"}
    return "welder.days_worked gives count_distinct a measure"


def c3_count_distinct_metric_path(d):
    d["metrics"]["welder_daily_avg_inch_dia"]["ratio"]["den"]["count_distinct"] = "weld_daet"
    return "welder_daily_avg_inch_dia counts distinct values of a missing field"


def n1_group_item_outside_group(d):  # NDT relation in one place (İş 1)
    d["metrics"]["welded_joints"]["where"]["all"].append({"field": "rt_category", "is": "{method}"})
    return "a metric compares rt_category with '{method}' outside any field group"


def n2_group_item_wrong_list(d):
    ndt_group(d)["request"]["where"] = {"field": "request_type", "is": "{method}"}
    return "weld ndt.request compares request_type (ndt_request_types) with the group item (ndt_methods)"


def n3_link_field_without_through(d):
    ndt_group(d)["request"]["field"] = "link.result"
    return "weld ndt.request reads link.result from ndt_request.welds, which has no through fields"


def n4_link_field_unknown(d):
    ndt_group(d)["result"]["field"] = "link.verdict"
    return "weld ndt.result reads link.verdict, not a through field of ndt_report.welds"


def n5_rollup_literal(d):
    d["metrics"]["ndt_rt_rejected"]["where"]["is"] = "reject"
    return "ndt_rt_rejected compares the rollup rt.result with 'reject' (acc_rej has acc/rej)"


def n6_sync_rule_back(d):
    d["rules"].append({"id": "ndt_report_to_weld_log", "module": "ndt", "label": LABEL, "on": ["create", "update"],
                       "record_type": "ndt_report", "do": [{"set": "welds.{method}.result", "to": "link.result"}]})
    return "the removed sync rule writing weld {method}.result is added back"


def o1_order_by_aggregate(d):  # rollup order_by (İş 1)
    d["record_types"]["spool"]["fields"]["weld_count"]["order_by"] = "weld_date"
    return "spool.weld_count (count) is given an order_by"


def o2_order_by_missing(d):
    ndt_group(d)["result"]["order_by"] = "report_dait"
    return "weld ndt.result orders by a missing report field"


def o3_order_by_type(d):
    ndt_group(d)["result"]["order_by"] = "report_no"
    return "weld ndt.result orders by report_no, a text field"


def nested_when(d, inner):
    cases = {"cases": [{"when": {"field": "gone", "is_not": None}, "value": 2}, {"otherwise": True, "value": 1}]}
    d["record_types"]["weld"]["fields"]["counted"] = {"type": "computed", "label": {"tr": "x", "en": "x"}, "formula": inner(cases)}


def f1_when_in_args(d):
    nested_when(d, lambda cases: {"op": "add", "args": [1, cases]})
    return "a condition inside an operation asks for a field that is not there"


def f2_when_in_value(d):
    nested_when(d, lambda cases: {"cases": [{"when": {"field": "noi_no", "is_not": None}, "value": cases}, {"otherwise": True, "value": 1}]})
    return "a condition inside the value of a case asks for a field that is not there"


def ok_count_distinct_rollup(d):  # positive: count_distinct rollup and a computed average over it
    w = d["record_types"]["welder"]["fields"]
    w["days_worked"] = {"type": "rollup", "label": LABEL, "module": "weld_log", "from": "weld.welders", "aggregate": "count_distinct",
                        "field": "weld_date"}
    w["daily_inch_dia"] = {"type": "computed", "label": LABEL, "module": "weld_log",
                           "formula": {"op": "round", "args": [{"op": "div", "args": ["inch_dia", "days_worked"]}, 2]}}
    return "welder.days_worked (count_distinct weld_date) and welder.daily_inch_dia = inch_dia / days_worked"


def ok_actor_columns(d):  # positive: engine actor fields usable in grid columns, filters and conditions
    v = d["views"]["weld_log_grid"]
    v["columns"].append("welding_approved_by")
    v["filters"].append("fitup_approved_at")
    v["saved_filters"].append({"label": LABEL, "where": {"field": "welding_submitted_by", "is_not": None}})
    return "weld_log_grid shows welding_approved_by, filters on fitup_approved_at, saved filter on welding_submitted_by"


def saved_filter(d, where):
    d["views"]["weld_log_grid"]["saved_filters"].append({"label": LABEL, "where": where})


def v1_text_for_number(d):  # known limit a: value types in conditions
    saved_filter(d, {"field": "size_inch", "gt": "2"})
    return "weld_log_grid saved filter compares size_inch (number) with the text '2'"


def v2_text_for_boolean(d):
    saved_filter(d, {"field": "is_repair", "is": "yes"})
    return "weld_log_grid saved filter compares is_repair (boolean) with the text 'yes'"


def v3_date_format(d):
    saved_filter(d, {"field": "weld_date", "gte": "01.02.2026"})
    return "weld_log_grid saved filter compares weld_date with '01.02.2026', not an ISO date"


def v8_non_ascii_digits(d):
    saved_filter(d, {"field": "weld_date", "gte": "\u0662\u0660\u0662\u0666-01-01"})
    return "weld_log_grid saved filter compares weld_date with a date written in Arabic-Indic digits"


def v4_order_on_choice(d):
    saved_filter(d, {"field": "weld_type", "gt": "BW"})
    return "weld_log_grid saved filter orders the choice field weld_type with gt"


def v5_setting_type(d):
    saved_filter(d, {"field": "size_inch", "gte": "settings.client_hold_piping_classes"})
    return "weld_log_grid saved filter compares size_inch with a text_list setting"


def v6_field_ref_type(d):
    saved_filter(d, {"field": "weld_date", "is": "this.size_inch"})
    return "weld_log_grid saved filter compares weld_date with the number field size_inch"


def v7_number_for_choice(d):
    saved_filter(d, {"field": "vt_result", "is": 1})
    return "weld_log_grid saved filter compares vt_result (choice) with the number 1"


def v9_default_setting(d):  # decision 0031, 6b-4: the engine runs a fixed default alone
    d["record_types"]["weld"]["fields"]["size_inch"]["default"] = "settings.no_such_setting"
    return "weld.size_inch begins with a setting"


def v10_default_setting_choice(d):
    d["record_types"]["weld"]["fields"]["weld_type"]["default"] = "settings.no_such_setting"
    return "the choice weld.weld_type begins with a setting"


def a1_role_module(d):  # known limit b: a role acting on a workflow reaches its module and records
    d["roles"]["subcon_quality"]["modules"].remove("inspections")
    return "subcon_quality submits weld_inspection steps but loses module inspections"


def a2_role_record(d):
    d["roles"]["client_qc"]["records"]["punch_item"] = ["create"]
    return "client_qc approves punch closure but cannot read punch_item"


def a3_editable_by(d):
    d["record_types"]["weld"]["fields"]["cancel_flag"]["editable_by"].append("client_qc")
    return "client_qc may edit weld.cancel_flag but has only read/export on weld"


def a4_import_approval(d):
    d["imports"]["weld_log_import"]["approval_roles"] = ["client_commissioning"]
    return "client_commissioning approves weld_log_import but has no access to module weld_log"


def s1_sod_static(d):  # known limit c: separation of duty needs a possible second person
    d["roles"]["qc_engineer"]["modules"].remove("punch")
    return "under separation of duty, punch raise is approved only by qc_engineer, who loses module punch"


def s2_sod_members(d):
    return "punch raise: qc_engineer is the only approver and, with every other submitter role empty, the only submitter"


SLOTS = {"label": LABEL, "type": "link", "to": "welder", "many": True, "max": 4, "slots": True}


def k1_slots_single_link(d):  # decision 0019 section 2: ordered places of a link field
    d["record_types"]["weld"]["fields"]["wps"]["slots"] = True
    return "weld.wps, a link to one record, is given slots"


def k2_slots_without_max(d):
    del d["record_types"]["weld"]["fields"]["welders"]["max"]
    return "weld.welders keeps its slots but loses max, so nobody knows how many places there are"


def k3_slots_without_many(d):
    del d["record_types"]["weld"]["fields"]["welders"]["many"]
    return "weld.welders keeps its slots and max but loses many"


def k4_slots_in_group(d):
    d["record_types"]["weld"]["field_groups"]["sides"]["fields"]["fitters"] = dict(SLOTS)
    return "a link with slots inside the field group weld.sides, where no path can name a place"


def k5_slots_in_table(d):
    d["record_types"]["weld"]["fields"]["passes"] = {"label": LABEL, "type": "table", "rows": "free",
                                                     "columns": {"by": dict(SLOTS)}}
    return "a table column of weld that is a link with slots"


def k6_slots_in_through(d):
    d["record_types"]["ndt_report"]["fields"]["welds"]["through"]["readers"] = dict(SLOTS)
    return "an extra field of ndt_report.welds that is a link with slots"


def k7_slots_false(d):
    d["record_types"]["weld"]["fields"]["welders"]["slots"] = False
    return "weld.welders says slots: false; a field without places does not name them"


def k8_slots_on_choice(d):
    d["record_types"]["weld"]["fields"]["process"]["slots"] = True
    return "weld.process, a choice of many, is given slots"


def k9_slots_past_the_last(d):
    d["imports"]["subcon_weld_update"]["columns"]["WELDER 5"] = "welders[4]"
    return "subcon_weld_update writes a fifth welder; the places are 0 to 3"


def ok_slots(d):  # positive: places with extra fields on the link; a place in a filter, a condition and past a link
    d["record_types"]["weld"]["fields"]["fitters"] = {**SLOTS, "max": 2,
                                                      "through": {"note": {"type": "text", "label": LABEL}}}
    d["views"]["weld_log_grid"]["columns"].append("fitters")
    d["views"]["weld_log_grid"]["filters"] += ["welders[0]", "fitters[1]"]
    saved_filter(d, {"all": [{"field": "welders[0]", "is": None}, {"field": "welders[3].status", "is": "active"}]})
    return "weld.fitters has two places with a note each; views name a place of welders and fitters"


FITTERS = {"label": LABEL, "type": "link", "to": "welder", "many": True, "max": 2}  # a link to many without places


def fitters(d):
    d["record_types"]["weld"]["fields"]["fitters"] = dict(FITTERS)


def names_of(*places):
    return [{"label": {"tr": f"{i}. sira", "en": f"Place {i}"}} for i in places]


def l1_place_in_column(d):  # part 5-0b: a view names a place, only of a field that has places
    fitters(d)
    d["views"]["weld_log_grid"]["columns"].append("fitters[0]")
    return "weld_log_grid has a column for the first of weld.fitters, which has no places"


def l2_place_in_sort(d):
    fitters(d)
    d["views"]["weld_log_grid"]["sort"].append("-fitters[1].name")
    return "weld_log_grid is sorted by the second of weld.fitters, which has no places"


def l3_place_in_group_by(d):
    fitters(d)
    d["metrics"]["welded_joints"]["group_by"].append("fitters[0]")
    return "metric welded_joints is broken down by the first of weld.fitters, which has no places"


def l4_place_in_form(d):
    fitters(d)
    d["views"]["weld_form"]["sections"][0]["fields"].append("fitters[0]")
    return "weld_form asks for the first of weld.fitters, which has no places"


def l5_place_in_queue(d):
    fitters(d)
    d["views"]["weld_queue"]["editable"].append("fitters[0]")
    return "weld_queue makes the first of weld.fitters editable, which has no places"


def l6_place_in_template(d):
    d["templates"]["official_weld_log"]["tables"][0]["columns"].append("welders[0].qualified_wps[0].wps_no")
    return "official_weld_log prints the first qualified WPS of the first welder; only the welders have places"


def l7_place_in_detail(d):
    fitters(d)
    d["views"]["weld_detail"]["header"].append("fitters[0]")
    return "weld_detail shows the first of weld.fitters in its header"


def l8_place_in_matrix(d):
    fitters(d)
    d["views"]["fitter_matrix"] = {"type": "matrix", "module": "weld_log", "label": LABEL, "record_type": "weld",
                                   "rows": "fitters[0]", "columns": "welders[0]", "cell": "count"}
    return "a matrix has a row for each first fitter, which has no places"


def l9_place_past_the_last(d):
    d["views"]["weld_log_grid"]["columns"].append("welders[4].name")
    return "weld_log_grid has a column for a fifth welder; the places are 0 to 3"


def l10_place_of_single_link(d):
    d["views"]["weld_log_grid"]["columns"].append("wps[0]")
    return "weld_log_grid names a place of weld.wps, a link to one record"


def l11_place_of_group_item(d):
    d["views"]["ndt_log_grid"]["columns"].append("rt[0].result")
    return "ndt_log_grid names a place of rt, an item of a field group"


def l12_place_frozen(d):
    d["views"]["weld_submit_grid"]["frozen"].append("welders[0]")
    return "weld_submit_grid freezes the first welder but shows only the whole field"


def l13_place_leading_zero(d):
    d["views"]["weld_queue"]["columns"].append("welders[00]")
    return "weld_queue writes a place with two digits, so the same place would have two names"


def l14_place_beside_whole(d):
    d["views"]["weld_form"]["sections"][2]["fields"].append("welders[1]")
    return "weld_form asks for all welders in one section and for the second welder in another"


def l15_place_twice(d):
    d["views"]["weld_queue"]["editable"] = ["wps", "welders[0]", "welders[0]"]
    return "weld_queue makes the first welder editable twice"


def l16_place_beside_whole_grid(d):
    d["views"]["weld_submit_grid"]["columns"].append("welders[0]")
    return "weld_submit_grid, edited in its cells, has a column for all welders and one for the first"


def l17_slot_labels_without_slots(d):
    fitters(d)
    d["record_types"]["weld"]["fields"]["fitters"]["slot_labels"] = names_of(1, 2)
    return "weld.fitters has no places but names them"


def l18_slot_labels_count(d):
    d["record_types"]["weld"]["fields"]["welders"]["slot_labels"] = names_of(1, 2, 3)
    return "weld.welders has four places and three names for them"


def l19_slot_labels_language(d):
    d["record_types"]["weld"]["fields"]["welders"]["slot_labels"] = [*names_of(1), {"label": {"tr": "x"}}, *names_of(3, 4)]
    return "the second place of weld.welders has no English name"


def l21_slot_group_language(d):
    d["record_types"]["weld"]["fields"]["welders"]["slot_labels"] = [
        {"group": {"en": "Root"}, **names_of(1)[0]}, *names_of(2, 3, 4)]
    return "the group of the first place of weld.welders has no Turkish name"


def ok_slot_group_apart(d):  # positive: a new place has the last number, whatever group it is in
    root = {"group": {"tr": "Kok", "en": "Root"}}
    d["record_types"]["weld"]["fields"]["welders"]["slot_labels"] = [
        {**(root if i in (0, 2) else {}), **n} for i, n in enumerate(names_of(1, 2, 3, 4))]
    return "group Root has the first and the third place of weld.welders, with another place between them"


def l23_slot_labels_same_name(d):
    d["record_types"]["weld"]["fields"]["welders"]["slot_labels"] = [
        {"group": {"tr": "Kok", "en": "Root"}, **n} for n in names_of(1, 2, 3, 2)]
    return "the second and the last place of weld.welders have the same name in the same group"


def l24_place_of_reverse_hop(d):
    d["views"]["iso_grid"]["columns"].append("weld[0].iso.weld_no")
    return "iso_grid names a place among the welds that point at the isometric; they are in no order"


def l25_place_of_children(d):
    d["record_types"]["task"]["parent"] = "task"
    d["views"]["task_grid"]["columns"].append("children[0].title")
    return "task_grid names a place among the children of a task; they are in no order"


def l26_slot_labels_same_name_in_english(d):
    names = names_of(1, 2, 3, 4)
    names[3]["label"]["en"] = "Place 1"
    d["record_types"]["weld"]["fields"]["welders"]["slot_labels"] = names
    return "the first and the last place of weld.welders have the same name, only in English"


def l27_slot_groups_differ_apart(d):
    groups = [{"tr": "A", "en": "Root"}, {"tr": "B", "en": "Fill"}, {"tr": "C", "en": "Root"}, {"tr": "D", "en": "Cap"}]
    d["record_types"]["weld"]["fields"]["welders"]["slot_labels"] = [
        {"group": g, **n} for g, n in zip(groups, names_of(1, 2, 3, 4))]
    return "two groups of weld.welders have the same name in English, with another group between them"


def l28_slot_groups_differ(d):
    kok, kapak = {"tr": "Kok", "en": "Root"}, {"tr": "Kapak", "en": "Root"}
    d["record_types"]["weld"]["fields"]["welders"]["slot_labels"] = [
        {"group": g, **n} for g, n in zip([kok, kok, kapak, kapak], names_of(1, 2, 3, 4))]
    return "four places are in two groups in Turkish and, by the same word, in one in English"


def l29_import_place_twice(d):
    d["imports"]["subcon_weld_update"]["columns"]["WELDER 4"] = "welders[0]"
    return "subcon_weld_update writes the first welder from two columns"


def l30_import_place_beside_whole(d):
    d["imports"]["subcon_weld_update"]["columns"]["WELDERS"] = "welders"
    return "subcon_weld_update writes all welders from one column and each of them from another"


def l31_import_leading_zero(d):
    d["imports"]["subcon_weld_update"]["columns"]["WELDER 1"] = "welders[00]"
    return "subcon_weld_update writes a place with two digits, so the same place would have two names"


def l20_place_in_role_list(d):
    d["roles"]["read_only"].setdefault("hidden_fields", {})["weld"] = ["welders[0]"]
    return "read_only hides one place; a role hides the field with all its places"


def m1_view_description_too_long(d):  # what a section is for: short, in every language of the project
    d["views"]["weld_log_grid"]["description"] = {"tr": "x" * 301, "en": "x"}
    return "the Turkish description of weld_log_grid has 301 characters"


def m2_view_description_language(d):
    d["views"]["weld_log_grid"]["description"] = {"tr": "x"}
    return "the description of weld_log_grid has no English text"


def m3_view_description_empty(d):
    d["views"]["weld_log_grid"]["description"] = {"tr": "x", "en": ""}
    return "the English description of weld_log_grid is empty"


def ok_view_description(d):  # positive: the longest text, also with a letter that is two units in JavaScript
    d["views"]["weld_log_grid"]["description"] = {"tr": "\U0001f529" * 300, "en": "x" * 300}
    d["views"]["ndt_log_grid"].pop("description", None)
    return "weld_log_grid has the longest description there can be, ndt_log_grid none"


def ok_places(d):  # positive: a place in every list that takes one, with names and without
    w = d["record_types"]["weld"]["fields"]
    w["fitters"] = {**SLOTS, "max": 2}
    root, cap = {"group": {"tr": "Kok", "en": "Root"}}, {"group": {"tr": "Kapak", "en": "Cap"}}
    w["welders"]["slot_labels"] = [{**g, **n} for g in (root, cap) for n in names_of(1, 2)]
    d["metrics"]["welded_joints"]["group_by"] += ["welders[0]", "fitters[1].company", "month:welders[0].created_at"]
    v = d["views"]
    v["productivity_dashboard"]["parts"].append({"kind": "table", "metric": "welded_joints", "group_by": ["welders[0]"]})
    v["ndt_log_grid"]["columns"] = ["iso", "weld_no", "fitters[0]", "fitters[0].name", "fitters[1]", "welders[3].welder_no"]
    v["ndt_log_grid"]["frozen"] = ["weld_no", "fitters[0]"]
    v["ndt_log_grid"]["sort"] = ["-fitters[0]", "welders[3].welder_no", "iso"]
    v["weld_log_grid"]["columns"] = ["iso", "welders", "welders[0].welder_no"]  # past the link a place is only read
    v["weld_log_grid"]["frozen"] = ["iso"]
    v["weld_log_grid"].pop("new_row")  # it names columns that are gone
    v["weld_form"]["sections"][1]["fields"] += ["fitters[0]", "fitters[1]"]
    v["weld_detail"]["header"].append("welders[0]")
    v["weld_detail"]["sections"][0]["fields"].append("welders[0].name")
    v["weld_queue"].update({"columns": ["iso", "welders[0]"], "editable": ["welders[0]", "welders[1]"]})
    v["place_matrix"] = {"type": "matrix", "module": "weld_log", "label": LABEL, "record_type": "weld",
                         "rows": "welders[0]", "columns": "weld_type", "cell": "count"}
    d["templates"]["official_weld_log"]["tables"][0]["columns"] += ["welders[0].welder_no", "welders[3]"]
    return "views, a metric and a template name single places of weld.welders and weld.fitters"


def ok_sod_members(d):  # positive: the same step with two qc engineers
    return "punch raise with two qc engineers and one member in every other role"


POSITIVE = [ok_role_grant, ok_actor_columns, ok_count_distinct_rollup, ok_sod_members, ok_slots, ok_places, ok_slot_group_apart, ok_view_description, ok_rule_table,
            ok_list_filters, ok_cell_entry, ok_new_row_from, ok_archived, ok_layout,
            ok_custom_list, ok_group_order, ok_card_layout, ok_uploads, ok_decided_together, ok_installed_before, ok_template_before]

DEF_EXPECT: dict[Callable, str] = {
    b1: "textt", b2: "piping_klass", b3: "no existing role can approve", b4: "cyclic rollup", b5: "weld_log_grid_v2",
    b6: "views/ncr_grid: 'module' is a required property",
    b7: "part names unknown module 'ghost_module'",
    b8: "module 'ncr' references record type 'task' of module 'tasks', which is not in its requires",
    b9: "module 'ncr' (package 'core') references option list 'weld_types' of module 'weld_log' (package 'piping'): package 'core' does not require package 'piping'",
    b10: "references role 'client_commissioning' of package 'piping', which package 'core' does not require",
    b11: "menu entry 'task_grid' is a view owned by module 'tasks', not by 'ncr'",
    b12: "module 'welding_resources' (package 'welding') requires 'weld_log' of package 'piping', which package 'welding' does not require",
    b13: "module 'site_data' names package 'tank', which is not in project.packages",
    b15: "field added by module 'isometrics' to record type 'ncr' of module 'ncr', which 'isometrics' does not require",
    d1_filter: "views.ncr_grid.filters: module 'ncr' (package 'core') references field 'ncr.iso' of module 'isometrics' (package 'piping')",
    d1_where: "views.ncr_grid.where.field: module 'ncr' (package 'core') references field 'ncr.iso' of module 'isometrics' (package 'piping')",
    d1_section: "views.ncr_open_form.sections[0]: module 'ncr' (package 'core') references field 'ncr.iso' of module 'isometrics' (package 'piping')",
    d1_extension: "view extension module 'punch' must be another module that requires the view's module 'ncr'",
    d3_forged: "module 'ncr' (package 'core') references field 'ncr.description' of module 'isometrics' (package 'piping')",
    d3_own_module: "field names its own record type's module 'ncr'",
    d4_menu_form: "menu entry 'ncr_open_form' is a form view; a menu holds only grid, queue, dashboard, matrix, scene views",
    r1_step_points: "workflows.ncr_flow.steps.open.points: module 'ncr' (package 'core') references role 'client_commissioning' of package 'piping'",
    r1_plan_points: "workflows.inspection_plans[1].steps.open.points: module 'ncr' (package 'core') references role 'client_commissioning' of package 'piping'",
    r2_scene_layers: "views.ncr_scene: module 'ncr' (package 'core') references scene layer 'site_status' of module 'site_3d' (package 'piping')",
    r3_step_event_workflow: "metrics.ncr_weld_steps.where.is: module 'ncr' (package 'core') references workflow 'weld_inspection' of module 'inspections' (package 'piping')",
    r3_step_event_step: "module 'ncr' references workflow step 'fitup', which only workflows of module(s) ['inspections'] have",
    r6_data_sources: "data_sources: duplicate id(s) ['weather']",
    r6_inspection_plans: "workflows.inspection_plans: duplicate id(s) ['client_hold_classes']",
    i1_id_key_newline: "[ref] roles: id 'read_only\\n' contains whitespace or a control character",
    i2_id_value_newline: "id 'zz_copy\\n' contains whitespace or a control character",
    t1_frozen: "views.ncr_grid.frozen: frozen column 'photos' is not in the view's columns",
    t2_summary_unknown: "summary field 'bogus' is not a field of group 'ndt'",
    t2_summary_only_for: "summary field 'film_no' of group 'ndt' exists only for ['rt'], not for every item",
    t2_group_unknown: "views.weld_log_grid.columns: unknown field group 'nope' on 'weld'",
    t3_tone: "workflows/task_status/states/0/tone: 'red' is not one of ['done', 'wait', 'err', 'none']",
    t5_form_module: "workflows.weld_inspection.steps.fitup.form: step form 'fitup_form' belongs to module 'weld_log', not to the workflow's module 'inspections'",
    t6_declared: "'fitup_submitted_by' is an engine actor field of workflow 'weld_inspection' and must not be declared",
    t6_import: "imports.fitup_import.columns['INSPECTOR']: cannot import into engine actor field 'fitup_submitted_by'",
    t6_form_input: "views.fitup_form.sections[0]: 'fitup_approved_by' is an engine actor field (read-only) and cannot be a form input",
    t6_queue_editable: "views.fitup_queue.editable: 'fitup_submitted_at' is an engine actor field (read-only) and cannot be editable in a queue",
    t6_rule_set: "cannot set engine actor field 'welding_approved_at'",
    t4_action: "views.ncr_grid.actions: rule 'ncr_overdue' is not a manual rule on 'ncr'",
    c1_count_distinct_no_field: "record_types.welder.fields.days_worked: aggregate 'count_distinct' needs 'field'",
    c2_count_distinct_measure: "aggregate 'count_distinct' takes 'field', not 'measure'",
    c3_count_distinct_metric_path: "metrics.welder_daily_avg_inch_dia.ratio.den: 'weld_daet' is not a field of 'weld'",
    n1_group_item_outside_group: "'{method}' as a value is only meaningful in the 'where' of a rollup inside a field group",
    n2_group_item_wrong_list: "record_types.weld.field_groups.ndt.fields.request.where.is: '{method}' must be compared (is/is_not/in) with a choice field over 'ndt_methods'",
    n3_link_field_without_through: "'link.result' used but the rollup's link 'ndt_request.welds' has no 'through' fields",
    n4_link_field_unknown: "'verdict' is not a 'through' field of link 'ndt_report.welds'",
    n5_rollup_literal: "metrics.ndt_rt_rejected.where.is: value 'reject' is not an item of option list 'acc_rej'",
    n6_sync_rule_back: "cannot set derived field 'welds.{method}.result'",
    o1_order_by_aggregate: "record_types.spool.fields.weld_count.order_by: 'order_by' is only meaningful with aggregate 'latest' or 'previous', not 'count'",
    o2_order_by_missing: "record_types.weld.field_groups.ndt.fields.result.order_by: 'report_dait' is not a field of 'ndt_report'",
    o3_order_by_type: "order_by 'report_no' is a text field; it must be one of ['date', 'datetime', 'number', 'sequence']",
    v1_text_for_number: "text value '2' does not match the field's type (number)",
    v2_text_for_boolean: "text value 'yes' does not match the field's type (boolean)",
    v3_date_format: "text value '01.02.2026' is not a date (YYYY-MM-DD)",
    v8_non_ascii_digits: "text value '\u0662\u0660\u0662\u0666-01-01' is not a date (YYYY-MM-DD)",
    v4_order_on_choice: "operator 'gt' needs a number, date or datetime field, not a choice field",
    v5_setting_type: "setting of type 'text_list' does not match the field's type (number) with 'gte'",
    v6_field_ref_type: "'this.size_inch' is a number field; it does not match the field's type (date)",
    v7_number_for_choice: "number value does not match the field's type (choice)",
    v9_default_setting: "record_types.weld.fields.size_inch: default 'settings.no_such_setting' is a setting; a default is a fixed value",
    v10_default_setting_choice: "record_types.weld.fields.weld_type: default 'settings.no_such_setting' is a setting; a default is a fixed value",
    a1_role_module: "workflows.weld_inspection.steps.fitup.submit_roles: role 'subcon_quality' submits step 'fitup' of workflow 'weld_inspection' but has no access to module 'inspections'",
    a2_role_record: "workflows.punch_closure.steps.close.approve_roles: role 'client_qc' approves step 'close' of workflow 'punch_closure' but has no 'read' permission on record type 'punch_item'",
    a3_editable_by: "record_types.weld.fields.cancel_flag.editable_by: role 'client_qc' may edit field 'weld.cancel_flag' but has no 'update' permission on record type 'weld'",
    a4_import_approval: "imports.weld_log_import.approval_roles: role 'client_commissioning' approves import 'weld_log_import' but has no access to module 'weld_log'",
    s1_sod_static: "workflows.punch_closure.steps.raise: under separation_of_duty no second person can approve step 'raise': none of its approver roles ['qc_engineer'] can act on the record",
    s2_sod_members: "workflows.punch_closure.steps.raise: under separation_of_duty no second person can approve step 'raise': the only member who can approve (role 'qc_engineer') is also the only member who can submit",
    k1_slots_single_link: "record_types.weld.fields.wps: 'slots' needs many: true and max",
    k2_slots_without_max: "record_types.weld.fields.welders: 'slots' needs many: true and max",
    k3_slots_without_many: "record_types.weld.fields.welders: 'slots' needs many: true and max",
    k4_slots_in_group: "record_types.weld.field_groups.sides.fields.fitters: 'slots' is only for a link field of the record type itself, not inside a field group, a table or a link's 'through'",
    k5_slots_in_table: "record_types.weld.fields.passes.columns.by: 'slots' is only for a link field of the record type itself, not inside a field group, a table or a link's 'through'",
    k6_slots_in_through: "record_types.ndt_report.fields.welds.through.readers: 'slots' is only for a link field of the record type itself, not inside a field group, a table or a link's 'through'",
    k7_slots_false: "record_types/weld/fields/welders/slots: True was expected",
    k8_slots_on_choice: "('slots' was unexpected)",
    k9_slots_past_the_last: "imports.subcon_weld_update.columns['WELDER 5']: index [4] exceeds max 4 of 'welders'",
    l1_place_in_column: "views.weld_log_grid.columns: index [0] used on 'fitters', which has no places of its own (slots)",
    l2_place_in_sort: "views.weld_log_grid.sort: index [1] used on 'fitters', which has no places of its own (slots)",
    l3_place_in_group_by: "metrics.welded_joints.group_by: index [0] used on 'fitters', which has no places of its own (slots)",
    l4_place_in_form: "views.weld_form.sections[0]: index [0] used on 'fitters', which has no places of its own (slots)",
    l5_place_in_queue: "views.weld_queue.editable: index [0] used on 'fitters', which has no places of its own (slots)",
    l6_place_in_template: "templates.official_weld_log.tables[0].columns: index [0] used on 'qualified_wps', which has no places of its own (slots)",
    l7_place_in_detail: "views.weld_detail.header: index [0] used on 'fitters', which has no places of its own (slots)",
    l8_place_in_matrix: "views.fitter_matrix.rows: index [0] used on 'fitters', which has no places of its own (slots)",
    l9_place_past_the_last: "views.weld_log_grid.columns: index [4] exceeds max 4 of 'welders'",
    l10_place_of_single_link: "views.weld_log_grid.columns: index [0] used on 'wps' which is not a many-link",
    l11_place_of_group_item: "views.ndt_log_grid.columns: index [0] used on 'rt' which is not a many-link",
    l12_place_frozen: "views.weld_submit_grid.frozen: frozen column 'welders[0]' is not in the view's columns",
    l13_place_leading_zero: "views/weld_queue/columns/9: 'welders[00]' does not match",
    l14_place_beside_whole: "views.weld_form.sections: 'welders' is listed both as a whole and by place ('welders[1]')",
    l15_place_twice: "views.weld_queue.editable: place 'welders[0]' is listed twice",
    l16_place_beside_whole_grid: "views.weld_submit_grid.columns: 'welders' is listed both as a whole and by place ('welders[0]')",
    l17_slot_labels_without_slots: "record_types.weld.fields.fitters: 'slot_labels' needs slots: true",
    l18_slot_labels_count: "record_types.weld.fields.welders: 'slot_labels' has 3 names for 4 places",
    l19_slot_labels_language: "$.record_types.weld.fields.welders.slot_labels[1].label: missing label language(s) ['en']",
    l21_slot_group_language: "$.record_types.weld.fields.welders.slot_labels[0].group: missing label language(s) ['tr']",
    l23_slot_labels_same_name: "record_types.weld.fields.welders.slot_labels: two places are called 'Kok, 2. sira'",
    m1_view_description_too_long: "views/weld_log_grid/description/tr:",
    m2_view_description_language: "$.views.weld_log_grid.description: missing label language(s) ['en']",
    m3_view_description_empty: "views/weld_log_grid/description/en: '' should be non-empty",
    l24_place_of_reverse_hop: "views.iso_grid.columns: index [0] used on 'weld' which is not a many-link",
    l25_place_of_children: "views.task_grid.columns: index [0] used on 'children' which is not a many-link",
    l26_slot_labels_same_name_in_english: "record_types.weld.fields.welders.slot_labels: two places are called 'Place 1'",
    l27_slot_groups_differ_apart: "record_types.weld.fields.welders.slot_labels: places 1 and 3 are in one group in 'en' and in two in 'tr'",
    l28_slot_groups_differ: "record_types.weld.fields.welders.slot_labels: places 2 and 3 are in one group in 'en' and in two in 'tr'",
    l29_import_place_twice: "imports.subcon_weld_update.columns: place 'welders[0]' is listed twice",
    l30_import_place_beside_whole: "imports.subcon_weld_update.columns: 'welders' is listed both as a whole and by place ('welders[0]')",
    l31_import_leading_zero: "imports/subcon_weld_update/columns/WELDER 1: 'welders[00]' does not match",
    l20_place_in_role_list: "roles/read_only/hidden_fields/weld/0: 'welders[0]' does not match",
    f1_when_in_args: "record_types.weld.fields.counted.formula.args[1].cases[0].when.field: 'gone' is not a field of 'weld' (path 'gone')",
    f2_when_in_value: "record_types.weld.fields.counted.formula.cases[0].value.cases[0].when.field: 'gone' is not a field of 'weld' (path 'gone')",
    **RULE_TABLE_EXPECT,
    **LIST_EXPECT,
    **CELL_ENTRY_EXPECT,
    **ARCHIVED_EXPECT,
    **LAYOUT_EXPECT,
    **CUSTOM_LIST_EXPECT,
    **UPLOAD_EXPECT,
    **CARD_LAYOUT_EXPECT,
}

# role member counts passed with --role-members (exact separation-of-duty check)
ROLE_IDS = ["project_manager", "qc_engineer", "qc_inspector", "welding_engineer", "construction_engineer", "subcon_quality",
            "client_qc", "third_party", "read_only", "ndt_contractor", "client_commissioning"]
MEMBERS: dict[Callable, dict[str, int]] = {
    s2_sod_members: {**{r: 0 for r in ROLE_IDS}, "qc_engineer": 1},
    ok_sod_members: {**{r: 1 for r in ROLE_IDS}, "qc_engineer": 2},
}

RAW_EXPECT: dict[str, tuple[str, str]] = {  # name -> (file text, expected message): loader errors, no traceback
    "raw_duplicate_key": ('{"schema_version": 1, "schema_version": 1}', "invalid JSON (duplicate key(s) ['schema_version'])"),
    "raw_malformed": ('{"schema_version": 1,', "invalid JSON"),
    "raw_not_object": ("[1, 2]", "top level must be a JSON object"),
}


# ----------------------------------------------------------------------------- package breaks
def edit(path: str, change: Callable[[dict], None]) -> None:
    with open(path, encoding="utf-8") as fh:
        data = json.load(fh)
    change(data)
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False)


def p1(root):  # missing required package
    edit(os.path.join(root, "welding", "package.json"), lambda d: d["package"]["requires"].update({"tank": "1"}))
    return "welding", "welding requires package tank, which does not exist"


def p2(root):  # id collision between packages
    def add(d):
        d["views"]["ncr_grid"] = {**next(iter(d["views"].values()))}
    edit(os.path.join(root, "welding", "wpqt.json"), add)
    return "welding", "welding defines view ncr_grid, already defined by core"


def p3(root):  # extension redefines an existing field
    def add(d):
        d["extend_record_types"][0]["fields"]["description"] = {"type": "text", "label": LABEL}
    edit(os.path.join(root, "piping", "isometrics.json"), add)
    return "piping", "piping's ncr extension redefines ncr.description"


def p4(root):  # requires cycle
    edit(os.path.join(root, "core", "package.json"), lambda d: d["package"]["requires"].update({"welding": "1"}))
    return "welding", "core requires welding which requires core"


def p5(root):  # major version mismatch
    edit(os.path.join(root, "piping", "package.json"), lambda d: d["package"]["requires"].update({"core": "2"}))
    return "piping", "piping requires core 2, core is 1.2.1"


def p6(root):  # extend_roles touching another package's module
    def add(d):
        d["extend_roles"][0]["modules"].append("ncr")
    edit(os.path.join(root, "piping", "package.json"), add)
    return "piping", "piping extend_roles grants core module ncr"


def p7(root):  # extension targeting a record type of a package that is not required
    def add(d):
        d["extend_record_types"].append({"record_type": "weld", "module": "welding_resources",
                                         "fields": {"welder_note": {"type": "text", "label": LABEL}}})
    edit(os.path.join(root, "welding", "welding_resources.json"), add)
    return "piping", "welding extends piping record type weld"


def p8(root):  # reviewer: duplicated key in a package file
    path = os.path.join(root, "core", "site_data.json")
    with open(path, encoding="utf-8") as fh:
        text = fh.read()
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(text.replace('{\n  "modules": {', '{\n  "views": {},\n  "views": {},\n  "modules": {', 1))
    return "core", "core/site_data.json repeats the key 'views'"


def p9(root):  # module file whose top level is not an object
    with open(os.path.join(root, "core", "site_data.json"), "w", encoding="utf-8") as fh:
        fh.write("[]")
    return "core", "core/site_data.json is a JSON list"


def p10(root):  # a field that an extension adds is checked like any other
    def add(d):
        d["extend_record_types"][0]["fields"]["crew"] = {k: v for k, v in SLOTS.items() if k != "max"}
    edit(os.path.join(root, "welding", "welding_resources.json"), add)
    return "welding", "welding adds task.crew, a link with slots that does not say how many"


PKG_EXPECT: dict[Callable, str] = {
    p1: "package 'welding' requires 'tank', which is not being installed",
    p2: "id collision: views.ncr_grid from package 'welding' already installed by package 'core'",
    p3: "fields ['description'] already exist on 'ncr' (extensions may only add)",
    p4: "package dependency cycle:",
    p5: "package 'piping' requires 'core' major version 2, found 1.2.1",
    p6: "modules ['ncr'] are not modules of 'piping'",
    p7: "record type 'weld' belongs to package 'piping', which 'welding' does not require",
    p8: "site_data.json: invalid JSON (duplicate key(s) ['views'])",
    p9: "core/site_data.json: top level must be an object",
    p10: "record_types.task.fields.crew: 'slots' needs many: true and max",
}


# ----------------------------------------------------------------------------- runner
def run_validate(args: list[str]) -> subprocess.CompletedProcess:
    env = {**os.environ, "PYTHONIOENCODING": "utf-8"}
    return subprocess.run([sys.executable, os.path.join(HERE, "validate.py"), *args],
                          capture_output=True, text=True, encoding="utf-8", env=env)


def show(name: str, desc: str, p: subprocess.CompletedProcess, needle: str) -> bool:
    caught = p.returncode != 0 and needle in p.stdout and "Traceback" not in p.stderr
    print(f"{name}: {desc}\n  exit={p.returncode} caught={'YES' if caught else 'NO'}")
    for line in p.stdout.splitlines()[1:]:
        print("   " + line)
    if not caught:
        print(f"   expected message containing: {needle}")
    return caught


def members_args(fn: Callable, tmp: str) -> list[str]:
    if fn not in MEMBERS:
        return []
    path = os.path.join(tmp, f"{fn.__name__}.members.json")
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(MEMBERS[fn], fh)
    return ["--role-members", path]


def run_definition_breaks(base: dict, tmp: str) -> bool:
    ok = True
    for fn, needle in DEF_EXPECT.items():
        d = copy.deepcopy(base)
        desc = fn(d)
        path = os.path.join(tmp, f"{fn.__name__}.json")
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(d, fh, ensure_ascii=False)
        ok &= show(fn.__name__, desc, run_validate([path, *members_args(fn, tmp)]), needle)
    return ok


def run_raw_breaks(tmp: str) -> bool:
    ok = True
    for name, (text, needle) in RAW_EXPECT.items():
        path = os.path.join(tmp, f"{name}.json")
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(text)
        p = run_validate([path])
        ok &= show(name, "unreadable definition file", p, needle) and "Traceback" not in p.stderr
    p = run_validate([os.path.join(tmp, "missing.json")])
    ok &= show("raw_missing", "definition file does not exist", p, "cannot read file") and "Traceback" not in p.stderr
    return ok


def run_positive(base: dict, tmp: str) -> bool:
    ok = True
    for fn in POSITIVE:
        d = copy.deepcopy(base)
        desc = fn(d)
        path = os.path.join(tmp, f"{fn.__name__}.json")
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(d, fh, ensure_ascii=False)
        p = run_validate([path, *members_args(fn, tmp)])
        passed = p.returncode == 0
        print(f"{fn.__name__}: {desc}\n  exit={p.returncode} passes={'YES' if passed else 'NO'}")
        for line in p.stdout.splitlines()[1:]:
            print("   " + line)
        ok &= passed
    return ok


def run_package_breaks(tmp: str) -> bool:
    ok = True
    for fn, needle in PKG_EXPECT.items():
        root = os.path.join(tmp, fn.__name__)
        shutil.copytree(PACKAGES, root, ignore=shutil.ignore_patterns("_build", "*.definition.json"))
        pid, desc = fn(root)
        ok &= show(fn.__name__, desc, run_validate(["--package", os.path.join(root, pid)]), needle)
    return ok


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")  # case output may hold non-ASCII text (v8_non_ascii_digits)
    c = subprocess.run([sys.executable, os.path.join(HERE, "compose.py"), SKELETON], capture_output=True, text=True)
    if c.returncode != 0:
        sys.exit("compose failed:\n" + c.stdout)
    with open(PKG, encoding="utf-8") as fh:
        base = json.load(fh)
    with tempfile.TemporaryDirectory() as tmp:
        ok = run_definition_breaks(base, tmp)
        ok &= run_raw_breaks(tmp)
        ok &= run_package_breaks(tmp)
        ok &= run_positive(base, tmp)
        ok &= run_access_cases(tmp, PACKAGES, run_validate, show)
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
