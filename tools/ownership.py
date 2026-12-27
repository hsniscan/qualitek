"""Ownership and reference-direction checks for a composed project definition (decision 0002).

OwnershipValidator extends validate.Validator. The base validator reports every field path it resolves
(each hop: record type, field, reverse hop) and every setting, role and recipient-list reference through
Validator.note(); this module records those notes and adds the id references that the base checks look
up directly (option lists, workflows, views, metrics, templates, imports, rules, groupings, scene sources)
by walking each part's own keys. With both, it checks:

1. ownership: every part names an existing module; modules and roles name an installed package (a role without
   'package' was made in the project, decision 0014); menu entries are grid/queue/dashboard/matrix/scene views owned
   by the module; a field or party access path carrying 'module' names a module other than its record type's, which
   requires the record type's module;
2. the reference rule, without exceptions: a part (or a field with its own module) references only its own module
   or modules in its module's 'requires'; a party access path is a part of its own. A view's 'extensions' entries are checked as parts of their own module;
3. module 'requires': ids exist and point only within the package or toward a package the package requires;
   project.packages requires are installed, major versions match and are acyclic;
4. roles: parts reference roles of their own package or of a required package. Role grants (modules, records,
   field lists) belong to their target and are not direction-checked (existence is checked by the base validator);
5. duplicate ids in every list of objects with an 'id', and ids with whitespace or a control character (id_checks.py).
"""
from __future__ import annotations

import re
from typing import Any, Iterable, Iterator

from id_checks import bad_id_message, bad_ids, duplicate_ids
from lookups import match_field, row_fields
from engine_fields import workflow_field_module
from parts import INNER_PARTS, Part, archived_fields, iter_parts, part_where
from validate import Validator

Ref = tuple  # ('rt', X) | ('field', rt, key) | ('step', step_id) | (kind, id) for the other kinds below
MENU_VIEW_TYPES = ("grid", "queue", "dashboard", "matrix", "scene")

SECTION_OF_KIND = {
    "rt": "record_types", "ol": "option_lists", "wf": "workflows", "view": "views", "metric": "metrics",
    "tpl": "templates", "imp": "imports", "rule": "rules", "setting": "settings", "grouping": "groupings",
    "list": "lists", "source": "scene_sources", "layer": "scene_layers",
}
KIND_LABEL = {
    "rt": "record type", "field": "field", "ol": "option list", "wf": "workflow", "view": "view", "metric": "metric",
    "tpl": "template", "imp": "import", "rule": "rule", "setting": "setting", "grouping": "grouping",
    "list": "recipient list", "source": "scene source", "layer": "scene layer", "role": "role", "step": "workflow step",
}
# keys whose string values (or list items) are ids of the given kind
ID_KEYS = {
    "rt": {"record_type", "related", "archive_to", "table", "create", "assign", "output", "parent", "target"},
    "ol": {"options", "repeat_over", "over", "reason_list"},
    "wf": {"workflow", "queue"},
    "view": {"form"},
    "metric": {"metric", "cards", "inputs"},
    "tpl": {"template"},
    "imp": {"imports"},
    "rule": {"actions", "rule"},
    "layer": {"layers", "default_layer"},
}
ID_PREFIXES = (("settings.", "setting"), ("lists.", "list"), ("grouping:", "grouping"),
               ("template:", "tpl"), ("metric:", "metric"))
WHERE_SPLIT = re.compile(r"[.\[\]]+")


# ----------------------------------------------------------------------------- parts
def where_to_part(where: str) -> Part | None:
    """Map a validator location ('views.ncr_grid.columns[3]') to the part that owns it."""
    s = [x for x in WHERE_SPLIT.split(where) if x]
    if len(s) < 2:
        return None
    if s[0] == "record_types":
        if len(s) >= 4 and s[2] in ("fields", "field_groups", "archived_fields"):
            return ("field", s[1], s[3])
        if len(s) >= 5 and s[2] == "party_access" and s[3] == "via":
            return ("via", s[1], int(s[4]))
        return ("record_types", s[1])
    if s[0] == "workflows" and s[1] == "inspection_plans":
        return ("inspection_plans", int(s[2])) if len(s) > 2 and s[2].isdigit() else None
    if s[0] == "project":
        return (s[1], s[2]) if len(s) >= 3 and s[1] in ("settings", "groupings", "lists") else None
    if s[0] == "scene":
        return ("scene_" + s[1], s[2]) if len(s) >= 3 else None
    return (s[0], s[1])


