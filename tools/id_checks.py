"""Id checks: duplicate ids in every list of objects that carry an 'id' (decision 0002 review, B6), and id keys or
'id' values containing whitespace or a control character (see bad_ids).

The base validator already checks a few lists by name (parties, option items, workflow steps and states,
rules, schedules, scene layers); this generic walk covers every other such list (data sources,
inspection plans, scene sources, grouping groups, ...) without listing them one by one.
"""
from __future__ import annotations

import json, os, re
from functools import lru_cache
from typing import Any, Iterator

ALREADY_CHECKED = ("project.parties", "rules", "schedules", "scene.layers")
ALREADY_CHECKED_SUFFIXES = (".items", ".steps", ".states")


def duplicate_ids(node: Any, path: str = "$") -> Iterator[tuple[str, list[str]]]:
    """(location, duplicated ids) for each list whose object items repeat an 'id'."""
    if isinstance(node, dict):
        for k, v in node.items():
            yield from duplicate_ids(v, k if path == "$" else f"{path}.{k}")
    elif isinstance(node, list):
        ids = [x["id"] for x in node if isinstance(x, dict) and isinstance(x.get("id"), str)]
        dup = sorted({i for i in ids if ids.count(i) > 1})
        if dup and not skip(path):
            yield path, dup
        for i, x in enumerate(node):
            yield from duplicate_ids(x, f"{path}[{i}]")


def skip(path: str) -> bool:
    return path in ALREADY_CHECKED or path.endswith(ALREADY_CHECKED_SUFFIXES)


# ----------------------------------------------------------------------------- id characters
# The schema's id pattern '^[a-z][a-z0-9_]*$' is applied with re.search, whose '$' also matches before a final
# newline, so 'read_only\n' passes it. This check closes that gap without changing the schema: no id key and no
# 'id' value may contain whitespace or a control character. Id keys are the keys of objects whose schema has
# "propertyNames": {"$ref": "#/$defs/id"} (found by walking the definition schema along the data, through $ref,
# allOf/anyOf/oneOf and then/else); 'id' values are the string values of every 'id' key.
SCHEMA_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "schema", "definition.schema.json")
ID_NAMES = {"$ref": "#/$defs/id"}
BAD_ID_CHAR = re.compile("[\x00-\x20\x7f-\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]")


def bad_id_message(i: str) -> str:
    return f"id {i!r} contains whitespace or a control character"


@lru_cache(maxsize=1)
def definition_schema() -> dict:
    with open(SCHEMA_PATH, encoding="utf-8") as fh:
        return json.load(fh)


def bad_ids(d: Any, schema: dict | None = None) -> list[tuple[str, str]]:
    """Sorted (location, id) for each id key or 'id' value with whitespace or a control character."""
    root = definition_schema() if schema is None else schema
    found: set[tuple[str, str]] = set()
    id_keys(d, root, root, "$", set(), found)
    id_values(d, "$", found)
    return sorted(found)


def child(path: str, k: str) -> str:
    return k if path == "$" else f"{path}.{k}"


def resolve(root: dict, ref: str) -> Any:
    node: Any = root
    for token in ref[2:].split("/"):
        node = node[token.replace("~1", "/").replace("~0", "~")]
    return node


def id_keys(node: Any, schema: Any, root: dict, path: str, seen: set, found: set) -> None:
    if not isinstance(node, (dict, list)) or not isinstance(schema, dict) or (id(node), id(schema)) in seen:
        return
    seen.add((id(node), id(schema)))
    if isinstance(schema.get("$ref"), str) and schema["$ref"].startswith("#/"):
        id_keys(node, resolve(root, schema["$ref"]), root, path, seen, found)
    for kw in ("allOf", "anyOf", "oneOf"):
        for sub in schema.get(kw, []):
            id_keys(node, sub, root, path, seen, found)
    for kw in ("then", "else"):
        id_keys(node, schema.get(kw), root, path, seen, found)
    if isinstance(node, dict):
        if schema.get("propertyNames") == ID_NAMES:
            found.update((path, k) for k in node if BAD_ID_CHAR.search(k))
        props, extra = schema.get("properties", {}), schema.get("additionalProperties")
        for k, v in node.items():
            id_keys(v, props.get(k, extra), root, child(path, k), seen, found)
    else:
        for i, x in enumerate(node):
            id_keys(x, schema.get("items"), root, f"{path}[{i}]", seen, found)


def id_values(node: Any, path: str, found: set) -> None:
    if isinstance(node, dict):
        v = node.get("id")
        if isinstance(v, str) and BAD_ID_CHAR.search(v):
            found.add((path, v))
        for k, x in node.items():
            id_values(x, child(path, k), found)
    elif isinstance(node, list):
        for i, x in enumerate(node):
            id_values(x, f"{path}[{i}]", found)
