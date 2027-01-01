#!/usr/bin/env python3
"""Validate a Qualitek project definition.

Usage: python3 validate.py <definition.json> [--schema <schema.json>] [--role-members <file>]
       python3 validate.py --package packages/<id>   (package folder + closure of its requires)

1. JSON Schema (draft 2020-12) validation.
2. Cross-reference checks the schema cannot express: references to record types,
   fields (incl. link traversal, field groups, reverse hops), option lists, roles,
   workflow steps/states, views, templates, metrics, settings, rules; rollup
   sources, 'link.<through field>' and 'count_distinct' fields, '{method}' as a
   group-item value; rollup/computed cycles; rule trigger cycles; workflow role coverage;
   menu entries; bilingual labels; value types in conditions (tools/value_types.py); what a list can be
   filtered by (tools/list_conditions.py); role access
   to modules and records, and separation of duty (tools/role_access.py; exact with --role-members);
   field lists and actions of roles (tools/role_fields.py), hidden fields given away by fields worked out from
   them (tools/visibility_checks.py), names of the engine (tools/engine_fields.py), fields taken away in the project
   (tools/archived_fields.py), party access of record types and the
   default-deny rule for narrow roles (tools/party_access.py).
3. Decision 0002 (tools/ownership.py): module/package ownership, the module reference
   rule, module requires direction, role references. --package first composes the
   folder with its required packages using tools/compose.py.
Exit code 0 when no errors, 1 otherwise.
"""
import argparse, json, os, re, sys
from itertools import combinations

from archived_fields import check_archived_fields
from card_layouts import check_card_layouts
from cell_entry import check_describe, check_new_row
from engine_fields import ENGINE_FIELDS, RESERVED_NAMES, actor_fields
from folded import check_folded
from list_conditions import check_list_condition
from lookup_writes import check_item_lists, check_prefer, check_row, check_written
from lookups import check_lookup
from party_access import check_party_access, check_role_scopes
from reads_as import check_reads_as
from role_access import check_role_access, check_separation_of_duty
from role_fields import check_role_fields
from uploads import check_decided_together, check_importable, check_opened, check_replace_by, check_stand_in, check_then
from value_types import check_value_types
from visibility_checks import check_visibility

try:
    from jsonschema import Draft202012Validator
except ImportError:  # pragma: no cover
    sys.exit("jsonschema is required: pip install --break-system-packages jsonschema")

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_SCHEMA = os.path.normpath(os.path.join(HERE, "..", "schema", "definition.schema.json"))

BUILTIN_RECORD_TYPES = {  # engine-provided record types (decision: step events are queryable)
    "step_event": {"label": {"tr": "Adım olayı", "en": "Step event"}, "fields": {
        "workflow": {"type": "text"}, "step": {"type": "text"}, "record": {"type": "text"},
        "action": {"type": "_enum", "values": {"submitted", "approved", "rejected", "revoked"}},
        "actor": {"type": "user"}, "submitted_by": {"type": "user"}, "at": {"type": "datetime"},
        "reason": {"type": "text"}, "photo": {"type": "photo"}, "party": {"type": "party"}}},
}
def repeated(texts):
    """Every text that stands in the list more than once, each of them once."""
    return [t for t in dict.fromkeys(texts) if t is not None and texts.count(t) > 1]


PLACE = re.compile(r"[^.\[]+\[\d+\]")  # one place of a field of the record itself; past the link it is only read
OPS = ["is", "is_not", "in", "gt", "gte", "lt", "lte", "contains", "shares"]
REF_ROOTS = ("settings.", "this.", "source.", "item.", "lookup.", "link.")
DATA_AGGS = {"sum", "min", "max", "avg", "latest", "previous"}
VALUE_AGGS = {"min", "max", "latest", "previous"}  # the rollup's value is one value of its 'field' (same type)
GROUP_ITEM = "{method}"
BLANK = re.compile(r"[ \t\n\v\f\r\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]*")  # same set as \s in JavaScript
ORDERABLE_TYPES = {"date", "datetime", "number", "sequence"}  # rollup order_by  # placeholder for the current item of a field group


class Ctx:
    """Reference context for a condition/value: which record type 'this', 'source', 'item', 'lookup', 'link' mean."""

    def __init__(self, this=None, source=None, item=None, lookup=None, link=None, group_over=None):
        self.this, self.source, self.item, self.lookup, self.link = this, source, item, lookup, link
        self.group_over = group_over  # option list of the field group a rollup's 'where' is evaluated in

    def but(self, **kw):
        c = Ctx(self.this, self.source, self.item, self.lookup, self.link, self.group_over)
        for k, v in kw.items():
            setattr(c, k, v)
        return c


def is_actor(fdef):
    return bool(fdef) and bool(fdef.get("_engine_actor"))


def is_empty_default(x):
    """Blank text, an empty list or an empty object: written, but it leaves the field without a value."""
    return x == [] or x == {} or (isinstance(x, str) and BLANK.fullmatch(x) is not None)


def is_setting_default(f):
    d = f.get("default")
    return isinstance(d, str) and d.startswith("settings.")


