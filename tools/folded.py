"""Sections of a form that come folded (decision 0023 §3): 'folded'.

A button stands for such a section until it is pressed, and the label of the section is what the button says. Nobody
has to open it to save the record, so no field in it is required; and not every section is folded, or the form would
open with nothing in it but buttons.
"""
from __future__ import annotations


def check_folded(v, w: str, rt: str, sections: list[dict]) -> None:
    folded = [(f"{w}.sections[{i}]", s) for i, s in enumerate(sections) if s.get("folded")]
    for where, section in folded:
        if "label" not in section:
            v.err(where, "a folded section needs a label; its button says it")
        for name in required_fields(v, rt, section.get("fields", [])):
            v.err(where, f"'{name}' is required and cannot be folded away")
    if folded and len(folded) == len(sections):
        v.err(f"{w}.sections", "every section is folded; one has to be open")


def required_fields(v, rt: str, columns: list[str]) -> list[str]:
    """The required fields of the record itself among the columns; what is past a link is only read."""
    found = []
    for column in columns:
        if column.startswith("group:"):
            group = v.groups[rt].get(column.split(":")[1])
            fields = group["fields"] if group else {}
            found += [name for name, f in fields.items() if f.get("required")]
            continue
        try:
            field, owner = v.resolve(rt, column)[:2]
        except ValueError:
            continue  # reported by the regular checks
        if field and owner == rt and field.get("required"):
            found.append(column)
    return found
