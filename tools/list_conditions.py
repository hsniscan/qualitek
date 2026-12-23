"""What the filter of a list may ask (decision 0021 §3): the 'where' of a grid and of its ready filters.

A list turns its filter into one question to the database, asked of the record itself. It has no such form yet for a
comparison with another field of the record ('this', 'this.x'), for a question asked of each linked record ('each'), of
two lists ('shares') or of other records ('related'); and a moment written without a zone is another moment on every
server. Such a table would end in an error every time it is opened, so the definition is refused here, where whoever
writes it sees why. The same holds for a path no list can be asked by: one that names a place of a link whose places have
no numbers ('welds[5]'), and one through more than four links. Rules and rollups are worked out in memory and may ask all of it. The rest of a condition
(validate.py, value_types.py) is checked elsewhere; what they refuse is not reported a second time.
"""
from __future__ import annotations

import datetime
import re

from value_types import field_kind, literal_problem

MOMENT_RE = re.compile(r"([0-9]{4}-[0-9]{2}-[0-9]{2})(T([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9](\.[0-9]{1,9})?)?"
                       r"(Z|[+-](0[0-9]|1[0-4]):[0-5][0-9]))?")
YEARS = (1900, 2200)  # those the engine keeps (LIMITS.years)
PATH_LINKS = 4  # links a path goes through or ends at (LIMITS.pathLinks of the engine)
OPS = ("is", "is_not", "in", "gt", "gte", "lt", "lte", "contains")


def check_list_condition(v, where: str, c, rt: str) -> None:
    """Report what a list of records of type rt cannot filter by (v: the Validator)."""
    if not isinstance(c, dict):
        return
    if "all" in c or "any" in c:
        key = "all" if "all" in c else "any"
        for i, sub in enumerate(c[key]):
            check_list_condition(v, f"{where}.{key}[{i}]", sub, rt)
        return
    if "not" in c:
        check_list_condition(v, f"{where}.not", c["not"], rt)
        return
    for word in ("related", "each", "shares"):
        if word in c:
            v.err(where, f"a list cannot be filtered by '{word}' yet")
            return
    check_path(v, where, rt, c.get("field"))
    for op in OPS:
        if op in c:
            check_values(v, f"{where}.{op}", c[op], is_moment_field(v, rt, c.get("field")))


def resolved(v, rt: str, path, **how):
    """None: it does not resolve, which the reference check reports."""
    try:
        return v.resolve(rt, path, **how)
    except ValueError:
        return None


def check_path(v, where: str, rt: str, path) -> None:
    if not isinstance(path, str) or resolved(v, rt, path) is None:
        return
    try:
        v.resolve(rt, path, places_only=True)
    except ValueError as e:
        v.err(where, str(e))
    segs = path.split(".")
    ends = [resolved(v, rt, ".".join(segs[:n + 1])) for n in range(len(segs))]
    if sum(1 for r in ends if r and r[0] and r[0].get("type") == "link") > PATH_LINKS:
        v.err(where, f"a list cannot be filtered through more than {PATH_LINKS} links ('{path}')")


def is_moment_field(v, rt: str, path) -> bool:
    r = resolved(v, rt, path)
    return r is not None and field_kind(v.value_def(r[1], r[0])) == "datetime"


def check_values(v, where: str, val, moment: bool) -> None:
    for x in (val if isinstance(val, list) else [val]):
        if not isinstance(x, str):
            continue
        if x == "this" or x.startswith("this."):
            v.err(where, f"a list cannot compare a field with another one of the same record yet ('{x}')")
        elif moment and x != "today":
            check_moment(v, where, x)


def check_moment(v, where: str, x: str) -> None:
    said = v.settings.get(x[9:], {}).get("value") if x.startswith("settings.") else x
    # what is no date-time at all, value_types.py reports; of a setting it does not look at the value
    if isinstance(said, str) and (said != x or literal_problem(said, "datetime") is None) and not is_moment(said):
        v.err(where, f"'{said}' is not a moment a list can filter by: write a day, or a time with its zone "
                     "(2026-01-31T10:00:00Z)")


def is_moment(text: str) -> bool:
    m = MOMENT_RE.fullmatch(text)
    if not m:
        return False
    try:
        day = datetime.date.fromisoformat(m.group(1))
    except ValueError:
        return False
    return YEARS[0] <= day.year <= YEARS[1]