class Validator:
    def __init__(self, d, role_members=None):
        self.d = d
        self.role_members = role_members  # optional {role id: member count} for the exact separation-of-duty check
        self.errors = []
        self.langs = d.get("project", {}).get("languages", ["tr", "en"])
        self.settings = d.get("project", {}).get("settings", {})
        self.options = d.get("option_lists", {})
        self.roles = d.get("roles", {})
        self.views = d.get("views", {})
        self.metrics = d.get("metrics", {})
        self.templates = d.get("templates", {})
        self.rules = {r.get("id"): r for r in d.get("rules", []) if isinstance(r, dict)}
        self.workflows = {k: v for k, v in d.get("workflows", {}).items() if k != "inspection_plans"}
        self.rts = {}
        self.groups = {}       # rt -> {group: {"items": set, "fields": {...}}}
        self.build_model()
        self.dep = {}          # derived-field dependency graph

    # ------------------------------------------------------------ helpers
    def err(self, where, msg):
        self.errors.append(f"{where}: {msg}")

    def option_ids(self, list_id):
        ol = self.options.get(list_id)
        return {i["id"] for i in ol.get("items", [])} if ol else set()

    def build_model(self):
        for name, rt in BUILTIN_RECORD_TYPES.items():
            self.rts[name] = {"fields": dict(rt["fields"]), "measures": {}, "builtin": True}
            self.groups[name] = {}
        for name, rt in self.d.get("record_types", {}).items():
            fields = dict(ENGINE_FIELDS)
            fields.update(rt.get("fields", {}))
            if rt.get("parent"):
                fields["parent"] = {"type": "link", "to": rt["parent"]}
            self.rts[name] = {"fields": fields, "measures": rt.get("measures", {}), "def": rt}
            self.groups[name] = {}
            for g, gd in rt.get("field_groups", {}).items():
                self.groups[name][g] = {"items": self.option_ids(gd.get("repeat_over")), "fields": gd.get("fields", {}),
                                        "over": gd.get("repeat_over")}
        # engine-managed workflow fields
        for wid, wf in self.workflows.items():
            rt = wf.get("record_type")
            if rt not in self.rts:
                continue
            sf = wf.get("state_field")
            hb = wf.get("held_by")
            self.check_engine_names(wid, sf, (hb or {}).get("field"))
            if sf:
                if sf in self.d["record_types"].get(rt, {}).get("fields", {}):
                    self.err(f"workflows.{wid}.state_field", f"'{sf}' is engine-managed and must not be declared in record_types.{rt}.fields")
                if wf.get("kind") == "status":
                    vals = {s if isinstance(s, str) else s.get("id") for s in wf.get("states", [])}
                else:
                    vals = {None}
                    for s in wf.get("steps", []):
                        for st in ("pending", "approved", "rejected"):
                            vals.add(f"{s.get('id')}:{st}")
                self.rts[rt]["fields"][sf] = {"type": "_state", "values": vals, "workflow": wid}
            if hb and hb.get("field"):
                if hb["field"] in self.d["record_types"].get(rt, {}).get("fields", {}):
                    self.err(f"workflows.{wid}.held_by", f"'{hb['field']}' is engine-managed and must not be declared in record_types.{rt}.fields")
                self.rts[rt]["fields"][hb["field"]] = {"type": "choice", "options": hb.get("options"), "_engine": True}
            if wf.get("kind", "inspection") == "inspection":
                self.add_actor_fields(wid, wf, rt)
        # children reverse for parent
        for name, rt in self.d.get("record_types", {}).items():
            if rt.get("parent") in self.rts:
                self.rts[rt["parent"]].setdefault("children_of", []).append(name)

    def check_engine_names(self, wid, state, holder):
        """A state or held_by field named like a field that is always returned could not be hidden from any role."""
        w = f"workflows.{wid}"
        if state in RESERVED_NAMES:
            self.err(f"{w}.state_field", f"'{state}' is a name of the engine and cannot be the state_field")
        if holder in RESERVED_NAMES:
            self.err(f"{w}.held_by", f"'{holder}' is a name of the engine and cannot be the held_by field")
        elif holder and holder == state:
            self.err(f"{w}.held_by", f"'{holder}' is also the state_field of the workflow")

    def add_actor_fields(self, wid, wf, rt):
        """Decision 0003 §6: per inspection step the engine adds read-only <step>_submitted_by/_at and,
        when the step has approvers, <step>_approved_by/_at, derived from step events."""
        declared = self.d["record_types"].get(rt, {}).get("fields", {})
        for name, ftype in actor_fields(wf):
            if name in declared:
                self.err(f"record_types.{rt}.fields.{name}",
                         f"'{name}' is an engine actor field of workflow '{wid}' and must not be declared")
            self.rts[rt]["fields"][name] = {"type": ftype, "_engine_actor": True, "workflow": wid}

    def group_field(self, rt, item, fname):
        """item: option id or '{method}'. Returns field def or None."""
        for g, gd in self.groups.get(rt, {}).items():
            if (item == "{method}" or item in gd["items"]) and fname in gd["fields"]:
                f = gd["fields"][fname]
                if item != "{method}" and f.get("only_for") and item not in f["only_for"]:
                    return ("only_for", g)
                return (f, g)
        return None

    def is_group_item(self, rt, seg):
        return seg == "{method}" or any(seg in gd["items"] for gd in self.groups.get(rt, {}).values())

    # ------------------------------------------------------------ reference notes (used by ownership.py)
    def note(self, where, ref):
        """Called for every resolved reference: ref is ('rt', X) | ('field', rt, key) | ('setting', X) | ('role', X) | ('list', X)
        | ('literal', rt, field, value) for a literal compared with a field in a condition.
        The base validator ignores it; OwnershipValidator records it for the module reference rule."""

    def resolve(self, rt, path, allow_reverse=True, allow_records=False, where=None, places_only=False):
        """Resolve a field path from record type rt. 'places_only': an index is allowed only on a link with slots.
        Returns (field_def | None, owner_rt, field_key, final_rt). field_def None => a set of records of final_rt (reverse hop / link end).
        Raises ValueError with a readable message. With 'where', every hop is reported through note()."""
        hops = self._resolve(rt, path, allow_reverse, allow_records, places_only)
        result = hops.pop()
        if where is not None:
            for h in hops:
                self.note(where, h)
        return result

    def _resolve(self, rt, path, allow_reverse, allow_records, places_only):
        """Returns the hops walked (('rt', X) / ('field', rt, key)) followed by the resolve result as last element."""
        if rt not in self.rts:
            raise ValueError(f"unknown record type '{rt}'")
        segs = path.split(".")
        cur, i, fdef, owner, key = rt, 0, None, rt, None
        hops = [("rt", rt)]
        while i < len(segs):
            raw = segs[i]
            m = re.fullmatch(r"(.+)\[(\d+)\]", raw)
            seg = m.group(1) if m else raw
            fields = self.rts[cur]["fields"]
            if m and seg not in fields and (seg == "children" or seg in self.rts or self.is_group_item(cur, seg)):
                raise ValueError(f"index [{m.group(2)}] used on '{seg}' which is not a many-link")
            if seg in fields:
                fdef, owner, key = fields[seg], cur, seg
                if m and not (fdef.get("type") == "link" and fdef.get("many")):
                    raise ValueError(f"index [{m.group(2)}] used on '{seg}' which is not a many-link")
                if m and fdef.get("max") is not None and int(m.group(2)) >= fdef["max"]:
                    raise ValueError(f"index [{m.group(2)}] exceeds max {fdef['max']} of '{seg}'")
                if m and places_only and not fdef.get("slots"):
                    raise ValueError(f"index [{m.group(2)}] used on '{seg}', which has no places of its own (slots)")
                hops.append(("field", cur, seg))
                i += 1
            elif self.is_group_item(cur, seg):
                if i + 1 >= len(segs):
                    raise ValueError(f"field-group item '{seg}' must be followed by a field name in '{path}'")
                gf = self.group_field(cur, seg, segs[i + 1])
                if gf is None:
                    raise ValueError(f"no field-group field '{segs[i + 1]}' for item '{seg}' in record type '{cur}'")
                if gf[0] == "only_for":
                    raise ValueError(f"field '{segs[i + 1]}' of group '{gf[1]}' is not generated for '{seg}' (only_for)")
                fdef, owner, key = gf[0], cur, f"{gf[1]}.{segs[i + 1]}"
                hops.append(("field", cur, gf[1]))
                i += 2
            elif seg == "children" and self.rts[cur].get("children_of") and allow_reverse:
                kids = self.rts[cur]["children_of"]
                cur, fdef, owner, key = kids[0], None, cur, "children"
                hops.append(("rt", cur))
                i += 1
                continue
            elif allow_reverse and seg in self.rts and i + 1 < len(segs) and segs[i + 1] in self.rts[seg]["fields"] \
                    and self.rts[seg]["fields"][segs[i + 1]].get("type") == "link" and self.rts[seg]["fields"][segs[i + 1]].get("to") == cur:
                cur, fdef, owner, key = seg, None, seg, segs[i + 1]
                hops += [("rt", seg), ("field", seg, segs[i + 1])]
                i += 2
                continue
            else:
                raise ValueError(f"'{seg}' is not a field of '{cur}' (path '{path}')")
            if i < len(segs):
                t = fdef.get("type")
                if t == "link":
                    if fdef.get("to") not in self.rts:
                        raise ValueError(f"link '{key}' points to unknown record type '{fdef.get('to')}'")
                    cur, fdef = fdef["to"], None
                    hops.append(("rt", cur))
                    continue
                if t in ("choice", "_state") and segs[i] == "label" and i == len(segs) - 1:
                    return hops + [({"type": "text"}, owner, key, cur)]
                raise ValueError(f"cannot traverse past '{key}' (type {t}) in '{path}'")
        if fdef is None and not allow_records:
            # path ended on a link target set: acceptable for links (e.g. 'welds'), reverse hops return records
            return hops + [(None, owner, key, cur)]
        return hops + [(fdef, owner, key, cur)]

    def try_resolve(self, where, rt, path, **kw):
        try:
            return self.resolve(rt, path, where=where, **kw)
        except ValueError as e:
            self.err(where, str(e))
            return None

    def check_setting(self, where, ref):
        name = ref.split(".", 1)[1]
        self.note(where, ("setting", name))
        if name not in self.settings:
            self.err(where, f"unknown setting '{name}'")

    def check_role_list(self, where, roles):
        for r in roles or []:
            self.note(where, ("role", r))
            if r not in self.roles:
                self.err(where, f"unknown role '{r}'")

    def check_recipients(self, where, to, rt=None):
        if isinstance(to, list):
            self.check_role_list(where, to)
        elif isinstance(to, str):
            if to.startswith("lists."):
                self.note(where, ("list", to[6:]))
                if to[6:] not in self.d.get("project", {}).get("lists", {}):
                    self.err(where, f"unknown recipient list '{to[6:]}'")
            elif to.startswith("field:"):
                if rt:
                    self.try_resolve(where, rt, to[6:])

    # ------------------------------------------------------------ values & conditions
    def check_value(self, where, v, ctx, field=None):
        if isinstance(v, list):
            for x in v:
                self.check_value(where, x, ctx, field)
            return
        if not isinstance(v, str):
            return
        if v.startswith("settings."):
            self.check_setting(where, v)
            return
        for root, rt in (("this", ctx.this), ("source", ctx.source), ("item", ctx.item)):
            if v == root:
                if rt is None:
                    self.err(where, f"'{root}' used where it has no meaning")
                return
            if v.startswith(root + "."):
                if rt is None:
                    self.err(where, f"'{root}.' reference used where it has no meaning: '{v}'")
                else:
                    self.try_resolve(where, rt, v[len(root) + 1:])
                return
        if v.startswith("lookup."):
            if ctx.lookup is None:
                self.err(where, f"'{v}' used without a lookup")
            else:
                self.try_resolve(where, ctx.lookup, v[7:])
            return
        if v.startswith("link."):
            if ctx.link is None:
                self.err(where, f"'{v}' used outside a link with 'through' fields")
            elif v[5:] not in ctx.link:
                self.err(where, f"'{v[5:]}' is not a 'through' field of the link")
            return
        if v == "today":
            return
        if v == GROUP_ITEM:
            self.check_group_item_value(where, ctx, field)
            return
        # literal: check against option list / state values when known
        if field is not None:
            t = field.get("type")
            if t == "choice" and field.get("options") in self.options and v not in self.option_ids(field["options"]):
                self.err(where, f"value '{v}' is not an item of option list '{field['options']}'")
            elif t in ("_state", "_enum") and v not in field.get("values", set()):
                self.err(where, f"value '{v}' is not a valid state/value ({sorted(x for x in field['values'] if x)})")

    def check_group_item_value(self, where, ctx, field):
        """'{method}' as a value: the current item of the field group that holds the rollup being checked.
        Valid only in such a rollup's 'where', compared (is/is_not/in) with a choice field over the group's list."""
        if ctx.group_over is None:
            self.err(where, f"'{GROUP_ITEM}' as a value is only meaningful in the 'where' of a rollup inside a field group")
        elif field is None or field.get("type") != "choice" or field.get("options") != ctx.group_over:
            self.err(where, f"'{GROUP_ITEM}' must be compared (is/is_not/in) with a choice field over '{ctx.group_over}'")

    def check_condition(self, where, c, rt, ctx):
        if not isinstance(c, dict):
            return
        if "all" in c or "any" in c:
            for i, sub in enumerate(c.get("all", c.get("any", []))):
                self.check_condition(f"{where}.{'all' if 'all' in c else 'any'}[{i}]", sub, rt, ctx)
            return
        if "not" in c:
            self.check_condition(f"{where}.not", c["not"], rt, ctx)
            return
        item_rt = None
        if c.get("each"):
            r = self.try_resolve(f"{where}.each", rt, c["each"])
            if r:
                if not r[0] or r[0].get("type") != "link":
                    self.err(f"{where}.each", f"'{c['each']}' is not a link field")
                else:
                    item_rt = r[0]["to"]
        if "related" in c:
            rel = c["related"]
            if rel not in self.rts:
                self.err(f"{where}.related", f"unknown record type '{rel}'")
                return
            ictx = ctx.but(this=rt if ctx.this is None else ctx.this, item=item_rt if item_rt else ctx.item)
            if "where" in c:
                self.check_condition(f"{where}.where", c["where"], rel, ictx)
            for k, v in c.get("count", {}).items():
                if isinstance(v, str):
                    self.check_setting(f"{where}.count", v)
                check_value_types(self, f"{where}.count", k, v, {"type": "number"}, ctx)
            return
        ops = [o for o in OPS if o in c]
        if len(ops) != 1:
            self.err(where, f"a field condition needs exactly one operator, found {ops or 'none'}")
            return
        target_rt = item_rt if c.get("each") else rt
        if target_rt is None:
            return
        fdef = None
        try:
            r = self.resolve(target_rt, c["field"], where=f"{where}.field")
            fdef = self.value_def(r[1], r[0])
        except ValueError as e:
            self.err(f"{where}.field", str(e))
        vctx = ctx.but(item=item_rt) if item_rt else ctx
        val = c[ops[0]]
        if ops[0] in ("is", "in"):
            for lit in (val if isinstance(val, list) else [val]):
                if isinstance(lit, str):
                    self.note(f"{where}.{ops[0]}", ("literal", target_rt, c["field"], lit))
        if ops[0] == "in" and isinstance(val, str):
            self.check_setting(f"{where}.in", val) if val.startswith("settings.") else self.err(f"{where}.in", "'in' needs a list or a setting")
        else:
            self.check_value(f"{where}.{ops[0]}", val, vctx, fdef if ops[0] in ("is", "is_not", "in") else None)
        if not (ops[0] == "in" and isinstance(val, str) and not val.startswith("settings.")):
            check_value_types(self, f"{where}.{ops[0]}", ops[0], val, fdef, vctx)

    # ------------------------------------------------------------ expressions
    def expr_refs(self, e, out, metrics):
        if isinstance(e, str):
            out.append(e)
        elif isinstance(e, dict):
            if "metric" in e:
                metrics.append(e["metric"])
            for a in e.get("args", []):
                self.expr_refs(a, out, metrics)
            for case in e.get("cases", []):
                # decision: a bare string as a case value is a literal (option id), not a field reference
                if "value" in case and not isinstance(case["value"], str):
                    self.expr_refs(case["value"], out, metrics)

    def case_conditions(self, where, e):
        """Every condition of an expression with its place, those of the expressions inside it as well."""
        if not isinstance(e, dict):
            return
        for i, a in enumerate(e.get("args", [])):
            yield from self.case_conditions(f"{where}.args[{i}]", a)
        for i, case in enumerate(e.get("cases", [])):
            if "when" in case:
                yield f"{where}.cases[{i}].when", case["when"]
            yield from self.case_conditions(f"{where}.cases[{i}].value", case.get("value"))

    def check_expression(self, where, e, rt, deps=None):
        refs, mrefs = [], []
        self.expr_refs(e, refs, mrefs)
        for r in refs:
            if r == "today":
                continue
            if r.startswith("settings."):
                self.check_setting(where, r)
                continue
            if rt is None:
                continue
            res = self.try_resolve(where, rt, r)
            if res and deps is not None:
                deps.add((res[1], res[2]))
        for at, when in self.case_conditions(where, e):
            self.check_condition(at, when, rt, Ctx(this=rt))
            if deps is not None:
                self.cond_deps(when, rt, deps)
        return mrefs

    def cond_deps(self, c, rt, deps):
        if not isinstance(c, dict):
            return
        for k in ("all", "any"):
            for sub in c.get(k, []):
                self.cond_deps(sub, rt, deps)
        if "not" in c:
            self.cond_deps(c["not"], rt, deps)
        if "field" in c and "each" not in c:
            try:
                r = self.resolve(rt, c["field"])
                deps.add((r[1], r[2]))
            except ValueError:
                pass

    # ------------------------------------------------------------ labels
    def check_label(self, where, label):
        missing = [l for l in self.langs if l not in label]
        if missing:
            self.err(where, f"missing label language(s) {missing}")

    def check_labels(self, node, path="$"):
        if isinstance(node, dict):
            for k, v in node.items():
                if k in ("label", "message", "help", "description", "short", "empty_label", "empty") and isinstance(v, dict) and all(isinstance(x, str) for x in v.values()):
                    self.check_label(f"{path}.{k}", v)
                elif k == "slot_labels" and isinstance(v, list):
                    for i, x in enumerate(v):
                        if "group" in x:
                            self.check_label(f"{path}.{k}[{i}].group", x["group"])
                        self.check_labels(x, f"{path}.{k}[{i}]")
                else:
                    self.check_labels(v, f"{path}.{k}")
        elif isinstance(node, list):
            for i, v in enumerate(node):
                self.check_labels(v, f"{path}[{i}]")

    # ------------------------------------------------------------ fields
    def check_field(self, where, fname, f, rt, group=None, inner=False):
        """inner: the field is a table column or an extra field of a link."""
        t = f.get("type")
        if (inner or group is not None) and (t == "table" or (t == "link" and f.get("through"))):
            # no field list and no dependency map can name what is inside it, so it could not be hidden
            self.err(where, "a field inside a field group, a table or a link's 'through' cannot be a table or carry 'through' fields")
        if "label" not in f:
            self.err(where, "field has no label")
        if f.get("required") is True and is_empty_default(f.get("default")):
            self.err(where, "a required field cannot have an empty default")
        self.check_role_list(f"{where}.editable_by", f.get("editable_by"))
        check_replace_by(self, where, f, inner)
        if group is not None and f.get("only_for"):
            bad = set(f["only_for"]) - group["items"]
            if bad:
                self.err(f"{where}.only_for", f"not items of '{group['over']}': {sorted(bad)}")
        elif f.get("only_for"):
            self.err(f"{where}.only_for", "only_for is only meaningful inside a field group")
        if "order" in f and (group is None or f.get("custom") is not True):
            self.err(where, "'order' is only for a field added in the project ('custom') inside a field group")
        if f.get("visible_when"):
            vrt = rt
            if group is not None:
                # resolve sibling group fields first by temporarily using '{method}.' prefix
                self.check_group_condition(f"{where}.visible_when", f["visible_when"], rt, group)
            else:
                self.check_condition(f"{where}.visible_when", f["visible_when"], vrt, Ctx(this=rt))
        if t == "choice":
            if f.get("options") not in self.options:
                self.err(where, f"unknown option list '{f.get('options')}'")
            elif "default" in f and not is_setting_default(f) and f["default"] not in self.option_ids(f["options"]):
                self.err(where, f"default '{f['default']}' is not in option list '{f['options']}'")
        elif t == "link":
            if f.get("to") not in self.rts:
                self.err(where, f"link target '{f.get('to')}' does not exist")
            if f.get("max") and not f.get("many"):
                self.err(where, "'max' needs many: true")
            if f.get("slots"):
                self.check_slots(where, f, nested=inner or group is not None)
            elif "slot_labels" in f:
                self.err(where, "'slot_labels' needs slots: true")
            for tn, tf in f.get("through", {}).items():
                if not f.get("many"):
                    self.err(where, "'through' needs many: true")
                self.check_field(f"{where}.through.{tn}", tn, tf, rt, inner=True)
        elif t == "user":
            self.check_role_list(f"{where}.roles", f.get("roles"))
        elif t == "computed":
            deps = set()
            for ref in self.check_expression(f"{where}.formula", f.get("formula"), rt, deps):
                if ref not in self.metrics:
                    self.err(f"{where}.formula", f"unknown metric '{ref}'")
            self.dep[(rt, f"{group['name']}.{fname}" if isinstance(group, dict) else fname)] = deps
            if f.get("options") and f["options"] not in self.options:
                self.err(where, f"unknown option list '{f['options']}'")
            elif f.get("options") and isinstance(f.get("formula"), dict):
                ids = self.option_ids(f["options"])
                for case in f["formula"].get("cases", []):
                    if isinstance(case.get("value"), str) and case["value"] not in ids:
                        self.err(where, f"case value '{case['value']}' is not in option list '{f['options']}'")
        elif t == "rollup":
            self.check_rollup(where, fname, f, rt, group.get("name") if isinstance(group, dict) else None)
            check_importable(self, where, rt, f)
        elif t == "table":
            for cn, cf in f.get("columns", {}).items():
                self.check_field(f"{where}.columns.{cn}", cn, cf, rt, inner=True)
            rows = f.get("rows")
            if isinstance(rows, dict) and rows.get("over") not in self.options:
                self.err(where, f"table rows over unknown option list '{rows.get('over')}'")
            tol = f.get("tolerance", {})
            for k in ("abs_max", "min", "max"):
                if isinstance(tol.get(k), str):
                    self.check_setting(f"{where}.tolerance", tol[k])
            if tol.get("column") and tol["column"] not in f.get("columns", {}):
                self.err(where, f"tolerance column '{tol['column']}' is not a column")
        if is_setting_default(f):
            # the engine begins a record with a fixed value alone: with any other no record of the type could be written
            self.err(where, f"default '{f['default']}' is a setting; a default is a fixed value")

    def check_slots(self, where, f, nested):
        """Ordered places of a link (decision 0019 section 2): their number is 'max', and a path names one as field[i]."""
        if not f.get("many") or not f.get("max"):
            self.err(where, "'slots' needs many: true and max")
        elif "slot_labels" in f:
            self.check_slot_labels(where, f)
        if nested:
            self.err(where, "'slots' is only for a link field of the record type itself, not inside a field group, a table or a link's 'through'")

    def check_slot_labels(self, where, f):
        """One name for each place, none twice; two are in one group in every language or in none. The one-line name of a
        place, group and label joined by a comma, is made by libs/definition/src/place-names.ts."""
        names = f["slot_labels"]
        if len(names) != f["max"]:
            self.err(where, f"'slot_labels' has {len(names)} names for {f['max']} places")
        for lang in self.langs:
            groups = [n.get("group", {}).get(lang) for n in names]
            full = [", ".join(x for x in (g, n["label"].get(lang)) if x is not None) if lang in n["label"] else None
                    for g, n in zip(groups, names)]
            for name in repeated(full):
                self.err(f"{where}.slot_labels", f"two places are called '{name}'")
        for i, j in combinations(range(len(names)), 2):  # any two may come to stand side by side
            pair = [names[i].get("group"), names[j].get("group")]
            if any(g is None or any(lang not in g for lang in self.langs) for g in pair):
                continue
            one = [lang for lang in self.langs if pair[0][lang] == pair[1][lang]]
            two = [lang for lang in self.langs if lang not in one]
            if one and two:
                self.err(f"{where}.slot_labels", f"places {i + 1} and {j + 1} are in one group in '{one[0]}' and in two in '{two[0]}'")

    def check_group_condition(self, where, c, rt, group):
        """Conditions inside a field group: bare names refer to sibling group fields."""
        if "all" in c or "any" in c:
            for i, sub in enumerate(c.get("all", c.get("any", []))):
                self.check_group_condition(f"{where}[{i}]", sub, rt, group)
            return
        if "not" in c:
            return self.check_group_condition(where, c["not"], rt, group)
        if "field" in c and c["field"] in group["fields"]:
            f = self.value_def(rt, group["fields"][c["field"]])
            for op in OPS:
                if op in c:
                    self.check_value(f"{where}.{op}", c[op], Ctx(this=rt), f if op in ("is", "is_not", "in") else None)
                    check_value_types(self, f"{where}.{op}", op, c[op], f, Ctx(this=rt))
            return
        self.check_condition(where, c, rt, Ctx(this=rt))

    def rollup_link(self, rt, frm):
        """The link field definition a rollup walks ('record_type.link_field' or own link field), or None."""
        if not isinstance(frm, str) or frm == "children":
            return None
        if "." in frm:
            src, lf = frm.split(".", 1)
            return self.rts.get(src, {}).get("fields", {}).get(lf)
        return self.rts.get(rt, {}).get("fields", {}).get(frm)

    def value_def(self, rt, f, depth=0):
        """Field definition describing the VALUE of field f of record type rt: for a rollup keeping one value of
        its source field (min/max/latest/previous with 'field') that source field's definition, else f itself.
        Used so literals compared with such a rollup are still checked against option lists."""
        if not f or f.get("type") != "rollup" or f.get("aggregate") not in VALUE_AGGS or not f.get("field") or depth > 8:
            return f
        lk = self.rollup_link(rt, f.get("from"))
        if not lk or lk.get("type") != "link":
            return f
        src = f["from"].split(".", 1)[0] if "." in f["from"] else lk.get("to")
        if f["field"].startswith("link."):
            return lk.get("through", {}).get(f["field"][5:], f)
        try:
            r = self.resolve(src, f["field"])
        except ValueError:
            return f
        return self.value_def(r[1], r[0], depth + 1) if r[0] else f

    def rollup_source(self, where, rt, frm):
        """Returns source record type for a rollup 'from'/'by' expression."""
        if frm == "children":
            kids = self.rts.get(rt, {}).get("children_of")
            if not kids:
                self.err(where, f"'children' used but no record type has parent '{rt}'")
                return None
            return kids[0]
        if "." in frm:
            src, lf = frm.split(".", 1)
            if src not in self.rts:
                self.err(where, f"rollup source record type '{src}' does not exist")
                return None
            f = self.rts[src]["fields"].get(lf)
            if not f:
                self.err(where, f"rollup source field '{src}.{lf}' does not exist")
                return None
            if f.get("type") != "link" or f.get("to") != rt:
                self.err(where, f"'{src}.{lf}' is not a link to '{rt}'")
                return None
            return src
        f = self.rts.get(rt, {}).get("fields", {}).get(frm)
        if not f or f.get("type") != "link":
            self.err(where, f"rollup 'from' '{frm}' is neither 'record_type.link_field', 'children' nor an own link field")
            return None
        return f.get("to")

    def check_rollup(self, where, fname, f, rt, group=None):
        deps = set()
        if "metric" in f:
            if f["metric"] not in self.metrics:
                self.err(where, f"unknown metric '{f['metric']}'")
            src = self.rollup_source(f"{where}.by", rt, f.get("by", ""))
            if src and f["metric"] in self.metrics and self.metrics[f["metric"]].get("record_type") != src:
                self.err(where, f"metric '{f['metric']}' is on '{self.metrics[f['metric']].get('record_type')}', not on rollup source '{src}'")
        else:
            src = self.rollup_source(f"{where}.from", rt, f.get("from", ""))
            if src:
                agg = f.get("aggregate")
                if agg in DATA_AGGS and not f.get("field") and not f.get("measure"):
                    self.err(where, f"aggregate '{agg}' needs 'field' or 'measure'")
                if agg == "count_distinct":
                    if not f.get("field"):
                        self.err(where, "aggregate 'count_distinct' needs 'field' (the value whose distinct occurrences are counted)")
                    if f.get("measure"):
                        self.err(where, "aggregate 'count_distinct' takes 'field', not 'measure'")
                if f.get("order_by"):
                    self.check_rollup_order_by(f"{where}.order_by", rt, f, src, agg, deps)
                if agg == "percent" and not f.get("where"):
                    self.err(where, "aggregate 'percent' needs a 'where' condition")
                if f.get("field", "").startswith("link."):
                    self.check_rollup_link_field(f"{where}.field", rt, f, src, deps)
                elif f.get("field"):
                    r = self.try_resolve(f"{where}.field", src, f["field"])
                    if r:
                        deps.add((r[1], r[2]))
                if f.get("measure"):
                    ms = self.rts[src]["measures"]
                    if f["measure"] not in ms:
                        self.err(where, f"measure '{f['measure']}' not defined on '{src}'")
                    elif isinstance(ms[f["measure"]], str):
                        deps.add((src, ms[f["measure"]]))
                if f.get("where"):
                    over = self.groups.get(rt, {}).get(group, {}).get("over") if isinstance(group, str) else None
                    self.check_condition(f"{where}.where", f["where"], src, Ctx(this=rt, group_over=over))
                    self.cond_deps(f["where"], src, deps)
        key = f"{group}.{fname}" if isinstance(group, str) else fname
        self.dep[(rt, key)] = deps

    def check_rollup_order_by(self, where, rt, f, src, agg, deps):
        """'order_by': which value orders the linked records for latest/previous (default: creation time)."""
        if agg not in ("latest", "previous"):
            self.err(where, f"'order_by' is only meaningful with aggregate 'latest' or 'previous', not '{agg}'")
        path = f["order_by"]
        if path.startswith("link."):
            lk = self.rollup_link(rt, f.get("from"))
            od = (lk or {}).get("through", {}).get(path[5:])
            if od is None:
                self.err(where, f"order_by '{path}' is not a 'through' field of link '{f.get('from')}'")
                return
        else:
            r = self.try_resolve(where, src, path)
            if not r:
                return
            deps.add((r[1], r[2]))
            od = self.value_def(r[1], r[0])
        t = (od or {}).get("type")
        if t not in ORDERABLE_TYPES:
            self.err(where, f"order_by '{path}' is a {t or 'record set'} field; it must be one of {sorted(ORDERABLE_TYPES)}")

    def check_rollup_link_field(self, where, rt, f, src, deps):
        """'field': 'link.<name>' reads a 'through' field of the link the rollup walks (one value per linked record)."""
        lk = self.rollup_link(rt, f.get("from"))
        name = f["field"][5:]
        if not lk or not lk.get("through"):
            self.err(where, f"'{f['field']}' used but the rollup's link '{f.get('from')}' has no 'through' fields")
            return
        if name not in lk["through"]:
            self.err(where, f"'{name}' is not a 'through' field of link '{f.get('from')}'")
            return
        owner, lf = (src, f["from"].split(".", 1)[1]) if "." in f["from"] else (rt, f["from"])
        self.note(where, ("field", owner, lf))
        deps.add((owner, lf))

    # ------------------------------------------------------------ sections
    def check_project(self):
        p = self.d.get("project", {})
        ids = [x.get("id") for x in p.get("parties", [])]
        if len(ids) != len(set(ids)):
            self.err("project.parties", "duplicate party id")
        for k, s in self.settings.items():
            if s.get("type") == "choice":
                if s.get("options") not in self.options:
                    self.err(f"project.settings.{k}", f"unknown option list '{s.get('options')}'")
                elif s.get("value") not in self.option_ids(s["options"]):
                    self.err(f"project.settings.{k}", f"value '{s.get('value')}' not in '{s['options']}'")
        for k, g in p.get("groupings", {}).items():
            if g.get("record_type") not in self.rts:
                self.err(f"project.groupings.{k}", f"unknown record type '{g.get('record_type')}'")
                continue
            for i, grp in enumerate(g.get("groups", [])):
                if "when" in grp:
                    self.check_condition(f"project.groupings.{k}.groups[{i}].when", grp["when"], g["record_type"], Ctx(this=g["record_type"]))
        for k, l in p.get("lists", {}).items():
            self.check_role_list(f"project.lists.{k}", l.get("roles"))

    def check_option_lists(self):
        for k, ol in self.options.items():
            ids = [i["id"] for i in ol.get("items", [])]
            if len(ids) != len(set(ids)):
                self.err(f"option_lists.{k}", "duplicate item id")

    def check_record_types(self):
        for name, rt in self.d.get("record_types", {}).items():
            w = f"record_types.{name}"
            if name in BUILTIN_RECORD_TYPES:
                self.err(w, "name is reserved for a built-in record type")
            for part in ("fields", "field_groups"):
                for x in rt.get(part, {}):
                    if x in RESERVED_NAMES:
                        self.err(f"{w}.{part}.{x}", f"'{x}' is a name of the engine and must not be declared")
            for fname, f in rt.get("fields", {}).items():
                self.check_field(f"{w}.fields.{fname}", fname, f, name)
            for g, gd in rt.get("field_groups", {}).items():
                if gd.get("repeat_over") not in self.options:
                    self.err(f"{w}.field_groups.{g}", f"unknown option list '{gd.get('repeat_over')}'")
                    continue
                if "label" not in gd:
                    self.err(f"{w}.field_groups.{g}", "field group has no label")
                if g in self.rts[name]["fields"]:
                    self.err(f"{w}.field_groups.{g}", f"field group '{g}' has the same id as a field of '{name}'")
                clash = self.groups[name][g]["items"] & set(rt.get("fields", {}))
                if clash:
                    self.err(f"{w}.field_groups.{g}", f"option ids collide with field names: {sorted(clash)}")
                for fname, f in gd.get("fields", {}).items():
                    self.check_field(f"{w}.field_groups.{g}.fields.{fname}", fname, f, name, self.groups[name][g] | {"name": g})
            for k in rt.get("key", []):
                if k not in self.rts[name]["fields"]:
                    self.err(f"{w}.key", f"key field '{k}' does not exist")
            pf = rt.get("party_field")
            if pf and self.rts[name]["fields"].get(pf, {}).get("type") != "party":
                self.err(f"{w}.party_field", f"'{pf}' is not a party field")
            if rt.get("parent") and rt["parent"] not in self.rts:
                self.err(f"{w}.parent", f"unknown record type '{rt['parent']}'")
            for m, src in rt.get("measures", {}).items():
                if isinstance(src, str):
                    f = self.rts[name]["fields"].get(src)
                    if not f:
                        self.err(f"{w}.measures.{m}", f"field '{src}' does not exist")
                    elif f.get("type") not in ("number", "computed", "rollup"):
                        self.err(f"{w}.measures.{m}", f"field '{src}' is not numeric")
            check_describe(self, w, name, rt)
            check_decided_together(self, w, name, rt)

    def check_derived_cycles(self):
        derived = set(self.dep)
        graph = {n: [d for d in deps if d in derived] for n, deps in self.dep.items()}
        state, stack = {}, []

        def dfs(n):
            state[n] = 1
            stack.append(n)
            for m in graph.get(n, []):
                if state.get(m) == 1:
                    cyc = stack[stack.index(m):] + [m]
                    self.err("record_types", "cyclic rollup/computed dependency: " + " -> ".join(f"{a}.{b}" for a, b in cyc))
                elif state.get(m) is None:
                    dfs(m)
            stack.pop()
            state[n] = 2

        for n in sorted(graph):
            if state.get(n) is None:
                dfs(n)

    def check_modules(self):
        mods = self.d.get("modules", {})
        for mid, m in mods.items():
            w = f"modules.{mid}"
            for i, v in enumerate(m.get("menu", [])):
                if v not in self.views:
                    self.err(f"{w}.menu[{i}]", f"menu entry '{v}' is not an existing view")
        # decision 0002: ownership is the record type's own 'module' field (modules no longer list record types)
        for rt, r in self.d.get("record_types", {}).items():
            if r.get("module") not in mods:
                self.err(f"record_types.{rt}.module", f"record type '{rt}' belongs to no existing module ('{r.get('module')}')")

    def check_workflows(self):
        for wid, wf in self.workflows.items():
            w = f"workflows.{wid}"
            rt = wf.get("record_type")
            if rt not in self.rts:
                self.err(w, f"unknown record type '{rt}'")
                continue
            self.check_role_list(f"{w}.revoke_roles", wf.get("revoke_roles"))
            if wf.get("kind") == "status":
                states = [s if isinstance(s, str) else s.get("id") for s in wf.get("states", [])]
                if len(states) != len(set(states)):
                    self.err(w, "duplicate state id")
                self.check_role_list(f"{w}.submit_roles", wf.get("submit_roles"))
                default_ok = any(r in self.roles for r in wf.get("submit_roles", []))
                for s in wf.get("states", []):
                    if isinstance(s, str):
                        if not default_ok:
                            self.err(f"{w}.states.{s}", "no existing role can move a record into this state")
                        continue
                    ws = f"{w}.states.{s.get('id')}"
                    self.check_role_list(f"{ws}.submit_roles", s.get("submit_roles"))
                    self.check_role_list(f"{ws}.approve_roles", s.get("approve_roles"))
                    if not (any(r in self.roles for r in s.get("submit_roles", [])) or (not s.get("submit_roles") and default_ok)):
                        self.err(ws, "no existing role can move a record into this state")
                    if s.get("approve_roles") and not any(r in self.roles for r in s["approve_roles"]):
                        self.err(ws, "approval required but no existing role can approve")
                    if isinstance(s.get("due_days"), str):
                        self.check_setting(ws, s["due_days"])
                hb = wf.get("held_by")
                if hb and hb.get("options") and hb["options"] not in self.options:
                    self.err(f"{w}.held_by", f"unknown option list '{hb['options']}'")
                if isinstance(wf.get("transitions"), list):
                    for t in wf["transitions"]:
                        for k in ("from", "to"):
                            if t.get(k) not in states:
                                self.err(f"{w}.transitions", f"unknown state '{t.get(k)}'")
                        self.check_role_list(f"{w}.transitions", t.get("roles"))
                for i, g in enumerate(wf.get("guards", [])):
                    if g.get("to") not in states:
                        self.err(f"{w}.guards[{i}]", f"unknown state '{g.get('to')}'")
                    self.check_condition(f"{w}.guards[{i}].when", g.get("when"), rt, Ctx(this=rt))
                    if isinstance(g.get("else"), str) and g["else"].startswith("settings."):
                        self.check_setting(f"{w}.guards[{i}]", g["else"])
                continue
            ids = [s.get("id") for s in wf.get("steps", [])]
            if len(ids) != len(set(ids)):
                self.err(w, "duplicate step id")
            for s in wf.get("steps", []):
                ws = f"{w}.steps.{s.get('id')}"
                self.check_role_list(f"{ws}.submit_roles", s.get("submit_roles"))
                self.check_role_list(f"{ws}.approve_roles", s.get("approve_roles"))
                if not any(r in self.roles for r in s.get("submit_roles", [])):
                    self.err(ws, "no existing role can submit this step")
                if s.get("approve_roles") is not None and len(s["approve_roles"]) > 0 and not any(r in self.roles for r in s["approve_roles"]):
                    self.err(ws, "approval required but no existing role can approve")
                self.check_role_list(f"{ws}.points", list(s.get("points") or {}))
                if s.get("form"):
                    v = self.views.get(s["form"])
                    if not v:
                        self.err(ws, f"form view '{s['form']}' does not exist")
                    elif v.get("type") != "form" or v.get("record_type") != rt:
                        self.err(ws, f"view '{s['form']}' is not a form of '{rt}'")
                for r in s.get("requires", []):
                    if r not in ids:
                        self.err(ws, f"requires unknown step '{r}'")
                    elif ids.index(r) >= ids.index(s.get("id")):
                        self.err(ws, f"requires later step '{r}'")
                rj = s.get("reject")
                if rj:
                    if rj.get("to") not in ids:
                        self.err(f"{ws}.reject", f"unknown step '{rj.get('to')}'")
                    if rj.get("reason_list") and rj["reason_list"] not in self.options:
                        self.err(f"{ws}.reject", f"unknown option list '{rj['reason_list']}'")
                if isinstance(s.get("due_days"), str):
                    self.check_setting(ws, s["due_days"])
                if s.get("repeat"):
                    self.check_condition(f"{ws}.repeat.until", s["repeat"].get("until"), rt, Ctx(this=rt))
                if s.get("operation") and s["operation"].get("output") not in self.rts:
                    self.err(f"{ws}.operation", f"unknown output record type '{s['operation'].get('output')}'")
        for i, ip in enumerate(self.d.get("workflows", {}).get("inspection_plans", [])):
            w = f"workflows.inspection_plans[{i}]"
            wf = self.workflows.get(ip.get("workflow"))
            if not wf:
                self.err(w, f"unknown workflow '{ip.get('workflow')}'")
                continue
            if wf.get("kind") == "status":
                self.err(w, "inspection plans apply to inspection workflows only")
                continue
            ids = [s.get("id") for s in wf.get("steps", [])]
            self.check_condition(f"{w}.when", ip.get("when"), wf["record_type"], Ctx(this=wf["record_type"]))
            for sid, sd in ip.get("steps", {}).items():
                if sid not in ids:
                    self.err(w, f"unknown step '{sid}'")
                self.check_role_list(f"{w}.steps.{sid}.points", list(sd.get("points") or {}))

    def workflow_steps_for(self, rt):
        out = set()
        for wf in self.workflows.values():
            if wf.get("record_type") == rt:
                out |= {s.get("id") for s in wf.get("steps", [])}
        return out

    def check_rule_target(self, w, at, rt, path, written):
        """A field a rule writes. 'written' collects them, for the rules that trigger each other."""
        res = self.try_resolve(at, rt, path)
        if res:
            written.append((res[1], res[2]))
            if res[0] and res[0].get("type") in ("rollup", "computed", "sequence"):
                self.err(w, f"cannot set derived field '{path}'")
            elif is_actor(res[0]):
                self.err(w, f"cannot set engine actor field '{path}'")
        return res

    def check_rules(self):
        ids = [r.get("id") for r in self.d.get("rules", [])]
        dup = {x for x in ids if ids.count(x) > 1}
        if dup:
            self.err("rules", f"duplicate rule id(s) {sorted(dup)}")
        sets, triggers = {}, {}
        for r in self.d.get("rules", []):
            w = f"rules.{r.get('id')}"
            rt = r.get("record_type")
            if rt not in self.rts:
                self.err(w, f"unknown record type '{rt}'")
                continue
            ctx = Ctx(this=rt)
            for t in r.get("on", []):
                if t.startswith("update:"):
                    res = self.try_resolve(f"{w}.on", rt, t[7:])
                    if res:
                        triggers.setdefault((res[1], res[2]), []).append(r["id"])
                elif t.startswith("step:"):
                    sid = t.split(":")[1]
                    if sid not in self.workflow_steps_for(rt):
                        self.err(f"{w}.on", f"step '{sid}' is not a step of any workflow on '{rt}'")
            if r.get("when"):
                self.check_condition(f"{w}.when", r["when"], rt, ctx)
            if r.get("lookup"):
                tbl = r["lookup"].get("table")
                if tbl not in self.rts:
                    self.err(f"{w}.lookup", f"unknown rule table '{tbl}'")
                else:
                    ctx = ctx.but(lookup=tbl)
                    check_lookup(self, w, r)
                    check_prefer(self, w, r)
            for i, a in enumerate(r.get("do", [])):
                wa = f"{w}.do[{i}]"
                if "set" in a:
                    path = a["set"]
                    if check_item_lists(self, wa, a, rt, ctx.lookup):
                        pass  # each item of the group is written from the same item of the row
                    elif "{method}" in path and not (("method" in self.rts.get(ctx.lookup or "", {}).get("fields", {})) or "method" in self.rts[rt]["fields"]):
                        self.err(wa, "'{method}' used but neither the lookup table nor the record has a 'method' field")
                    written = sets.setdefault(r["id"], [])
                    res = self.check_rule_target(wa, f"{wa}.set", rt, path, written)
                    first = self.rts[rt]["fields"].get(path.split(".")[0], {})
                    lctx = ctx.but(link=first.get("through")) if first.get("type") == "link" and first.get("through") else ctx
                    self.check_value(f"{wa}.to", a.get("to"), lctx, res[0] if res else None)
                    check_written(self, f"{wa}.to", a.get("to"), ctx.lookup, (path, res[0] if res else None), repeats=True)
                    check_row(self, wa, a, rt, ctx.lookup, lambda at, p: self.check_rule_target(at, at, rt, p, written))
                elif "create" in a:
                    crt = a["create"]
                    if crt not in self.rts:
                        self.err(wa, f"unknown record type '{crt}'")
                        continue
                    for k, v in a.get("values", {}).items():
                        res = self.try_resolve(f"{wa}.values", crt, k)
                        self.check_value(f"{wa}.values.{k}", v, ctx, res[0] if res else None)
                        check_written(self, f"{wa}.values.{k}", v, ctx.lookup, (k, res[0] if res else None))
                    if a.get("collect"):
                        cf = self.rts[crt]["fields"].get(a["collect"], {})
                        if cf.get("type") != "link" or not cf.get("many") or cf.get("to") != rt:
                            self.err(wa, f"collect field '{a['collect']}' must be a many-link from '{crt}' to '{rt}'")
                elif "assign" in a:
                    art = a["assign"]
                    if art not in self.rts:
                        self.err(wa, f"unknown record type '{art}'")
                    cand = a.get("candidates", {}).get("record_type")
                    if cand not in self.rts:
                        self.err(wa, f"unknown candidate record type '{cand}'")
                        continue
                    if isinstance(a.get("count"), str):
                        self.check_setting(wa, a["count"])
                    if a["candidates"].get("where"):
                        self.check_condition(f"{wa}.candidates.where", a["candidates"]["where"], cand, Ctx(this=cand, source=rt))
                    for p in a.get("prefer", []):
                        self.try_resolve(f"{wa}.prefer", cand, p.split(":", 1)[1])
                    for k, want in (("source_field", rt), ("target_field", cand)):
                        if a.get(k) and art in self.rts:
                            ff = self.rts[art]["fields"].get(a[k], {})
                            if ff.get("type") != "link" or ff.get("to") != want:
                                self.err(wa, f"{k} '{a[k]}' must be a link from '{art}' to '{want}'")
                elif "notify" in a:
                    self.check_recipients(f"{wa}.notify.to", a["notify"].get("to"), rt)
                elif "task" in a:
                    trt = a["task"].get("record_type")
                    if trt not in self.rts:
                        self.err(wa, f"unknown record type '{trt}'")
                        continue
                    for k, v in a["task"].get("values", {}).items():
                        res = self.try_resolve(f"{wa}.task.values", trt, k)
                        self.check_value(f"{wa}.task.values.{k}", v, ctx, res[0] if res else None)
                        check_written(self, f"{wa}.task.values.{k}", v, ctx.lookup, (k, res[0] if res else None))
            if "check" in r:
                self.check_condition(f"{w}.check", r["check"], rt, ctx)
                if isinstance(r.get("else"), str) and r["else"].startswith("settings."):
                    self.check_setting(f"{w}.else", r["else"])
                    s = self.settings.get(r["else"][9:])
                    if s and (s.get("type") != "choice" or not {"block", "warn"} <= self.option_ids(s.get("options"))):
                        self.err(f"{w}.else", "setting must be a choice offering 'block' and 'warn'")
            if r.get("exception_field") and r["exception_field"] not in self.rts[rt]["fields"]:
                self.err(w, f"exception_field '{r['exception_field']}' does not exist")
        # rule trigger cycles: A sets X, B triggers on update:X, ...
        graph = {a: sorted({b for tgt in tg for b in triggers.get(tgt, [])}) for a, tg in sets.items()}
        state = {}

        def dfs(n, stack):
            state[n] = 1
            for m in graph.get(n, []):
                if state.get(m) == 1:
                    self.err("rules", "rules trigger each other in a cycle: " + " -> ".join(stack[stack.index(m):] + [m]))
                elif state.get(m) is None:
                    dfs(m, stack + [m])
            state[n] = 2

        for n in graph:
            if state.get(n) is None:
                dfs(n, [n])

    def metric_rts(self):
        return {k: m.get("record_type") for k, m in self.metrics.items()}

    def check_calc(self, w, m, rt):
        if "count" in m and m["count"] != "*":
            self.check_condition(f"{w}.count", m["count"], rt, Ctx(this=rt))
        for k in ("sum", "avg", "count_distinct"):
            if k in m:
                self.try_resolve(f"{w}.{k}", rt, m[k])
        if "measure" in m and m["measure"] not in self.rts[rt]["measures"]:
            self.err(f"{w}.measure", f"measure '{m['measure']}' not defined on '{rt}'")
        if "ratio" in m:
            for part in ("num", "den"):
                p = m["ratio"].get(part, {})
                if "count" in p and p["count"] != "*":
                    self.check_condition(f"{w}.ratio.{part}", p["count"], rt, Ctx(this=rt))
                for k in ("sum", "count_distinct"):
                    if k in p:
                        self.try_resolve(f"{w}.ratio.{part}", rt, p[k])
                if "measure" in p and p["measure"] not in self.rts[rt]["measures"]:
                    self.err(f"{w}.ratio.{part}", f"measure '{p['measure']}' not defined on '{rt}'")
                if "where" in p:
                    self.check_condition(f"{w}.ratio.{part}.where", p["where"], rt, Ctx(this=rt))

    def check_metrics(self):
        groupings = self.d.get("project", {}).get("groupings", {})
        for mid, m in self.metrics.items():
            w = f"metrics.{mid}"
            rt = m.get("record_type")
            if rt not in self.rts:
                self.err(w, f"unknown record type '{rt}'")
                continue
            if m.get("where"):
                self.check_condition(f"{w}.where", m["where"], rt, Ctx(this=rt))
            self.check_calc(w, m, rt)
            for i, v in enumerate(m.get("variants", [])):
                if v.get("when"):
                    self.check_condition(f"{w}.variants[{i}].when", v["when"], rt, Ctx(this=rt))
                self.check_calc(f"{w}.variants[{i}]", v, rt)
            if "formula" in m:
                for ref in self.check_expression(f"{w}.formula", m["formula"], None):
                    if ref not in self.metrics:
                        self.err(f"{w}.formula", f"unknown metric '{ref}'")
                    elif ref == mid:
                        self.err(f"{w}.formula", "metric refers to itself")
                    elif not set(m.get("group_by", [])) <= set(self.metrics[ref].get("group_by", [])):
                        self.err(f"{w}.formula", f"group_by of '{mid}' must be a subset of component '{ref}' group_by")
            for g in m.get("group_by", []):
                if g.startswith("grouping:"):
                    gid = g[9:]
                    gd = groupings.get(gid)
                    if not gd:
                        self.err(f"{w}.group_by", f"unknown grouping '{gid}'")
                    elif gd.get("record_type") != rt and not any(f.get("type") == "link" and f.get("to") == gd.get("record_type") for f in self.rts[rt]["fields"].values()):
                        self.err(f"{w}.group_by", f"grouping '{gid}' is on '{gd.get('record_type')}', not reachable from '{rt}'")
                else:
                    self.try_resolve(f"{w}.group_by", rt, g.split(":", 1)[-1], places_only=True)
            t = m.get("target")
            if t and isinstance(t.get("value"), str):
                self.check_setting(f"{w}.target", t["value"])
            if t and t.get("notify"):
                self.check_recipients(f"{w}.target.notify", t["notify"])

    def check_columns(self, w, rt, cols):
        for c in cols or []:
            if isinstance(c, dict):
                self.check_group_column(w, rt, c)
            elif c.startswith("group:"):
                parts = c.split(":")
                if parts[1] not in self.groups.get(rt, {}):
                    self.err(w, f"unknown field group '{parts[1]}' on '{rt}'")
                else:
                    self.note(w, ("field", rt, parts[1]))
                    if len(parts) == 3 and parts[2] not in self.groups[rt][parts[1]]["items"]:
                        self.err(w, f"'{parts[2]}' is not an item of group '{parts[1]}'")
            else:
                self.try_resolve(w, rt, c, places_only=True)

    def check_places_once(self, w, cols):
        """In a list that is typed into, each place stands once: not twice, and not beside the whole field."""
        plain = self.plain_columns(cols)
        places = [c for c in plain if PLACE.fullmatch(c)]
        for c in dict.fromkeys(places):
            name = c[:c.index("[")]
            if name in plain:
                self.err(w, f"'{name}' is listed both as a whole and by place ('{c}')")
            if places.count(c) > 1:
                self.err(w, f"place '{c}' is listed twice")

    def check_group_column(self, w, rt, c):
        """Decision 0003 §2: {group, summary}. Each summary field must be a field of the group that exists for
        every item (a field limited by only_for to some items would leave holes in the collapsed group)."""
        g = c.get("group")
        if g not in self.groups.get(rt, {}):
            self.err(w, f"unknown field group '{g}' on '{rt}'")
            return
        self.note(w, ("field", rt, g))
        gd = self.groups[rt][g]
        for f in c.get("summary", []):
            fdef = gd["fields"].get(f)
            if fdef is None:
                self.err(w, f"summary field '{f}' is not a field of group '{g}'")
            elif fdef.get("only_for") and not gd["items"] <= set(fdef["only_for"]):
                self.err(w, f"summary field '{f}' of group '{g}' exists only for {sorted(fdef['only_for'])}, not for every item")

    def plain_columns(self, cols):
        return [c for c in cols or [] if isinstance(c, str)]

    def check_frozen(self, w, v):
        frozen = v.get("frozen", [])
        cols = self.plain_columns(v.get("columns"))
        for f in frozen:
            if f not in cols:
                self.err(f"{w}.frozen", f"frozen column '{f}' is not in the view's columns")
        if len(set(frozen)) != len(frozen):
            self.err(f"{w}.frozen", "a column is frozen twice")

    def check_not_actor(self, w, rt, paths, what):
        """Engine actor fields are read-only: not in form inputs, queue editable columns, imports or rule 'set'."""
        for p in paths or []:
            if not isinstance(p, str) or p.startswith("group:"):
                continue
            try:
                fdef = self.resolve(rt, p)[0]
            except ValueError:
                continue  # reported by the regular checks
            if is_actor(fdef):
                self.err(w, f"'{p}' is an engine actor field (read-only) and cannot be {what}")

    def check_views(self):
        for vid, v in self.views.items():
            w = f"views.{vid}"
            t = v.get("type")
            rt = v.get("record_type")
            if t in ("grid", "form", "detail") or (t == "matrix" and rt) or (t == "plan" and rt):
                if rt not in self.rts:
                    self.err(w, f"unknown record type '{rt}'")
                    continue
            if t == "grid":
                self.check_columns(f"{w}.columns", rt, v.get("columns"))
                self.check_places_once(f"{w}.columns", v.get("columns"))
                self.check_frozen(w, v)
                check_new_row(self, w, rt, v)
                for fl in v.get("filters", []):
                    self.try_resolve(f"{w}.filters", rt, fl)
                for c in v.get("sort", []):
                    self.try_resolve(f"{w}.sort", rt, c.lstrip("-"), places_only=True)
                filters = [(f"{w}.saved_filters[{i}]", sf.get("where")) for i, sf in enumerate(v.get("saved_filters", []))]
                for fw, cond in [*([(f"{w}.where", v["where"])] if v.get("where") else []), *filters]:
                    self.check_condition(fw, cond, rt, Ctx(this=rt))
                    check_list_condition(self, fw, cond, rt)
                for e in v.get("export", []):
                    if e.startswith("template:"):
                        tp = self.templates.get(e[9:])
                        if not tp:
                            self.err(f"{w}.export", f"unknown template '{e[9:]}'")
                        elif tp.get("record_type") != rt:
                            self.err(f"{w}.export", f"template '{e[9:]}' is for '{tp.get('record_type')}', not '{rt}'")
                for im in v.get("imports", []):
                    i = self.d.get("imports", {}).get(im)
                    if not i:
                        self.err(f"{w}.imports", f"unknown import '{im}'")
                    elif i.get("record_type") != rt:
                        self.err(f"{w}.imports", f"import '{im}' is for '{i.get('record_type')}'")
                for a in v.get("actions", []):
                    r = self.rules.get(a)
                    if not r:
                        self.err(f"{w}.actions", f"unknown rule '{a}'")
                    elif "manual" not in r.get("on", []) or r.get("record_type") != rt:
                        self.err(f"{w}.actions", f"rule '{a}' is not a manual rule on '{rt}'")
            elif t in ("form", "detail"):
                self.check_columns(f"{w}.header", rt, v.get("header"))
                for i, s in enumerate(v.get("sections", [])):
                    self.check_columns(f"{w}.sections[{i}]", rt, s.get("fields"))
                    if t == "form":
                        self.check_not_actor(f"{w}.sections[{i}]", rt, s.get("fields"), "a form input")
                if t == "form":
                    self.check_places_once(f"{w}.sections", [c for s in v.get("sections", []) for c in s.get("fields", [])])
                    check_folded(self, w, rt, v.get("sections", []))
                if v.get("reads_as"):
                    check_reads_as(self, f"{w}.reads_as", rt, v["reads_as"])
                for c in v.get("cards", []):
                    if c not in self.metrics:
                        self.err(f"{w}.cards", f"unknown metric '{c}'")
            elif t == "queue":
                wf = self.workflows.get(v.get("workflow"))
                if not wf:
                    self.err(w, f"unknown workflow '{v.get('workflow')}'")
                    continue
                if v.get("step") not in {s.get("id") for s in wf.get("steps", [])}:
                    self.err(w, f"unknown step '{v.get('step')}' in workflow '{v.get('workflow')}'")
                self.check_columns(f"{w}.columns", wf["record_type"], v.get("columns"))
                self.check_columns(f"{w}.editable", wf["record_type"], v.get("editable"))
                self.check_places_once(f"{w}.editable", v.get("editable"))
                self.check_not_actor(f"{w}.editable", wf["record_type"], v.get("editable"), "editable in a queue")
            elif t == "dashboard":
                part_rts = set()
                for i, p in enumerate(v.get("parts", [])):
                    m = self.metrics.get(p.get("metric"))
                    if not m:
                        self.err(f"{w}.parts[{i}]", f"unknown metric '{p.get('metric')}'")
                        continue
                    part_rts.add(m.get("record_type"))
                    extra = set(p.get("group_by", [])) - set(m.get("group_by", []))
                    if extra:
                        self.err(f"{w}.parts[{i}]", f"group_by {sorted(extra)} not allowed by metric '{p['metric']}'")
                for fl in v.get("filters", []):
                    ok = False
                    for prt in part_rts:
                        try:
                            self.resolve(prt, fl, where=f"{w}.filters")
                            ok = True
                        except ValueError:
                            pass
                    if not ok:
                        self.err(f"{w}.filters", f"filter '{fl}' does not resolve on any part's record type")
            elif t == "matrix":
                if v.get("source") == "inspection_plan":
                    if v.get("workflow") not in self.workflows:
                        self.err(w, f"unknown workflow '{v.get('workflow')}'")
                else:
                    for k in ("rows", "columns"):
                        self.try_resolve(f"{w}.{k}", rt, v.get(k, ""), places_only=True)
                    cell = v.get("cell")
                    if isinstance(cell, dict) and cell.get("metric") not in self.metrics:
                        self.err(f"{w}.cell", f"unknown metric '{cell.get('metric')}'")
                    elif isinstance(cell, str) and cell != "count":
                        self.try_resolve(f"{w}.cell", rt, cell, places_only=True)
            elif t == "scene":
                layers = {l.get("id") for l in self.d.get("scene", {}).get("layers", [])}
                for l in v.get("layers", []):
                    if l not in layers:
                        self.err(f"{w}.layers", f"unknown scene layer '{l}'")
                if v.get("default_layer") and v["default_layer"] not in v.get("layers", []):
                    self.err(w, "default_layer must be one of the view's layers")

    def check_imports(self):
        for iid, im in self.d.get("imports", {}).items():
            w = f"imports.{iid}"
            rt = im.get("record_type")
            if rt not in self.rts:
                self.err(w, f"unknown record type '{rt}'")
                continue
            for m in im.get("match", []):
                self.try_resolve(f"{w}.match", rt, m)
            for col, p in im.get("columns", {}).items():
                res = self.try_resolve(f"{w}.columns['{col}']", rt, p)
                derived = ("rollup", "computed", "_state") if p in im.get("match", []) else ("rollup", "computed", "sequence", "_state")
                uploaded = res and res[0] and "importable" in res[0] and p not in im.get("match", [])
                if res and res[0] and res[0].get("type") in derived and not uploaded:
                    self.err(f"{w}.columns['{col}']", f"cannot import into derived field '{p}'")
                elif res and is_actor(res[0]):
                    self.err(f"{w}.columns['{col}']", f"cannot import into engine actor field '{p}' (read-only, derived from step events)")
            self.check_places_once(f"{w}.columns", list(im.get("columns", {}).values()))
            for m in im.get("match", []):
                if m not in im.get("columns", {}).values():
                    self.err(f"{w}.match", f"match field '{m}' is not mapped from any column")
            check_opened(self, w, rt, im)
            check_stand_in(self, w, rt, im)
            check_then(self, w, iid, im)
            self.check_role_list(f"{w}.approval_roles", im.get("approval_roles"))
            ss = im.get("submit_step")
            if ss:
                wf = self.workflows.get(ss.get("workflow"))
                if not wf:
                    self.err(f"{w}.submit_step", f"unknown workflow '{ss.get('workflow')}'")
                elif wf.get("record_type") != rt or ss.get("step") not in {s.get("id") for s in wf.get("steps", [])}:
                    self.err(f"{w}.submit_step", f"'{ss.get('step')}' is not a step of a workflow on '{rt}'")

    def check_templates(self):
        for tid, t in self.templates.items():
            w = f"templates.{tid}"
            rt = t.get("record_type")
            if rt not in self.rts:
                self.err(w, f"unknown record type '{rt}'")
                continue
            for b, p in t.get("bindings", {}).items():
                self.try_resolve(f"{w}.bindings['{b}']", rt, p)
            if t.get("where"):
                self.check_condition(f"{w}.where", t["where"], rt, Ctx(this=rt))
            for i, tb in enumerate(t.get("tables", [])):
                rows = tb.get("rows")
                if rows == "records":
                    if t.get("scope") != "list":
                        self.err(f"{w}.tables[{i}]", "'records' rows are only valid in list-scope templates")
                    row_rt = rt
                else:
                    res = self.try_resolve(f"{w}.tables[{i}].rows", rt, rows)
                    if not res:
                        continue
                    if res[0] is not None and not (res[0].get("type") == "link" and res[0].get("many")):
                        self.err(f"{w}.tables[{i}].rows", f"'{rows}' is not a many-link or reverse hop")
                        continue
                    row_rt = res[3] if res[0] is None else res[0]["to"]
                self.check_columns(f"{w}.tables[{i}].columns", row_rt, tb.get("columns"))
            for i, p in enumerate(t.get("parts", [])):
                if "template" in p:
                    if p["template"] not in self.templates:
                        self.err(f"{w}.parts[{i}]", f"unknown template '{p['template']}'")
                    elif p["template"] == tid:
                        self.err(f"{w}.parts[{i}]", "bundle includes itself")
                else:
                    res = self.try_resolve(f"{w}.parts[{i}].files", rt, p["files"])
                    if res and (res[0] is None or res[0].get("type") not in ("file", "photo")):
                        self.err(f"{w}.parts[{i}].files", f"'{p['files']}' does not end on a file field")

    def check_scene(self):
        sc = self.d.get("scene")
        if not sc:
            return
        for s in sc.get("sources", []):
            w = f"scene.sources.{s.get('id')}"
            frm = s.get("from", "")
            src = frm.split(".")[0]
            if src not in self.rts:
                self.err(w, f"unknown record type '{src}' in from")
            else:
                res = self.try_resolve(w, src, frm.split(".", 1)[1] if "." in frm else "")
                if res and (res[0] is None or res[0].get("type") != "file"):
                    self.err(w, f"'{frm}' is not a file field")
            for k, o in s.get("objects", {}).items():
                if o.get("record_type") not in self.rts:
                    self.err(f"{w}.objects.{k}", f"unknown record type '{o.get('record_type')}'")
                    continue
                for m in o.get("match", []):
                    self.try_resolve(f"{w}.objects.{k}.match", o["record_type"], m)
        ids = [l.get("id") for l in sc.get("layers", [])]
        if len(ids) != len(set(ids)):
            self.err("scene.layers", "duplicate layer id")
        for l in sc.get("layers", []):
            w = f"scene.layers.{l.get('id')}"
            rt = l.get("target")
            if rt not in self.rts:
                self.err(w, f"unknown target record type '{rt}'")
                continue
            cb = l.get("color_by", "")
            fdef = None
            if cb.startswith("metric:"):
                if cb[7:] not in self.metrics:
                    self.err(w, f"unknown metric '{cb[7:]}'")
            else:
                res = self.try_resolve(f"{w}.color_by", rt, cb)
                fdef = res[0] if res else None
            for s in l.get("scale", []):
                for op in ("is", "is_not", "in"):
                    if op in s:
                        self.check_value(f"{w}.scale", s[op], Ctx(this=rt), fdef)
                        check_value_types(self, f"{w}.scale", op, s[op], fdef, Ctx(this=rt))
            if l.get("visible_when"):
                self.check_condition(f"{w}.visible_when", l["visible_when"], rt, Ctx(this=rt))

    def check_roles(self):
        mods = self.d.get("modules", {})
        for rid, r in self.roles.items():
            w = f"roles.{rid}"
            for m in r.get("modules", []):
                if m not in mods:
                    self.err(f"{w}.modules", f"unknown module '{m}'")
            for rt in r.get("records", {}):
                if rt not in self.rts:
                    self.err(f"{w}.records", f"unknown record type '{rt}'")
        check_role_fields(self)
        check_visibility(self)

    def check_schedules(self):
        ids = [s.get("id") for s in self.d.get("schedules", [])]
        if len(ids) != len(set(ids)):
            self.err("schedules", "duplicate schedule id")
        for s in self.d.get("schedules", []):
            w = f"schedules.{s.get('id')}"
            do = s.get("do", {})
            if "send" in do:
                if do["send"].get("template") not in self.templates:
                    self.err(w, f"unknown template '{do['send'].get('template')}'")
                self.check_recipients(f"{w}.send.to", do["send"].get("to"))
            if "analysis" in do:
                if not s.get("uses_ai"):
                    self.err(w, "an analysis job must declare uses_ai: true")
                for m in do.get("inputs", []):
                    if m not in self.metrics:
                        self.err(f"{w}.inputs", f"unknown metric '{m}'")
                if do.get("archive_to") and do["archive_to"] not in self.rts:
                    self.err(w, f"unknown record type '{do['archive_to']}'")
            if "notify" in do:
                q = do["notify"].get("queue")
                if q and q not in self.workflows:
                    self.err(w, f"unknown workflow queue '{q}'")
                self.check_recipients(f"{w}.notify.to", do["notify"].get("to"))
            if "rule" in do:
                r = self.rules.get(do["rule"])
                if not r:
                    self.err(w, f"unknown rule '{do['rule']}'")
                elif "schedule" not in r.get("on", []):
                    self.err(w, f"rule '{do['rule']}' has no 'schedule' trigger")
            if s.get("uses_ai") and "ai_monthly_cap" not in s:
                self.err(w, "uses_ai requires ai_monthly_cap")
            if isinstance(s.get("ai_monthly_cap"), str):
                self.check_setting(w, s["ai_monthly_cap"])
        for r in self.d.get("rules", []):
            if "schedule" in r.get("on", []) and not any(s.get("do", {}).get("rule") == r.get("id") for s in self.d.get("schedules", [])):
                self.err(f"rules.{r.get('id')}", "rule has a 'schedule' trigger but no schedule runs it")

    def check_data_sources(self):
        for ds in self.d.get("data_sources", []):
            w = f"data_sources.{ds.get('id')}"
            rt = ds.get("record_type")
            if rt not in self.rts:
                self.err(w, f"unknown record type '{rt}'")
                continue
            for f in ds.get("fields", []):
                if f not in self.rts[rt]["fields"]:
                    self.err(w, f"field '{f}' does not exist on '{rt}'")

    def run(self):
        self.check_project()
        self.check_option_lists()
        self.check_record_types()
        check_archived_fields(self)
        check_card_layouts(self)
        check_party_access(self)
        self.check_derived_cycles()
        self.check_modules()
        self.check_workflows()
        self.check_rules()
        self.check_metrics()
        self.check_views()
        self.check_imports()
        self.check_templates()
        self.check_scene()
        self.check_roles()
        self.check_schedules()
        self.check_data_sources()
        check_role_access(self)
        check_separation_of_duty(self, self.role_members)
        check_role_scopes(self)
        self.check_labels(self.d)
        return self.errors


