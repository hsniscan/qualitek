"""Type checks for values in conditions (İş 1, known limit a).

A condition compares a field with a value: a literal, a setting ('settings.x') or another field ('this.x',
'source.x', 'item.x', 'lookup.x'). The value must fit the field's type. Only kinds that are certain are checked;
a field whose value kind is unknown (user, link, file, computed without options, sequence, ...) is not checked.

Field kinds: number (number; rollup count/sum/avg/percent/count_distinct), text (text, long_text),
date, datetime, boolean, choice (choice, workflow state, built-in enum, party, computed with options).
Literal rules: null always passes (emptiness); number needs a JSON number (not a boolean); text and choice need a
string; boolean needs true/false; date needs 'YYYY-MM-DD'; datetime needs 'YYYY-MM-DD' or an ISO date-time.
Operators gt/gte/lt/lte need a number, date or datetime field; 'contains' and 'shares' are not type-checked.
A setting must have a matching type (number/integer for number; boolean; text or choice for text and choice;
text_list only with 'in' on a text or choice field). A field reference must have a matching kind
(date and datetime match each other; text and choice match each other).
"""
from __future__ import annotations

import re

NUMERIC_AGGS = {"count", "sum", "avg", "percent", "count_distinct"}
ORDER_OPS = ("gt", "gte", "lt", "lte")
ORDERED_KINDS = ("number", "date", "datetime")
DATE_RE = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")  # [0-9], not \d: \d also matches non-ASCII digits
DATETIME_RE = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}(T[0-9]{2}:[0-9]{2}(:[0-9]{2}(\.[0-9]+)?)?(Z|[+-][0-9]{2}:[0-9]{2})?)?")
FIELD_REF_ROOTS = ("this.", "source.", "item.", "lookup.")
SETTING_KIND = {"number": "number", "integer": "number", "boolean": "boolean", "text": "text", "choice": "choice",
                "text_list": "text_list"}
STRING_KINDS = ("text", "choice")
NON_LITERALS = ("this", "source", "item", "{method}")


def field_kind(f: dict | None) -> str | None:
    """Kind of the value a field holds, or None when it is not checked."""
    if not f:
        return None
    t = f.get("type")
    if t == "number":
        return "number"
    if t in ("text", "long_text"):
        return "text"
    if t in ("date", "datetime", "boolean"):
        return t
    if t in ("choice", "_state", "_enum", "party"):
        return "choice"
    if t == "rollup" and f.get("aggregate") in NUMERIC_AGGS:
        return "number"
    if t == "computed" and f.get("options"):
        return "choice"
    return None


def literal_problem(v, kind: str) -> str | None:
    """Why literal v does not fit a field of the given kind, or None."""
    if v is None:
        return None
    if isinstance(v, bool):
        return None if kind == "boolean" else f"boolean value does not match the field's type ({kind})"
    if isinstance(v, (int, float)):
        return None if kind == "number" else f"number value does not match the field's type ({kind})"
    if isinstance(v, str):
        if kind in STRING_KINDS:
            return None
        if kind == "date":
            return None if DATE_RE.fullmatch(v) else f"text value '{v}' is not a date (YYYY-MM-DD)"
        if kind == "datetime":
            return None if DATETIME_RE.fullmatch(v) else f"text value '{v}' is not a date or date-time (ISO 8601)"
        return f"text value '{v}' does not match the field's type ({kind})"
    return None


def kinds_match(a: str, b: str) -> bool:
    def norm(k: str) -> str:
        return "string" if k in STRING_KINDS else "time" if k in ("date", "datetime") else k
    return norm(a) == norm(b)


def setting_problem(setting: dict | None, op: str, kind: str) -> str | None:
    if not setting:
        return None  # unknown setting: reported elsewhere
    sk = SETTING_KIND.get(setting.get("type"))
    if sk is None:
        return None
    if sk == "text_list":
        ok = op == "in" and kind in STRING_KINDS
    elif op == "in":
        ok = False
    elif kind in ("date", "datetime"):
        ok = True  # day counts and dates are combined by the engine; not decided here
    else:
        ok = kinds_match(sk, kind)
    return None if ok else f"setting of type '{setting.get('type')}' does not match the field's type ({kind}) with '{op}'"


def check_value_types(v, where: str, op: str, val, fdef: dict | None, ctx) -> None:
    """Report values of a condition operator that do not fit the compared field's type (v: the Validator)."""
    kind = field_kind(fdef)
    if kind is None or op in ("contains", "shares"):
        return
    if op in ORDER_OPS and kind not in ORDERED_KINDS:
        v.err(where, f"operator '{op}' needs a number, date or datetime field, not a {kind} field")
        return
    for x in (val if isinstance(val, list) else [val]):
        problem = value_problem(v, op, x, kind, ctx)
        if problem:
            v.err(where, problem)


def value_problem(v, op: str, x, kind: str, ctx) -> str | None:
    if isinstance(x, str):
        if x.startswith("settings."):
            return setting_problem(v.settings.get(x[9:]), op, kind)
        if x == "today":
            return None if kind in ("date", "datetime") else f"'today' does not match the field's type ({kind})"
        if x in NON_LITERALS or x.startswith("link."):
            return None  # checked by the reference checks
        if x.startswith(FIELD_REF_ROOTS):
            return ref_problem(v, x, kind, ctx)
    return literal_problem(x, kind)


def ref_problem(v, x: str, kind: str, ctx) -> str | None:
    root, _, rest = x.partition(".")
    rt = {"this": ctx.this, "source": ctx.source, "item": ctx.item, "lookup": ctx.lookup}.get(root)
    if rt is None or not rest:
        return None  # a root used where it has no meaning is reported by the reference checks
    try:
        r = v.resolve(rt, rest)
    except ValueError:
        return None  # reported by the reference check
    other = field_kind(v.value_def(r[1], r[0]))
    if other is None or kinds_match(kind, other):
        return None
    return f"'{x}' is a {other} field; it does not match the field's type ({kind})"
