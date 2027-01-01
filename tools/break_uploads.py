"""Break cases of what uploading an Excel file asks of the definition (uploads.py; decision 0034 §4, §5, §7), and the
definitions of before it, which go on being valid: a project as it was installed on the 31st of December 2026
(core 1.2.1, welding 1.3.1, piping 1.8.1) and a template saved from one that was changed.
break_tests.py runs them; the TypeScript cases are in libs/definition/src/testing/break-cases-uploads.ts."""
from __future__ import annotations

import json, os
from typing import Callable

BEFORE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fixtures", "installed", "2026-12-31.json")
LABEL = {"tr": "x", "en": "x"}
NDT = "record_types.weld.field_groups.ndt.fields"
OPEN = "imports.weld_log_import.open"
STAND_IN = "imports.weld_log_import.stand_in"
THEN = "imports.welder_import.then"
TOGETHER = "record_types.weld.decided_together[0]"


def ndt(d):
    return d["record_types"]["weld"]["field_groups"]["ndt"]["fields"]


def weld(d):
    return d["record_types"]["weld"]["fields"]


def upload(d, **more):
    d["imports"]["weld_log_import"].update(more)


def q1_importable_not_latest(d):
    ndt(d)["result"]["aggregate"] = "max"
    return "the highest of several values is uploaded"


def q2_importable_type(d):
    ndt(d)["result"]["field"] = "request"
    return "a link is uploaded in the place of the result"


def q3_importable_without_role(d):
    ndt(d)["result"]["editable_by"] = []
    return "nobody may upload the result"


def q4_importable_no_roles_said(d):
    del ndt(d)["report"]["editable_by"]
    return "nothing says who may upload the report number"


def q5_importable_false(d):
    ndt(d)["result"]["importable"] = False
    return "the result says that it is not uploaded"


def q6_importable_plain_field(d):
    weld(d)["weld_date"]["importable"] = True
    return "a plain field says that it can be uploaded, which all are"


def q7_import_not_importable(d):
    del ndt(d)["result"]["importable"]
    return "the weld log uploads a rollup that is not for it"


def q8_import_match_importable(d):
    upload(d, match=["iso", "spool", "weld_no", "rt.report"])
    return "a weld is found by an uploaded value"


def q9_replace_by_unknown_role(d):
    weld(d)["vt_result"]["replace_by"] = ["ghost_role"]
    return "a role that is not there changes the VT result"


def q10_replace_by_empty(d):
    weld(d)["vt_result"]["replace_by"] = []
    return "nobody changes the VT result"


def q11_replace_by_importable(d):
    ndt(d)["result"]["replace_by"] = ["qc_engineer"]
    return "an uploaded result says twice who changes it"


def q12_replace_by_nested(d):
    d["record_types"]["ndt_report"]["fields"]["welds"]["through"]["result"]["replace_by"] = ["qc_engineer"]
    return "the result of one weld of a report says who changes it"


def q13_replace_by_archived(d):
    d["record_types"]["weld"]["archived_fields"] = {
        "remark": {"field": {"type": "text", "label": LABEL, "replace_by": ["qc_engineer"]}, "places": [], "roles": {}}}
    return "an archived field says who changes its value"


def q14_open_not_link(d):
    upload(d, open=["line", "iso", "area"])
    return "an area is opened from the file"


def q15_open_not_mapped(d):
    upload(d, open=["iso", "test_package"])
    return "a test package is opened, and the file has no column for it"


def q16_open_itself(d):
    d["imports"]["weld_log_import"]["columns"]["REPAIR OF"] = "repair_of"
    upload(d, open=["iso", "repair_of"])
    return "the weld that is repaired is opened from the file"


def q17_open_cycle(d):
    d["record_types"]["line"]["fields"]["first_spool"] = {"type": "link", "to": "spool", "label": LABEL}
    return "a line is linked to a spool, which is linked to an isometric, which is linked to a line"


def q18_open_empty(d):
    upload(d, open=[])
    return "a list of nothing is opened"


def q19_stand_in_not_link(d):
    upload(d, stand_in={"iso": "area"})
    return "an area stands in for the isometric"


def q20_stand_in_not_in_key(d):
    upload(d, stand_in={"line": "iso"})
    return "the isometric stands in for the line, which is not in the number of a weld"


def q21_stand_in_not_opened(d):
    upload(d, open=["line", "spool"])
    return "the line stands in for an isometric that is not opened"


def q22_stand_in_number(d):
    upload(d, stand_in={"spool": "line"})
    return "the line stands in for a spool, whose number has two parts"


def q23_stand_in_itself(d):
    upload(d, stand_in={"iso": "iso"})
    return "the isometric stands in for itself"


def then(d, **more):
    d["imports"]["welder_import"]["then"] = {"import": "qualification_import", "link": "welder", **more}