class LoadError(Exception):
    """A file could not be read as JSON (missing, malformed, duplicate keys)."""


def reject_duplicate_keys(pairs):
    keys = [k for k, _ in pairs]
    dup = sorted({k for k in keys if keys.count(k) > 1})
    if dup:
        raise ValueError(f"duplicate key(s) {dup}")
    return dict(pairs)


def load_json(path):
    try:
        with open(path, encoding="utf-8") as fh:
            return json.load(fh, object_pairs_hook=reject_duplicate_keys)
    except OSError as e:
        raise LoadError(f"{path}: cannot read file ({e.strerror})")
    except ValueError as e:  # JSONDecodeError and duplicate keys
        raise LoadError(f"{path}: invalid JSON ({e})")


def schema_errors(schema, d):
    Draft202012Validator.check_schema(schema)
    out = []
    for e in sorted(Draft202012Validator(schema).iter_errors(d), key=lambda e: list(e.absolute_path)):
        loc = "/".join(str(p) for p in e.absolute_path) or "$"
        # oneOf/anyOf failures: show the most specific sub-error
        best = e
        if e.context:
            best = sorted(e.context, key=lambda c: (-len(c.absolute_path), c.message))[0]
            loc = "/".join(str(p) for p in best.absolute_path) or loc
        out.append(f"[schema] {loc}: {best.message[:300]}")
    return out


