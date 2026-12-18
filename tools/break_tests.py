#!/usr/bin/env python3
"""Deliberately break definitions and packages in temporary copies and confirm validate.py catches each break
with the intended check (asserted on the error message, not only on the exit code).

Definition breaks mutate packages/_build/example.definition.json (composed first with tools/compose.py).
Package breaks mutate a temporary copy of packages/ and run validate.py --package on it."""
from __future__ import annotations

import copy, json, os, shutil, subprocess, sys, tempfile
from typing import Callable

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


def ok_actor_columns(d):  # positive: engine actor fields usable in grid columns, filters and conditions
    v = d["views"]["weld_log_grid"]
    v["columns"].append("welding_approved_by")
    v["filters"].append("fitup_approved_at")
    v["saved_filters"].append({"label": LABEL, "where": {"field": "welding_submitted_by", "is_not": None}})
    return "weld_log_grid shows welding_approved_by, filters on fitup_approved_at, saved filter on welding_submitted_by"


POSITIVE = [ok_role_grant, ok_actor_columns]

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
    return "piping", "piping requires core 2, core is 1.0.0"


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


PKG_EXPECT: dict[Callable, str] = {
    p1: "package 'welding' requires 'tank', which is not being installed",
    p2: "id collision: views.ncr_grid from package 'welding' already installed by package 'core'",
    p3: "fields ['description'] already exist on 'ncr' (extensions may only add)",
    p4: "package dependency cycle:",
    p5: "package 'piping' requires 'core' major version 2, found 1.0.0",
    p6: "modules ['ncr'] are not modules of 'piping'",
    p7: "record type 'weld' belongs to package 'piping', which 'welding' does not require",
    p8: "site_data.json: invalid JSON (duplicate key(s) ['views'])",
    p9: "core/site_data.json: top level must be an object",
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


def run_definition_breaks(base: dict, tmp: str) -> bool:
    ok = True
    for fn, needle in DEF_EXPECT.items():
        d = copy.deepcopy(base)
        desc = fn(d)
        path = os.path.join(tmp, f"{fn.__name__}.json")
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(d, fh, ensure_ascii=False)
        ok &= show(fn.__name__, desc, run_validate([path]), needle)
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
        p = run_validate([path])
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
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
