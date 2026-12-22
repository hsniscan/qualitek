"""Break cases, positive cases and fixtures of the party access and role field rules (decision 0014, part 4-1a).

The rules are tried on two made-up packages (fixtures/access_packages.json), so nothing here depends on a real package;
the cases (fixtures/access_cases.json) are shared with the TypeScript tests. fixtures/access_example.json then writes the
rules into a copy of the real packages, the way part 4-1b will. Run by break_tests.py.
"""
from __future__ import annotations

import copy, json, os, shutil
from typing import Any, Callable

HERE = os.path.dirname(os.path.abspath(__file__))
FIXTURES = os.path.join(HERE, "fixtures")
PACKAGE_SETS = (("core",), ("core", "welding"), ("core", "welding", "piping"))


def read(path: str) -> Any:
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def write(path: str, data: Any) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False)


def fixture(name: str) -> Any:
    return read(os.path.join(FIXTURES, name))


# ----------------------------------------------------------------------------- edits
def child(node: Any, seg: Any) -> Any:
    """Step into a fixture path: a key, an index, or an object that picks the first list item with these values."""
    if isinstance(seg, dict):
        return next(x for x in node if all(x.get(k) == v for k, v in seg.items()))
    return node[seg]


def apply_op(data: Any, op: dict) -> None:
    *way, last = op["at"]
    node = data
    for seg in way:
        if isinstance(node, dict) and seg not in node:
            node[seg] = {}
        node = child(node, seg)
    if "append" in op:
        node.setdefault(last, []).append(op["append"])
    elif op.get("remove"):
        del node[last]
    else:
        node[last] = copy.deepcopy(op["set"])


def edited(data: Any, ops: list[dict]) -> Any:
    out = copy.deepcopy(data)
    for op in ops:
        apply_op(out, op)
    return out


# ----------------------------------------------------------------------------- package folders
def write_packages(root: str) -> None:
    for pid, files in fixture("access_packages.json")["packages"].items():
        for name, content in files.items():
            write(os.path.join(root, pid, name), content)


def write_example(packages: str, root: str) -> None:
    """A copy of the real packages with the rules of access_example.json written in."""
    shutil.copytree(packages, root, ignore=shutil.ignore_patterns("_build", "*.definition.json"))
    for name, ops in fixture("access_example.json")["files"].items():
        path = os.path.join(root, *name.split("/"))
        write(path, edited(read(path), ops))


def composed(root: str, ids: tuple[str, ...]) -> dict:
    import compose
    skeleton = {"project": {"name": "Access", "languages": ["tr", "en"], "parties": []}, "packages": list(ids)}
    return compose.compose(skeleton, root, list(ids))


# ----------------------------------------------------------------------------- cases for validate.py
def scope_args(case: dict) -> list[str]:
    return ["--role-scopes"] if case.get("role_scopes") else []


def access_cases(tmp: str, packages: str) -> list[dict]:
    """[{id, description, args, needle}] with the files written under tmp; needle None: must pass."""
    out, root = [], os.path.join(tmp, "access")
    write_packages(root)
    base = composed(root, ("base", "extra"))
    cases = fixture("access_cases.json")
    for c in cases["definition"]:
        path = os.path.join(tmp, f"{c['id']}.json")
        write(path, edited(base, c["ops"]))
        out.append({**c, "args": [path, *scope_args(c)], "needle": (c["expect"] or {}).get("needle")})
    for c in cases["package"]:
        folder = os.path.join(tmp, c["id"])
        write_packages(folder)
        path = os.path.join(folder, *c["file"].split("/"))
        write(path, edited(read(path), c["ops"]))
        out.append({**c, "args": ["--package", os.path.join(folder, c["package"])],
                    "needle": (c["expect"] or {}).get("needle")})
    return out + example_cases(tmp, packages)


def map_cases(tmp: str) -> list[dict]:
    """The dependency map cases, each with its definition written under tmp; args as for access_cases."""
    root = os.path.join(tmp, "access_map")
    write_packages(root)
    base, out = composed(root, ("base", "extra")), []
    for c in fixture("access_cases.json")["map"]:
        path = os.path.join(tmp, f"{c['id']}.json")
        write(path, edited(base, c["ops"]))
        out.append({**c, "args": [path]})
    return out


def example_cases(tmp: str, packages: str) -> list[dict]:
    """The real packages in the form of part 4-1b: each set they are installed in passes, default deny included.
    Today's packages pass without that rule only."""
    root, out = os.path.join(tmp, "access_example"), []
    write_example(packages, root)
    for ids in PACKAGE_SETS:
        name = "+".join(ids)
        path = os.path.join(tmp, f"example_{name}.json")
        write(path, composed(root, ids))
        out.append({"id": f"example_{name}", "description": f"{name} with party access written in",
                    "args": [path, "--role-scopes"], "needle": None})
        now = os.path.join(tmp, f"today_{name}.json")
        write(now, composed(packages, ids))
        out.append({"id": f"today_{name}", "description": f"{name} as it is today, with the default-deny rule",
                    "args": [now, "--role-scopes"], "needle": "but nothing opens"})
    return out


def map_problems(case: dict) -> list[str]:
    from validate import Validator
    from visibility import visibility_dependencies
    found = {f"{rt} {path}": info for rt, fields in visibility_dependencies(Validator(read(case["args"][0]))).items()
             for path, info in fields.items()}
    out = []
    for name, fields in case["deps"].items():
        info = found.get(name)
        got = None if info is None else [" ".join(x) for x in info["fields"]]
        if got != fields:
            out.append(f"{name}: expected {fields}, found {got}")
    lost = [name for name in case["deps"] if found.get(name, {}).get("unresolved")]
    if lost != case["unresolved"]:
        out.append(f"unresolved: expected {case['unresolved']}, found {lost}")
    if case.get("complete") and set(found) != set(case["deps"]):
        out.append(f"fields of the map differ: {sorted(set(found) ^ set(case['deps']))}")
    return out


def run_map_cases(tmp: str) -> bool:
    ok = True
    for c in map_cases(tmp):
        problems = map_problems(c)
        print(f"{c['id']}: dependency map, {c['description']}\n  as expected={'NO' if problems else 'YES'}")
        for p in problems:
            print("   " + p)
        ok &= not problems
    return ok


def run_access_cases(tmp: str, packages: str, run: Callable, show: Callable) -> bool:
    ok = run_map_cases(tmp)
    for c in access_cases(tmp, packages):
        p = run(c["args"])
        if c["needle"] is not None:
            ok &= show(c["id"], c["description"], p, c["needle"])
            continue
        passed = p.returncode == 0
        print(f"{c['id']}: {c['description']}\n  exit={p.returncode} passes={'YES' if passed else 'NO'}")
        for line in p.stdout.splitlines()[1:]:
            print("   " + line)
        ok &= passed
    return ok
