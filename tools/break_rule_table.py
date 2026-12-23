"""Break cases of rule tables: how a rule finds and writes rows of one, and the sentence that says a row (decision 0023
§3 to §5), and the sections of its form that come folded. break_tests.py runs them; the TypeScript cases are in
libs/definition/src/testing/."""
from __future__ import annotations

from typing import Callable

LABEL = {"tr": "x", "en": "x"}


def rate_table(d):
    """A made-up rule table 'rate_rule' whose rows say how often a weld is tested, the rule that looks it up and the
    form that says a row in one sentence (decision 0023 §3, §4). Returns (fields, rule, reads_as) of the copy."""
    number, choice = {"label": LABEL, "type": "number"}, {"label": LABEL, "type": "choice"}
    fields = {
        "rule_no": {"label": LABEL, "type": "sequence", "pattern": "R-{000}"},
        "types": {**choice, "options": "weld_types", "many": True, "empty_label": {"tr": "Hepsi", "en": "All"}},
        "size_min": {**number, "unit": "in"}, "size_max": {**number, "unit": "in"},
        "kind": {**choice, "options": "weld_types"}, "wall_min": {**number, "unit": "mm"},
        "visual": {**number, "unit": "%"}, "remark": {"label": LABEL, "type": "text"},
        "by": {"label": LABEL, "type": "link", "to": "welder"}}
    percent = {"fields": {"percent": {**number, "unit": "%"}}}
    d["record_types"]["rate_rule"] = {
        "label": LABEL, "module": "weld_log", "key": ["rule_no"], "fields": fields,
        "field_groups": {"rates": {"label": LABEL, "repeat_over": "ndt_methods", **percent}}}
    rule = {
        "id": "rate_lookup", "module": "weld_log", "label": LABEL, "record_type": "weld",
        "on": ["create", "update:weld_type", "update:size_inch"],
        "lookup": {"table": "rate_rule", "prefer": "highest", "match": [
            {"field": "weld_type", "in": "types"}, {"field": "size_inch", "from": "size_min", "to": "size_max"}]},
        "do": [{"set": "{method}.group_rate", "to": "lookup.{method}.percent"}]}
    d["rules"].insert(0, rule)  # first: its place does not depend on how many rules the packages have
    reads_as = {
        "parts": [
            {"texts": [{"tr": "{types} kaynaklarinda", "en": "{types} welds"}], "empty": {"tr": "Hepsinde", "en": "All"}},
            {"texts": [{"tr": "{size_min} ile {size_max} arasinda", "en": "{size_min} to {size_max}"},
                       {"tr": "{size_min} ve ustunde", "en": "{size_min} and over"},
                       {"tr": "{size_max} ve altinda", "en": "{size_max} and under"}]}],
        "values": [{"texts": [{"tr": "VT %{visual}", "en": "VT {visual}%"}]},
                   {"group": "rates", "texts": [{"tr": "{item} %{percent}", "en": "{item} {percent}%"}]}]}
    d["views"]["rate_rule_form"] = {"type": "form", "module": "weld_log", "label": LABEL, "record_type": "rate_rule",
                                    "sections": [{"fields": ["types", "size_min", "size_max", "group:rates"]}],
                                    "reads_as": reads_as}
    return fields, rule, reads_as


def q1_lookup_in_single(d):  # decision 0023 §4: how a rule finds the rows of its table
    rate_table(d)[1]["lookup"]["match"][0]["in"] = "kind"
    return "rate_lookup looks for the weld type in a field that holds one"


def q2_lookup_equal_many(d):
    rule = rate_table(d)[1]
    d["record_types"]["weld"]["fields"]["types"] = {"label": LABEL, "type": "choice", "options": "weld_types"}
    rule["on"].append("update:types")
    rule["lookup"]["match"][0] = "types"
    return "rate_lookup compares the one type of a weld with a list of types"


