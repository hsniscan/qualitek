#!/usr/bin/env python3
"""What each field gives away (decision 0014 §5, "Bulaşma"): a field worked out from a hidden field is hidden too.

visibility_dependencies(v) lists, for every computed and rolled-up field and every field with 'visible_when', all
fields it reads, followed to the end. It is not the validator's cycle graph (Validator.dep), which leaves out metrics, the
link a rollup walks and conditions over linked records.

Read by a field: the paths of its formula and conditions with every link walked on the way; a rollup's link
('from' / 'by'), 'field', 'where', 'order_by' and measure; everything its metric reads (where, counts, sums, ratio,
variants, and its formula: paths, conditions and other metrics); every column of a table that is read. Not read:
'group_by' and 'target' of a metric (a rollup takes the value of one record, not the breakdown) and the creation time
that orders 'latest' when there is no 'order_by'.

A dependency is named like a path in a role's field list: field, group.field, link.extra_field. An extra field or a
column also carries what its link or table depends on ('visible_when'): it is never shown without it. 'unresolved'
marks a field whose dependencies cannot be followed; it counts as hidden for every role with a hidden field.

Usage: python tools/visibility.py <definition.json>   (prints the map as JSON, for the parity check)
"""
from __future__ import annotations

import json, sys
from typing import Any, Iterator

from role_fields import inner_fields

FieldKey = tuple  # (record type, path)


class Reads:
    """The fields one definition part reads; unresolved when some reference could not be followed."""

    def __init__(self, v):
        self.v = v
        self.fields: set[FieldKey] = set()
        self.unresolved = False
        self.metrics: set[str] = set()  # already read; metrics may name each other

    # ------------------------------------------------------------------ paths and values
    def path(self, rt: str | None, path: str) -> str | None:
        """Every field on the way of `path`; returns the record type a link at its end points to."""
        segs, end = path.split("."), None
        for n in range(1, len(segs) + 1):
            try:
                fdef, owner, key, final = self.v.resolve(rt, ".".join(segs[:n]))
            except ValueError:
                self.unresolved |= n == len(segs)
                continue
            self.fields.add((final, "parent") if key == "children" else (owner, key))
            if fdef is not None and fdef.get("type") == "table" and "." not in key:
                self.fields.update((owner, f"{key}.{column}") for column in inner_fields(fdef))
            end = final if fdef is None else fdef.get("to")
        return end

    def value(self, x: Any, ctx: dict) -> None:
        if isinstance(x, list):
            for i in x:
                self.value(i, ctx)
        elif isinstance(x, str):
            root, dot, rest = x.partition(".")
            if dot and root in ("this", "source", "item", "lookup"):
                self.path(ctx.get(root), rest)

    def condition(self, c: Any, rt: str | None, ctx: dict, group: tuple | None = None) -> None:
        """group: (group id, its fields) when bare names may mean fields of the same group item."""
        if not isinstance(c, dict):
            return
        for sub in [*c.get("all", []), *c.get("any", []), *([c["not"]] if "not" in c else [])]:
            self.condition(sub, rt, ctx, group)
        item = self.path(rt, c["each"]) if c.get("each") else None
        inner = {**ctx, "item": item} if item else ctx
        if "related" in c:
            self.condition(c.get("where"), c["related"], inner)
        elif "field" in c:
            if group and c["field"] in group[1]:
                self.fields.add((rt, f"{group[0]}.{c['field']}"))
            else:
                self.path(item if c.get("each") else rt, c["field"])
            for op, x in c.items():
                if op not in ("field", "each"):
                    self.value(x, inner)

    def expression(self, e: Any, rt: str | None) -> None:
        if isinstance(e, str):
            if e != "today" and not e.startswith("settings."):
                self.path(rt, e)
        elif isinstance(e, dict):
            if "metric" in e:
                self.metric(e["metric"])
            for a in e.get("args", []):
                self.expression(a, rt)
            for case in e.get("cases", []):
                self.condition(case.get("when"), rt, {"this": rt})
                if not isinstance(case.get("value"), str):  # a bare string is an option id
                    self.expression(case.get("value"), rt)

    # ------------------------------------------------------------------ rollups and metrics
    def rollup(self, f: dict, rt: str) -> None:
        frm = f.get("by" if "metric" in f else "from", "")
        src = self.path(rt, frm)
        if "metric" in f:
            self.metric(f["metric"])
            return
        for x in (f.get("field"), f.get("order_by")):
            if x and x.startswith("link."):
                self.extra_field(rt, frm, x[5:])
            elif x:
                self.path(src, x)
        self.measure(src, f.get("measure"))
        self.condition(f.get("where"), src, {"this": rt})

    def extra_field(self, rt: str, frm: str, name: str) -> None:
        owner, _, link = frm.rpartition(".")
        owner = owner or rt
        if name in inner_fields(self.v.rts.get(owner, {}).get("fields", {}).get(link, {})):
            self.fields.add((owner, f"{link}.{name}"))
        else:
            self.unresolved = True

    def measure(self, rt: str | None, name: str | None) -> None:
        if name is None:
            return
        measures = self.v.rts.get(rt, {}).get("measures", {})
        if name not in measures:
            self.unresolved = True
        elif isinstance(measures[name], str):
            self.path(rt, measures[name])

    def metric(self, mid: str) -> None:
        m = self.v.metrics.get(mid)
        if m is None:
            self.unresolved = True
        elif mid not in self.metrics:
            self.metrics.add(mid)
            rt = m.get("record_type")
            self.condition(m.get("where"), rt, {"this": rt})
            for part in (m, *m.get("variants", [])):
                self.condition(part.get("when"), rt, {"this": rt})
                self.calculation(part, rt)
            self.expression(m.get("formula"), rt)

    def calculation(self, m: dict, rt: str | None) -> None:
        for part in (m, *m.get("ratio", {}).values()):
            self.condition(part.get("count"), rt, {"this": rt})
            if part is not m:
                self.condition(part.get("where"), rt, {"this": rt})
            for k in ("sum", "avg", "count_distinct"):
                if k in part:
                    self.path(rt, part[k])
            self.measure(rt, part.get("measure"))