def second(d):
    return d["imports"]["qualification_import"]


def q24_then_unknown(d):
    then(d, **{"import": "ghost_import"})
    return "the rows are read again by an import that is not there"


def q25_then_itself(d):
    then(d, **{"import": "welder_status_update"})
    return "the rows are read again for records of the same type"


def q26_then_link(d):
    then(d, link="wpqt_request")
    return "the link of a certificate that leads to a test request stands for its welder"


def q27_then_link_many(d):
    d["record_types"]["qualification"]["fields"]["welder"]["many"] = True
    return "a certificate has several welders"


def q28_then_link_in_key(d):
    d["record_types"]["qualification"]["key"].append("welder")
    return "the welder is a part of the number of a certificate"


def q29_then_mode_first(d):
    d["imports"]["welder_import"]["mode"] = "update"
    return "the first import adds no record"


def q30_then_mode_second(d):
    second(d)["mode"] = "insert"
    return "the second import finds no record"


def q31_then_more(d):
    second(d)["open"] = ["wpqt_request"]
    second(d)["columns"]["REQUEST NO"] = "wpqt_request"
    return "the second import opens records besides"


def q32_then_chain(d):
    second(d)["then"] = {"import": "weld_log_import", "link": "wps"}
    return "the rows are read a third time"


def q33_then_link_mapped(d):
    second(d)["columns"]["WELDER NO"] = "welder"
    return "the welder of a certificate has two sources"


def q34_then_without_link(d):
    del d["imports"]["welder_import"]["then"]["link"]
    return "nobody says which link holds the two together"


def together(d, *groups):
    d["record_types"]["weld"]["decided_together"] = [list(group) for group in groups]


def q35_decided_unknown_field(d):
    together(d, ("vt_date", "vt_film"))
    return "a field that is not there is approved with the VT date"


def q36_decided_field_kind(d):
    weld(d)["wps"]["replace_by"] = list(weld(d)["vt_date"]["replace_by"])
    together(d, ("vt_date", "wps"))
    return "a link is approved with the VT date"


def q37_decided_without_roles(d):
    together(d, ("vt_date", "weld_date"))
    return "nobody is said to approve the weld date that goes with the VT date"


def q38_decided_other_roles(d):
    weld(d)["vt_result"]["replace_by"] = ["qc_engineer"]
    together(d, ("vt_date", "vt_result"))
    return "the date and the result are approved by others"


def q39_decided_twice(d):
    together(d, ("vt_date", "vt_result"), ("vt_report_no", "vt_date"))
    return "the VT date is in two groups"


def q40_decided_alone(d):
    together(d, ("vt_date",))
    return "a group of one field"


def q41_decided_same_field(d):
    together(d, ("vt_date", "vt_date"))
    return "a group that names one field twice"


def q42_decided_in_group(d):
    together(d, ("vt_date", "ndt"))
    return "a group of fields is approved with the VT date"


def ok_decided_together(d):  # positive: the order of the roles says nothing
    weld(d)["vt_result"]["replace_by"].reverse()
    weld(d)["noi_result"]["replace_by"] = ["qc_engineer"]
    weld(d)["noi_date"]["replace_by"] = ["qc_engineer"]
    together(d, ("vt_date", "vt_result"), ("noi_result", "noi_date"))
    return "two groups, each with its own roles"


def ok_uploads(d):  # positive: a link to its own type and one to another type leave the order as it is
    line = d["record_types"]["line"]["fields"]
    line["runs_on_from"] = {"type": "link", "to": "line", "label": LABEL}
    line["first_weld"] = {"type": "link", "to": "weld", "label": LABEL}
    weld(d)["noi_result"]["replace_by"] = ["qc_engineer"]
    ndt(d)["request"]["editable_by"] = ["qc_engineer"]
    return "lines are linked to lines and to welds, and one more field says who changes it"


def ok_installed_before(d):  # positive
    with open(BEFORE, encoding="utf-8") as fh:
        before = json.load(fh)
    d.clear()
    d.update(before)
    return "a project installed before the packages had uploads"


def ok_template_before(d):  # positive
    ok_installed_before(d)
    for one in d["imports"]["weld_log_import"], d["imports"]["subcon_weld_update"]:
        assert one["approval_roles"] == ["qc_engineer"]
    custom = "field_3f9a0c71be24"
    weld(d)[custom] = {"type": "text", "label": LABEL, "custom": True}
    d["views"]["weld_log_grid"]["columns"].append(custom)
    d["record_types"]["weld"]["archived_fields"] = {
        "field_3f9a0c71be25": {"field": {"type": "text", "label": LABEL, "custom": True}, "places": [], "roles": {}}}
    d["roles"]["role_3f9a0c71be24"] = {**d["roles"]["qc_engineer"], "label": LABEL}
    del d["roles"]["role_3f9a0c71be24"]["package"]
    d["imports"]["weld_log_import"]["approval_roles"].append("role_3f9a0c71be24")
    return "a template of a company: that project with an added column, an archived one and a role of its own"