# ----------------------------------------------------------------------------- id references by key
def id_refs(node: Any, ids: dict[str, set], key: str | None = None) -> Iterator[Ref]:
    """Id references found in a part's own keys (see ID_KEYS / ID_PREFIXES)."""
    if isinstance(node, dict):
        if node.get("type") == "link" and node.get("to") in ids["rt"]:
            yield ("rt", node["to"])
        for k, v in node.items():
            yield from id_refs(v, ids, k)
    elif isinstance(node, list):
        for x in node:
            yield from id_refs(x, ids, key)
    elif isinstance(node, str):
        for prefix, kind in ID_PREFIXES:
            if node.startswith(prefix) and node[len(prefix):] in ids[kind]:
                yield (kind, node[len(prefix):])
        for kind, keys in ID_KEYS.items():
            if key in keys and node in ids[kind]:
                yield (kind, node)


def direct_field_refs(part: Part, sub: dict) -> Iterator[Ref]:
    """Field names the base checks look up directly on a known record type (not through resolve())."""
    if part[0] == "record_types":
        rt = part[1]
        names = list(sub.get("key", [])) + [sub.get("party_field"), sub.get("party_access", {}).get("field")] + \
            [v for v in sub.get("measures", {}).values() if isinstance(v, str)]
        yield from (("field", rt, f) for f in names if f)
    elif part[0] == "rules":
        yield from rule_field_refs(sub)
    elif part[0] == "data_sources":
        yield from (("field", sub.get("record_type"), f) for f in sub.get("fields", []))


def rule_field_refs(rule: dict) -> Iterator[Ref]:
    rt = rule.get("record_type")
    lookup = rule.get("lookup") or {}
    for m in lookup.get("match", []):
        yield ("field", rt, match_field(m))
        yield from (("field", lookup.get("table"), f) for f in row_fields(m))
    if rule.get("exception_field"):
        yield ("field", rt, rule["exception_field"])
    for a in rule.get("do", []):
        if a.get("collect"):
            yield ("field", a.get("create"), a["collect"])
        for k in ("source_field", "target_field"):
            if a.get(k):
                yield ("field", a.get("assign"), a[k])


