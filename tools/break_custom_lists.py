"""Break cases of an option list that was written in the project for one added field (decision 0031, 6b-3).
break_tests.py runs them; the TypeScript cases are in libs/definition/src/testing/break-cases-custom-lists.ts. That no
package carries one is a compose case (libs/definition/src/testing/compose-cases.ts)."""
from __future__ import annotations

from typing import Callable

LIST = "list_3f9a0c71be24"
FIELD = "field_3f9a0c71be24"


def twice(name):
    return {"tr": name, "en": name}


def own_list(d, **more):
    items = [{"id": "option_1", "label": twice("Day")}, {"id": "option_2", "label": twice("Night")}]
    d["option_lists"][LIST] = {"label": twice("Shift"), "module": "weld_log", "custom": True, "items": items, **more}
    d["record_types"]["weld"]["fields"][FIELD] = {"type": "choice", "options": LIST, "label": twice("Shift"), "custom": True}


def o1_custom_list_false(d):
    own_list(d, custom=False)
    return "a list says that it was not written in the project"


def o2_custom_list_option(d):
    own_list(d)
    d["option_lists"][LIST]["items"][0]["custom"] = True
    return "an option of a list says that it was added"


def o3_custom_list_other_module(d):
    own_list(d, module="tasks")
    return "a list was written for a weld and belongs to the tasks"


def ok_custom_list(d):  # positive
    own_list(d)
    return "weld has an added field with a list of its own"


CUSTOM_LIST_EXPECT: dict[Callable, str] = {
    o1_custom_list_false: f"option_lists/{LIST}/custom: True was expected",
    o2_custom_list_option: f"option_lists/{LIST}/items/0: Additional properties are not allowed ('custom' was unexpected)",
    o3_custom_list_other_module: "module 'weld_log' references option list 'list_3f9a0c71be24' of module 'tasks', which is not in its requires",
}