UPLOAD_EXPECT: dict[Callable, str] = {
    q1_importable_not_latest: f"{NDT}.result: 'importable' is only for a rollup with aggregate 'latest'",
    q2_importable_type: f"{NDT}.result: a value of type link cannot be uploaded",
    q3_importable_without_role: f"{NDT}.result: 'importable' needs 'editable_by': who may upload the value",
    q4_importable_no_roles_said: f"{NDT}.report: 'importable' needs 'editable_by': who may upload the value",
    q5_importable_false: "record_types/weld/field_groups/ndt/fields/result/importable: True was expected",
    q6_importable_plain_field: "record_types/weld/fields/weld_date: Unevaluated properties are not allowed ('importable' was unexpected)",
    q7_import_not_importable: "imports.weld_log_import.columns['RT RESULT']: cannot import into derived field 'rt.result'",
    q8_import_match_importable: "imports.weld_log_import.columns['RT REPORT NO']: cannot import into derived field 'rt.report'",
    q9_replace_by_unknown_role: "record_types.weld.fields.vt_result.replace_by: unknown role 'ghost_role'",
    q10_replace_by_empty: "record_types/weld/fields/vt_result/replace_by: [] should be non-empty",
    q11_replace_by_importable: f"{NDT}.result: 'replace_by' and 'importable' exclude each other",
    q12_replace_by_nested: "record_types.ndt_report.fields.welds.through.result: 'replace_by' is not for a field inside a table",
    q13_replace_by_archived: "record_types.weld.archived_fields.remark: a field with 'replace_by' cannot be archived",
    q14_open_not_link: f"{OPEN}: 'area' is not a link of 'weld'",
    q15_open_not_mapped: f"{OPEN}: 'test_package' is not mapped from any column",
    q16_open_itself: f"{OPEN}: 'repair_of' opens records of 'weld' itself",
    q17_open_cycle: f"{OPEN}: no order to open them in, they are linked in a circle: line, isometric, spool",
    q18_open_empty: "imports/weld_log_import/open: [] should be non-empty",
    q19_stand_in_not_link: f"{STAND_IN}: 'area' is not a link of 'weld'",
    q20_stand_in_not_in_key: f"{STAND_IN}: 'line' is not in the key of 'weld'",
    q21_stand_in_not_opened: f"{STAND_IN}: 'iso' is not in 'open'",
    q22_stand_in_number: f"{STAND_IN}: the number of 'spool' ('spool') is not one text field",
    q23_stand_in_itself: f"{STAND_IN}: 'iso' cannot stand in for itself",
    q24_then_unknown: f"{THEN}: unknown import 'ghost_import'",
    q25_then_itself: f"{THEN}: 'welder_status_update' is for records of 'welder' too",
    q26_then_link: f"{THEN}: 'wpqt_request' is not a link of 'qualification' to one 'welder'",
    q27_then_link_many: f"{THEN}: 'welder' is not a link of 'qualification' to one 'welder'",
    q28_then_link_in_key: f"{THEN}: 'welder' is in the key of 'qualification'",
    q29_then_mode_first: f"{THEN}: 'welder_import' is not an upsert",
    q30_then_mode_second: f"{THEN}: 'qualification_import' is not an upsert",
    q31_then_more: f"{THEN}: 'qualification_import' has 'open'",
    q32_then_chain: f"{THEN}: 'qualification_import' has 'then'",
    q33_then_link_mapped: f"{THEN}: 'welder' is mapped from a column of 'qualification_import' too",
    q34_then_without_link: "imports/welder_import/then: 'link' is a required property",
    q35_decided_unknown_field: f"{TOGETHER}: 'vt_film' is not a field of 'weld'",
    q36_decided_field_kind: f"{TOGETHER}: a value of 'wps' never waits for an approval (link)",
    q37_decided_without_roles: f"{TOGETHER}: 'weld_date' needs 'replace_by': who approves its value",
    q38_decided_other_roles: f"{TOGETHER}: 'vt_result' and 'vt_date' name other roles in 'replace_by'",
    q39_decided_twice: "record_types.weld.decided_together[1]: 'vt_date' is in more than one group",
    q40_decided_alone: "record_types/weld/decided_together/0: ['vt_date'] is too short",
    q41_decided_same_field: "record_types/weld/decided_together/0: ['vt_date', 'vt_date'] has non-unique elements",
    q42_decided_in_group: f"{TOGETHER}: 'ndt' is not a field of 'weld'",
}
