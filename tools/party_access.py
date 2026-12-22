"""Party access of record types (decision 0014 §6, §7): the second party field, the read-only 'via' paths, shared
owners and assignment.

A path step is a declared link field of the record type reached so far, or 'record_type.link_field' whose link
points back to it. Values that only look like links (a rollup of a link, the engine's 'parent') are not steps: they are
not stored as record links. The path ends on a record type that must be this party's ('party' names its party_field or
party_access.field) or assignable ('assigned'). 'whole' walks its own link from the same record. On a path open to the
'assigned' scope 'party' names the party_field only: being the second party of a record is not being assigned to it.

check_role_scopes is the separate default-deny rule (role_scope_undefined): a role with a narrow party_scope has no
permission on a record type nothing opens to that scope. It runs only when asked for (validate.py --role-scopes);
part 4-1b makes it a regular check, because the packages before that part do not pass it.
"""
from __future__ import annotations

from role_fields import check_field_list, party_fields

ASSIGNED = "assigned"


def access_of(v, rt: str) -> dict:
    return v.rts.get(rt, {}).get("def", {}).get("party_access", {})


def check_party_access(v) -> None:
    for rt, r in v.d.get("record_types", {}).items():
        pa = r.get("party_access")
        if not pa:
            continue
        w = f"record_types.{rt}.party_access"
        if pa.get("field"):
            check_second_party(v, f"{w}.field", rt, r, pa["field"])
        if pa.get("shared") and not r.get("party_field"):
            v.err(f"{w}.shared", "shared needs the record type's party_field")
        for i, path in enumerate(pa.get("via", [])):
            check_path(v, f"{w}.via[{i}]", rt, path)


def check_second_party(v, where: str, rt: str, r: dict, name: str) -> None:
    v.note(where, ("field", rt, name))
    if v.rts[rt]["fields"].get(name, {}).get("type") != "party":
        v.err(where, f"'{name}' is not a party field")
    elif name == r.get("party_field"):
        v.err(where, f"'{name}' is already the party_field")


def check_path(v, where: str, rt: str, path: dict) -> None:
    whole = path.get("whole") or {}
    check_reached(v, where, rt, path, path["scopes"])
    if whole:
        for p in whole["fields"]:
            v.note(f"{where}.whole.fields", ("field", rt, p.split(".")[0]))
        check_field_list(v, f"{where}.whole.fields", rt, whole["fields"], True)
        check_reached(v, f"{where}.whole", rt, whole, path["scopes"])
    if (ASSIGNED in path or ASSIGNED in whole) and path["scopes"] != [ASSIGNED]:
        v.err(f"{where}.scopes", f"an assigned path may only have scopes {[ASSIGNED]}")


def check_reached(v, where: str, rt: str, node: dict, scopes: list[str]) -> None:
    """Walk node's link from rt and check whose the reached record must be; scopes: those of the path."""
    end = walk_link(v, where, rt, node["link"])
    if end is None:
        return
    if "party" in node:
        v.note(f"{where}.party", ("field", end, node["party"]))
        end_def = v.rts[end]["def"]
        if node["party"] not in party_fields(end_def):
            v.err(f"{where}.party", f"'{node['party']}' is not the party_field or party_access.field of '{end}'")
        elif ASSIGNED in scopes and node["party"] != end_def.get("party_field"):
            v.err(f"{where}.party", f"'{node['party']}' is the party_access.field of '{end}'; a path open to "
                                    f"'{ASSIGNED}' needs its party_field")
    elif not access_of(v, end).get("assignable"):
        v.err(f"{where}.assigned", f"'{end}' has no party_access.assignable, so no record of it is ever assigned")


def walk_link(v, where: str, rt: str, steps: list[str]) -> str | None:
    """The record type the steps end on, or None after reporting the first bad step."""
    declared, cur = v.d.get("record_types", {}), rt
    for i, step in enumerate(steps):
        w = f"{where}.link[{i}]"
        src, _, name = step.rpartition(".")
        owner = src or cur
        if owner not in declared:
            v.err(w, f"unknown record type '{owner}'")
            return None
        v.note(w, ("rt", owner))
        v.note(w, ("field", owner, name))
        f = declared[owner].get("fields", {}).get(name, {})
        if f.get("type") != "link":
            v.err(w, f"'{step}' is not a link field")
            return None
        if src and f.get("to") != cur:
            v.err(w, f"'{step}' links to '{f.get('to')}', not to '{cur}'")
            return None
        cur = src or f.get("to")
        if cur not in declared:
            return None  # a link to an unknown record type is reported on the field itself
        v.note(w, ("rt", cur))
    return cur


# ----------------------------------------------------------------------------- default deny (separate rule)
def opens(v, rt: str, scope: str) -> bool:
    """Whether anything opens rt's records to a narrow scope. party_access.field counts for 'own' only: being the
    second party of a record is not being assigned to it. Records the party opened itself do not count; 'shared' adds
    nothing here because it needs a party_field."""
    pa = access_of(v, rt)
    return bool(v.rts[rt].get("def", {}).get("party_field")) \
        or (scope == "own" and bool(pa.get("field"))) \
        or any(scope in path["scopes"] for path in pa.get("via", [])) \
        or (scope == ASSIGNED and bool(pa.get("assignable")))


def check_role_scopes(v) -> None:
    for rid, role in v.roles.items():
        scope = role.get("party_scope")
        if scope == "all":
            continue
        for rt, actions in role.get("records", {}).items():
            if actions and rt in v.rts and not opens(v, rt, scope):
                v.err(f"roles.{rid}.records.{rt}", f"role '{rid}' has permissions on '{rt}', but nothing opens '{rt}' "
                                                   f"records to party_scope '{scope}'")
