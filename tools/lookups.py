"""How a rule finds rows of its rule table (decision 0023 §4): 'lookup.match'. What it writes of them: lookup_writes.py.

An entry of 'match' is a name (the record and the row have the same value in the field of that name), {field, in} (the
row lists the values that fit) or {field, from, to} (between which values, both ends included). What is compared has to
be of one kind: a choice of the same list, a link to the same record type, a number in the same unit. The kind of a
computed field is known only by its unit. The rule runs when a field it looks up by changes: otherwise a record that
was put right would keep what the old value gave it. A form of the table that says its row in a sentence ('reads_as')
says every field of the row the rule asks for: otherwise the sentence of a narrower row would read as that of a wider one.
"""
from __future__ import annotations

from reads_as import said_fields

ORDERED = ("number", "date", "datetime")


def match_field(m) -> str:
    """The field of the record."""
    return m if isinstance(m, str) else m["field"]


def row_fields(m) -> list[str]:
    """The fields of the row the entry reads."""
    return [m] if isinstance(m, str) else [m[k] for k in ("in", "from", "to") if k in m]


def kind_of(f: dict) -> str | None:
    """What values of the field are compared as, in words; None when it is not known."""
    t = f.get("type")
    if t == "choice":
        return f"choice of '{f.get('options')}'"
    if t == "link":
        return f"link to '{f.get('to')}'"
    if t in ("number", "computed") and f.get("unit"):
        return f"number in '{f['unit']}'"
    return None if t in ("computed", "rollup") or str(t).startswith("_") else t


def is_ordered(f: dict) -> bool:
    return f.get("type") in ORDERED or (f.get("type") == "computed" and bool(f.get("unit")))


def check_lookup(v, w: str, rule: dict) -> None:
    rt, lookup = rule["record_type"], rule["lookup"]
    for m in lookup["match"]:
        check_match(v, f"{w}.lookup.match", rt, lookup["table"], m)
        check_trigger(v, f"{w}.on", rule, match_field(m))
    if any(not isinstance(m, str) for m in lookup["match"]) and "prefer" not in lookup:
        v.err(f"{w}.lookup", "several rows can fit; 'prefer' has to say which counts")
    check_said(v, f"{w}.lookup.match", lookup)


def check_match(v, where: str, rt: str, table: str, m) -> None:
    name = match_field(m)
    field = v.rts[rt]["fields"].get(name)
    if field is None:
        v.err(where, f"'{name}' is not a field of '{rt}'")
    elif field.get("many"):
        v.err(where, f"'{name}' of '{rt}' holds several values and cannot be looked up by")
    if not isinstance(m, str) and "from" in m and m["from"] == m.get("to"):
        v.err(where, f"'{m['from']}' is both ends of the range")
    for row_name in row_fields(m):
        row = v.rts[table]["fields"].get(row_name)
        if row is None:
            v.err(where, f"'{row_name}' is not a field of rule table '{table}'")
        else:
            check_pair(v, where, m, (name, field), (row_name, row))


def check_pair(v, where: str, m, record: tuple, row: tuple) -> None:
    (name, field), (row_name, row_field) = record, row
    kind, row_kind = kind_of(field or {}), kind_of(row_field)
    listed = not isinstance(m, str) and "in" in m
    if listed and not row_field.get("many"):
        v.err(where, f"'{row_name}' holds one value; 'in' needs a field that holds several")
    elif row_field.get("many") and not listed:
        v.err(where, f"'{row_name}' holds several values; name it with 'in'")
    elif not listed and not isinstance(m, str) and not is_ordered(row_field):
        v.err(where, f"'{row_name}' ({row_kind or row_field.get('type')}) has no order; 'from' and 'to' need a number or a date")
    elif field is not None and kind is not None and row_kind is not None and kind != row_kind:
        v.err(where, f"'{name}' ({kind}) cannot be compared with '{row_name}' ({row_kind})")


def check_trigger(v, where: str, rule: dict, name: str) -> None:
    on = rule.get("on", [])
    follows = any(t in ("create", "update") or t.startswith("update:") for t in on)
    if follows and name in v.rts[rule["record_type"]]["fields"] and "update" not in on and f"update:{name}" not in on:
        v.err(where, f"looks up by '{name}' but does not run when it changes; add 'update:{name}'")


def check_said(v, where: str, lookup: dict) -> None:
    asked = [f for m in lookup["match"] for f in row_fields(m) if f in v.rts[lookup["table"]]["fields"]]
    for view_id, view in v.views.items():
        if view.get("type") != "form" or view.get("record_type") != lookup["table"] or "reads_as" not in view:
            continue
        said = said_fields(v, view["reads_as"])
        for name in dict.fromkeys(asked):
            if name not in said:
                v.err(where, f"looks for '{name}', which the sentence of form '{view_id}' does not say")
