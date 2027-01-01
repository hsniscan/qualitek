"""What uploading an Excel file asks of the definition (decision 0034 §4 to §7).

'importable' of a rollup: its value can also be uploaded, so it is one value of the linked record that comes last, of a
kind that a cell of a file can hold, and somebody may upload it. 'replace_by' of a field: who changes a value that is
there; 'decided_together' of a record type: those of them whose values wait for a yes together. 'open' of an import: the links whose unknown numbers are opened as records, which the links between those records
put in an order. 'stand_in' of an import: the link whose number is used for one of the key that the file does not have.
'then' of an import: the import that reads the same rows again for records linked to those of the first.
"""
from __future__ import annotations

# a running number is read as text: another program gave the one that is uploaded
UPLOADED = ("text", "long_text", "number", "date", "choice", "sequence")
# one plain value: a link, a person and a company are ids, which whoever approves may not be able to read
WAITING = ("text", "long_text", "number", "range", "date", "datetime", "boolean", "choice")


def check_importable(v, where: str, rt: str, f: dict) -> None:
    if "importable" not in f:
        return
    if f.get("aggregate") != "latest":
        v.err(where, "'importable' is only for a rollup with aggregate 'latest'")
    else:
        kind = (v.value_def(rt, f) or {}).get("type")
        if kind not in UPLOADED:
            v.err(where, f"a value of type {kind} cannot be uploaded; only {', '.join(UPLOADED)} can")
    if not f.get("editable_by"):
        v.err(where, "'importable' needs 'editable_by': who may upload the value")


def check_replace_by(v, where: str, f: dict, inner: bool) -> None:
    """inner: the field is a table column or an extra field of a link."""
    if "replace_by" not in f:
        return
    v.check_role_list(f"{where}.replace_by", f["replace_by"])
    if inner:
        v.err(where, "'replace_by' is not for a field inside a table or a link's 'through'")
    if "importable" in f:
        v.err(where, "'replace_by' and 'importable' exclude each other: 'editable_by' says who changes an uploaded value")


def check_decided_together(v, w: str, rt: str, r: dict) -> None:
    seen = set()
    for i, group in enumerate(r.get("decided_together", [])):
        at = f"{w}.decided_together[{i}]"
        first = None
        for name in group:
            if name in seen:
                v.err(at, f"'{name}' is in more than one group")
            seen.add(name)
            f = r.get("fields", {}).get(name)
            if f is None:
                v.err(at, f"'{name}' is not a field of '{rt}'")
                continue
            v.note(at, ("field", rt, name))
            if f.get("type") not in WAITING:
                v.err(at, f"a value of '{name}' never waits for an approval ({f.get('type')}); only {', '.join(WAITING)} fields do")
            elif "replace_by" not in f:
                v.err(at, f"'{name}' needs 'replace_by': who approves its value")
            elif first is None:
                first = name
            elif set(f["replace_by"]) != set(r["fields"][first]["replace_by"]):
                v.err(at, f"'{name}' and '{first}' name other roles in 'replace_by'")


def link_target(v, rt: str, name: str):
    """The record type a link field of the record itself points to, or None."""
    f = v.rts[rt]["fields"].get(name)
    return f.get("to") if f and f.get("type") == "link" else None


def check_opened(v, w: str, rt: str, im: dict) -> None:
    at = f"{w}.open"
    mapped = {path.split("[")[0] for path in im.get("columns", {}).values()}
    left = []
    for name in im.get("open", []):
        to = link_target(v, rt, name)
        if to is None:
            v.err(at, f"'{name}' is not a link of '{rt}'")
            continue
        v.note(at, ("field", rt, name))
        if name not in mapped:
            v.err(at, f"'{name}' is not mapped from any column")
        if to == rt:
            v.err(at, f"'{name}' opens records of '{rt}' itself, which are the rows of the file")
        elif to in v.rts and to not in left:
            left.append(to)
    # a record is opened after those it is linked to
    while True:
        waiting = [one for one in left if any(link_target(v, one, name) in left and link_target(v, one, name) != one
                                              for name in v.rts[one]["fields"])]
        if len(waiting) == len(left):
            break
        left = waiting
    if left:
        v.err(at, f"no order to open them in, they are linked in a circle: {', '.join(left)}")


def check_stand_in(v, w: str, rt: str, im: dict) -> None:
    at = f"{w}.stand_in"
    for held, used in im.get("stand_in", {}).items():
        targets = [(name, link_target(v, rt, name)) for name in (held, used)]
        for name, to in targets:
            if to is None:
                v.err(at, f"'{name}' is not a link of '{rt}'")
            else:
                v.note(at, ("field", rt, name))
        if any(to is None for _, to in targets):
            continue
        if held == used:
            v.err(at, f"'{held}' cannot stand in for itself")
        if held not in v.d["record_types"][rt].get("key", []):
            v.err(at, f"'{held}' is not in the key of '{rt}'")
        if held not in im.get("open", []):
            v.err(at, f"'{held}' is not in 'open': a record is opened for the number that stands in")
        for name, to in targets:
            key = v.d["record_types"].get(to, {}).get("key", [])
            if to in v.rts and (len(key) != 1 or v.rts[to]["fields"].get(key[0], {}).get("type") != "text"):
                v.err(at, f"the number of '{to}' ('{name}') is not one text field")


# what an import that only follows another cannot have: the chain has one link
NOT_IN_SECOND = ("then", "open", "stand_in", "submit_step")


def check_then(v, w: str, iid: str, im: dict) -> None:
    if "then" not in im:
        return
    at = f"{w}.then"
    named, link = im["then"].get("import"), im["then"].get("link")
    second = v.d["imports"].get(named)
    if second is None:
        v.err(at, f"unknown import '{named}'")
        return
    v.note(at, ("imp", named))
    rt, to = im.get("record_type"), second.get("record_type")
    if to not in v.rts:
        return  # said of the second import itself
    if to == rt:
        v.err(at, f"'{named}' is for records of '{rt}' too")
        return
    for one, entry in ((iid, im), (named, second)):
        if entry.get("mode") != "upsert":
            v.err(at, f"'{one}' is not an upsert")
    for word in NOT_IN_SECOND:
        if word in second:
            v.err(at, f"'{named}' has '{word}'")
    if link_target(v, to, link) != rt or v.rts[to]["fields"][link].get("many"):
        v.err(at, f"'{link}' is not a link of '{to}' to one '{rt}'")
        return
    v.note(at, ("field", to, link))
    if link in v.d["record_types"][to].get("key", []):
        v.err(at, f"'{link}' is in the key of '{to}'")
    if link in {path.split("[")[0] for path in second.get("columns", {}).values()}:
        v.err(at, f"'{link}' is mapped from a column of '{named}' too")
