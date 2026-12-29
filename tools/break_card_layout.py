"""Break cases of 'card_layout' of a record type (card_layouts.py; decision 0032, 7c): how a card is arranged for
everybody. break_tests.py runs them; the TypeScript cases are in libs/definition/src/testing/break-cases-card-layout.ts.
That no package carries one is a compose case (libs/definition/src/testing/compose-cases.ts)."""
from __future__ import annotations

from typing import Callable

LABEL = {"tr": "Yeri", "en": "Location"}


def twelve(n: int) -> str:
    return f"{n:012x}"


def box(n: int, *fields: str, **more) -> dict:
    return {"id": f"box_{twelve(n)}", "fields": list(fields), **more}


def open_box(name: str, **more) -> dict:
    return {"id": name, "fields": [], **more}


def general(*boxes: dict, **more) -> dict:
    return {"id": "general", "boxes": [*boxes, open_box("rest"), open_box("custom")], **more}


def tab(n: int, *boxes: dict, **more) -> dict:
    return {"id": f"tab_{twelve(n)}", "boxes": list(boxes), **more}


def lay(d, *tabs: dict, hidden=(), rt="weld", **more) -> None:
    d["record_types"][rt]["card_layout"] = {"tabs": list(tabs), "hidden": list(hidden), **more}


def cl1_card_without_hidden(d):
    lay(d, general())
    del d["record_types"]["weld"]["card_layout"]["hidden"]
    return "the card does not say what is hidden"


def cl2_card_tab_id(d):
    lay(d, general(), {"id": "ndt", "boxes": []})
    return "a tab has an id the program does not give"


def cl3_card_box_id(d):
    lay(d, general({"id": "box_1", "fields": []}))
    return "a box has an id the program does not give"


def cl4_card_off_false(d):
    lay(d, general(box(1, off=False)))
    return "a box says that it is not closed"


def cl5_card_name_twice(d):
    lay(d, general(box(1, "iso", "noi_no", "iso")))
    return "a field stands twice in a box"


def cl6_card_place(d):
    lay(d, general(), hidden=["welders[00]"])
    return "a place is written with two digits, so the same place would have two names"


def cl7_card_language(d):
    lay(d, general(box(1, "iso", label={"tr": "Yeri"})))
    return "the name of a box is not there in every language"


def cl8_card_first_tab(d):
    lay(d, tab(1, box(1, "iso")), general())
    return "another tab stands before the first one"


def cl9_card_no_tab(d):
    lay(d)
    return "a card has no tab"


def cl10_card_no_rest(d):
    lay(d, {"id": "general", "boxes": [open_box("custom")]})
    return "nothing says where the other fields stand"


def cl11_card_custom_elsewhere(d):
    lay(d, {"id": "general", "boxes": [open_box("rest")]}, tab(1, open_box("custom")))
    return "the added fields stand in another tab"


def cl12_card_box_twice(d):
    lay(d, general(box(1, "iso")), tab(1, box(1, "noi_no")))
    return "two tabs have a box of the same id"


def cl13_card_tab_twice(d):
    lay(d, general(), tab(1, box(1)), tab(1, box(2)))
    return "two tabs have the same id"


def cl14_card_custom_off(d):
    lay(d, {"id": "general", "boxes": [open_box("rest"), open_box("custom", off=True)]})
    return "a column that is added would be seen by nobody"


def cl15_card_rest_label(d):
    lay(d, {"id": "general", "boxes": [open_box("rest", label=LABEL), open_box("custom")]})
    return "the box of the other fields has another name"


def cl16_card_general_label(d):
    lay(d, general(label=LABEL))
    return "the first tab has another name"


def cl17_card_too_many_boxes(d):
    lay(d, general(*[box(n) for n in range(120)]), tab(1, *[box(n) for n in range(120, 199)]))
    return "the tabs have 201 boxes together"


def cl18_card_too_many_names(d):
    names = [f"field_{n}" for n in range(801)]
    lay(d, general(box(1, *names[:400]), box(2, *names[400:800])), hidden=names[800:])
    return "the boxes and what is hidden have 801 names together"


def cl19_card_too_many_tabs(d):
    lay(d, general(), *[tab(n) for n in range(60)])
    return "a card has 61 tabs"


def ok_card_layout(d):  # positive: names the type does not have say nothing
    ndt = tab(1, box(4, "group:ndt"), box(5, "noi_no", "side_1.heat_no", label=LABEL), label=LABEL)
    parents = {"id": "parents", "label": LABEL, "fields": ["wps"]}
    where = box(1, "iso", "iso.revision", "gone", "gone.name", label=LABEL)
    sides = box(2, "group:sides:side_1", off=True)
    lay(d, general(parents, where, sides, box(3, "group:gone"), box(6)), ndt, hidden=["welders", "gone_too", "ndt_request.welds"])
    most = [f"field_{n}" for n in range(800)]
    boxes = [box(n, *most[n * 4:n * 4 + 4]) for n in range(198)]
    lay(d, {"id": "general", "boxes": [open_box("rest", off=True), open_box("custom")]},
        *[tab(n, *boxes[n * 4:n * 4 + 4]) for n in range(59)], hidden=most[792:], rt="spool")
    return "weld names what it has and what it does not have, spool as much as there can be"


CARD_LAYOUT_EXPECT: dict[Callable, str] = {
    cl1_card_without_hidden: "record_types/weld/card_layout: 'hidden' is a required property",
    cl2_card_tab_id: "record_types/weld/card_layout/tabs/1/id: 'ndt' does not match",
    cl3_card_box_id: "record_types/weld/card_layout/tabs/0/boxes/0/id: 'box_1' does not match",
    cl4_card_off_false: "record_types/weld/card_layout/tabs/0/boxes/0/off: True was expected",
    cl5_card_name_twice: "record_types/weld/card_layout/tabs/0/boxes/0/fields: ['iso', 'noi_no', 'iso'] has non-unique elements",
    cl6_card_place: "record_types/weld/card_layout/hidden/0: 'welders[00]' does not match",
    cl7_card_language: "$.record_types.weld.card_layout.tabs[0].boxes[0].label: missing label language(s) ['en']",
    cl8_card_first_tab: "record_types.weld.card_layout: the first tab has to be 'general'",
    cl9_card_no_tab: "record_types.weld.card_layout: the first tab has to be 'general'",
    cl10_card_no_rest: "record_types.weld.card_layout: the tab 'general' has no box 'rest'",
    cl11_card_custom_elsewhere: "record_types.weld.card_layout: the tab 'general' has no box 'custom'",
    cl12_card_box_twice: "record_types.weld.card_layout: box id 'box_000000000001' is used 2 times",
    cl13_card_tab_twice: "record_types.weld.card_layout.tabs: duplicate id(s) ['tab_000000000001']",
    cl14_card_custom_off: "record_types.weld.card_layout: the box 'custom' cannot be off",
    cl15_card_rest_label: "record_types.weld.card_layout: 'rest' cannot have a label",
    cl16_card_general_label: "record_types.weld.card_layout: 'general' cannot have a label",
    cl17_card_too_many_boxes: "record_types.weld.card_layout: 201 boxes; a card has at most 200",
    cl18_card_too_many_names: "record_types.weld.card_layout: 801 names; a card has at most 800",
    cl19_card_too_many_tabs: "record_types/weld/card_layout/tabs: [{'id': 'general', ",
}