def validate_definition(schema, d, role_members=None):
    """Schema errors, then (only if the schema passes) cross-reference and ownership errors.
    role_members: optional {role id: member count} for the exact separation-of-duty check."""
    from ownership import OwnershipValidator  # decision 0002 checks (module, package, reference rule, roles)
    errors = schema_errors(schema, d)
    if errors:
        return errors + ["[info] cross-reference checks skipped until the schema errors are fixed"]
    return [f"[ref] {x}" for x in OwnershipValidator(d, role_members).run()]


def load_role_members(path):
    """{role id: member count} from a JSON file; LoadError when it is not such an object."""
    data = load_json(path)
    if not isinstance(data, dict) or not all(isinstance(k, str) and type(n) is int and n >= 0 for k, n in data.items()):
        raise LoadError(f"{path}: role members must be an object of role id -> non-negative integer")
    return data


def compose_package(folder):
    """Compose a package folder with the closure of its requires (shared code in compose.py).
    Returns (definition | None, problems)."""
    import compose
    packages_dir, pid = os.path.split(os.path.normpath(folder))
    try:
        closure = compose.requires_closure(packages_dir, pid)
        header = compose.read_json(os.path.join(folder, compose.HEADER_FILE))
    except compose.ComposeError as e:
        return None, [f"[package] {x}" for x in e.problems]
    label = header.get("package", {}).get("label") if isinstance(header, dict) else None
    langs = sorted(label) if isinstance(label, dict) and label else ["en", "tr"]
    skeleton = {"project": {"name": f"package check: {pid}", "languages": langs, "parties": []}, "packages": closure}
    try:
        return compose.compose(skeleton, packages_dir, list(reversed(closure))), []
    except compose.ComposeError as e:
        return None, [f"[package] {x}" for x in e.problems]


