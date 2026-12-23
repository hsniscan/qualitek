"""The sentence a form says about its record (decision 0023 §3): 'reads_as'.

A text names fields in braces and is used when all of them have a value; of the texts of one entry the first such one
counts. So the languages name the same fields, and a text that needs every field an earlier one needs is never used.
Whatever fields of an entry have a value, some text says exactly those: a range with only one end would otherwise be
left out, and the sentence would tell of more records than the row is for. A language the project does not have is
neither checked nor said.
Only text, number and choice fields can be said: the name of a linked record, a person or a party is not known where
the sentence is made (libs/engine/src/records/model/sentence.ts).
"""
from __future__ import annotations

import re
from itertools import chain, combinations

SAID = ("text", "number", "choice")
FIELD = re.compile(r"\{([a-z][a-z0-9_]*)\}")
ITEM_NAME = "item"  # in a group: the name of the current item, not a field


def check_reads_as(v, where: str, rt: str, node: dict) -> None:
    for key in ("parts", "values"):
        for i, entry in enumerate(node.get(key, [])):
            check_entry(v, f"{where}.{key}[{i}]", rt, entry)


def check_entry(v, where: str, rt: str, entry: dict) -> None:
    group = entry.get("group")
    if group is not None and group not in v.groups.get(rt, {}):
        v.err(where, f"unknown field group '{group}' on '{rt}'")
        return
    if group is not None:
        v.note(where, ("field", rt, group))
    earlier: list[list[str]] = []
    for i, text in enumerate(entry["texts"]):
        at = f"{where}.texts[{i}]"
        names = check_text(v, at, rt, group, text)
        if any(set(e) <= set(names) for e in earlier):
            v.err(at, "never used: an earlier text needs no field beyond its own")
        earlier.append(names)
    left_out = first_unsaid(earlier)
    if left_out:
        names = ", ".join(f"'{n}'" for n in left_out)
        v.err(where, f"no text says exactly {names}; a record with a value only there could not be said")


def first_unsaid(texts: list[list[str]]) -> tuple[str, ...] | None:
    """Fields no text says together and alone. Stops at the first: there are never more tries than texts and one."""
    fields = list(dict.fromkeys(chain.from_iterable(texts)))
    said = {frozenset(t) for t in texts}
    sets = chain.from_iterable(combinations(fields, n) for n in range(1, len(fields) + 1))
    return next((s for s in sets if frozenset(s) not in said), None)


def said_fields(v, node: dict) -> set[str]:
    """The fields of the record the sentence can say, without those of its groups."""
    entries = [e for key in ("parts", "values") for e in node.get(key, []) if "group" not in e]
    return {name for e in entries for text in e["texts"] for name in names_in(v, text)}


def names_in(v, text: dict) -> list[str]:
    """The names of the text in the first language of the project; the others name the same."""
    said = next((text[lang] for lang in v.langs if lang in text), "")
    return list(dict.fromkeys(FIELD.findall(said)))


def check_text(v, where: str, rt: str, group: str | None, text: dict) -> list[str]:
    """The fields of the text, without the name of the item."""
    v.check_label(where, text)
    names = names_in(v, text)
    if any(set(FIELD.findall(text[lang])) != set(names) for lang in v.langs if lang in text):
        v.err(where, "the languages do not name the same fields")
    fields = [n for n in names if group is None or n != ITEM_NAME]
    if names and not fields:
        v.err(where, "names no field of the group")
    for name in fields:
        check_said(v, where, rt, group, name)
    return fields


def check_said(v, where: str, rt: str, group: str | None, name: str) -> None:
    if group is None:
        found = v.try_resolve(where, rt, name)
        field = found[0] if found else None
    else:
        field = v.groups[rt][group]["fields"].get(name)
        if field is None:
            v.err(where, f"'{name}' is not a field of group '{group}'")
    if field and field.get("type") not in SAID:
        v.err(where, f"'{name}' cannot be said in a sentence ({field.get('type')}); only text, number and choice fields can")
