/** Break cases of `reads_as`, `empty_label`, the short name of an option and a folded section (decision 0023 §3; tools/break_rule_table.py). */
import { at, e, LABEL, list } from './break-case-helpers.ts'
import type { DefinitionCase, Obj } from './break-case-helpers.ts'
import { addRateTable, addRateWithRow, RATE_FIELDS, READING } from './rate-table.ts'

/** `place` as a path of the definition, `where` as the validator writes it. */
const TYPES = { place: `${READING}.parts.0`, where: `${READING}.parts[0]` }
const SIZE = { place: `${READING}.parts.1`, where: `${READING}.parts[1]` }
const VISUAL = { place: `${READING}.values.0`, where: `${READING}.values[0]` }
const RATES = { place: `${READING}.values.1`, where: `${READING}.values[1]` }
const SECTIONS = 'views.rate_rule_form.sections'
const same = (text: string): Obj => ({ tr: text, en: text })

type Expected = readonly [code: string, where: string, message: string]

const readingCase = (
  [id, description]: readonly [string, string],
  change: (d: Obj) => void,
  [code, where, message]: Expected,
): DefinitionCase => ({
  ...{ id, description },
  apply: (d) => {
    addRateTable(d)
    change(d)
  },
  expect: e(code, where, `${where}: ${message}`),
})

const setText =
  (place: string, i: number, text: Obj) =>
  (d: Obj): void => {
    list(d, `${place}.texts`)[i] = text
  }
const notSaid = (names: string): string =>
  `no text says exactly ${names}; a record with a value only there could not be said`
const NO_ENGLISH = "missing label language(s) ['en']"