def q3_lookup_record_many(d):
    fields, rule, _ = rate_table(d)
    fields["types"]["options"] = "welding_processes"
    rule["lookup"]["match"][0]["field"] = "process"
    rule["on"].append("update:process")
    return "rate_lookup looks for the processes of a weld, which may be several"


def q4_lookup_other_list(d):
    rate_table(d)[0]["types"]["options"] = "joint_sides"
    return "rate_lookup looks for a weld type among joint sides"


def q5_lookup_other_unit(d):
    rate_table(d)[1]["lookup"]["match"][1]["from"] = "wall_min"
    return "rate_lookup compares the diameter, in inches, with a wall thickness in millimetres"


def q6_lookup_range_no_order(d):
    rate_table(d)[1]["lookup"]["match"][1] = {"field": "weld_type", "from": "kind"}
    return "rate_lookup asks for the weld types from one on; they have no order"


def q7_lookup_unknown_row_field(d):
    rate_table(d)[1]["lookup"]["match"][0]["in"] = "typess"
    return "rate_lookup looks in a field the table does not have"


def q8_lookup_unknown_record_field(d):
    rate_table(d)[1]["lookup"]["match"][1]["field"] = "size_inchh"
    return "rate_lookup looks by a field a weld does not have"


def q9_lookup_trigger_missing(d):
    rate_table(d)[1]["on"].remove("update:size_inch")
    return "rate_lookup does not run when the diameter is put right, so the old rate would stay"


def q10_lookup_prefer_missing(d):
    del rate_table(d)[1]["lookup"]["prefer"]
    return "two rows of rate_rule can fit one weld and nothing says which counts"


def q11_lookup_prefer_no_order(d):
    rate_table(d)[1]["do"].append({"set": "cancel_reason", "to": "lookup.remark"})
    return "rate_lookup writes the highest of several remarks"


def q12_lookup_item_only_in_value(d):
    rate_table(d)[1]["do"][0]["set"] = "thickness_mm"
    return "rate_lookup writes the rate of each method into one field"


def q13_lookup_item_lists(d):
    d["record_types"]["weld"]["field_groups"]["sides"]["fields"]["share"] = {"label": LABEL, "type": "number"}
    rate_table(d)[1]["do"][0]["set"] = "{method}.share"
    return "rate_lookup writes rates of the methods into the sides of a joint"


def q14_lookup_range_without_end(d):
    rate_table(d)[1]["lookup"]["match"][1] = {"field": "size_inch"}
    return "rate_lookup names the diameter and nothing to compare it with"


def q15_lookup_prefer_unknown(d):
    rate_table(d)[1]["lookup"]["prefer"] = "lowest"
    return "rate_lookup prefers in a way there is none of"


def q16_lookup_range_other_unit(d):
    rate_table(d)[1]["lookup"]["match"][1]["to"] = "wall_min"
    return "rate_lookup takes a wall thickness for the upper end of the diameter"


def q17_lookup_range_unknown_end(d):
    rate_table(d)[1]["lookup"]["match"][1]["to"] = "size_maxx"
    return "rate_lookup takes a field there is none of for the upper end of the diameter"


def q18_lookup_range_same_end(d):
    rate_table(d)[1]["lookup"]["match"][1]["to"] = "size_min"
    return "rate_lookup takes one field for both ends of the diameter"


def q19_lookup_other_link(d):
    rule = rate_table(d)[1]
    rule["lookup"]["match"][0] = {"field": "wps", "in": "by"}
    rule["on"].append("update:wps")
    d["record_types"]["rate_rule"]["fields"]["by"]["many"] = True
    return "rate_lookup looks for the wps of a weld among welders"


def q20_lookup_computed_unit(d):
    rule = rate_table(d)[1]
    rule["lookup"]["match"][1]["field"] = "weld_length_mm"
    rule["on"].append("update:weld_length_mm")
    return "rate_lookup compares a computed length, in millimetres, with a range in inches"


def q21_lookup_only_on_create(d):
    rate_table(d)[1]["on"] = ["create"]
    return "rate_lookup runs for a new weld only and never when it is put right"


