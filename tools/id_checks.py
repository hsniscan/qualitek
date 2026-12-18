"""Duplicate-id check for every list of objects that carry an 'id' (decision 0002 review, B6).

The base validator already checks a few lists by name (parties, option items, workflow steps and states,
rules, schedules, scene layers); this generic walk covers every other such list (data sources,
inspection plans, scene sources, grouping groups, ...) without listing them one by one.
"""
from __future__ import annotations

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
