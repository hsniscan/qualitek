"""Role access and separation of duty (İş 1, known limits b and c).

b) A role that acts on a workflow, an import or a field must be able to reach it: the role's 'modules' must contain
   the module of the workflow (or of the import / field), and the role's 'records' must grant the needed permission on
   the record type. The step-level permission itself lives in the step's role lists (docs/03, "Roller ve yetkiler"),
   so acting on a step or state needs only to see the record:
     inspection step submit_roles, approve_roles, points; inspection plan points ... 'read'
     status chain submit_roles, state submit_roles / approve_roles, transition roles ... 'read'
     revoke_roles, import approval_roles ........................................... 'read'
     field editable_by (field-level narrowing of record editing) ...................... 'update'
   Unknown roles are reported by the reference checks and skipped here.

c) Separation of duty: the person who submits a step (or moves a status record into a state) cannot approve it.
   A person may hold several roles and a role may hold several people, so without member counts a second person
   is always possible as soon as one approver role can act; statically the check only reports a step or state
   whose declared approvers contain no role that can act on it (module access and 'read').
   With member counts ({role id: number of people}), the check is exact: a step or state is reported when every
   person who can approve is certainly the only person who can submit, i.e. the approver roles hold no person at
   all, or they hold exactly one person in a role that also submits and the submitter roles hold exactly that one
   person. A role missing from the counts is unknown and makes the step unchecked.
"""
from __future__ import annotations

from typing import Any


def role_can(v, role: str, module: str | None, rt: str | None, perm: str) -> tuple[bool, bool]:
    """(has module access, has record permission) of an existing role."""
    r = v.roles.get(role, {})
    has_module = module is None or module in r.get("modules", [])
    has_perm = rt is None or perm in r.get("records", {}).get(rt, [])
    return has_module, has_perm


def check_actor(v, where: str, role: str, action: str, module: str | None, rt: str | None, perm: str) -> None:
    if role not in v.roles:
        return
    has_module, has_perm = role_can(v, role, module, rt, perm)
    if not has_module:
        v.err(where, f"role '{role}' {action} but has no access to module '{module}'")
    if not has_perm:
        v.err(where, f"role '{role}' {action} but has no '{perm}' permission on record type '{rt}'")


def capable(v, roles: list[str] | None, module: str | None, rt: str | None, perm: str) -> list[str]:
    return [r for r in roles or [] if r in v.roles and all(role_can(v, r, module, rt, perm))]


def check_role_access(v) -> None:
    for wid, wf in v.workflows.items():
        rt, mod, w = wf.get("record_type"), wf.get("module"), f"workflows.{wid}"
        if rt not in v.rts:
            continue
        for r in wf.get("revoke_roles") or []:
            check_actor(v, f"{w}.revoke_roles", r, f"revokes approvals of workflow '{wid}'", mod, rt, "read")
        if wf.get("kind") == "status":
            check_status_actors(v, wid, wf, w, mod, rt)
        else:
            for s in wf.get("steps", []):
                check_step_actors(v, wid, s, f"{w}.steps.{s.get('id')}", mod, rt)
    for i, ip in enumerate(v.d.get("workflows", {}).get("inspection_plans", [])):
        wf = v.workflows.get(ip.get("workflow"))
        if not wf or wf.get("kind") == "status" or wf.get("record_type") not in v.rts:
            continue
        for sid, sd in ip.get("steps", {}).items():
            for r in (sd.get("points") or {}):
                check_actor(v, f"workflows.inspection_plans[{i}].steps.{sid}.points", r,
                            f"has an inspection point on step '{sid}' of workflow '{ip.get('workflow')}'",
                            wf.get("module"), wf.get("record_type"), "read")
    check_import_actors(v)
    check_field_actors(v)


def check_step_actors(v, wid: str, s: dict, ws: str, mod: str | None, rt: str) -> None:
    sid = s.get("id")
    for r in s.get("submit_roles") or []:
        check_actor(v, f"{ws}.submit_roles", r, f"submits step '{sid}' of workflow '{wid}'", mod, rt, "read")
    for r in s.get("approve_roles") or []:
        check_actor(v, f"{ws}.approve_roles", r, f"approves step '{sid}' of workflow '{wid}'", mod, rt, "read")
    for r in (s.get("points") or {}):
        check_actor(v, f"{ws}.points", r, f"has an inspection point on step '{sid}' of workflow '{wid}'", mod, rt, "read")


