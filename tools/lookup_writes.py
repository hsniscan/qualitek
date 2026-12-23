"""What a rule writes of the row it found (decision 0023 §4, §5): 'lookup.<field>' as a value, 'prefer' and 'row'.

A value goes only into a field of its kind: the same option list, record type or unit; a sequence, a text and a long
text are all text. The kinds of computed fields without a unit, rollups and engine fields are not known here. The value of one
item of a group of the row ('lookup.{method}.percent') is written by a 'set' that repeats over the same list. 'row'
copies further fields of the row the value came from, the number of the rule for one, so they never tell of another row.
"""
from __future__ import annotations

from typing import Callable

from lookups import is_ordered, kind_of

ITEM = "{method}"
TEXT = ("text", "long_text", "sequence")


def is_row_value(value) -> bool:
    return isinstance(value, str) and value.startswith("lookup.")


def row_field(v, table: str, value: str) -> dict:
    """The field a value 'lookup.<path>' leads to; empty: nowhere, which is reported where the value is checked."""
    try:
        return v.resolve(table, value[7:])[0] or {}
    except ValueError:
        return {}


# ------------------------------------------------------------------ 'prefer'
def check_prefer(v, w: str, rule: dict) -> None:
    """The highest of several values: only of what has an order."""
    if "prefer" not in rule["lookup"]:
        return
    for where, value in used_values(w, rule):
        f = row_field(v, rule["lookup"]["table"], value) if is_row_value(value) else {}
        if kind_of(f) is not None and not is_ordered(f):
            v.err(where, f"'{value}' has no highest value ({f.get('type')})")


def used_values(w: str, rule: dict):
    for i, a in enumerate(rule.get("do", [])):
        yield from ((f"{w}.do[{i}].to", x) for x in values_in(a.get("to")))
        for k, x in a.get("values", {}).items():
            yield from ((f"{w}.do[{i}].values.{k}", y) for y in values_in(x))
        for k, x in a.get("task", {}).get("values", {}).items():
            yield from ((f"{w}.do[{i}].task.values.{k}", y) for y in values_in(x))
    yield from ((f"{w}.check", x) for x in values_in(rule.get("check")))


def values_in(node):
    """Every value in a value, a list of values or a condition."""
    if isinstance(node, dict):
        node = list(node.values())
    if isinstance(node, list):
        for x in node:
            yield from values_in(x)
    else:
        yield node


# ------------------------------------------------------------------ kinds
def check_written(v, where: str, value, table: str | None, target: tuple, repeats: bool = False) -> None:
    """`target`: the path written to and its field, or None. `repeats`: written for each item of a group."""
    for x in value if isinstance(value, list) else [value]:
        if table is None or not is_row_value(x):
            continue
        if x.startswith(f"lookup.{ITEM}.") and not repeats:
            v.err(where, f"'{x}' has no item here; only 'set' repeats for each")
        else:
            check_fits(v, where, (x, row_field(v, table, x)), target)


def check_fits(v, where: str, source: tuple, target: tuple) -> None:
    (name, f), (path, to) = source, target
    if not f or not to:
        return
    kind, to_kind = write_kind(f), write_kind(to)
    if kind is not None and to_kind is not None and kind != to_kind:
        v.err(where, f"'{name}' ({kind}) cannot be written into '{path}' ({to_kind})")
    elif holds_several(name, f) and not holds_several(path, to):
        v.err(where, f"'{name}' holds several values and cannot be written into '{path}', which holds one")


def write_kind(f: dict) -> str | None:
    return "text" if f.get("type") in TEXT else kind_of(f)


def holds_several(path: str, f: dict) -> bool:
    return bool(f.get("many")) and not path.endswith("]")


# ------------------------------------------------------------------ items of a group
def check_item_lists(v, where: str, action: dict, rt: str, table: str | None) -> bool:
    """Whether the value of a 'set' is that of the current item of a group of the row ('lookup.{method}.percent'):
    then 'set' names the same item, of a group over the same list."""
    value = action.get("to")
    if table is None or not isinstance(value, str) or not value.startswith(f"lookup.{ITEM}."):
        return False
    if ITEM not in action["set"]:
        v.err(where, f"'{ITEM}' in the value needs '{ITEM}' in 'set'")
        return True
    over, row_over = item_list(v, rt, action["set"]), item_list(v, table, value[7:])
    if over is not None and row_over is not None and over != row_over:
        v.err(where, f"'set' repeats over '{over}', the value over '{row_over}'")
    return True


def item_list(v, rt: str, path: str) -> str | None:
    """The option list of the group a path '{method}.field' is in; None: another path, or no such field."""
    head, _, field = path.partition(".")
    found = v.group_field(rt, ITEM, field) if head == ITEM else None
    return None if found is None else v.groups[rt][found[1]]["over"]


# ------------------------------------------------------------------ 'row'
def check_row(v, wa: str, action: dict, rt: str, table: str | None, target_of: Callable) -> None:
    """`target_of(where, path)` checks a field the rule writes and returns what it resolves to, or None."""
    if "row" not in action:
        return
    if not is_row_value(action.get("to")):
        v.err(f"{wa}.row", "needs a value of the row in 'to' ('lookup.<field>')")
        return
    for path, name in action["row"].items():
        where = f"{wa}.row.{path}"
        check_same_item(v, where, rt, action["set"], path)
        res = target_of(where, path)
        found = v.try_resolve(where, table, name) if table is not None else None
        if res and found:
            check_fits(v, where, (name, found[0]), (path, res[0]))


def check_same_item(v, where: str, rt: str, path: str, other: str) -> None:
    """Each item of a group has a row of its own: what is copied of it stays beside the value."""
    if path == other:
        v.err(where, f"'{other}' is written by 'set'")
    elif (ITEM in path) != (ITEM in other):
        v.err(where, f"'{path}' and '{other}' have to name '{ITEM}' both or neither")
    else:
        over, other_over = item_list(v, rt, path), item_list(v, rt, other)
        if over is not None and other_over is not None and over != other_over:
            v.err(where, f"'set' repeats over '{over}', '{other}' over '{other_over}'")
