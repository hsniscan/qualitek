"""Rules that follow from what each field is worked out from (visibility.py; decision 0014 §5, §6). A field worked out from
a hidden field is hidden too, so:

- a field listed in visible_fields does not depend on a field hidden from the role: it would be lost silently;
- a key or party field does not depend on a field hidden from a role that reads the record type: it is always shown,
  so it would give the hidden field away;
- no field depends on a field that a path's 'whole' closes. 'whole' depends on the record and the path, not on the role:
  the field worked out from it would stay open, also on other records.

A dependency that cannot be followed counts as hidden for a role that hides anything.
"""
from __future__ import annotations

from role_fields import covers, fixed_fields, hiding_list
from visibility import visibility_dependencies


def check_visibility(v) -> None:
    deps = visibility_dependencies(v)
    for rid, role in v.roles.items():
        check_listed(v, rid, role, deps)
        check_fixed(v, rid, role, deps)
    check_whole_fields(v, deps)


def hides_anything(role: dict) -> bool:
    return bool(role.get("visible_fields")) or any(role.get("hidden_fields", {}).values())


def hidden_reason(v, role: dict, info: dict) -> str | None:
    """Why a field with these dependencies is hidden from the role, or None when it is not."""
    for rt, path in info["fields"]:
        if hiding_list(role, rt, v.rts[rt].get("def", {}), path):
            return f"it depends on '{rt}.{path}', which is hidden"
    if info["unresolved"] and hides_anything(role):
        return "what it depends on cannot be followed"
    return None


def check_listed(v, rid: str, role: dict, deps: dict) -> None:
    for rt, listed in role.get("visible_fields", {}).items():
        hidden = role.get("hidden_fields", {}).get(rt, [])
        fixed = fixed_fields(v.rts[rt].get("def", {})) if rt in v.rts else set()
        for path, info in deps.get(rt, {}).items():
            if path in fixed or not covers(listed, path) or covers(hidden, path):
                continue
            reason = hidden_reason(v, role, info)
            if reason:
                v.err(f"roles.{rid}.visible_fields.{rt}",
                      f"'{path}' is listed but stays hidden from role '{rid}': {reason}")


def check_fixed(v, rid: str, role: dict, deps: dict) -> None:
    for rt, actions in role.get("records", {}).items():
        if "read" not in actions or rt not in deps:
            continue
        fixed = fixed_fields(v.rts[rt]["def"])
        for path, info in deps[rt].items():
            reason = hidden_reason(v, role, info) if path in fixed else None
            if reason:
                v.err(f"roles.{rid}.records.{rt}", f"'{path}' is a key or party field of '{rt}', always visible to "
                                                   f"role '{rid}', but {reason}")


def whole_fields(v) -> dict[str, list[str]]:
    """Record type -> the fields some path of it closes."""
    out = {}
    for rt, r in v.d.get("record_types", {}).items():
        for path in r.get("party_access", {}).get("via", []):
            out.setdefault(rt, []).extend(path.get("whole", {}).get("fields", []))
    return out


def check_whole_fields(v, deps: dict) -> None:
    closed = whole_fields(v)
    for rt, fields in deps.items():
        for path, info in fields.items():
            source = next((x for x in info["fields"] if covers(closed.get(x[0], []), x[1])), None)
            if source:
                v.err(f"record_types.{rt}", f"'{path}' depends on '{source[0]}.{source[1]}', which a path of "
                                            f"'{source[0]}' closes with 'whole'; its value would stay open")
