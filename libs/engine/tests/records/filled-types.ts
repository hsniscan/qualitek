/**
 * Made-up record types with a rule table (decision 0030): the rows of 'norm' give a 'seam' its rates. A rate stands by
 * itself ('flat', which has a default) and in each item of a group ('looks'), each beside the number of the row it came
 * from. No id of a real package is used (rule 1).
 */
import type { JsonObject } from '@qualitek/definition'
import type { FixtureOp } from '@qualitek/definition/testing'
import { change, role } from '../support.ts'
import { f, RECORDS } from './made-up.ts'

const label = { tr: 'x', en: 'x' }
const rate = (more: object = {}): object => f('number', { unit: '%', min: 0, max: 100, ...more })
const inches = (): object => f('number', { unit: 'in', decimals: 3 })
const way = (id: string, order: number, active = true): object => ({ id, label, order, active })

export const NORM = {
  ...{ label, module: 'jobs', key: ['norm_no'] },
  fields: {
    norm_no: f('sequence', { pattern: 'N-{0}' }),
    kinds: f('choice', { options: 'colours', many: true }),
    ...{ size_min: inches(), size_max: inches() },
    grade: f('choice', { options: 'sides' }),
    ...{ made_from: f('date'), flat: rate() },
  },
  field_groups: { rates: { label, repeat_over: 'ways', fields: { percent: rate() } } },
}

export const SEAM = {
  ...{ label, module: 'jobs', key: ['seam_no'] },
  fields: {
    seam_no: f('text', { required: true }),
    kind: f('choice', { options: 'colours' }),
    size: inches(),
    grade: f('choice', { options: 'sides' }),
    made: f('date'),
    // the rule runs when it changes, and does not look up by it
    turn: f('number'),
    words: f('text'),
    // whoever may write no rate
    flat: rate({ default: 100, editable_by: ['opener'] }),
    flat_rule: f('text', { editable_by: [] }),
    near: f('link', { to: 'box' }),
  },
  field_groups: {
    looks: {
      ...{ label, repeat_over: 'ways' },
      fields: {
        share: rate({ editable_by: ['opener'] }),
        share_rule: f('text', { editable_by: [] }),
        seen: f('boolean'),
      },
    },
  },
}

export const RULE = {
  ...{ id: 'seam_rates', module: 'jobs', label, record_type: 'seam', bulk: true },
  on: ['create', ...['kind', 'size', 'grade', 'made', 'turn'].map((name) => `update:${name}`)],
  lookup: {
    ...{ table: 'norm', prefer: 'highest' },
    match: [
      { field: 'kind', in: 'kinds' },
      { field: 'size', from: 'size_min', to: 'size_max' },
      'grade',
      { field: 'made', from: 'made_from' },
    ],
  },
  do: [
    {
      ...{ set: '{method}.share', to: 'lookup.{method}.percent' },
      row: { '{method}.share_rule': 'norm_no' },
    },
    { set: 'flat', to: 'lookup.flat', row: { flat_rule: 'norm_no' } },
  ],
}

const all = ['read', 'create', 'update', 'delete']
const RATES = ['flat', 'flat_rule', 'looks.share', 'looks.share_rule']

export const FILLED: readonly FixtureOp[] = [
  {
    at: ['option_lists', 'ways'],
    set: { module: 'jobs', label, items: [way('w1', 1), way('w2', 2), way('w_old', 3, false)] },
  },
  { at: ['record_types', 'norm'], set: NORM },
  { at: ['record_types', 'seam'], set: SEAM },
  { at: ['rules'], set: [RULE] },
  { at: ['roles', 'opener'], set: role({ records: { norm: all, seam: all, box: all } }) },
  // sees no rule and writes no rate, but sees the rates
  { at: ['roles', 'hand'], set: role({ records: { seam: all, box: all } }) },
  // sees neither
  {
    at: ['roles', 'blind_hand'],
    set: role({ records: { seam: all, box: all }, hidden_fields: { seam: RATES } }),
  },
  // sees the rate and not that a rule gave it
  {
    at: ['roles', 'half_blind'],
    set: role({
      records: { seam: all, box: all },
      hidden_fields: { seam: ['flat_rule', 'looks.share_rule'] },
    }),
  },
]

export const FILLED_DEFINITION: JsonObject = change(RECORDS, ...FILLED)

/** The same with the rule changed. */
export const withRule = (rule: object, ...more: readonly FixtureOp[]): JsonObject =>
  change(FILLED_DEFINITION, { at: ['rules'], set: [{ ...RULE, ...rule }] }, ...more)