def q22_lookup_not_said(d):
    fields, rule, _ = rate_table(d)
    fields["scope"] = {"label": LABEL, "type": "choice", "options": "work_scopes"}
    rule["lookup"]["match"].append("scope")
    rule["on"].append("update:scope")
    return "rate_lookup also asks for the scope, and the sentence of the row does not tell"


def q23_lookup_no_criterion(d):
    rate_table(d)[1]["lookup"]["match"] = []
    return "rate_lookup asks for nothing, so every row fits every weld"


def q24_lookup_prefer_in_create(d):
    rate_table(d)[1]["do"].append({"create": "task", "values": {"title": "lookup.remark"}})
    return "rate_lookup opens a record with the highest of several remarks"


def q25_lookup_prefer_in_task(d):
    rate_table(d)[1]["do"].append({"task": {"record_type": "task", "values": {"title": "lookup.remark"}}})
    return "rate_lookup opens a task with the highest of several remarks"


def q26_lookup_prefer_in_list(d):
    rate_table(d)[1]["do"].append({"set": "process", "to": ["lookup.kind"]})
    return "rate_lookup writes the highest of several types, in a list"


def q27_lookup_prefer_in_check(d):
    rule = rate_table(d)[1]
    del rule["do"]
    rule.update(check={"not": {"field": "cancel_reason", "is": "lookup.remark"}}, message=LABEL)
    rule["else"] = "warn"
    return "rate_lookup compares with the highest of several remarks"


def q28_lookup_item_in_record(d):
    rate_table(d)[1]["do"].append({"create": "task", "values": {"title": "lookup.{method}.percent"}})
    return "rate_lookup opens one record with the rate of no method in particular"


def q29_lookup_write_unit(d):
    rate_table(d)[1]["do"].append({"set": "thickness_mm", "to": "lookup.visual"})
    return "rate_lookup writes a rate, in percent, into a thickness in millimetres"


def q30_lookup_write_type(d):
    rule = rate_table(d)[1]
    rule["lookup"] = {"table": "rate_rule", "match": ["weld_type"]}
    d["record_types"]["rate_rule"]["fields"]["weld_type"] = {"label": LABEL, "type": "choice", "options": "weld_types"}
    rule["do"] = [{"set": "size_inch", "to": "lookup.remark"}]
    return "rate_lookup writes a remark into a number"


def q31_lookup_write_several(d):
    rate_table(d)[1]["do"].append({"set": "weld_type", "to": "lookup.types"})
    return "rate_lookup writes the list of types into a field that holds one"


def with_row(d, row):
    """The rate with the number of its rule beside it; the group of the rates has a field for that number."""
    rule = rate_table(d)[1]
    d["record_types"]["weld"]["field_groups"]["ndt"]["fields"]["rule"] = {"label": LABEL, "type": "text"}
    rule["do"][0]["row"] = row
    return rule


def w1_row_without_value(d):  # decision 0023 §5: what else is written of the row that gave the value
    with_row(d, {"{method}.rule": "rule_no"})["do"][0]["to"] = 10
    return "rate_lookup writes the number of a row that did not give the rate"


def w2_row_item_only_in_value(d):
    with_row(d, {"cancel_reason": "rule_no"})
    return "rate_lookup writes the rule of each method into one field"


def w3_row_item_lists(d):
    d["record_types"]["weld"]["field_groups"]["sides"]["fields"]["rule_no"] = {"label": LABEL, "type": "text"}
    with_row(d, {"{method}.rule_no": "rule_no"})
    return "rate_lookup writes the rules of the methods into the sides of a joint"


def w4_row_kind(d):
    with_row(d, {"{method}.rule": "visual"})
    return "rate_lookup writes a rate where the number of the rule belongs"


def w5_row_unknown_row_field(d):
    with_row(d, {"{method}.rule": "rule_noo"})
    return "rate_lookup writes a field the row does not have"


