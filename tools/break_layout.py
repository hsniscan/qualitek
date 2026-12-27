"""Break cases of 'layout' of a grid view: how a table is arranged for everybody (decision 0031, 6b-6). break_tests.py
runs them; the TypeScript cases are in libs/definition/src/testing/break-cases-layout.ts. The schema alone checks it:
whether the table has such a column is not asked."""
from __future__ import annotations

from typing import Callable

ID = "3f9a0c71be24"


def arrange(d, view="weld_log_grid", **more):
    d["views"][view]["layout"] = {"id": ID, "order": [], "hidden": [], **more}


def j1_layout_of_form(d):
    arrange(d, "weld_form")
    return "a form is arranged like a table"


def j2_layout_without_hidden(d):
    arrange(d)
    del d["views"]["weld_log_grid"]["layout"]["hidden"]
    return "the layout of weld_log_grid does not say what starts hidden"


def j3_layout_unknown_key(d):
    arrange(d, dense=True)
    return "the layout of weld_log_grid says more than the order and what starts hidden"


def j4_layout_id(d):
    arrange(d, id="3F9A0C71BE24")
    return "the id of the layout is not written in small hexadecimal digits"


def j5_layout_id_length(d):
    arrange(d, id=ID + "0")
    return "the id of the layout has 13 digits"


def j6_layout_order_twice(d):
    arrange(d, order=["company", "area", "company"])
    return "a column stands twice in the order"


def j7_layout_hidden_twice(d):
    arrange(d, hidden=["area", "area"])
    return "a column starts hidden twice"


def j8_layout_too_long(d):
    arrange(d, order=[f"field_{i}" for i in range(401)])
    return "the order has 401 columns"


def j9_layout_group(d):
    arrange(d, order=["company", "group:ndt"])
    return "the order names a group, not the columns it stands for"


def j10_layout_leading_zero(d):
    arrange(d, hidden=["welders[00]"])
    return "a place is written with two digits, so the same place would have two names"


def ok_layout(d):  # positive: names the table has no column for say nothing
    names = ["weld_no", "company", "ndt.rt.result", "welders[0]", "welders[3].welder_no", "gone", "side_9.gone"]
    arrange(d, order=names, hidden=["gone", "weld_no"])
    arrange(d, "ncr_grid")
    arrange(d, "ndt_log_grid", order=[f"field_{i}" for i in range(400)], hidden=[f"field_{i}" for i in range(400)])
    return "three tables are arranged: with columns that are gone, with nothing, with as many as there can be"


LAYOUT_EXPECT: dict[Callable, str] = {
    j1_layout_of_form: "views/weld_form: Unevaluated properties are not allowed ('layout' was unexpected)",
    j2_layout_without_hidden: "views/weld_log_grid/layout: 'hidden' is a required property",
    j3_layout_unknown_key: "views/weld_log_grid/layout: Additional properties are not allowed ('dense' was unexpected)",
    j4_layout_id: "views/weld_log_grid/layout/id: '3F9A0C71BE24' does not match",
    j5_layout_id_length: "views/weld_log_grid/layout/id: '3f9a0c71be240' does not match",
    j6_layout_order_twice: "views/weld_log_grid/layout/order: ['company', 'area', 'company'] has non-unique elements",
    j7_layout_hidden_twice: "views/weld_log_grid/layout/hidden: ['area', 'area'] has non-unique elements",
    j8_layout_too_long: "views/weld_log_grid/layout/order: ['field_0', ",
    j9_layout_group: "views/weld_log_grid/layout/order/1: 'group:ndt' does not match",
    j10_layout_leading_zero: "views/weld_log_grid/layout/hidden/0: 'welders[00]' does not match",
}
