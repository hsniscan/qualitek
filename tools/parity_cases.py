#!/usr/bin/env python3
"""Write every break_tests.py case to a folder and record what the Python validator says about each, for the
TypeScript parity check (scripts/definition-parity.ts).

Usage: python3 tools/parity_cases.py <out_dir>
Writes <out_dir>/manifest.json: [{id, kind, args, exit, lines}], where args are the validate.py arguments
(definition file or --package folder, optional --role-members or --role-scopes), exit its exit code and lines the reported errors
(without the leading '  - '). Runs validate.main() in-process, so the output is exactly the CLI's.
"""
from __future__ import annotations

import contextlib, copy, io, json, os, random, shutil, subprocess, sys

import access_tests
import break_tests as bt
import validate

HERE = os.path.dirname(os.path.abspath(__file__))


def run_validate(args: list[str]) -> tuple[int, list[str]]:
    out = io.StringIO()
    argv = sys.argv
    sys.argv = ["validate.py", *args]
    code = 0
    try:
        with contextlib.redirect_stdout(out):
            validate.main()
    except SystemExit as e:
        code = int(e.code or 0)
    finally:
        sys.argv = argv
    lines = [x[4:] for x in out.getvalue().splitlines() if x.startswith("  - ")]
    return code, lines


def write_json(path: str, data) -> None:
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False)


def definition_cases(base: dict, tmp: str) -> list[dict]:
    out = []
    fns = [(fn, "definition") for fn in bt.DEF_EXPECT] + [(fn, "positive") for fn in bt.POSITIVE]
    for fn, kind in fns:
        d = copy.deepcopy(base)
        fn(d)
        path = os.path.join(tmp, f"{fn.__name__}.json")
        write_json(path, d)
        out.append({"id": fn.__name__, "kind": kind, "args": [path, *bt.members_args(fn, tmp)]})
    return out


def raw_cases(tmp: str) -> list[dict]:
    out = []
    for name, (text, _) in bt.RAW_EXPECT.items():
        path = os.path.join(tmp, f"{name}.json")
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(text)
        out.append({"id": name, "kind": "raw", "args": [path]})
    out.append({"id": "raw_missing", "kind": "raw", "args": [os.path.join(tmp, "missing.json")]})
    return out


def package_cases(tmp: str) -> list[dict]:
    out = []
    for fn in bt.PKG_EXPECT:
        root = os.path.join(tmp, fn.__name__)
        shutil.copytree(bt.PACKAGES, root, ignore=shutil.ignore_patterns("_build", "*.definition.json"))
        pid, _ = fn(root)
        out.append({"id": fn.__name__, "kind": "package", "args": ["--package", os.path.join(root, pid)]})
    return out


def access_cases(tmp: str) -> list[dict]:
    cases = access_tests.access_cases(tmp, bt.PACKAGES) + access_tests.map_cases(tmp)
    return [{"id": c["id"], "kind": "access", "args": c["args"]} for c in cases]


def paths(node, prefix=()):
    """Every (container path, key) in a JSON value, in document order."""
    if isinstance(node, dict):
        for k, v in node.items():
            yield prefix, k
            yield from paths(v, prefix + (k,))
    elif isinstance(node, list):
        for i, v in enumerate(node):
            yield prefix, i
            yield from paths(v, prefix + (i,))


MUTATIONS = ("delete", "number", "text", "list", "object", "null", "unknown_key", "bad_id")


def fuzz_cases(base: dict, tmp: str, count: int = 60, seed: int = 20261219) -> list[dict]:
    """Seeded schema-level mutations (not break tests): both validators must report the same lines."""
    rng = random.Random(seed)
    all_paths = list(paths(base))
    out = []
    for n in range(count):
        d = copy.deepcopy(base)
        prefix, key = rng.choice(all_paths)
        parent = d
        for p in prefix:
            parent = parent[p]
        kind = MUTATIONS[n % len(MUTATIONS)]
        if kind == "delete":
            del parent[key]
        elif kind == "unknown_key" and (isinstance(parent[key], dict) or isinstance(parent, dict)):
            target = parent[key] if isinstance(parent[key], dict) else parent
            target["zz_unknown"] = 1
        elif kind == "bad_id" and isinstance(parent, dict):
            parent["Bad Id"] = parent.pop(key)
        else:
            parent[key] = {"number": 12345, "text": "x y", "list": [], "object": {}, "null": None}.get(kind, 1.5)
        path = os.path.join(tmp, f"fuzz_{n:02d}.json")
        write_json(path, d)
        out.append({"id": f"fuzz_{n:02d}", "kind": "fuzz", "args": [path]})
    return out


def main() -> None:
    tmp = os.path.abspath(sys.argv[1])
    os.makedirs(tmp, exist_ok=True)
    c = subprocess.run([sys.executable, os.path.join(HERE, "compose.py"), bt.SKELETON], capture_output=True, text=True)
    if c.returncode != 0:
        sys.exit("compose failed:\n" + c.stdout)
    with open(bt.PKG, encoding="utf-8") as fh:
        base = json.load(fh)
    cases = [{"id": "example", "kind": "positive", "args": [os.path.abspath(bt.PKG)]}]
    cases += definition_cases(base, tmp) + raw_cases(tmp) + package_cases(tmp) + access_cases(tmp) + fuzz_cases(base, tmp)
    for case in cases:
        case["exit"], case["lines"] = run_validate(case["args"])
    write_json(os.path.join(tmp, "manifest.json"), cases)
    print(f"wrote {len(cases)} cases to {tmp}")


if __name__ == "__main__":
    main()