def w6_row_unknown_target(d):
    with_row(d, {"{method}.rulee": "rule_no"})
    return "rate_lookup writes the number of the rule into a field the weld does not have"


def w7_row_derived_target(d):
    with_row(d, {"{method}.result": "rule_no"})
    return "rate_lookup writes the number of the rule into a field that is counted"


def w8_row_target_is_set(d):
    with_row(d, {"{method}.group_rate": "visual"})
    return "rate_lookup writes the rate twice"


def w9_row_empty(d):
    with_row(d, {})
    return "rate_lookup says it writes more of the row and names nothing"


def w10_row_cycle(d):
    rule = with_row(d, {"{method}.rule": "rule_no"})
    back = {"label": LABEL, "module": "weld_log", "record_type": "weld", "on": ["update:{method}.rule"]}
    d["rules"].append({**back, "id": "rate_back", "do": [{"set": "size_inch", "to": 2}]})
    assert "update:size_inch" in rule["on"]
    return "rate_lookup writes the number of the rule, rate_back follows it and starts rate_lookup again"


def u1_reads_as_unknown_field(d):  # decision 0023 §3: a row said in one sentence
    rate_table(d)[2]["parts"][0]["texts"][0] = {"tr": "{typess}", "en": "{typess}"}
    return "rate_rule_form says a field the row does not have"


def u2_reads_as_field_kind(d):
    rate_table(d)[2]["parts"][0]["texts"][0] = {"tr": "{by}", "en": "{by}"}
    return "rate_rule_form says a link, whose name the sentence does not know"


def u3_reads_as_languages_differ(d):
    rate_table(d)[2]["parts"][1]["texts"][1] = {"tr": "{size_min} ve ustunde", "en": "{size_max} and under"}
    return "a text of rate_rule_form says another field in English than in Turkish"


def u4_reads_as_language_missing(d):
    rate_table(d)[2]["values"][0]["texts"][0] = {"tr": "VT %{visual}"}
    return "a text of rate_rule_form has no English"


def u5_reads_as_never_used(d):
    rate_table(d)[2]["parts"][1]["texts"].reverse()
    return "rate_rule_form has the text for one end before the text for both, which is never reached"


def u6_reads_as_unknown_group(d):
    rate_table(d)[2]["values"][1]["group"] = "ratess"
    return "rate_rule_form says the values of a group there is none of"


def u7_reads_as_unknown_group_field(d):
    rate_table(d)[2]["values"][1]["texts"][0] = {"tr": "{item} {percnt}", "en": "{item} {percnt}"}
    return "rate_rule_form says a field the group does not have"


def u8_reads_as_only_item(d):
    rate_table(d)[2]["values"][1]["texts"][0] = {"tr": "{item}", "en": "{item}"}
    return "rate_rule_form would name every method, also those without a rate"


def u9_reads_as_field_in_empty(d):
    rate_table(d)[2]["parts"][0]["empty"]["tr"] = "{types} yok"
    return "the text of rate_rule_form for an empty field names a field"


def u10_reads_as_no_field(d):
    rate_table(d)[2]["parts"][0]["texts"][0]["en"] = "all welds"
    return "a text of rate_rule_form names no field"


def u11_reads_as_empty_language(d):
    del rate_table(d)[2]["parts"][0]["empty"]["en"]
    return "the text of rate_rule_form for an empty field has no English"


def u12_empty_label_language(d):
    rate_table(d)[0]["types"]["empty_label"] = {"tr": "Hepsi"}
    return "rate_rule.types has no English word for an empty value"


def u13_option_short_language(d):
    rate_table(d)
    d["option_lists"]["weld_types"]["items"][0]["short"] = {"tr": "BW"}
    return "the first weld type has no short name in English"


def u14_reads_as_one_end(d):
    del rate_table(d)[2]["parts"][1]["texts"][2]
    return "rate_rule_form has no text for a row with only an upper end, which would read as one for all"


def u15_reads_as_both_ends(d):
    del rate_table(d)[2]["parts"][1]["texts"][0]
    return "rate_rule_form has no text for a row with both ends, whose upper end would be left out"