export const READING_CASES: readonly DefinitionCase[] = [
  readingCase(
    ['u1_reads_as_unknown_field', 'rate_rule_form says a field the row does not have'],
    setText(TYPES.place, 0, same('{typess}')),
    [
      'path.not_a_field',
      `${TYPES.where}.texts[0]`,
      "'typess' is not a field of 'rate_rule' (path 'typess')",
    ],
  ),
  readingCase(
    ['u2_reads_as_field_kind', 'rate_rule_form says a link, whose name the sentence does not know'],
    setText(TYPES.place, 0, same('{by}')),
    [
      'reads_as_field_kind',
      `${TYPES.where}.texts[0]`,
      "'by' cannot be said in a sentence (link); only text, number and choice fields can",
    ],
  ),
  readingCase(
    [
      'u3_reads_as_languages_differ',
      'a text of rate_rule_form says another field in English than in Turkish',
    ],
    setText(SIZE.place, 1, { tr: '{size_min} ve ustunde', en: '{size_max} and under' }),
    [
      'reads_as_languages_differ',
      `${SIZE.where}.texts[1]`,
      'the languages do not name the same fields',
    ],
  ),
  readingCase(
    ['u4_reads_as_language_missing', 'a text of rate_rule_form has no English'],
    setText(VISUAL.place, 0, { tr: 'VT %{visual}' }),
    ['label_missing_language', `${VISUAL.where}.texts[0]`, NO_ENGLISH],
  ),
  readingCase(
    [
      'u5_reads_as_never_used',
      'rate_rule_form has the text for one end before the text for both, which is never reached',
    ],
    (d) => {
      list(d, `${SIZE.place}.texts`).reverse()
    },
    [
      'reads_as_never_used',
      `${SIZE.where}.texts[2]`,
      'never used: an earlier text needs no field beyond its own',
    ],
  ),
  readingCase(
    ['u6_reads_as_unknown_group', 'rate_rule_form says the values of a group there is none of'],
    (d) => {
      at(d, RATES.place)['group'] = 'ratess'
    },
    ['unknown_field_group', RATES.where, "unknown field group 'ratess' on 'rate_rule'"],
  ),
  readingCase(
    ['u7_reads_as_unknown_group_field', 'rate_rule_form says a field the group does not have'],
    setText(RATES.place, 0, same('{item} {percnt}')),
    [
      'reads_as_unknown_field',
      `${RATES.where}.texts[0]`,
      "'percnt' is not a field of group 'rates'",
    ],
  ),
  readingCase(
    ['u8_reads_as_only_item', 'rate_rule_form would name every method, also those without a rate'],
    setText(RATES.place, 0, same('{item}')),
    ['reads_as_only_item', `${RATES.where}.texts[0]`, 'names no field of the group'],
  ),
  {
    id: 'u9_reads_as_field_in_empty',
    description: 'the text of rate_rule_form for an empty field names a field',
    apply: (d) => {
      addRateTable(d)
      at(d, `${TYPES.place}.empty`)['tr'] = '{types} yok'
    },
    expect: e(
      'schema.pattern',
      'views/rate_rule_form/reads_as/parts/0/empty/tr',
      "reads_as/parts/0/empty/tr: '{types} yok' does not match",
    ),
  },
  {
    id: 'u10_reads_as_no_field',
    description: 'a text of rate_rule_form names no field',
    apply: (d) => {
      addRateTable(d)
      at(d, `${TYPES.place}.texts.0`)['en'] = 'all welds'
    },
    expect: e(
      'schema.pattern',
      'views/rate_rule_form/reads_as/parts/0/texts/0/en',
      "reads_as/parts/0/texts/0/en: 'all welds' does not match",
    ),
  },
  readingCase(
    ['u11_reads_as_empty_language', 'the text of rate_rule_form for an empty field has no English'],
    (d) => {
      at(d, TYPES.place)['empty'] = { tr: 'Hepsinde' }
    },
    ['label_missing_language', `$.${TYPES.where}.empty`, NO_ENGLISH],
  ),
  readingCase(
    ['u12_empty_label_language', 'rate_rule.types has no English word for an empty value'],
    (d) => {
      at(d, `${RATE_FIELDS}.types`)['empty_label'] = { tr: 'Hepsi' }
    },
    ['label_missing_language', `$.${RATE_FIELDS}.types.empty_label`, NO_ENGLISH],
  ),
  readingCase(
    ['u13_option_short_language', 'the first weld type has no short name in English'],
    (d) => {
      at(d, 'option_lists.weld_types.items.0')['short'] = { tr: 'BW' }
    },
    ['label_missing_language', '$.option_lists.weld_types.items[0].short', NO_ENGLISH],
  ),
  readingCase(
    [
      'u14_reads_as_one_end',
      'rate_rule_form has no text for a row with only an upper end, which would read as one for all',
    ],
    (d) => {
      list(d, `${SIZE.place}.texts`).splice(2, 1)
    },
    ['reads_as_not_said', SIZE.where, notSaid("'size_max'")],
  ),
  readingCase(
    [
      'u15_reads_as_both_ends',
      'rate_rule_form has no text for a row with both ends, whose upper end would be left out',
    ],
    (d) => {
      list(d, `${SIZE.place}.texts`).splice(0, 1)
    },
    ['reads_as_not_said', SIZE.where, notSaid("'size_min', 'size_max'")],
  ),
  readingCase(
    ['u16_reads_as_group_field', 'rate_rule_form has no text for a method with a note and no rate'],
    (d) => {
      const fields = at(d, 'record_types.rate_rule.field_groups.rates.fields')
      fields['note'] = { label: LABEL, type: 'text' }
      list(d, `${RATES.place}.texts`).unshift({
        tr: '{item} %{percent} ({note})',
        en: '{item} {percent}% ({note})',
      })
    },
    ['reads_as_not_said', RATES.where, notSaid("'note'")],
  ),
  readingCase(
    ['f1_folded_without_label', 'rate_rule_form folds a section whose button would say nothing'],
    (d) => {
      list(d, SECTIONS).push({ folded: true, fields: ['remark'] })
    },
    [
      'folded_without_label',
      `${SECTIONS}[1]`,
      'a folded section needs a label; its button says it',
    ],
  ),
  readingCase(
    ['f2_folded_required', 'rate_rule_form folds away a field that is required'],
    (d) => {
      at(d, `${RATE_FIELDS}.remark`)['required'] = true
      list(d, SECTIONS).push({ label: LABEL, folded: true, fields: ['remark'] })
    },
    ['folded_required', `${SECTIONS}[1]`, "'remark' is required and cannot be folded away"],
  ),
  readingCase(
    ['f3_folded_required_group', 'rate_rule_form folds away a group with a required field'],
    (d) => {
      at(d, 'record_types.rate_rule.field_groups.rates.fields.percent')['required'] = true
      list(d, `${SECTIONS}.0.fields`).pop()
      list(d, SECTIONS).push({ label: LABEL, folded: true, fields: ['group:rates'] })
    },
    ['folded_required', `${SECTIONS}[1]`, "'percent' is required and cannot be folded away"],
  ),
  readingCase(
    ['f4_folded_all', 'rate_rule_form has only folded sections'],
    (d) => {
      Object.assign(at(d, `${SECTIONS}.0`), { label: LABEL, folded: true })
    },
    ['folded_all', SECTIONS, 'every section is folded; one has to be open'],
  ),
  {
    ...{ id: 'f5_folded_false', description: 'a section of rate_rule_form says folded: false' },
    apply: (d) => {
      addRateTable(d)
      at(d, `${SECTIONS}.0`)['folded'] = false
    },
    expect: e(
      'schema.const',
      'views/rate_rule_form/sections/0/folded',
      'sections/0/folded: True was expected',
    ),
  },
]

/** All three ways to match, a short name, a sentence without values, a language of nobody, a folded section. */
export function okRuleTable(d: Obj): void {
  const rule = addRateWithRow(d, { '{method}.rule': 'rule_no' })
  at(d, 'option_lists.weld_types.items.0')['short'] = same('BW')
  at(d, RATE_FIELDS)['scope'] = { label: LABEL, type: 'choice', options: 'work_scopes' }
  list(rule, 'lookup.match').push('scope', { field: 'thickness_mm', from: 'wall_min' })
  rule['on'] = ['create', 'update']
  const weld = at(d, 'record_types.weld.fields')
  weld['visual_rate'] = { label: LABEL, type: 'number', unit: '%' }
  weld['visual_rule'] = { label: LABEL, type: 'text' }
  list(rule, 'do').push({
    set: 'visual_rate',
    to: 'lookup.visual',
    row: { visual_rule: 'rule_no' },
  })
  const parts = list(d, `${READING}.parts`)
  parts.push(
    { texts: [{ ...same('{scope}'), de: '{kind}' }] },
    { texts: [{ tr: '{wall_min} mm ve ustunde', en: '{wall_min} mm and over' }] },
  )
  list(d, SECTIONS).push({ label: LABEL, folded: true, fields: ['remark'] })
  at(d, 'views')['rate_rule_short'] = { ...at(d, 'views.rate_rule_form'), reads_as: { parts } }
}
