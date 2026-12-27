"""Break cases of 'archived_fields' of a record type (archived_fields.py; decision 0031 §9), and of who owns a field in it.
break_tests.py runs them; the TypeScript cases are in libs/definition/src/testing/break-cases-archived.ts."""
from __future__ import annotations

from typing import Callable

LABEL = {"tr": "x", "en": "x"}


def put(d, rt, name, field, **more):
    """The field in the archive, whether or not it is among the fields."""
    archive = d["record_types"][rt].setdefault("archived_fields", {})
    archive[name] = {"field": field, "places": [], "roles": {}, **more}


def plain(d, name, **field):
    put(d, "weld", name, {"type": "text", "label": LABEL, **field})


def take_noi_no(d, **more):
    """A field of the type's own module, taken out of the one list that has it."""
    put(d, "weld", "noi_no", d["record_types"]["weld"]["fields"].pop("noi_no"), **more)
    d["views"]["weld_log_grid"]["columns"].remove("noi_no")


def take_first_rt_status(d):
    """A field another module added to the record type, taken out of the lists that have it."""
    put(d, "welder", "first_rt_status", d["record_types"]["welder"]["fields"].pop("first_rt_status"))
    added = d["views"]["welder_grid"]["extensions"][0]
    added["fields"].remove("first_rt_status")
    del added["filters"]


def ar1_live_field(d):
    plain(d, "noi_date")
    return "weld.noi_date is archived and still a field"


def ar2_live_group(d):
    plain(d, "ndt")
    return "a field group of weld has the id of an archived field"


def ar3_live_group_item(d):
    plain(d, "rt")
    return "an item of a field group of weld has the id of an archived field"


def ar4_engine_name(d):
    plain(d, "version")
    return "an archived field is called as what the engine returns with every record"


def ar5_state_field(d):
    plain(d, "inspection_state")
    return "an archived field is called as the state field of weld"


def ar6_link(d):
    plain(d, "old_wps", type="link", to="wps")
    return "a link is archived"


def ar7_table(d):
    plain(d, "readings", type="table", columns={"point": {"type": "text", "label": LABEL}})
    return "a table is archived"


def ar8_editable_by(d):
    plain(d, "remark", editable_by=["qc_engineer"])
    return "an archived field says who may write it"


def ar9_roles(d):
    plain(d, "checked_by", type="user", roles=["qc_engineer"])
    return "an archived field says whose names it takes"


def ar10_required(d):
    plain(d, "remark", required=True, visible_when={"field": "noi_no", "is": "x"})
    return "a required field is archived"


def ar11_unknown_list(d):
    plain(d, "colour", type="choice", options="colours")
    return "the option list of an archived field is gone"


def ar12_unknown_field(d):
    plain(d, "remark", visible_when={"field": "colour", "is": "x"})
    return "the condition of an archived field asks for a field that is not there"


def ar13_reads_archived(d):
    take_noi_no(d)
    plain(d, "noi_twice", type="computed", formula={"op": "add", "args": ["noi_no", "noi_no"]})
    return "an archived field is worked out from another archived one"


def ar14_other_module(d):
    take_first_rt_status(d)
    del d["record_types"]["welder"]["archived_fields"]["first_rt_status"]["field"]["module"]
    return "an archived field reads what the module of its record type does not require"


def ar15_own_module(d):
    plain(d, "remark", module="weld_log")
    return "an archived field names the module of its own record type"


def ar16_label_language(d):
    plain(d, "remark", label={"tr": "x"})
    return "the label of an archived field lacks a language"


def ar17_without_roles(d):
    take_noi_no(d)
    del d["record_types"]["weld"]["archived_fields"]["noi_no"]["roles"]
    return "the archive does not say who saw the field"


def ar18_entry_not_text(d):
    take_noi_no(d, places=[{"at": ["views", "weld_log_grid", "new_row"], "entry": {"field": "noi_no", "with": ["area"]}}])
    return "the entry of a place is no text"


def ar19_role_without_sees(d):
    take_noi_no(d, roles={"qc_engineer": {"listed": False, "in": []}})
    return "the archive does not say whether a role saw the field"


def ar20_unknown_role_list(d):
    take_noi_no(d, roles={"qc_engineer": {"sees": True, "listed": False, "in": ["records"]}})
    return "a role named the field in a list that is not one of fields"


def role_with(d, **left):
    take_noi_no(d, roles={"qc_engineer": {"sees": True, "listed": False, "in": [], **left}})
    return d["record_types"]["weld"]["archived_fields"]["noi_no"]