def u16_reads_as_group_field(d):
    reads_as = rate_table(d)[2]
    d["record_types"]["rate_rule"]["field_groups"]["rates"]["fields"]["note"] = {"label": LABEL, "type": "text"}
    reads_as["values"][1]["texts"].insert(0, {"tr": "{item} %{percent} ({note})", "en": "{item} {percent}% ({note})"})
    return "rate_rule_form has no text for a method with a note and no rate"


def f1_folded_without_label(d):  # decision 0023 §3: sections that come folded
    rate_table(d)
    sections(d).append({"folded": True, "fields": ["remark"]})
    return "rate_rule_form folds a section whose button would say nothing"


def f2_folded_required(d):
    rate_table(d)[0]["remark"]["required"] = True
    sections(d).append({"label": LABEL, "folded": True, "fields": ["remark"]})
    return "rate_rule_form folds away a field that is required"


def f3_folded_required_group(d):
    rate_table(d)
    d["record_types"]["rate_rule"]["field_groups"]["rates"]["fields"]["percent"]["required"] = True
    sections(d)[0]["fields"].pop()
    sections(d).append({"label": LABEL, "folded": True, "fields": ["group:rates"]})
    return "rate_rule_form folds away a group with a required field"


def f4_folded_all(d):
    rate_table(d)
    sections(d)[0].update(label=LABEL, folded=True)
    return "rate_rule_form has only folded sections"


def f5_folded_false(d):
    rate_table(d)
    sections(d)[0]["folded"] = False
    return "a section of rate_rule_form says folded: false"


def sections(d) -> list[dict]:
    return d["views"]["rate_rule_form"]["sections"]


# positive: all three ways to match, a short name, a sentence without values, a language of nobody, a folded section
def ok_rule_table(d):
    rule = with_row(d, {"{method}.rule": "rule_no"})
    fields, reads_as = d["record_types"]["rate_rule"]["fields"], d["views"]["rate_rule_form"]["reads_as"]
    d["option_lists"]["weld_types"]["items"][0]["short"] = {"tr": "BW", "en": "BW"}
    fields["scope"] = {"label": LABEL, "type": "choice", "options": "work_scopes"}
    rule["lookup"]["match"] += ["scope", {"field": "thickness_mm", "from": "wall_min"}]
    rule["on"] = ["create", "update"]
    weld = d["record_types"]["weld"]["fields"]
    weld.update(visual_rate={"label": LABEL, "type": "number", "unit": "%"}, visual_rule={"label": LABEL, "type": "text"})
    rule["do"].append({"set": "visual_rate", "to": "lookup.visual", "row": {"visual_rule": "rule_no"}})
    reads_as["parts"] += [{"texts": [{"tr": "{scope}", "en": "{scope}", "de": "{kind}"}]},
                          {"texts": [{"tr": "{wall_min} mm ve ustunde", "en": "{wall_min} mm and over"}]}]
    sections(d).append({"label": LABEL, "folded": True, "fields": ["remark"]})
    d["views"]["rate_rule_short"] = {**d["views"]["rate_rule_form"], "reads_as": {"parts": reads_as["parts"]}}
    return "rate_lookup finds rows by equal, listed and ranged criteria and prefers the highest rate, with its rule"


