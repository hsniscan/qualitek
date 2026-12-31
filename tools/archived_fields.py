"""Fields that were taken away in the project (decision 0031 §9): 'archived_fields' of a record type.

An archived field comes back as it was, so it is checked like the live ones: what it refers to has to be there. Its id
stays its own. A kind of field that is never taken away is not in the archive either. Where the field stood ('places')
and the roles it was closed to ('roles') are not looked up: they may be gone by now, and whatever brings the field back
decides then.
"""
from __future__ import annotations

from engine_fields import RESERVED_NAMES

NOT_ARCHIVED = ("link", "table")
LISTS_OF_ROLES = ("editable_by", "replace_by", "roles")


def is_live(v, rt: str, name: str) -> bool:
    return name in RESERVED_NAMES or name in v.rts[rt]["fields"] or name in v.groups[rt] or v.is_group_item(rt, name)


def check_archived_fields(v) -> None:
    for rt, r in v.d.get("record_types", {}).items():
        for name, archived in r.get("archived_fields", {}).items():
            check_archived(v, f"record_types.{rt}.archived_fields.{name}", rt, name, archived["field"])


def check_archived(v, at: str, rt: str, name: str, f: dict) -> None:
    if is_live(v, rt, name):
        v.err(at, f"'{name}' is archived, and '{rt}' has a field, a field group, a group item or a name of the engine called that")
    if f["type"] in NOT_ARCHIVED:
        v.err(at, f"a {f['type']} field cannot be archived")
    for key in LISTS_OF_ROLES:
        if key in f:
            v.err(at, f"a field with '{key}' cannot be archived")
    if f.get("required") is True:
        v.err(at, "a required field cannot be archived")
    v.check_field(at, name, f, rt)