def ar21_role_without_listed(d):
    del role_with(d)["roles"]["qc_engineer"]["listed"]
    return "the archive does not say whether a role had a list of what it sees"


def ar22_role_without_in(d):
    del role_with(d)["roles"]["qc_engineer"]["in"]
    return "the archive does not say which lists of a role named the field"


def ar23_role_list_twice(d):
    role_with(d, **{"in": ["hidden_fields", "hidden_fields"]})
    return "a role named the field twice in one list"


def ar24_without_places(d):
    del role_with(d)["places"]
    return "the archive does not say where the field stood"


def ar25_place_nowhere(d):
    take_noi_no(d, places=[{"at": [], "entry": "noi_no"}])
    return "a place has no address"


def ok_archived(d):  # positive: places and roles that are gone, a field added in the project, one of another module
    own = ["views", "weld_log_grid", "columns"]
    take_noi_no(d, places=[
        {"at": own, "entry": "noi_no", "before": "test_package.test_date", "after": "noi_date"},
        {"at": ["views", "gone_form", "sections", 0, "fields"], "entry": "noi_no", "before": "group:gone"},
        {"at": ["imports", "gone_import", "columns"], "key": "NOI no", "entry": "noi_no"},
    ], roles={
        "qc_engineer": {"sees": True, "listed": False, "in": []},
        "role_gone": {"sees": False, "listed": True, "in": ["hidden_fields", "readonly_fields", "visible_fields"]},
    })
    plain(d, "field_0123456789ab", custom=True)
    take_first_rt_status(d)
    d["record_types"]["line"]["archived_fields"] = {}
    return "fields of three origins are archived, with places and roles that are gone"


WELD = "record_types.weld.archived_fields"
IN_USE = "is archived, and 'weld' has a field, a field group, a group item or a name of the engine called that"
ARCHIVED_EXPECT: dict[Callable, str] = {
    ar1_live_field: f"{WELD}.noi_date: 'noi_date' {IN_USE}",
    ar2_live_group: f"{WELD}.ndt: 'ndt' {IN_USE}",
    ar3_live_group_item: f"{WELD}.rt: 'rt' {IN_USE}",
    ar4_engine_name: f"{WELD}.version: 'version' {IN_USE}",
    ar5_state_field: f"{WELD}.inspection_state: 'inspection_state' {IN_USE}",
    ar6_link: f"{WELD}.old_wps: a link field cannot be archived",
    ar7_table: f"{WELD}.readings: a table field cannot be archived",
    ar8_editable_by: f"{WELD}.remark: a field with 'editable_by' cannot be archived",
    ar9_roles: f"{WELD}.checked_by: a field with 'roles' cannot be archived",
    ar10_required: f"{WELD}.remark: a required field cannot be archived",
    ar11_unknown_list: f"{WELD}.colour: unknown option list 'colours'",
    ar12_unknown_field: f"{WELD}.remark.visible_when.field: 'colour' is not a field of 'weld' (path 'colour')",
    ar13_reads_archived: f"{WELD}.noi_twice.formula: 'noi_no' is not a field of 'weld' (path 'noi_no')",
    ar14_other_module: "record_types.welder.archived_fields.first_rt_status: module 'welding_resources' (package 'welding') references option list",
    ar15_own_module: f"{WELD}.remark.module: field names its own record type's module 'weld_log'",
    ar16_label_language: f"{WELD}.remark.field.label: missing label language(s) ['en']",
    ar17_without_roles: "record_types/weld/archived_fields/noi_no: 'roles' is a required property",
    ar18_entry_not_text: "record_types/weld/archived_fields/noi_no/places/0/entry:",
    ar19_role_without_sees: "record_types/weld/archived_fields/noi_no/roles/qc_engineer: 'sees' is a required property",
    ar20_unknown_role_list: "record_types/weld/archived_fields/noi_no/roles/qc_engineer/in/0: 'records' is not one of",
    ar21_role_without_listed: "record_types/weld/archived_fields/noi_no/roles/qc_engineer: 'listed' is a required property",
    ar22_role_without_in: "record_types/weld/archived_fields/noi_no/roles/qc_engineer: 'in' is a required property",
    ar23_role_list_twice: "record_types/weld/archived_fields/noi_no/roles/qc_engineer/in: ['hidden_fields', 'hidden_fields'] has non-unique elements",
    ar24_without_places: "record_types/weld/archived_fields/noi_no: 'places' is a required property",
    ar25_place_nowhere: "record_types/weld/archived_fields/noi_no/places/0/at: [] should be non-empty",
}