RULE_TABLE_EXPECT: dict[Callable, str] = {
    q1_lookup_in_single: "rules.rate_lookup.lookup.match: 'kind' holds one value; 'in' needs a field that holds several",
    q2_lookup_equal_many: "rules.rate_lookup.lookup.match: 'types' holds several values; name it with 'in'",
    q3_lookup_record_many: "rules.rate_lookup.lookup.match: 'process' of 'weld' holds several values and cannot be looked up by",
    q4_lookup_other_list: "rules.rate_lookup.lookup.match: 'weld_type' (choice of 'weld_types') cannot be compared with 'types' (choice of 'joint_sides')",
    q5_lookup_other_unit: "rules.rate_lookup.lookup.match: 'size_inch' (number in 'in') cannot be compared with 'wall_min' (number in 'mm')",
    q6_lookup_range_no_order: "rules.rate_lookup.lookup.match: 'kind' (choice of 'weld_types') has no order; 'from' and 'to' need a number or a date",
    q7_lookup_unknown_row_field: "rules.rate_lookup.lookup.match: 'typess' is not a field of rule table 'rate_rule'",
    q8_lookup_unknown_record_field: "rules.rate_lookup.lookup.match: 'size_inchh' is not a field of 'weld'",
    q9_lookup_trigger_missing: "rules.rate_lookup.on: looks up by 'size_inch' but does not run when it changes; add 'update:size_inch'",
    q10_lookup_prefer_missing: "rules.rate_lookup.lookup: several rows can fit; 'prefer' has to say which counts",
    q11_lookup_prefer_no_order: "rules.rate_lookup.do[1].to: 'lookup.remark' has no highest value (text)",
    q12_lookup_item_only_in_value: "rules.rate_lookup.do[0]: '{method}' in the value needs '{method}' in 'set'",
    q13_lookup_item_lists: "rules.rate_lookup.do[0]: 'set' repeats over 'joint_sides', the value over 'ndt_methods'",
    q14_lookup_range_without_end: "lookup/match/1: 'in' is a required property",
    q15_lookup_prefer_unknown: "lookup/prefer: 'highest' was expected",
    u1_reads_as_unknown_field: "views.rate_rule_form.reads_as.parts[0].texts[0]: 'typess' is not a field of 'rate_rule' (path 'typess')",
    u2_reads_as_field_kind: "views.rate_rule_form.reads_as.parts[0].texts[0]: 'by' cannot be said in a sentence (link); only text, number and choice fields can",
    u3_reads_as_languages_differ: "views.rate_rule_form.reads_as.parts[1].texts[1]: the languages do not name the same fields",
    u4_reads_as_language_missing: "views.rate_rule_form.reads_as.values[0].texts[0]: missing label language(s) ['en']",
    u5_reads_as_never_used: "views.rate_rule_form.reads_as.parts[1].texts[2]: never used: an earlier text needs no field beyond its own",
    u6_reads_as_unknown_group: "views.rate_rule_form.reads_as.values[1]: unknown field group 'ratess' on 'rate_rule'",
    u7_reads_as_unknown_group_field: "views.rate_rule_form.reads_as.values[1].texts[0]: 'percnt' is not a field of group 'rates'",
    u8_reads_as_only_item: "views.rate_rule_form.reads_as.values[1].texts[0]: names no field of the group",
    u9_reads_as_field_in_empty: "reads_as/parts/0/empty/tr: '{types} yok' does not match",
    u10_reads_as_no_field: "reads_as/parts/0/texts/0/en: 'all welds' does not match",
    u11_reads_as_empty_language: "views.rate_rule_form.reads_as.parts[0].empty: missing label language(s) ['en']",
    u12_empty_label_language: "$.record_types.rate_rule.fields.types.empty_label: missing label language(s) ['en']",
    u13_option_short_language: "$.option_lists.weld_types.items[0].short: missing label language(s) ['en']",
    q16_lookup_range_other_unit: "rules.rate_lookup.lookup.match: 'size_inch' (number in 'in') cannot be compared with 'wall_min' (number in 'mm')",
    q17_lookup_range_unknown_end: "rules.rate_lookup.lookup.match: 'size_maxx' is not a field of rule table 'rate_rule'",
    q18_lookup_range_same_end: "rules.rate_lookup.lookup.match: 'size_min' is both ends of the range",
    q19_lookup_other_link: "rules.rate_lookup.lookup.match: 'wps' (link to 'wps') cannot be compared with 'by' (link to 'welder')",
    q20_lookup_computed_unit: "rules.rate_lookup.lookup.match: 'weld_length_mm' (number in 'mm') cannot be compared with 'size_min' (number in 'in')",
    q21_lookup_only_on_create: "rules.rate_lookup.on: looks up by 'weld_type' but does not run when it changes; add 'update:weld_type'",
    q22_lookup_not_said: "rules.rate_lookup.lookup.match: looks for 'scope', which the sentence of form 'rate_rule_form' does not say",
    q23_lookup_no_criterion: "lookup/match: [] should be non-empty",
    q24_lookup_prefer_in_create: "rules.rate_lookup.do[1].values.title: 'lookup.remark' has no highest value (text)",
    q25_lookup_prefer_in_task: "rules.rate_lookup.do[1].task.values.title: 'lookup.remark' has no highest value (text)",
    q26_lookup_prefer_in_list: "rules.rate_lookup.do[1].to: 'lookup.kind' has no highest value (choice)",
    q27_lookup_prefer_in_check: "rules.rate_lookup.check: 'lookup.remark' has no highest value (text)",
    q28_lookup_item_in_record: "rules.rate_lookup.do[1].values.title: 'lookup.{method}.percent' has no item here; only 'set' repeats for each",
    q29_lookup_write_unit: "rules.rate_lookup.do[1].to: 'lookup.visual' (number in '%') cannot be written into 'thickness_mm' (number in 'mm')",
    q30_lookup_write_type: "rules.rate_lookup.do[0].to: 'lookup.remark' (text) cannot be written into 'size_inch' (number in 'in')",
    q31_lookup_write_several: "rules.rate_lookup.do[1].to: 'lookup.types' holds several values and cannot be written into 'weld_type', which holds one",
    w1_row_without_value: "rules.rate_lookup.do[0].row: needs a value of the row in 'to' ('lookup.<field>')",
    w2_row_item_only_in_value: "rules.rate_lookup.do[0].row.cancel_reason: '{method}.group_rate' and 'cancel_reason' have to name '{method}' both or neither",
    w3_row_item_lists: "rules.rate_lookup.do[0].row.{method}.rule_no: 'set' repeats over 'ndt_methods', '{method}.rule_no' over 'joint_sides'",
    w4_row_kind: "rules.rate_lookup.do[0].row.{method}.rule: 'visual' (number in '%') cannot be written into '{method}.rule' (text)",
    w5_row_unknown_row_field: "rules.rate_lookup.do[0].row.{method}.rule: 'rule_noo' is not a field of 'rate_rule' (path 'rule_noo')",
    w6_row_unknown_target: "rules.rate_lookup.do[0].row.{method}.rulee: no field-group field 'rulee' for item '{method}' in record type 'weld'",
    w7_row_derived_target: "rules.rate_lookup.do[0].row.{method}.result: cannot set derived field '{method}.result'",
    w8_row_target_is_set: "rules.rate_lookup.do[0].row.{method}.group_rate: '{method}.group_rate' is written by 'set'",
    w9_row_empty: "do/0/row: {} should be non-empty",
    w10_row_cycle: "rules trigger each other in a cycle",
    u14_reads_as_one_end: "views.rate_rule_form.reads_as.parts[1]: no text says exactly 'size_max'; a record with a value only there could not be said",
    u15_reads_as_both_ends: "views.rate_rule_form.reads_as.parts[1]: no text says exactly 'size_min', 'size_max'; a record with a value only there could not be said",
    u16_reads_as_group_field: "views.rate_rule_form.reads_as.values[1]: no text says exactly 'note'; a record with a value only there could not be said",
    f1_folded_without_label: "views.rate_rule_form.sections[1]: a folded section needs a label; its button says it",
    f2_folded_required: "views.rate_rule_form.sections[1]: 'remark' is required and cannot be folded away",
    f3_folded_required_group: "views.rate_rule_form.sections[1]: 'percent' is required and cannot be folded away",
    f4_folded_all: "views.rate_rule_form.sections: every section is folded; one has to be open",
    f5_folded_false: "sections/0/folded: True was expected",
}