def report(target, errors):
    if errors:
        print(f"FAILED: {len([x for x in errors if not x.startswith('[info]')])} error(s) in {target}")
        for x in errors:
            print("  - " + x)
        return 1
    print(f"OK: {target} is valid (schema + cross-references + ownership)")
    return 0


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("definition", nargs="?", help="composed project definition (JSON)")
    ap.add_argument("--package", help="package folder, e.g. packages/core: validated with the closure of its requires")
    ap.add_argument("--schema", default=DEFAULT_SCHEMA)
    ap.add_argument("--role-members", help="JSON object {role id: member count} for the exact separation-of-duty check")
    a = ap.parse_args()
    if bool(a.definition) == bool(a.package):
        ap.error("give either a definition file or --package <folder>")
    try:
        schema = load_json(a.schema)
        members = load_role_members(a.role_members) if a.role_members else None
        if a.package:
            d, problems = compose_package(a.package)
            errors = problems if d is None else validate_definition(schema, d, members)
            sys.exit(report(f"package {a.package}", errors))
        d = load_json(a.definition)
    except LoadError as e:
        sys.exit(report(a.package or a.definition, [f"[load] {e}"]))
    if not isinstance(d, dict):
        sys.exit(report(a.definition, ["[load] top level must be a JSON object"]))
    sys.exit(report(a.definition, validate_definition(schema, d, members)))


if __name__ == "__main__":
    main()
