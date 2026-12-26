"""What typing into a table asks of the definition (decision 0024 §3, §5).

'describe' of a record type: the plain fields that tell two records in a list apart, shown beside the key. A key field
is shown anyway, and records without a key are never chosen from a list.

'new_row' of a grid: what a row added under the table begins with. Each name is a column of the view, or the value would
come along unseen; a field of the record itself; and one that is typed into a cell. The party field of a type whose
records are shared is not carried: whoever adds the next record has to say who sees it. A value may also come from the
linked record ('from'): a field of that one, of the same kind.
"""
from __future__ import annotations

from engine_fields import ENGINE_FIELDS

SHOWN_BESIDE = ("text", "number", "range", "date", "datetime", "boolean", "choice", "party", "sequence")
NOT_TYPED = ("rollup", "computed", "sequence", "_state", "_enum", "file", "photo", "table")


def check_describe(v, w: str, rt: str, r: dict) -> None:
    if "describe" not in r:
        return
    at = f"{w}.describe"
    key = r.get("key", [])
    if not key:
        v.err(at, "records without a key are never chosen from a list")
    for name in r["describe"]:
        f = r.get("fields", {}).get(name)
        if f is None:
            v.err(at, f"'{name}' is not a field of '{rt}'")
            continue
        v.note(at, ("field", rt, name))
        if name in key:
            v.err(at, f"'{name}' is in the key, which is shown anyway")
        elif f.get("type") not in SHOWN_BESIDE:
            v.err(at, f"'{name}' cannot be shown beside the key ({f.get('type')}); only {', '.join(SHOWN_BESIDE)} fields can")


def is_column(view: dict, path: str, group) -> bool:
    """Whether the view has the field of the record itself as a column; 'group': the one it is in."""
    added = [c for e in view.get("extensions", []) for c in e.get("fields", [])]
    item = path.split(".")[0]
    if item == "{method}":
        return False
    for column in [*view.get("columns", []), *added]:
        if isinstance(column, dict):
            if group is not None and column.get("group") == group:
                return True
        elif column == path or (group is not None and column in (f"group:{group}", f"group:{group}:{item}")):
            return True
    return False


def new_field(v, w: str, rt: str, view: dict, path: str):
    """The field a new row is given, or None after saying why it is not."""
    found = v.try_resolve(w, rt, path, places_only=True)
    if found is None:
        return None
    segs = path.split(".")
    in_group = v.is_group_item(rt, segs[0]) and segs[0] not in v.rts[rt]["fields"]
    f = found[0]
    if f is None or len(segs) != (2 if in_group else 1):
        v.err(w, f"'{path}' is not a field of the record itself")
        return None
    if not is_column(view, path, found[2].split(".")[0] if in_group else None):
        v.err(w, f"'{path}' is not in the view's columns")
        return None
    if f.get("type") in NOT_TYPED or path in ENGINE_FIELDS or f.get("_engine") or "_engine_actor" in f:
        v.err(w, f"'{path}' is not typed into a cell ({f.get('type')})")
        return None
    return f


def check_carried(v, w: str, rt: str, view: dict, path: str):
    f = new_field(v, w, rt, view, path)
    r = v.d["record_types"].get(rt, {})
    if f is not None and path == r.get("party_field") and "shared" in r.get("party_access", {}):
        v.err(w, f"'{path}' decides who else sees the record and is not carried to the next one")
    return f


# What two fields have to agree on for one to be given the value of the other: what the one may say the other may.
SAME = ("type", "options", "to", "unit", "roles", "min", "max", "decimals", "pattern")


def check_from(v, w: str, link: dict, f: dict, entry: dict) -> None:
    """'from' is a field of the record that 'link' points to, and 'f' can be given its value as it is."""
    to, path, source = link.get("to"), entry["field"], entry["from"]
    given = v.rts.get(to, {}).get("fields", {}).get(source)
    if given is None:
        v.err(w, f"'{source}' is not a field of '{to}'")
        return
    v.note(w, ("field", to, source))
    if link.get("many") or f.get("many") or given.get("many"):
        v.err(w, f"'{path}' is given one value of one record, and one of the fields takes several")
        return
    differs = [k for k in SAME if f.get(k) != given.get(k)]
    if differs:
        v.err(w, f"'{path}' cannot be given '{source}' of '{to}': not the same {', '.join(differs)}")


def check_new_row(v, view_where: str, rt: str, view: dict) -> None:
    if "new_row" not in view:
        return
    row, w = view["new_row"], f"{view_where}.new_row"
    if view.get("edit") != "inline" or view.get("where"):
        v.err(w, "no row is added to this table: only to one with edit 'inline' and no filter of its own")
    named = []
    for i, entry in enumerate(row.get("carry", [])):
        at = f"{w}.carry[{i}]"
        path = entry if isinstance(entry, str) else entry["field"]
        named.append((at, path))
        f = check_carried(v, at, rt, view, path)
        if isinstance(entry, str):
            continue
        if f is not None and f.get("type") != "link":
            v.err(at, f"'{path}' is not a link, so nothing is emptied with it")
        for other in entry["with"]:
            other_path = other if isinstance(other, str) else other["field"]
            named.append((f"{at}.with", other_path))
            given = check_carried(v, f"{at}.with", rt, view, other_path)
            if not isinstance(other, str) and given is not None and f is not None and f.get("type") == "link":
                check_from(v, f"{at}.with", f, given, other)
    if "next" in row:
        named.append((f"{w}.next", row["next"]))
        f = new_field(v, f"{w}.next", rt, view, row["next"])
        if f is not None and f.get("type") != "text":
            v.err(f"{w}.next", f"'{row['next']}' is not a text field")
    paths = [path for _, path in named]
    for i, (at, path) in enumerate(named):
        if paths.index(path) != i:
            v.err(at, f"'{path}' is named twice")