# ----------------------------------------------------------------------------- the map
def field_paths(rt_def: dict) -> Iterator[tuple[str, dict, dict, tuple | None]]:
    """(path, field definition, that of the link or table it is part of, (group id, group fields) | None) of every
    field a role's list can name."""
    for name, f in rt_def.get("fields", {}).items():
        yield name, f, {}, None
        yield from ((f"{name}.{s}", sf, f, None) for s, sf in inner_fields(f).items())
    for g, gd in rt_def.get("field_groups", {}).items():
        yield from ((f"{g}.{s}", sf, {}, (g, gd["fields"])) for s, sf in gd.get("fields", {}).items())


def direct_reads(v) -> dict[FieldKey, Reads]:
    out = {}
    for rt, r in v.d.get("record_types", {}).items():
        for path, f, container, group in field_paths(r):
            t = f.get("type")
            if t not in ("computed", "rollup") and not f.get("visible_when") and not container.get("visible_when"):
                continue
            reads = out[(rt, path)] = Reads(v)
            if t == "computed":
                reads.expression(f.get("formula"), rt)
            elif t == "rollup":
                reads.rollup(f, rt)
            reads.condition(f.get("visible_when"), rt, {"this": rt}, group)
            reads.condition(container.get("visible_when"), rt, {"this": rt})
    return out


def visibility_dependencies(v) -> dict[str, dict[str, dict]]:
    """{record type: {path: {"fields": [[record type, path], ...], "unresolved": bool}}}, everything sorted."""
    direct, out = direct_reads(v), {}
    for key in sorted(direct):
        found, unresolved, todo = set(), False, [key]
        while todo:
            reads = direct.get(todo.pop())
            if reads is None:
                continue
            unresolved |= reads.unresolved
            new = reads.fields - found
            found |= new
            todo += new
        out.setdefault(key[0], {})[key[1]] = {"fields": [list(x) for x in sorted(found - {key})],
                                              "unresolved": unresolved}
    return out


def main() -> None:
    from validate import Validator, load_json
    sys.stdout.reconfigure(encoding="utf-8")
    print(json.dumps(visibility_dependencies(Validator(load_json(sys.argv[1]))), ensure_ascii=False))


if __name__ == "__main__":
    main()