class OwnershipValidator(Validator):
    """Validator plus the decision-0002 ownership, reference-rule, requires and role checks."""

    def __init__(self, d: dict, role_members: dict[str, int] | None = None):
        self.noted: list[tuple[str, Ref]] = []
        super().__init__(d, role_members)
        self.modules: dict = d.get("modules", {})
        self.packages: dict = d.get("project", {}).get("packages", {})
        self.part_module: dict[Part, str | None] = self.build_part_modules()

    def note(self, where: str, ref: Ref) -> None:
        self.noted.append((where, ref))

    def run(self) -> list[str]:
        super().run()
        self.check_packages()
        self.check_ownership()
        self.check_menus()
        self.check_module_requires()
        self.check_view_extensions()
        self.check_step_forms()
        self.check_references()
        for where, dup in duplicate_ids(self.d):
            self.err(where, f"duplicate id(s) {dup}")
        for where, bad in bad_ids(self.d):
            self.err(where, bad_id_message(bad))
        return self.errors

    # ------------------------------------------------------------------ owner lookup
    def build_part_modules(self) -> dict[Part, str | None]:
        out = {}
        for part, sub in iter_parts(self.d):
            if part[0] == "field":
                out[part] = self.field_module(part[1], part[2])
            elif part[0] == "via":
                out[part] = sub.get("module", self.rt_module(part[1]))
            else:
                out[part] = sub.get("module") if isinstance(sub, dict) else None
        return out

    def rt_module(self, rt: str) -> str | None:
        return self.d.get("record_types", {}).get(rt, {}).get("module")

    def field_module(self, rt: str, key: str) -> str | None:
        r = self.d.get("record_types", {}).get(rt)
        if r is None:
            return None  # built-in record type (step_event) or unknown: reported elsewhere
        fd = r.get("fields", {}).get(key) or archived_fields(r).get(key)
        if fd is not None:
            return fd.get("module", r.get("module"))
        return workflow_field_module(self.workflows, rt, key) or r.get("module")  # else field group or engine field

    def where_of(self, part: Part) -> str:
        """Location of a part; an archived field is not among the fields."""
        if part[0] == "field":
            r = self.d["record_types"][part[1]]
            if part[2] in r.get("archived_fields", {}) and part[2] not in {**r.get("fields", {}), **r.get("field_groups", {})}:
                return f"record_types.{part[1]}.archived_fields.{part[2]}"
        return part_where(part)

    def target_module(self, ref: Ref) -> str | None:
        if ref[0] == "field":
            return self.field_module(ref[1], ref[2])
        if ref[0] == "rt":
            return self.rt_module(ref[1])
        sec = SECTION_OF_KIND.get(ref[0])
        return self.part_module.get((sec, ref[1])) if sec else None

    def package_of(self, module: str | None) -> str | None:
        return self.modules.get(module, {}).get("package") if module else None

    def package_requires(self, pkg: str | None) -> set[str]:
        return set(self.packages.get(pkg, {}).get("requires", {})) if pkg else set()

    def ids(self) -> dict[str, set]:
        d, p = self.d, self.d.get("project", {})
        return {
            "rt": set(d.get("record_types", {})), "ol": set(self.options), "wf": set(self.workflows),
            "view": set(self.views), "metric": set(self.metrics), "tpl": set(self.templates),
            "imp": set(d.get("imports", {})), "rule": set(self.rules), "setting": set(self.settings),
            "grouping": set(p.get("groupings", {})), "list": set(p.get("lists", {})),
            "source": {s.get("id") for s in d.get("scene", {}).get("sources", [])},
            "layer": {s.get("id") for s in d.get("scene", {}).get("layers", [])},
        }

    # ------------------------------------------------------------------ 1. ownership
    def check_packages(self) -> None:
        for pid, info in self.packages.items():
            for dep, major in info.get("requires", {}).items():
                if dep not in self.packages:
                    self.err(f"project.packages.{pid}.requires", f"package '{pid}' requires '{dep}', which is not installed")
                elif self.packages[dep].get("version", "").split(".")[0] != major:
                    self.err(f"project.packages.{pid}.requires",
                             f"package '{pid}' requires '{dep}' major version {major}, installed {self.packages[dep].get('version')}")
        cycle = find_cycle({p: list(i.get("requires", {})) for p, i in self.packages.items()})
        if cycle:
            self.err("project.packages", f"package requires cycle: {' -> '.join(cycle)}")

    def check_ownership(self) -> None:
        for mid, m in self.modules.items():
            if m.get("package") not in self.packages:
                self.err(f"modules.{mid}.package", f"module '{mid}' names package '{m.get('package')}', which is not in project.packages")
        for rid, r in self.roles.items():
            if "package" in r and r["package"] not in self.packages:
                self.err(f"roles.{rid}.package", f"role '{rid}' names package '{r.get('package')}', which is not in project.packages")
        for part, sub in iter_parts(self.d):
            self.check_part_owner(part, sub)

    def check_part_owner(self, part: Part, sub: Any) -> None:
        if part[0] not in INNER_PARTS:
            mod = sub.get("module") if isinstance(sub, dict) else None
            if mod not in self.modules:
                self.err(f"{self.where_of(part)}.module", f"part names unknown module '{mod}'")
            return
        mod = sub.get("module") if isinstance(sub, dict) else None
        if mod is None:
            return
        rt_mod, what = self.rt_module(part[1]), "field" if part[0] == "field" else "path"
        if mod not in self.modules:
            self.err(f"{self.where_of(part)}.module", f"{what} names unknown module '{mod}'")
        elif mod == rt_mod:
            self.err(f"{self.where_of(part)}.module",
                     f"{what} names its own record type's module '{mod}'; only a {what} added by another module carries 'module'")
        elif mod != rt_mod and rt_mod not in self.modules[mod].get("requires", []):
            self.err(f"{self.where_of(part)}.module",
                     f"{what} added by module '{mod}' to record type '{part[1]}' of module '{rt_mod}', which '{mod}' does not require")

    def check_menus(self) -> None:
        for mid, m in self.modules.items():
            for i, vid in enumerate(m.get("menu", [])):
                if vid not in self.views:
                    continue  # reported by the base validator
                owner, vtype = self.views[vid].get("module"), self.views[vid].get("type")
                if owner != mid:
                    self.err(f"modules.{mid}.menu[{i}]", f"menu entry '{vid}' is a view owned by module '{owner}', not by '{mid}'")
                if vtype not in MENU_VIEW_TYPES:
                    self.err(f"modules.{mid}.menu[{i}]", f"menu entry '{vid}' is a {vtype} view; a menu holds only {', '.join(MENU_VIEW_TYPES)} views")

    # ------------------------------------------------------------------ step forms (decision 0003 §5)
    def check_step_forms(self) -> None:
        for wid, wf in self.workflows.items():
            for step in wf.get("steps", []):
                form = step.get("form")
                owner = self.views.get(form, {}).get("module") if form else None
                if form in self.views and owner != wf.get("module"):
                    self.err(f"workflows.{wid}.steps.{step.get('id')}.form",
                             f"step form '{form}' belongs to module '{owner}', not to the workflow's module '{wf.get('module')}'")

    # ------------------------------------------------------------------ view extensions
    def check_view_extensions(self) -> None:
        for vid, v in self.views.items():
            for i, ext in enumerate(v.get("extensions", [])):
                self.check_view_extension(f"views.{vid}.extensions[{i}]", v, ext)

    def check_view_extension(self, w: str, view: dict, ext: dict) -> None:
        mod, vmod, rt = ext.get("module"), view.get("module"), view.get("record_type")
        if mod not in self.modules:
            self.err(f"{w}.module", f"view extension names unknown module '{mod}'")
            return
        if mod == vmod or vmod not in self.modules[mod].get("requires", []):
            self.err(f"{w}.module", f"view extension module '{mod}' must be another module that requires the view's module '{vmod}'")
        if ext.get("filters") and view.get("type") != "grid":
            self.err(f"{w}.filters", f"filters can be added only to grid views, not to a {view.get('type')} view")
        fields = self.d.get("record_types", {}).get(rt, {}).get("fields", {})
        for f in list(ext.get("fields", [])) + [x for x in ext.get("filters", []) if x not in ext.get("fields", [])]:
            if f not in fields:
                self.err(w, f"'{f}' is not a field of the view's record type '{rt}'")
            elif fields[f].get("module") != mod:
                self.err(w, f"field '{rt}.{f}' is not owned by the extension's module '{mod}'")

    # ------------------------------------------------------------------ 3. module requires
    def check_module_requires(self) -> None:
        for mid, m in self.modules.items():
            pkg = m.get("package")
            for dep in m.get("requires", []):
                w = f"modules.{mid}.requires"
                if dep not in self.modules:
                    self.err(w, f"unknown module '{dep}'")
                elif dep == mid:
                    self.err(w, "a module cannot require itself")
                elif not self.package_allows(pkg, self.package_of(dep)):
                    self.err(w, f"module '{mid}' (package '{pkg}') requires '{dep}' of package '{self.package_of(dep)}', "
                                f"which package '{pkg}' does not require")

    def package_allows(self, pkg: str | None, target_pkg: str | None) -> bool:
        return pkg == target_pkg or target_pkg in self.package_requires(pkg)

    # ------------------------------------------------------------------ 2 + 4. references
    def all_refs(self) -> Iterator[tuple[str, Part, Ref]]:
        for where, ref in self.noted:
            part = where_to_part(where)
            if part is None or part[0] in ("roles", "modules"):
                continue
            ref = literal_ref(ref) if ref[0] == "literal" else ref
            if ref is not None:
                yield where, part, ref
        ids = self.ids()
        for part, sub in iter_parts(self.d):
            for ref in list(id_refs(sub, ids)) + list(direct_field_refs(part, sub)):
                yield self.where_of(part), part, ref

    def check_references(self) -> None:
        seen: set[tuple] = set()
        for where, part, ref in self.all_refs():
            key = (part, ref)
            if key in seen:
                continue
            seen.add(key)
            src = self.part_module.get(part)
            if src is None or src not in self.modules:
                continue  # unknown part or unknown module: reported by the schema / ownership check
            if ref[0] == "role":
                self.check_role_ref(where, src, ref[1])
            else:
                self.check_part_ref(where, part, src, ref)

    def check_part_ref(self, where: str, part: Part, src: str, ref: Ref) -> None:
        if ref[0] == "step":
            self.check_step_ref(where, src, ref[1])
            return
        dst = self.target_module(ref)
        if dst is None or dst == src or dst in self.modules[src].get("requires", []):
            return
        what = f"{KIND_LABEL[ref[0]]} '{'.'.join(ref[1:])}'"
        sp, dp = self.package_of(src), self.package_of(dst)
        if not self.package_allows(sp, dp):
            self.err(where, f"module '{src}' (package '{sp}') references {what} of module '{dst}' (package '{dp}'): "
                            f"package '{sp}' does not require package '{dp}'")
        else:
            self.err(where, f"module '{src}' references {what} of module '{dst}', which is not in its requires")

    def check_step_ref(self, where: str, src: str, step: str) -> None:
        """A step id compared with step_event.step: some workflow with that step must be visible to the module."""
        owners = sorted({wf.get("module") for wf in self.workflows.values()
                         if step in {s.get("id") for s in wf.get("steps", [])}} - {None})
        allowed = {src} | set(self.modules[src].get("requires", []))
        if owners and not allowed & set(owners):
            self.err(where, f"module '{src}' references workflow step '{step}', which only workflows of module(s) "
                            f"{owners} have; none is '{src}' or in its requires")

    def check_role_ref(self, where: str, src: str, role: str) -> None:
        rp = self.roles.get(role, {}).get("package")
        sp = self.package_of(src)
        if rp is not None and not self.package_allows(sp, rp):
            self.err(where, f"module '{src}' (package '{sp}') references role '{role}' of package '{rp}', "
                            f"which package '{sp}' does not require")

