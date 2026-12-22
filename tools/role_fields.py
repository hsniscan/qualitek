"""Field lists of roles (decision 0014 §5): hidden_fields, readonly_fields, visible_fields, and the fields of a
path's 'whole'. Every list takes the same four forms: field, group, group.field, link.extra_field / table.column.

A path covers what is inside it: 'readings' covers every column, 'checks' every field of the group. In visible_fields
a listed inner path also shows its container, with only the listed parts ('crew.hours' shows the link 'crew' with
only that extra field). Key and party fields are always visible; 'id' and 'version' are always returned and no list
names them.

Rules: every path exists; a key or party field cannot be hidden; an action needs 'read'; 'assign' needs an
assignable record type; a role with 'create' can write every required field without a default. A required extra field
or table column counts only when the role can write its link or table: without it no such row is made. The party_field
does not count for the 'own' scope: the engine writes it. What follows from the fields a field is worked out from is in
visibility_checks.py.
"""
from __future__ import annotations

from typing import Iterator

from engine_fields import ALWAYS_RETURNED

FIELD_LISTS = ("hidden_fields", "readonly_fields", "visible_fields")
DERIVED_TYPES = ("computed", "rollup", "sequence")  # written by the engine, never by a person


def party_fields(rt_def: dict) -> list[str]:
    """The party fields that decide whose record it is: party_field, then party_access.field."""
    names = [rt_def.get("party_field"), rt_def.get("party_access", {}).get("field")]
    return [n for n in names if n]


def fixed_fields(rt_def: dict) -> set[str]:
    """Fields every role that sees the record sees: id, version, the key and the party fields."""
    return {*ALWAYS_RETURNED, *rt_def.get("key", []), *party_fields(rt_def)}


def inner_fields(fdef: dict) -> dict:
    """Extra fields of a link or columns of a table (empty for every other field)."""
    return {"link": fdef.get("through", {}), "table": fdef.get("columns", {})}.get(fdef.get("type"), {})


def path_problem(v, rt: str, path: str) -> str | None:
    """Why `path` names no field of record type rt, or None when it does."""
    head, _, sub = path.partition(".")
    fields, groups = v.rts[rt]["fields"], v.groups[rt]
    if head in fields:
        if not sub or sub in inner_fields(fields[head]):
            return None
    elif head in groups:
        if not sub or sub in groups[head]["fields"]:
            return None
    else:
        owners = [g for g, gd in groups.items() if head in gd["items"] and (not sub or sub in gd["fields"])]
        if owners:
            use = f"{owners[0]}.{sub}" if sub else owners[0]
            return (f"'{head}' is an item of field group '{owners[0]}'; one item cannot be listed on its own, "
                    f"use '{use}'")
    return f"unknown field '{path}'"


def check_field_list(v, where: str, rt: str, paths: list[str], hides: bool) -> None:
    fixed = fixed_fields(v.rts[rt].get("def", {}))
    for p in paths:
        if p in ALWAYS_RETURNED:
            v.err(where, f"'{p}' is always returned and cannot be listed")
            continue
        problem = path_problem(v, rt, p)
        if problem:
            v.err(where, problem)
        elif hides and p in fixed:
            v.err(where, f"'{p}' is a key or party field of '{rt}' and cannot be hidden")


# ----------------------------------------------------------------------------- what a role can write
def covers(paths: list[str], path: str) -> bool:
    return path in paths or path.split(".")[0] in paths


def hiding_list(role: dict, rt: str, rt_def: dict, path: str) -> str | None:
    """The role's list that keeps it from seeing `path`, or None."""
    if covers(role.get("hidden_fields", {}).get(rt, []), path):
        return "hidden_fields"
    shown = role.get("visible_fields", {}).get(rt)
    if shown is not None and path not in fixed_fields(rt_def) and not covers(shown, path) \
            and not any(x.startswith(path + ".") for x in shown):
        return "visible_fields"
    return None


def blocking_list(role: dict, rt: str, rt_def: dict, path: str) -> str | None:
    """The role's list that keeps it from writing `path`, or None."""
    hidden = hiding_list(role, rt, rt_def, path)
    if hidden:
        return hidden
    return "readonly_fields" if covers(role.get("readonly_fields", {}).get(rt, []), path) else None


def needs_value(fdef: dict) -> bool:
    return fdef.get("required") is True and fdef.get("default") is None and fdef.get("type") not in DERIVED_TYPES


def required_paths(rt_def: dict) -> Iterator[tuple[str | None, str]]:
    """(container that must be writable for the path to matter, path) of each required field without a default."""
    for name, f in rt_def.get("fields", {}).items():
        if needs_value(f):
            yield None, name
        yield from ((name, f"{name}.{s}") for s, sf in inner_fields(f).items() if needs_value(sf))
    for g, gd in rt_def.get("field_groups", {}).items():
        yield from ((None, f"{g}.{s}") for s, sf in gd.get("fields", {}).items() if needs_value(sf))


def check_create(v, rid: str, role: dict, rt: str) -> None:
    rt_def = v.rts[rt].get("def", {})
    engine_writes = rt_def.get("party_field") if role.get("party_scope") == "own" else None
    for container, path in required_paths(rt_def):
        if path == engine_writes:
            continue
        if container is not None and blocking_list(role, rt, rt_def, container):
            continue
        name = blocking_list(role, rt, rt_def, path)
        if name:
            state = "is not in" if name == "visible_fields" else "is in"
            v.err(f"roles.{rid}.{name}.{rt}", f"role '{rid}' may create '{rt}' records, but the required field "
                                              f"'{path}' {state} {name}")


# ----------------------------------------------------------------------------- roles
def check_role_fields(v) -> None:
    for rid, role in v.roles.items():
        for name in FIELD_LISTS:
            for rt, paths in role.get(name, {}).items():
                if rt not in v.rts:
                    v.err(f"roles.{rid}.{name}", f"unknown record type '{rt}'")
                else:
                    check_field_list(v, f"roles.{rid}.{name}.{rt}", rt, paths, name == "hidden_fields")
        for rt, actions in role.get("records", {}).items():
            if rt in v.rts:
                check_actions(v, rid, role, rt, actions)


def check_actions(v, rid: str, role: dict, rt: str, actions: list[str]) -> None:
    where = f"roles.{rid}.records.{rt}"
    if actions and "read" not in actions:
        v.err(where, f"role '{rid}' has {sorted(actions)} on '{rt}' without 'read'")
    if "assign" in actions and not v.rts[rt].get("def", {}).get("party_access", {}).get("assignable"):
        v.err(where, f"role '{rid}' has 'assign' on '{rt}', which has no party_access.assignable")
    if "create" in actions:
        check_create(v, rid, role, rt)