def check_status_actors(v, wid: str, wf: dict, w: str, mod: str | None, rt: str) -> None:
    for r in wf.get("submit_roles") or []:
        check_actor(v, f"{w}.submit_roles", r, f"moves records of status chain '{wid}'", mod, rt, "read")
    for s in wf.get("states", []):
        if isinstance(s, str):
            continue
        ws, sid = f"{w}.states.{s.get('id')}", s.get("id")
        for r in s.get("submit_roles") or []:
            check_actor(v, f"{ws}.submit_roles", r, f"moves records of '{wid}' into state '{sid}'", mod, rt, "read")
        for r in s.get("approve_roles") or []:
            check_actor(v, f"{ws}.approve_roles", r, f"approves state '{sid}' of '{wid}'", mod, rt, "read")
    if isinstance(wf.get("transitions"), list):
        for t in wf["transitions"]:
            for r in t.get("roles") or []:
                check_actor(v, f"{w}.transitions", r,
                            f"moves records of '{wid}' from '{t.get('from')}' to '{t.get('to')}'", mod, rt, "read")


def check_import_actors(v) -> None:
    for iid, im in v.d.get("imports", {}).items():
        rt = im.get("record_type")
        if rt not in v.rts:
            continue
        for r in im.get("approval_roles") or []:
            check_actor(v, f"imports.{iid}.approval_roles", r, f"approves import '{iid}'", im.get("module"), rt, "read")


def check_field_actors(v) -> None:
    for rt, r in v.d.get("record_types", {}).items():
        for fname, f in r.get("fields", {}).items():
            check_editable_by(v, f"record_types.{rt}.fields.{fname}", rt, fname, f, f.get("module", r.get("module")))
        for g, gd in r.get("field_groups", {}).items():
            for fname, f in gd.get("fields", {}).items():
                check_editable_by(v, f"record_types.{rt}.field_groups.{g}.fields.{fname}", rt, f"{g}.{fname}", f,
                                  r.get("module"))


def check_editable_by(v, where: str, rt: str, fname: str, f: Any, mod: str | None) -> None:
    if not isinstance(f, dict):
        return
    for r in f.get("editable_by") or []:
        check_actor(v, f"{where}.editable_by", r, f"may edit field '{rt}.{fname}'", mod, rt, "update")


# ----------------------------------------------------------------------------- separation of duty
def check_separation_of_duty(v, members: dict[str, int] | None) -> None:
    for wid, wf in v.workflows.items():
        if not wf.get("separation_of_duty") or wf.get("record_type") not in v.rts:
            continue
        rt, mod, w = wf.get("record_type"), wf.get("module"), f"workflows.{wid}"
        if wf.get("kind") == "status":
            for s in wf.get("states", []):
                if isinstance(s, dict) and s.get("approve_roles"):
                    submit = s.get("submit_roles") or wf.get("submit_roles")
                    check_second_person(v, f"{w}.states.{s.get('id')}", f"state '{s.get('id')}'",
                                        capable(v, submit, mod, rt, "read"),
                                        s["approve_roles"], capable(v, s["approve_roles"], mod, rt, "read"), members)
        else:
            for s in wf.get("steps", []):
                if s.get("approve_roles"):
                    check_second_person(v, f"{w}.steps.{s.get('id')}", f"step '{s.get('id')}'",
                                        capable(v, s.get("submit_roles"), mod, rt, "read"),
                                        s["approve_roles"], capable(v, s["approve_roles"], mod, rt, "read"), members)


def check_second_person(v, where: str, what: str, submitters: list[str], declared: list[str], approvers: list[str],
                        members: dict[str, int] | None) -> None:
    if not any(r in v.roles for r in declared):
        return  # "no existing role can approve" is reported by the workflow check
    if not approvers:
        v.err(where, f"under separation_of_duty no second person can approve {what}: "
                     f"none of its approver roles {sorted(declared)} can act on the record")
        return
    if members is None or any(r not in members for r in approvers + submitters):
        return
    approver_count = sum(members[r] for r in approvers)
    if approver_count == 0:
        v.err(where, f"under separation_of_duty no second person can approve {what}: "
                     f"its approver roles {sorted(approvers)} have no members")
        return
    sole = [r for r in approvers if members[r] == 1]
    if approver_count == 1 and sole[0] in submitters and sum(members[r] for r in submitters) == 1:
        v.err(where, f"under separation_of_duty no second person can approve {what}: the only member who can approve "
                     f"(role '{sole[0]}') is also the only member who can submit")
