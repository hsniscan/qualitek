#!/usr/bin/env python3
"""Compose one flat project definition from a project skeleton and package folders (decision 0002).

Usage:
  python tools/compose.py packages/example.project.json
  python tools/compose.py packages/example.project.json --packages core,welding
  python tools/compose.py packages/example.project.json --out some/where.json

A package is a folder packages/<id>/ with package.json (header, roles, extend_roles) and one
<module>.json per module. Every file is a fragment with the top-level keys of
schema/package.schema.json; the fragments are merged (maps: union, repeated id = error;
lists: concatenated) and the merged package is validated against that schema.

Composition: check package requires (missing package, wrong major version, cycle -> error),
copy every package's parts into the definition (id collision -> error), then apply
extend_record_types (added fields and party access paths get 'module'; for add_to_views / add_to_filters the view
gets an 'extensions' entry {module, fields, filters}; the view's own content is never changed) and
extend_roles (grants are only added; see visible_list_problems for visible_fields), and record project.packages.
The output (default packages/_build/<name>.definition.json) is derived, never edited by hand.
Exit code 0 on success, 1 on any error.
"""
from __future__ import annotations

import argparse
import copy
import json
import os
import sys
from dataclasses import dataclass
from typing import Any, Iterable

try:
    from jsonschema import Draft202012Validator
    from referencing import Registry, Resource
except ImportError:  # pragma: no cover
    sys.exit("jsonschema >= 4.18 is required: pip install jsonschema")

from engine_fields import ALWAYS_RETURNED, ENGINE_FIELDS, workflow_field_module
from parts import INNER_PARTS, iter_parts
from role_fields import FIELD_LISTS

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, ".."))
SCHEMA_DIR = os.path.join(ROOT, "schema")
DEFAULT_PACKAGES_DIR = os.path.join(ROOT, "packages")
DEFAULT_BUILD_DIR = os.path.join(DEFAULT_PACKAGES_DIR, "_build")

HEADER_FILE = "package.json"
MAP_SECTIONS = ("modules", "option_lists", "record_types", "metrics", "views", "imports", "templates",
                "settings", "groupings", "lists", "roles")
LIST_SECTIONS = ("extend_record_types", "rules", "schedules", "data_sources", "extend_roles")
PROJECT_MAPS = ("settings", "groupings", "lists")          # package top level -> project.<x>
DEFINITION_MAPS = ("modules", "option_lists", "record_types", "metrics", "views", "imports", "templates", "roles")
ID_LISTS = ("rules", "schedules", "data_sources")           # list sections whose items carry 'id'
SECTION_ORDER = ("schema_version", "project", "modules", "option_lists", "record_types", "workflows", "rules",
                 "metrics", "views", "imports", "templates", "scene", "roles", "schedules", "data_sources")


class ComposeError(Exception):
    """Raised with a list of readable problems."""

    def __init__(self, problems: Iterable[str]):
        self.problems = list(problems)
        super().__init__("\n".join(self.problems))


@dataclass(frozen=True)
class Package:
    id: str
    folder: str
    content: dict[str, Any]

    @property
    def header(self) -> dict[str, Any]:
        return self.content["package"]

    @property
    def module_ids(self) -> set[str]:
        return set(self.content.get("modules", {}))