def find_cycle(graph: dict[str, list[str]]) -> list[str] | None:
    state: dict[str, int] = {}

    def visit(n: str, path: list[str]) -> list[str] | None:
        if state.get(n) == 1:
            return path[path.index(n):] + [n]
        if state.get(n) == 2 or n not in graph:
            return None
        state[n] = 1
        for m in graph[n]:
            found = visit(m, path + [n])
            if found:
                return found
        state[n] = 2
        return None

    for n in sorted(graph):
        found = visit(n, [])
        if found:
            return found
    return None


def literal_ref(ref: Ref) -> Ref | None:
    """A literal compared with step_event.workflow / step_event.step names a workflow / a workflow step."""
    _, rt, field, value = ref
    if rt == "step_event" and field == "workflow":
        return ("wf", value)
    if rt == "step_event" and field == "step":
        return ("step", value)
    return None


def references(d: dict) -> Iterable[tuple[str, str, str]]:
    """(source module, target module, description) for every cross-module reference, view extensions included;
    used for reporting and for recomputing minimal module requires."""
    v = OwnershipValidator(d)
    v.run()
    for where, part, ref in v.all_refs():
        src = v.part_module.get(part)
        dst = None if ref[0] in ("role", "step") else v.target_module(ref)
        if src and dst and src != dst:
            yield src, dst, f"{where} -> {ref}"
    for vid, view in v.views.items():
        for ext in view.get("extensions", []):
            if ext.get("module") != view.get("module"):
                yield ext.get("module"), view.get("module"), f"views.{vid}.extensions -> {ext.get('module')}"
