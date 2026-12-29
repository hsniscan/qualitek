"""How the card of a record type is arranged for everybody (decision 0032, 7c): 'card_layout' of a record type.

The schema gives the shape. What it cannot say is checked here: which boxes always stand where, that an id is used once,
and how much there can be on a whole card. Whether the type has what is named is not asked, as with 'layout' of a table:
the name of a column that is taken away stays, and is its place again when it comes back.
"""
from __future__ import annotations

from collections import Counter

FIRST_TAB = "general"
# what is named nowhere stands in one of the two
OPEN_BOXES = ("rest", "custom")
# more than one who arranges the card may write: what they cannot see is kept beside it
MOST_BOXES = 200
MOST_NAMES = 800


def check_card_layouts(v) -> None:
    for rt, r in v.d.get("record_types", {}).items():
        if "card_layout" in r:
            check_card_layout(v, f"record_types.{rt}.card_layout", r["card_layout"])


def check_card_layout(v, at: str, layout: dict) -> None:
    tabs = layout["tabs"]
    if not tabs or tabs[0]["id"] != FIRST_TAB:
        v.err(at, f"the first tab has to be '{FIRST_TAB}'")
    boxes = [(tab["id"], box) for tab in tabs for box in tab["boxes"]]
    in_first = [box["id"] for tab, box in boxes if tab == FIRST_TAB]
    for name in OPEN_BOXES:
        if name not in in_first:
            v.err(at, f"the tab '{FIRST_TAB}' has no box '{name}'")
    for box_id, times in sorted(Counter(box["id"] for _, box in boxes).items()):
        if times > 1:
            v.err(at, f"box id '{box_id}' is used {times} times")
    named = [tab for tab in tabs if tab["id"] == FIRST_TAB] + [box for _, box in boxes if box["id"] in OPEN_BOXES]
    for part in named:
        if "label" in part:
            v.err(at, f"'{part['id']}' cannot have a label: the page says its name")
    if any(box["id"] == "custom" and "off" in box for _, box in boxes):
        v.err(at, "the box 'custom' cannot be off: a column that is added has to be seen")
    if len(boxes) > MOST_BOXES:
        v.err(at, f"{len(boxes)} boxes; a card has at most {MOST_BOXES}")
    names = len(layout["hidden"]) + sum(len(box["fields"]) for _, box in boxes)
    if names > MOST_NAMES:
        v.err(at, f"{names} names; a card has at most {MOST_NAMES}")