# ----------------------------------------------------------------------------- io
def reject_duplicate_keys(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    keys = [k for k, _ in pairs]
    dup = sorted({k for k in keys if keys.count(k) > 1})
    if dup:
        raise ValueError(f"duplicate key(s) {dup}")
    return dict(pairs)


def read_json(path: str) -> Any:
    try:
        with open(path, encoding="utf-8") as fh:
            return json.load(fh, object_pairs_hook=reject_duplicate_keys)
    except OSError as e:
        raise ComposeError([f"{path}: cannot read file ({e.strerror})"])
    except ValueError as e:  # JSONDecodeError and duplicate keys
        raise ComposeError([f"{path}: invalid JSON ({e})"])


def write_json(path: str, data: Any) -> None:
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
        fh.write("\n")


def package_validator() -> Draft202012Validator:
    definition = read_json(os.path.join(SCHEMA_DIR, "definition.schema.json"))
    package = read_json(os.path.join(SCHEMA_DIR, "package.schema.json"))
    registry = Registry().with_resources([
        (definition["$id"], Resource.from_contents(definition)),
        (package["$id"], Resource.from_contents(package)),
    ])
    return Draft202012Validator(package, registry=registry)


# ----------------------------------------------------------------------------- package loading
def merge_fragment(acc: dict[str, Any], frag: dict[str, Any], origin: dict[tuple, str], fname: str) -> tuple[dict, list[str]]:
    """Return a new merged package object; acc and frag are not changed."""
    out = {k: copy.copy(v) if isinstance(v, (dict, list)) else v for k, v in acc.items()}
    problems: list[str] = []
    for key, value in frag.items():
        if key == "package":
            if "package" in out:
                problems.append(f"{fname}: 'package' header may appear only in {HEADER_FILE}")
            out["package"] = value
        elif key in MAP_SECTIONS:
            target = dict(out.get(key, {}))
            for pid, part in value.items():
                if pid in target:
                    problems.append(f"{fname}: {key}.{pid} already defined in {origin[(key, pid)]}")
                    continue
                target[pid] = part
                origin[(key, pid)] = fname
            out[key] = target
        elif key in LIST_SECTIONS:
            out[key] = list(out.get(key, [])) + list(value)
        elif key == "workflows":
            target = dict(out.get("workflows", {}))
            for wid, wf in value.items():
                if wid == "inspection_plans":
                    target["inspection_plans"] = list(target.get("inspection_plans", [])) + list(wf)
                elif wid in target:
                    problems.append(f"{fname}: workflows.{wid} already defined in {origin[('workflows', wid)]}")
                else:
                    target[wid] = wf
                    origin[("workflows", wid)] = fname
            out["workflows"] = target
        elif key == "scene":
            scene = dict(out.get("scene", {}))
            for sk, items in value.items():
                scene[sk] = list(scene.get(sk, [])) + list(items) if isinstance(items, list) else items
            out["scene"] = scene
        else:
            problems.append(f"{fname}: unknown top-level key '{key}'")
    return out, problems


def module_file_order(folder: str, names: list[str]) -> list[str]:
    """package.json first, then module files by the module's 'order', then by name."""
    def key(name: str) -> tuple:
        frag = read_json(os.path.join(folder, name))
        mods = frag.get("modules") if isinstance(frag, dict) else None
        orders = [m.get("order", 10**6) for m in mods.values() if isinstance(m, dict)] if isinstance(mods, dict) else []
        return (min(orders) if orders else 10**6, name)
    return sorted(names, key=key)


def load_package(packages_dir: str, pid: str, validator: Draft202012Validator) -> Package:
    folder = os.path.join(packages_dir, pid)
    if not os.path.isdir(folder):
        raise ComposeError([f"package '{pid}': folder {folder} not found"])
    names = [n for n in os.listdir(folder) if n.endswith(".json")]
    if HEADER_FILE not in names:
        raise ComposeError([f"package '{pid}': {HEADER_FILE} missing in {folder}"])
    ordered = [HEADER_FILE] + module_file_order(folder, [n for n in names if n != HEADER_FILE])
    merged: dict[str, Any] = {}
    origin: dict[tuple, str] = {}
    problems: list[str] = []
    for name in ordered:
        frag = read_json(os.path.join(folder, name))
        if not isinstance(frag, dict):
            problems.append(f"{pid}/{name}: top level must be an object")
            continue
        problems += check_module_file(pid, name, frag)
        merged, more = merge_fragment(merged, frag, origin, f"{pid}/{name}")
        problems += more
    problems += schema_problems(validator, merged, f"package '{pid}'")
    if not problems:
        problems += check_package(pid, merged)
    if problems:
        raise ComposeError(problems)
    return Package(pid, folder, merged)


def check_module_file(pid: str, name: str, frag: dict[str, Any]) -> list[str]:
    if name == HEADER_FILE:
        extra = set(frag) - {"package", "roles", "extend_roles"}
        return [f"{pid}/{name}: may hold only package, roles, extend_roles (found {sorted(extra)})"] if extra else []
    mid = name[:-5]
    mods = frag.get("modules", {})
    if set(mods) != {mid}:
        return [f"{pid}/{name}: must define exactly module '{mid}' (found {sorted(mods)})"]
    if "package" in frag or "roles" in frag or "extend_roles" in frag:
        return [f"{pid}/{name}: package, roles and extend_roles belong in {HEADER_FILE}"]
    return []


def schema_problems(validator: Draft202012Validator, data: Any, what: str) -> list[str]:
    out = []
    for e in sorted(validator.iter_errors(data), key=lambda x: list(x.absolute_path)):
        best = min(e.context, key=lambda c: (-len(c.absolute_path), c.message)) if e.context else e
        loc = "/".join(str(p) for p in best.absolute_path) or "$"
        out.append(f"[schema] {what}: {loc}: {best.message[:300]}")
    return out


def custom_fields(node: Any, path: str) -> list[str]:
    """Where a field or an option list says it was added in a project (decision 0031 §3), at any depth, in the order of the ids."""
    if isinstance(node, list):
        return [x for i, item in enumerate(node) for x in custom_fields(item, f"{path}[{i}]")]
    if not isinstance(node, dict):
        return []
    own = [path] if node.get("custom") is True else []
    return own + [x for key in sorted(node) for x in custom_fields(node[key], f"{path}.{key}")]


def check_package(pid: str, pkg: dict[str, Any]) -> list[str]:
    problems = []
    hdr = pkg["package"]
    if hdr["id"] != pid:
        problems.append(f"package '{pid}': header id is '{hdr['id']}'")
    mods = set(pkg.get("modules", {}))
    for mid, m in pkg.get("modules", {}).items():
        if m["package"] != pid:
            problems.append(f"package '{pid}': module '{mid}' names package '{m['package']}'")
    for part_id, part in iter_parts(pkg):
        if part_id[0] not in INNER_PARTS and part.get("module") not in mods:
            problems.append(f"package '{pid}': {part_id[0]}.{part_id[1]} names module '{part.get('module')}', not a module of this package")
    for rid, role in pkg.get("roles", {}).items():
        if role["package"] != pid:
            problems.append(f"package '{pid}': role '{rid}' names package '{role['package']}'")
    for i, ext in enumerate(pkg.get("extend_record_types", [])):
        if ext["module"] not in mods:
            problems.append(f"package '{pid}': extend_record_types[{i}].module '{ext['module']}' is not a module of this package")
    for section, what in (("record_types", "field"), ("extend_record_types", "field"), ("option_lists", "list")):
        for where in custom_fields(pkg.get(section), section):
            problems.append(f"package '{pid}': {where}: 'custom' marks a {what} added in a project; a package cannot carry it")
    for rt, r in pkg.get("record_types", {}).items():
        if "archived_fields" in r:
            problems.append(f"package '{pid}': record_types.{rt}: 'archived_fields' holds fields removed in a project; a package cannot carry it")
        if "card_layout" in r:
            problems.append(f"package '{pid}': record_types.{rt}: 'card_layout' is how a card was arranged in a project; a package cannot carry it")
    for vid, v in pkg.get("views", {}).items():
        if "layout" in v:
            problems.append(f"package '{pid}': views.{vid}: 'layout' is how a table was arranged in a project; a package cannot carry it")
    return problems


# ----------------------------------------------------------------------------- dependency order
def install_order(packages: dict[str, Package], requested: list[str]) -> list[str]:
    problems = []
    for pid in requested:
        for dep, major in packages[pid].header.get("requires", {}).items():
            if dep not in packages:
                problems.append(f"package '{pid}' requires '{dep}', which is not being installed")
            elif packages[dep].header["version"].split(".")[0] != major:
                problems.append(f"package '{pid}' requires '{dep}' major version {major}, found {packages[dep].header['version']}")
    if problems:
        raise ComposeError(problems)
    order: list[str] = []
    state: dict[str, int] = {}

    def visit(pid: str, path: list[str]) -> None:
        if state.get(pid) == 2:
            return
        if state.get(pid) == 1:
            cycle = path[path.index(pid):] + [pid]
            raise ComposeError([f"package dependency cycle: {' -> '.join(cycle)}"])
        state[pid] = 1
        for dep in packages[pid].header.get("requires", {}):
            visit(dep, path + [pid])
        state[pid] = 2
        order.append(pid)

    for pid in requested:
        visit(pid, [])
    return order


def requires_closure(packages_dir: str, pid: str) -> list[str]:
    """pid followed by every package it requires, directly or indirectly, whose folder exists.
    Missing ones are left out so install_order() reports them as missing."""
    seen: list[str] = []
    todo = [pid]
    while todo:
        cur = todo.pop(0)
        if cur in seen:
            continue
        seen.append(cur)
        header_path = os.path.join(packages_dir, cur, HEADER_FILE)
        if not os.path.exists(header_path):
            continue
        content = read_json(header_path)
        header = content.get("package") if isinstance(content, dict) else None
        requires = header.get("requires") if isinstance(header, dict) else None
        if isinstance(requires, dict):
            todo += [d for d in requires if os.path.isdir(os.path.join(packages_dir, d))]
    return seen


# ----------------------------------------------------------------------------- composition
def empty_definition(skeleton: dict[str, Any]) -> dict[str, Any]:
    proj = skeleton["project"]
    scene = skeleton.get("scene", {})
    return {
        "schema_version": skeleton.get("schema_version", 1),
        "project": {"name": proj["name"], "languages": list(proj["languages"]),
                    "parties": copy.deepcopy(proj.get("parties", [])), "packages": {},
                    "settings": {}, "groupings": {}, "lists": {}},
        "modules": {}, "option_lists": {}, "record_types": {}, "workflows": {}, "rules": [], "metrics": {},
        "views": {}, "imports": {}, "templates": {},
        "scene": {**{k: copy.deepcopy(v) for k, v in scene.items() if k in ("origin", "ground")},
                  "sources": [], "layers": []},
        "roles": {}, "schedules": [], "data_sources": [],
    }


def add_map(target: dict, items: dict, where: str, owner: dict, pid: str) -> tuple[dict, list[str]]:
    out, problems = dict(target), []
    for xid, part in items.items():
        if xid in out:
            problems.append(f"id collision: {where}.{xid} from package '{pid}' already installed by package '{owner[(where, xid)]}'")
            continue
        out[xid] = copy.deepcopy(part)
        owner[(where, xid)] = pid
    return out, problems


def add_list(target: list, items: list, where: str, owner: dict, pid: str) -> tuple[list, list[str]]:
    out, problems = list(target), []
    for part in items:
        xid = part.get("id")
        if xid is not None and (where, xid) in owner:
            problems.append(f"id collision: {where}.{xid} from package '{pid}' already installed by package '{owner[(where, xid)]}'")
            continue
        if xid is not None:
            owner[(where, xid)] = pid
        out.append(copy.deepcopy(part))
    return out, problems


def install_parts(defn: dict, pkg: Package, owner: dict) -> tuple[dict, list[str]]:
    c, problems = pkg.content, []
    out = {**defn, "project": dict(defn["project"]), "scene": dict(defn["scene"])}
    for sec in DEFINITION_MAPS:
        out[sec], p = add_map(out[sec], c.get(sec, {}), sec, owner, pkg.id)
        problems += p
    for sec in PROJECT_MAPS:
        out["project"][sec], p = add_map(out["project"][sec], c.get(sec, {}), f"project.{sec}", owner, pkg.id)
        problems += p
    wfs = {k: v for k, v in c.get("workflows", {}).items() if k != "inspection_plans"}
    plans = c.get("workflows", {}).get("inspection_plans", [])
    base_wf = {k: v for k, v in out["workflows"].items() if k != "inspection_plans"}
    merged_wf, p = add_map(base_wf, wfs, "workflows", owner, pkg.id)
    problems += p
    merged_plans, p = add_list(out["workflows"].get("inspection_plans", []), plans, "workflows.inspection_plans", owner, pkg.id)
    problems += p
    out["workflows"] = {**merged_wf, **({"inspection_plans": merged_plans} if merged_plans else {})}
    for sec in ID_LISTS:
        out[sec], p = add_list(out[sec], c.get(sec, []), sec, owner, pkg.id)
        problems += p
    for sk in ("sources", "layers"):
        out["scene"][sk], p = add_list(out["scene"][sk], c.get("scene", {}).get(sk, []), f"scene.{sk}", owner, pkg.id)
        problems += p
    out["project"]["packages"] = {**out["project"]["packages"], pkg.id: {
        "version": pkg.header["version"], "kind": pkg.header["kind"], "label": copy.deepcopy(pkg.header["label"]),
        "requires": dict(pkg.header.get("requires", {}))}}
    return out, problems


def field_with_module(field: dict, module: str) -> dict:
    out = {}
    for k, v in field.items():
        if k == "module":
            continue
        out[k] = copy.deepcopy(v)
        if k == "label":
            out["module"] = module
    if "module" not in out:
        out = {"module": module, **out}
    return out


def view_extension(view: dict, module: str, fields: list[str], filters: list[str]) -> dict:
    """New view with {module, fields, filters} added to its 'extensions' (merged into the last entry of the same module)."""
    entries = [dict(e) for e in view.get("extensions", [])]
    if entries and entries[-1]["module"] == module:
        last = entries.pop()
        fields = list(last.get("fields", [])) + fields
        filters = list(last.get("filters", [])) + filters
    entry = {"module": module, "fields": fields, **({"filters": filters} if filters else {})}
    return {**view, "extensions": entries + [entry]}


def paths_with_module(paths: list[dict], module: str) -> list[dict]:
    """Copies of added party access paths carrying the module that added them (decision 0014)."""
    return [{"module": module, **{k: copy.deepcopy(v) for k, v in p.items() if k != "module"}} for p in paths]


def extended_record_type(r: dict, ext: dict) -> dict:
    """New record type with the extension's fields and paths appended."""
    mid, out = ext["module"], r
    if "fields" in ext:
        out = {**out, "fields": {**r["fields"], **{f: field_with_module(fd, mid) for f, fd in ext["fields"].items()}}}
    if "party_access" in ext:
        access = r.get("party_access", {})
        via = list(access.get("via", [])) + paths_with_module(ext["party_access"]["via"], mid)
        out = {**out, "party_access": {**access, "via": via}}
    return out


def add_fields_to_views(w: str, views: dict, ext: dict) -> tuple[dict, list[str]]:
    """Return new views with the extension recorded in each named view's 'extensions' list."""
    out, problems, fields = dict(views), [], list(ext.get("fields", {}))
    in_views, in_filters = ext.get("add_to_views", []), ext.get("add_to_filters", [])
    if not fields and (in_views or in_filters):
        return out, [f"{w}: add_to_views and add_to_filters need 'fields'"]
    for vid in [v for v in in_filters if v not in in_views]:
        problems.append(f"{w}: add_to_filters view '{vid}' must also be listed in add_to_views")
    for vid in in_views:
        view = out.get(vid)
        if view is None:
            problems.append(f"{w}: add_to_views names unknown view '{vid}'")
        elif view.get("record_type") != ext["record_type"]:
            problems.append(f"{w}: add_to_views: view '{vid}' shows '{view.get('record_type')}', not '{ext['record_type']}'")
        elif view.get("type") not in ("grid", "form", "detail"):
            problems.append(f"{w}: add_to_views: view '{vid}' of type '{view.get('type')}' cannot take added fields")
        elif vid in in_filters and view.get("type") != "grid":
            problems.append(f"{w}: add_to_filters needs a grid view, '{vid}' is '{view.get('type')}'")
        else:
            out[vid] = view_extension(view, ext["module"], fields, fields if vid in in_filters else [])
    return out, problems


def apply_record_extensions(defn: dict, pkg: Package) -> tuple[dict, list[str]]:
    problems = []
    rts, views = dict(defn["record_types"]), dict(defn["views"])
    allowed_pkgs = {pkg.id} | set(pkg.header.get("requires", {}))
    for i, ext in enumerate(pkg.content.get("extend_record_types", [])):
        w = f"package '{pkg.id}': extend_record_types[{i}]"
        rt, mid = ext["record_type"], ext["module"]
        if rt not in rts:
            problems.append(f"{w}: record type '{rt}' is not installed")
            continue
        rt_module = rts[rt]["module"]
        rt_pkg = defn["modules"][rt_module]["package"]
        if rt_pkg not in allowed_pkgs:
            problems.append(f"{w}: record type '{rt}' belongs to package '{rt_pkg}', which '{pkg.id}' does not require")
            continue
        if rt_module not in defn["modules"][mid].get("requires", []):
            problems.append(f"{w}: module '{mid}' extends '{rt}' of module '{rt_module}' without requiring it")
        existing = set(rts[rt].get("fields", {})) | set(rts[rt].get("field_groups", {}))
        clash = sorted(set(ext.get("fields", {})) & existing)
        if clash:
            problems.append(f"{w}: fields {clash} already exist on '{rt}' (extensions may only add)")
            continue
        rts[rt] = extended_record_type(rts[rt], ext)
        views, more = add_fields_to_views(w, views, ext)
        problems += more
    return {**defn, "record_types": rts, "views": views}, problems


def apply_role_extensions(defn: dict, pkg: Package) -> tuple[dict, list[str]]:
    problems = []
    roles, before = dict(defn["roles"]), defn["roles"]  # before: the roles without this package's grants
    own_modules = pkg.module_ids
    own_rts = {rt for rt, r in defn["record_types"].items() if r["module"] in own_modules}
    requires = set(pkg.header.get("requires", {}))
    for i, ext in enumerate(pkg.content.get("extend_roles", [])):
        w = f"package '{pkg.id}': extend_roles[{i}] ({ext['role']})"
        role = roles.get(ext["role"])
        if role is None:
            problems.append(f"{w}: role is not installed")
            continue
        if role["package"] not in requires:
            problems.append(f"{w}: role belongs to package '{role['package']}', which '{pkg.id}' does not require")
            continue
        bad_m = sorted(set(ext.get("modules", [])) - own_modules)
        bad_r = sorted(set(ext.get("records", {})) - own_rts)
        if bad_m:
            problems.append(f"{w}: modules {bad_m} are not modules of '{pkg.id}'")
        if bad_r:
            problems.append(f"{w}: records {bad_r} are not record types of '{pkg.id}'")
        for name in FIELD_LISTS:
            problems += owned_field_problems(w, defn, name, ext.get(name, {}), own_modules)
        problems += visible_list_problems(w, before[ext["role"]], role, ext)
        if bad_m or bad_r:
            continue
        roles[ext["role"]] = extend_role(role, ext)
    return {**defn, "roles": roles}, problems


def field_path_module(defn: dict, rt: str, path: str) -> str | None:
    """Module that owns the field a role's field list names (the head of the path), or None when it is unknown.
    State, held_by and step fields belong to their workflow's module, the other engine fields and field groups to the
    record type's. The inner part of the path is checked by the validator (role_fields.py)."""
    r, head = defn["record_types"][rt], path.split(".")[0]
    if head in r["fields"]:
        return r["fields"][head].get("module", r["module"])
    if head in r.get("field_groups", {}) or head in ENGINE_FIELDS or head in ALWAYS_RETURNED:
        return r["module"]
    return workflow_field_module(defn["workflows"], rt, head)


FIELD_LIST_WORD = {"hidden_fields": "hidden", "readonly_fields": "read-only", "visible_fields": "visible"}


def owned_field_problems(w: str, defn: dict, name: str, lists: dict, own_modules: set[str]) -> list[str]:
    out = []
    for rt, fields in lists.items():
        if rt not in defn["record_types"]:
            out.append(f"{w}: {name} names unknown record type '{rt}'")
            continue
        for f in fields:
            if field_path_module(defn, rt, f) not in own_modules:
                out.append(f"{w}: {FIELD_LIST_WORD[name]} field '{rt}.{f}' is not a field owned by this package")
    return out


def visible_list_problems(w: str, before: dict, role: dict, ext: dict) -> list[str]:
    """visible_fields hides everything it does not list, so opening it on a record type the role already reads would
    take a grant away: only the package that gives the role its 'read' opens the list, others add to an open one."""
    out = []
    for rt in ext.get("visible_fields", {}):
        if rt in role.get("visible_fields", {}):
            continue
        granted = role.get("records", {}).get(rt, []) + ext.get("records", {}).get(rt, [])
        if "read" in before.get("records", {}).get(rt, []):
            out.append(f"{w}: visible_fields for '{rt}' would narrow the 'read' that role '{ext['role']}' already has")
        elif "read" not in granted:
            out.append(f"{w}: visible_fields for '{rt}' opens a list, but this package gives role '{ext['role']}' "
                       f"no 'read' on it")
    return out


def extend_role(role: dict, ext: dict) -> dict:
    modules = list(role.get("modules", [])) + [m for m in ext.get("modules", []) if m not in role.get("modules", [])]
    records = {k: list(v) for k, v in role.get("records", {}).items()}
    for rt, perms in ext.get("records", {}).items():
        records[rt] = records.get(rt, []) + [p for p in perms if p not in records.get(rt, [])]
    out = {**role, "modules": modules, "records": records}
    for name in FIELD_LISTS:
        if ext.get(name):
            merged = {k: list(v) for k, v in role.get(name, {}).items()}
            for rt, fl in ext[name].items():
                merged[rt] = merged.get(rt, []) + [f for f in fl if f not in merged.get(rt, [])]
            out[name] = merged
    return out


def finish(defn: dict) -> dict:
    proj = {k: v for k, v in defn["project"].items() if v or k in ("settings", "parties", "packages")}
    out = {**defn, "project": proj}
    return {k: out[k] for k in SECTION_ORDER if k in out}


def compose(skeleton: dict, packages_dir: str, requested: list[str]) -> dict:
    validator = package_validator()
    problems, packages = [], {}
    for pid in requested:
        try:
            packages[pid] = load_package(packages_dir, pid, validator)
        except ComposeError as e:
            problems += e.problems
    if problems:
        raise ComposeError(problems)
    order = install_order(packages, requested)
    defn, owner = empty_definition(skeleton), {}
    for pid in order:
        defn, p = install_parts(defn, packages[pid], owner)
        problems += p
    if problems:
        raise ComposeError(problems)
    for pid in order:
        defn, p = apply_record_extensions(defn, packages[pid])
        problems += p
        defn, p = apply_role_extensions(defn, packages[pid])
        problems += p
    if problems:
        raise ComposeError(problems)
    return finish(defn)


# ----------------------------------------------------------------------------- cli
def check_skeleton(sk: Any, path: str) -> list[str]:
    if not isinstance(sk, dict):
        return [f"{path}: top level must be an object"]
    problems = []
    proj = sk.get("project")
    if not isinstance(proj, dict) or not proj.get("name") or not proj.get("languages"):
        problems.append(f"{path}: project.name and project.languages are required")
    pk = sk.get("packages")
    if not isinstance(pk, list) or not pk or not all(isinstance(x, str) for x in pk):
        problems.append(f"{path}: 'packages' must be a non-empty list of package ids")
    elif len(set(pk)) != len(pk):
        problems.append(f"{path}: 'packages' lists a package twice")
    extra = set(sk) - {"schema_version", "project", "scene", "packages"}
    if extra:
        problems.append(f"{path}: unknown top-level keys {sorted(extra)}")
    if isinstance(proj, dict):
        bad = set(proj) - {"name", "languages", "parties"}
        if bad:
            problems.append(f"{path}: project may hold only name, languages, parties (found {sorted(bad)})")
    if isinstance(sk.get("scene"), dict) and set(sk["scene"]) - {"origin", "ground"}:
        problems.append(f"{path}: scene may hold only origin and ground")
    return problems


def default_out(skeleton_path: str, subset: list[str] | None) -> str:
    stem = os.path.basename(skeleton_path)
    for suffix in (".project.json", ".json"):
        if stem.endswith(suffix):
            stem = stem[: -len(suffix)]
            break
    if subset:
        stem = f"{stem}.{'+'.join(subset)}"
    return os.path.join(DEFAULT_BUILD_DIR, f"{stem}.definition.json")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("skeleton", help="project skeleton, e.g. packages/example.project.json")
    ap.add_argument("--packages", help="comma-separated subset of package ids to install (default: the skeleton's list)")
    ap.add_argument("--packages-dir", default=DEFAULT_PACKAGES_DIR)
    ap.add_argument("--out", help="output path (default: packages/_build/<name>.definition.json)")
    a = ap.parse_args(argv)
    try:
        skeleton = read_json(a.skeleton)
        problems = check_skeleton(skeleton, a.skeleton)
        if problems:
            raise ComposeError(problems)
        subset = [x.strip() for x in a.packages.split(",") if x.strip()] if a.packages else None
        requested = subset or list(skeleton["packages"])
        result = compose(skeleton, a.packages_dir, requested)
    except ComposeError as e:
        print(f"FAILED: {len(e.problems)} problem(s)")
        for p in e.problems:
            print("  - " + p)
        return 1
    out = a.out or default_out(a.skeleton, subset)
    write_json(out, result)
    counts = {k: len(result[k]) for k in ("modules", "record_types", "rules", "metrics", "views", "roles")}
    print(f"OK: wrote {os.path.relpath(out)} from packages {list(result['project']['packages'])} {counts}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
