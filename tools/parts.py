"""Enumerate the ownable parts of a project definition or a package (decision 0002).

Shared by tools/compose.py (package checks) and tools/ownership.py (reference rule): one place that knows
where parts live. Works on both shapes: a definition keeps settings/groupings/lists under 'project',
a package keeps them at the top level.
"""
from __future__ import annotations

from typing import Any, Iterator

Part = tuple  # ('views', id) | ('field', rt, field) | ('via', rt, index) | ('record_types', rt) | ('inspection_plans', index) | ...

MAP_SECTIONS = ("option_lists", "metrics", "views", "imports", "templates")
ID_LIST_SECTIONS = ("rules", "schedules", "data_sources")
PROJECT_SECTIONS = ("settings", "groupings", "lists")


INNER_PARTS = ("field", "via")  # parts of a record type: 'module' only when another module added them


def archived_fields(r: dict) -> dict:
    """The fields of a record type that were taken away in the project (decision 0031 §9), as they were."""
    return {f: a["field"] for f, a in r.get("archived_fields", {}).items()}


def own_content(r: dict) -> dict:
    """A record type without the parts that have their own owner."""
    out = {k: v for k, v in r.items() if k not in ("fields", "field_groups", "archived_fields")}
    if "party_access" in out:
        out["party_access"] = {k: v for k, v in out["party_access"].items() if k != "via"}
    return out


def iter_parts(d: dict) -> Iterator[tuple[Part, Any]]:
    """Every ownable part with its subtree; fields (archived ones too), field groups and party access paths come
    separately from their record type."""
    for rt, r in d.get("record_types", {}).items():
        yield ("record_types", rt), own_content(r)
        for i, path in enumerate(r.get("party_access", {}).get("via", [])):
            yield ("via", rt, i), path
        for name in ("fields", "field_groups"):
            for f, fd in r.get(name, {}).items():
                yield ("field", rt, f), fd
        for f, fd in archived_fields(r).items():
            yield ("field", rt, f), fd
    for sec in MAP_SECTIONS:
        for k, v in d.get(sec, {}).items():
            yield (sec, k), v
    for k, v in d.get("workflows", {}).items():
        if k == "inspection_plans":
            for i, ip in enumerate(v):
                yield ("inspection_plans", i), ip
        else:
            yield ("workflows", k), v
    for sec in ID_LIST_SECTIONS:
        for x in d.get(sec, []):
            yield (sec, x.get("id")), x
    for sec in ("sources", "layers"):
        for x in d.get("scene", {}).get(sec, []):
            yield ("scene_" + sec, x.get("id")), x
    proj = d.get("project", d)
    for sec in PROJECT_SECTIONS:
        for k, v in proj.get(sec, {}).items():
            yield (sec, k), v


def part_where(part: Part) -> str:
    """Location string of a part, in the validator's 'section.id' style."""
    if part[0] == "field":
        return f"record_types.{part[1]}.fields.{part[2]}"
    if part[0] == "via":
        return f"record_types.{part[1]}.party_access.via[{part[2]}]"
    if part[0] == "inspection_plans":
        return f"workflows.inspection_plans[{part[1]}]"
    if part[0] in PROJECT_SECTIONS:
        return f"project.{part[0]}.{part[1]}"
    if part[0].startswith("scene_"):
        return f"scene.{part[0][6:]}.{part[1]}"
    return f"{part[0]}.{part[1]}"
