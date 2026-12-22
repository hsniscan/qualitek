"""Fields the engine adds to record types; shared by validate.py, ownership.py and compose.py."""
from __future__ import annotations

ENGINE_FIELDS = {  # added by the engine to every record type
    "id": {"type": "text"}, "created_at": {"type": "datetime"}, "created_by": {"type": "user"},
    "updated_at": {"type": "datetime"}, "updated_by": {"type": "user"},
}
# Returned with every record a role sees: linking, writing and the conflict check need them, and they tell nothing. No
# field list of a role or a path names them (decision 0014 §5).
ALWAYS_RETURNED = ("id", "version")
# Names no field, field group, state field or held_by field may take. A workflow is checked for the rest of its names.
RESERVED_NAMES = {*ENGINE_FIELDS, *ALWAYS_RETURNED, "parent", "children"}


def actor_fields(wf: dict) -> list[tuple[str, str]]:
    """(name, type) of the engine actor fields an inspection workflow adds (decision 0003 §6)."""
    out = []
    for s in wf.get("steps", []):
        sid = s.get("id")
        out += [(f"{sid}_submitted_by", "user"), (f"{sid}_submitted_at", "datetime")]
        if s.get("approve_roles"):
            out += [(f"{sid}_approved_by", "user"), (f"{sid}_approved_at", "datetime")]
    return out


def workflow_field_module(workflows: dict, rt: str, name: str) -> str | None:
    """Module of the workflow that adds field `name` (state, held_by, step actor) to record type rt, or None."""
    for wid, wf in workflows.items():
        if wid == "inspection_plans" or wf.get("record_type") != rt:
            continue
        if name in (wf.get("state_field"), (wf.get("held_by") or {}).get("field")):
            return wf.get("module")
        if wf.get("kind", "inspection") == "inspection" and name in {n for n, _ in actor_fields(wf)}:
            return wf.get("module")
    return None
